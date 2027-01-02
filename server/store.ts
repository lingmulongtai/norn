import { neon, type NeonQueryFunction } from '@neondatabase/serverless';
import { get as blobGet } from '@vercel/blob';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {
  DEFAULT_PERIODS,
  DEFAULT_TIME_CONFIG,
  type Availability,
  type CoverCredit,
  type CustomSlotOption,
  type PollComment,
  type PollEvent,
  type PollExtraConfig,
  type PollKind,
  type PollResponse,
  type PollSummary,
  type ResultsVisibility,
  type ScheduleGranularity,
  type ScheduleKind,
  type TimeConfig,
} from '../src/types.js';
import { isExternalStockCover } from '../src/lib/covers.js';
import { isValidCoverId } from './coverStore.js';
import { dispatchPollWebhook, validateWebhookUrlSafe } from './webhooks.js';

interface StoredPollResponse extends Omit<PollResponse, 'hasPasscode' | 'isMine' | 'anonymized'> {
  editTokenHash?: string | null;
  passcodeHash?: string | null;
  createdAt?: string;
}

interface StoredPollEvent
  extends Omit<
    PollEvent,
    | 'hasPasscode'
    | 'hasWebhook'
    | 'responses'
    | 'comments'
    | 'responseCount'
    | 'isOrganizer'
    | 'resultsRestricted'
  > {
  pollKind: PollKind;
  scheduleKind: ScheduleKind;
  allowPreferred: boolean;
  location: string;
  expectedMembers: string[];
  maxVotesPerSlot: number | null;
  singleChoice: boolean;
  requiredHeadcount: number | null;
  shiftRoles: string[];
  shiftAssignments: Record<string, string[]>;
  webhookUrl: string | null;
  passcodeHash: string | null;
  creatorTokenHash?: string | null;
  responses: StoredPollResponse[];
  comments: PollComment[];
}

interface StoreFile {
  version: number;
  events: Record<string, StoredPollEvent>;
}

export interface ViewerAuth {
  creatorToken?: string;
  passcode?: string;
  editToken?: string;
  responseId?: string;
}

const STORE_VERSION = 5;
const LEGACY_BLOB_PATH = 'norn/store.json';
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

const DEADLINE_RE = /^\d{4}-\d{2}-\d{2}(T([01]\d|2[0-3]):[0-5]\d)?$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const WEEKDAY_KEY_RE = /^dow:[1-7]$/;
const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const COVER_PRESET_RE = /^preset:[a-z0-9-]{2,32}$/;

const DOW_LABELS_JA: Record<string, string> = {
  'dow:1': '毎週月曜',
  'dow:2': '毎週火曜',
  'dow:3': '毎週水曜',
  'dow:4': '毎週木曜',
  'dow:5': '毎週金曜',
  'dow:6': '毎週土曜',
  'dow:7': '毎週日曜',
};

function sanitizePollKind(raw?: string | null): PollKind {
  return raw === 'shift' ? 'shift' : 'schedule';
}

function sanitizeScheduleKind(raw?: string | null): ScheduleKind {
  return raw === 'weekdays' ? 'weekdays' : 'dates';
}

function sanitizeRequiredHeadcount(raw?: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 1) return null;
  return Math.min(50, Math.floor(num));
}

function sanitizeShiftRoles(raw?: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, 24);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 12) break;
  }
  return out;
}

function sanitizeRoleTag(raw?: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const clean = raw.trim().slice(0, 24);
  return clean || undefined;
}

function sanitizeMaxShifts(raw?: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 1) return null;
  return Math.min(100, Math.floor(num));
}

function sanitizeShiftAssignments(
  raw: unknown,
  validResponseIds?: Set<string>,
): Record<string, string[]> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, string[]> = {};
  for (const [slotKey, ids] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof slotKey !== 'string' || slotKey.length > 64 || !Array.isArray(ids)) continue;
    const seen = new Set<string>();
    const clean: string[] = [];
    for (const id of ids) {
      if (typeof id !== 'string' || !id.trim()) continue;
      if (validResponseIds && !validResponseIds.has(id)) continue;
      if (seen.has(id)) continue;
      seen.add(id);
      clean.push(id);
      if (clean.length >= 50) break;
    }
    if (clean.length > 0) out[slotKey] = clean;
  }
  return out;
}

function isCandidateDateKey(key: string, scheduleKind: ScheduleKind): boolean {
  return scheduleKind === 'weekdays' ? WEEKDAY_KEY_RE.test(key) : ISO_DATE_RE.test(key);
}

function sanitizeLocation(raw?: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, 200);
}

function sanitizeExpectedMembers(raw?: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, 32);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 40) break;
  }
  return out;
}

function sanitizeMaxVotesPerSlot(raw?: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 1) return null;
  return Math.min(100, Math.floor(num));
}

function buildExtraConfig(ev: StoredPollEvent): PollExtraConfig {
  return {
    pollKind: ev.pollKind,
    scheduleKind: ev.scheduleKind,
    allowPreferred: ev.allowPreferred,
    location: ev.location || undefined,
    expectedMembers: ev.expectedMembers.length > 0 ? ev.expectedMembers : undefined,
    maxVotesPerSlot: ev.maxVotesPerSlot,
    singleChoice: ev.singleChoice,
    requiredHeadcount: ev.requiredHeadcount,
    shiftRoles: ev.shiftRoles.length > 0 ? ev.shiftRoles : undefined,
    shiftAssignments:
      Object.keys(ev.shiftAssignments).length > 0 ? ev.shiftAssignments : undefined,
  };
}

function formatSlotForWebhook(ev: StoredPollEvent, key: string): string {
  const formatDate = (d: string): string => {
    if (DOW_LABELS_JA[d]) return DOW_LABELS_JA[d];
    const [y, m, day] = d.split('-').map(Number);
    if (!y || !m || !day) return d;
    const dow = ['日', '月', '火', '水', '木', '金', '土'][new Date(Date.UTC(y, m - 1, day)).getUTCDay()];
    return `${m}/${day} (${dow})`;
  };
  if (key.includes('T')) {
    const [date, timePart] = key.split('T');
    return `${formatDate(date)} ${timePart.replace('~', '〜')}`;
  }
  if (key.includes('@')) {
    const [date, periodId] = key.split('@');
    const period = ev.timeConfig.periods.find((p) => p.id === periodId);
    const label = period
      ? period.start && period.end
        ? `${period.label} (${period.start}〜${period.end})`
        : period.label
      : periodId;
    return `${formatDate(date)} ${label}`;
  }
  if (key.includes('#')) {
    const [date, slotId] = key.split('#');
    const slot = ev.timeConfig.customSlots?.find((s) => s.date === date && s.id === slotId);
    if (slot) {
      const t = slot.start && slot.end ? `${slot.start}〜${slot.end}` : slot.start ?? '';
      return `${formatDate(date)} ${[t, slot.label].filter(Boolean).join(' ')}`.trim();
    }
    return formatDate(date);
  }
  return formatDate(key);
}

function getDatabaseUrl(): string | null {
  const url = (process.env.DATABASE_URL || process.env.POSTGRES_URL || '').trim();
  return url || null;
}

let cachedSql: NeonQueryFunction<false, false> | null = null;
let initPromise: Promise<void> | null = null;

function getSql(): NeonQueryFunction<false, false> {
  if (!cachedSql) {
    const url = getDatabaseUrl();
    if (!url) throw new Error('DATABASE_URL is not configured');
    cachedSql = neon(url);
  }
  return cachedSql;
}

function hashSecret(namespace: string, secret: string): string {
  return crypto
    .createHash('sha256')
    .update(`norn-${namespace}:${secret.trim()}`)
    .digest('hex');
}

function hashPasscode(code: string): string {
  return hashSecret('v1', code);
}

function hashCreatorToken(token: string): string {
  return hashSecret('creator-v1', token);
}

function hashEditToken(token: string): string {
  return hashSecret('resp-edit-v1', token);
}

function hashResponsePasscode(code: string): string {
  return hashSecret('resp-pass-v1', code);
}

function sanitizeTimeZone(raw?: string | null): string {
  const candidate = (raw ?? '').trim();
  if (!candidate || candidate.length > 64) return 'Asia/Tokyo';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return 'Asia/Tokyo';
  }
}

function sanitizeVisibility(raw?: string | null): ResultsVisibility {
  if (raw === 'anonymous' || raw === 'organizer_only') return raw;
  return 'public';
}

function sanitizeCoverImage(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1024) return null;
  if (COVER_PRESET_RE.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/api/covers/')) {
    const id = trimmed.slice('/api/covers/'.length);
    if (isValidCoverId(id)) return `/api/covers/${id}`;
  }
  if (isExternalStockCover(trimmed)) return trimmed;
  return null;
}

function sanitizeCoverCredit(raw?: unknown): CoverCredit | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const source = obj.source;
  if (
    source !== 'unsplash' &&
    source !== 'pexels' &&
    source !== 'openverse' &&
    source !== 'wikimedia'
  ) {
    return null;
  }
  const author = typeof obj.author === 'string' ? obj.author.trim().slice(0, 80) : '';
  const sourceUrl = typeof obj.sourceUrl === 'string' ? obj.sourceUrl.trim().slice(0, 300) : '';
  const sourceLabel =
    typeof obj.sourceLabel === 'string' && obj.sourceLabel.trim()
      ? obj.sourceLabel.trim().slice(0, 40)
      : undefined;
  const authorUrl =
    typeof obj.authorUrl === 'string' && obj.authorUrl.startsWith('https://')
      ? obj.authorUrl.trim().slice(0, 300)
      : undefined;
  if (!author || !sourceUrl.startsWith('https://')) return null;
  return { author, authorUrl, source, sourceLabel, sourceUrl };
}

function sanitizeTimeConfig(
  raw: Partial<TimeConfig> | undefined,
  fallback: TimeConfig = DEFAULT_TIME_CONFIG,
): TimeConfig {
  const stepRaw = raw?.stepMinutes;
  const stepMinutes: 15 | 30 | 60 | 120 =
    stepRaw === 15 || stepRaw === 30 || stepRaw === 60 || stepRaw === 120
      ? stepRaw
      : fallback.stepMinutes;
  const startMinute =
    raw?.startMinute !== undefined
      ? Math.max(0, Math.min(22 * 60, Number(raw.startMinute)))
      : fallback.startMinute;
  const endMinute =
    raw?.endMinute !== undefined
      ? Math.max(startMinute + stepMinutes, Math.min(24 * 60, Number(raw.endMinute)))
      : Math.max(startMinute + stepMinutes, fallback.endMinute);

  const periods =
    Array.isArray(raw?.periods) && raw.periods.length > 0
      ? raw.periods.slice(0, 8).map((p, idx) => ({
          id:
            String(p.id || `p${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '') ||
            `p${idx + 1}`,
          label: String(p.label || `枠${idx + 1}`).trim().slice(0, 20),
          start: p.start && HHMM_RE.test(p.start) ? p.start : undefined,
          end: p.end && HHMM_RE.test(p.end) ? p.end : undefined,
        }))
      : fallback.periods.length > 0
        ? fallback.periods
        : DEFAULT_PERIODS;

  const customSlots: CustomSlotOption[] = Array.isArray(raw?.customSlots)
    ? raw.customSlots
        .filter(
          (s) =>
            s &&
            typeof s.date === 'string' &&
            (ISO_DATE_RE.test(s.date) || WEEKDAY_KEY_RE.test(s.date)),
        )
        .slice(0, 60)
        .map((s, idx) => ({
          id:
            String(s.id || `c${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '') ||
            `c${idx + 1}`,
          date: s.date,
          start: s.start && HHMM_RE.test(s.start) ? s.start : undefined,
          end: s.end && HHMM_RE.test(s.end) ? s.end : undefined,
          label: typeof s.label === 'string' ? s.label.trim().slice(0, 32) || undefined : undefined,
        }))
    : (fallback.customSlots ?? []);

  return {
    startMinute,
    endMinute,
    stepMinutes,
    periods,
    customSlots,
  };
}

/**
 * Evaluate deadline in the event's authored timezone so server-side closure matches
 * the organizer's intended cutoff regardless of server UTC timezone.
 */
export function isDeadlinePassed(deadline: string | null, timeZone: string): boolean {
  if (!deadline) return false;
  const tz = sanitizeTimeZone(timeZone);
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
    const curDate = `${get('year')}-${get('month')}-${get('day')}`;
    const rawHour = get('hour');
    const curHour = rawHour === '24' ? '00' : rawHour;
    const curDateTime = `${curDate}T${curHour}:${get('minute')}`;

    if (deadline.length >= 16 && deadline[10] === 'T') {
      return curDateTime > deadline.slice(0, 16);
    }
    return curDate > deadline.slice(0, 10);
  } catch {
    return false;
  }
}

function normalizeEvent(
  raw: Partial<StoredPollEvent> & {
    id: string;
    title: string;
    defaultMonth: string;
    createdAt: string;
    decidedDate?: string | null;
  },
): StoredPollEvent {
  return {
    ...raw,
    description: raw.description ?? '',
    granularity:
      raw.granularity === 'time' ||
      raw.granularity === 'period' ||
      raw.granularity === 'custom'
        ? raw.granularity
        : 'date',
    pollKind: sanitizePollKind(raw.pollKind),
    scheduleKind: sanitizeScheduleKind(raw.scheduleKind),
    timeConfig: sanitizeTimeConfig(raw.timeConfig, DEFAULT_TIME_CONFIG),
    candidateDates: Array.isArray(raw.candidateDates) ? raw.candidateDates : [],
    timeZone: sanitizeTimeZone(raw.timeZone),
    allowMaybe: raw.allowMaybe ?? true,
    allowPreferred: Boolean(raw.allowPreferred),
    location: sanitizeLocation(raw.location),
    expectedMembers: sanitizeExpectedMembers(raw.expectedMembers),
    maxVotesPerSlot: sanitizeMaxVotesPerSlot(raw.maxVotesPerSlot),
    singleChoice: Boolean(raw.singleChoice),
    requiredHeadcount: sanitizeRequiredHeadcount(raw.requiredHeadcount),
    shiftRoles: sanitizeShiftRoles(raw.shiftRoles),
    shiftAssignments: sanitizeShiftAssignments(raw.shiftAssignments),
    webhookUrl:
      typeof raw.webhookUrl === 'string' && raw.webhookUrl.trim().startsWith('https://')
        ? raw.webhookUrl.trim().slice(0, 512)
        : null,
    deadline: raw.deadline ?? null,
    closed: Boolean(raw.closed),
    decidedSlot: raw.decidedSlot ?? raw.decidedDate ?? null,
    resultsVisibility: sanitizeVisibility(raw.resultsVisibility),
    allowMultipleResponses: raw.allowMultipleResponses ?? true,
    coverImage: sanitizeCoverImage(raw.coverImage),
    coverCredit: sanitizeCoverCredit(raw.coverCredit),
    passcodeHash: raw.passcodeHash ?? null,
    creatorTokenHash: raw.creatorTokenHash ?? null,
    responses: Array.isArray(raw.responses) ? raw.responses : [],
    comments: Array.isArray(raw.comments)
      ? raw.comments.filter(
          (c): c is PollComment =>
            Boolean(c && typeof c.id === 'string' && typeof c.body === 'string'),
        )
      : [],
  };
}

function isOrganizerAuth(ev: StoredPollEvent, auth?: ViewerAuth): boolean {
  if (!auth) return false;
  const tokenOk = Boolean(
    ev.creatorTokenHash &&
      auth.creatorToken &&
      hashCreatorToken(auth.creatorToken) === ev.creatorTokenHash,
  );
  const passcodeOk = Boolean(
    ev.passcodeHash && auth.passcode && hashPasscode(auth.passcode) === ev.passcodeHash,
  );
  return tokenOk || passcodeOk;
}

function matchesResponseOwner(resp: StoredPollResponse, auth?: ViewerAuth): boolean {
  if (!auth) return false;
  if (
    auth.editToken &&
    resp.editTokenHash &&
    hashEditToken(auth.editToken) === resp.editTokenHash
  ) {
    return true;
  }
  if (auth.responseId && auth.responseId === resp.id && !resp.editTokenHash) {
    return true;
  }
  return false;
}

function toPublicEvent(ev: StoredPollEvent, auth?: ViewerAuth): PollEvent {
  const {
    passcodeHash,
    creatorTokenHash: _cth,
    webhookUrl,
    responses: rawResponses,
    comments: rawComments,
    ...rest
  } = ev;
  const organizer = isOrganizerAuth(ev, auth);
  const responseCount = rawResponses.length;

  let publicResponses: PollResponse[] = [];
  let resultsRestricted = false;

  if (organizer || ev.resultsVisibility === 'public') {
    publicResponses = rawResponses.map((r) => ({
      id: r.id,
      name: r.name,
      comment: r.comment,
      marks: r.marks,
      updatedAt: r.updatedAt,
      hasPasscode: Boolean(r.passcodeHash),
      isMine: matchesResponseOwner(r, auth),
      anonymized: false,
      roleTag: r.roleTag,
      maxShifts: r.maxShifts ?? null,
    }));
  } else if (ev.resultsVisibility === 'anonymous') {
    publicResponses = rawResponses.map((r, idx) => {
      const mine = matchesResponseOwner(r, auth);
      return {
        id: r.id,
        name: mine ? r.name : `#${idx + 1}`,
        comment: mine ? r.comment : '',
        marks: r.marks,
        updatedAt: r.updatedAt,
        hasPasscode: Boolean(r.passcodeHash),
        isMine: mine,
        anonymized: !mine,
        roleTag: r.roleTag,
        maxShifts: mine ? (r.maxShifts ?? null) : null,
      };
    });
  } else {
    // organizer_only: participants only receive their own response (if authenticated via editToken)
    resultsRestricted = true;
    publicResponses = rawResponses
      .filter((r) => matchesResponseOwner(r, auth))
      .map((r) => ({
        id: r.id,
        name: r.name,
        comment: r.comment,
        marks: r.marks,
        updatedAt: r.updatedAt,
        hasPasscode: Boolean(r.passcodeHash),
        isMine: true,
        anonymized: false,
        roleTag: r.roleTag,
        maxShifts: r.maxShifts ?? null,
      }));
  }

  let publicShiftAssignments: Record<string, string[]> = ev.shiftAssignments;
  if (resultsRestricted) {
    const mineIds = new Set(publicResponses.map((r) => r.id));
    const filtered: Record<string, string[]> = {};
    for (const [k, ids] of Object.entries(ev.shiftAssignments)) {
      const kept = ids.filter((id) => mineIds.has(id));
      if (kept.length > 0) filtered[k] = kept;
    }
    publicShiftAssignments = filtered;
  }

  const publicComments: PollComment[] = resultsRestricted
    ? []
    : !organizer && ev.resultsVisibility === 'anonymous'
      ? rawComments.map((c) => ({
          ...c,
          author: c.isOrganizer ? c.author : '匿名',
        }))
      : rawComments;

  return {
    ...rest,
    shiftAssignments: publicShiftAssignments,
    hasPasscode: Boolean(passcodeHash),
    hasWebhook: Boolean(webhookUrl),
    responses: publicResponses,
    comments: publicComments,
    responseCount,
    isOrganizer: organizer,
    resultsRestricted,
  };
}

function toSummary(e: StoredPollEvent, responseCountOverride?: number): PollSummary {
  const dates =
    e.granularity === 'custom' && e.timeConfig.customSlots?.length
      ? Array.from(new Set(e.timeConfig.customSlots.map((s) => s.date))).sort()
      : [...e.candidateDates].sort();
  return {
    id: e.id,
    title: e.title,
    granularity: e.granularity,
    pollKind: e.pollKind,
    scheduleKind: e.scheduleKind,
    defaultMonth: e.defaultMonth,
    timeZone: e.timeZone,
    candidateCount:
      e.granularity === 'custom'
        ? (e.timeConfig.customSlots?.length ?? dates.length)
        : dates.length,
    dateRangeStart: dates[0] ?? null,
    dateRangeEnd: dates[dates.length - 1] ?? null,
    responseCount: responseCountOverride ?? e.responses.length,
    closed: e.closed || isDeadlinePassed(e.deadline, e.timeZone),
    decidedSlot: e.decidedSlot,
    deadline: e.deadline,
    resultsVisibility: e.resultsVisibility,
    coverImage: e.coverImage,
    createdAt: e.createdAt,
  };
}

// ============================================================================
// Neon Postgres initialization + one-time legacy Blob migration
// ============================================================================

async function ensurePostgresSchema(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const sql = getSql();
      await sql`
        CREATE TABLE IF NOT EXISTS norn_meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS norn_events (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          granularity TEXT NOT NULL DEFAULT 'date',
          time_config JSONB NOT NULL,
          candidate_dates JSONB NOT NULL DEFAULT '[]'::jsonb,
          default_month TEXT NOT NULL,
          time_zone TEXT NOT NULL DEFAULT 'Asia/Tokyo',
          allow_maybe BOOLEAN NOT NULL DEFAULT TRUE,
          deadline TEXT,
          closed BOOLEAN NOT NULL DEFAULT FALSE,
          decided_slot TEXT,
          results_visibility TEXT NOT NULL DEFAULT 'public',
          allow_multiple_responses BOOLEAN NOT NULL DEFAULT TRUE,
          cover_image TEXT,
          cover_credit JSONB,
          passcode_hash TEXT,
          creator_token_hash TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        ALTER TABLE norn_events ADD COLUMN IF NOT EXISTS cover_credit JSONB
      `;
      await sql`
        ALTER TABLE norn_events ADD COLUMN IF NOT EXISTS extra_config JSONB
      `;
      await sql`
        ALTER TABLE norn_events ADD COLUMN IF NOT EXISTS webhook_url TEXT
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS norn_responses (
          id TEXT PRIMARY KEY,
          event_id TEXT NOT NULL REFERENCES norn_events(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          comment TEXT NOT NULL DEFAULT '',
          marks JSONB NOT NULL DEFAULT '{}'::jsonb,
          edit_token_hash TEXT,
          passcode_hash TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_norn_responses_event_id
        ON norn_responses(event_id, created_at)
      `;
      await sql`
        ALTER TABLE norn_responses ADD COLUMN IF NOT EXISTS meta JSONB
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS norn_comments (
          id TEXT PRIMARY KEY,
          event_id TEXT NOT NULL REFERENCES norn_events(id) ON DELETE CASCADE,
          author TEXT NOT NULL,
          body TEXT NOT NULL,
          is_organizer BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_norn_comments_event_id
        ON norn_comments(event_id, created_at)
      `;

      // Safe one-time migration of any legacy events stored in Vercel Blob norn/store.json
      if (process.env.BLOB_READ_WRITE_TOKEN) {
        const metaRows = await sql`
          SELECT value FROM norn_meta WHERE key = 'blob_migrated_v1'
        `;
        if (metaRows.length === 0) {
          try {
            const result = await blobGet(LEGACY_BLOB_PATH, {
              access: 'private',
              useCache: false,
            });
            if (result && result.statusCode === 200) {
              const text = await new Response(result.stream).text();
              const parsed = JSON.parse(text) as StoreFile;
              if (parsed?.events) {
                for (const rawEv of Object.values(parsed.events)) {
                  const ev = normalizeEvent(rawEv);
                  await sql`
                    INSERT INTO norn_events (
                      id, title, description, granularity, time_config, candidate_dates,
                      default_month, time_zone, allow_maybe, deadline, closed, decided_slot,
                      results_visibility, allow_multiple_responses, cover_image,
                      passcode_hash, creator_token_hash, created_at, updated_at
                    ) VALUES (
                      ${ev.id}, ${ev.title}, ${ev.description}, ${ev.granularity},
                      ${JSON.stringify(ev.timeConfig)}::jsonb,
                      ${JSON.stringify(ev.candidateDates)}::jsonb,
                      ${ev.defaultMonth}, ${ev.timeZone}, ${ev.allowMaybe}, ${ev.deadline},
                      ${ev.closed}, ${ev.decidedSlot}, ${ev.resultsVisibility},
                      ${ev.allowMultipleResponses}, ${ev.coverImage},
                      ${ev.passcodeHash}, ${ev.creatorTokenHash ?? null},
                      ${ev.createdAt}::timestamptz, ${ev.createdAt}::timestamptz
                    )
                    ON CONFLICT (id) DO NOTHING
                  `;
                  for (const r of ev.responses) {
                    await sql`
                      INSERT INTO norn_responses (
                        id, event_id, name, comment, marks, edit_token_hash, passcode_hash,
                        created_at, updated_at
                      ) VALUES (
                        ${r.id}, ${ev.id}, ${r.name}, ${r.comment},
                        ${JSON.stringify(r.marks ?? {})}::jsonb,
                        ${r.editTokenHash ?? null}, ${r.passcodeHash ?? null},
                        ${r.createdAt ?? r.updatedAt}::timestamptz,
                        ${r.updatedAt}::timestamptz
                      )
                      ON CONFLICT (id) DO NOTHING
                    `;
                  }
                }
              }
            }
          } catch {
            // No legacy blob present or unreadable — continue cleanly
          }
          await sql`
            INSERT INTO norn_meta (key, value)
            VALUES ('blob_migrated_v1', 'done')
            ON CONFLICT (key) DO NOTHING
          `;
        }
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
}

function rowToStoredEvent(
  row: Record<string, unknown>,
  responses: StoredPollResponse[],
  comments: PollComment[] = [],
): StoredPollEvent {
  const extra =
    row.extra_config && typeof row.extra_config === 'object'
      ? (row.extra_config as PollExtraConfig)
      : {};
  return normalizeEvent({
    id: String(row.id),
    title: String(row.title),
    description: String(row.description ?? ''),
    granularity: String(row.granularity ?? 'date') as ScheduleGranularity,
    pollKind: sanitizePollKind(extra.pollKind),
    scheduleKind: sanitizeScheduleKind(extra.scheduleKind),
    timeConfig: (row.time_config ?? DEFAULT_TIME_CONFIG) as TimeConfig,
    candidateDates: Array.isArray(row.candidate_dates)
      ? (row.candidate_dates as string[])
      : [],
    defaultMonth: String(row.default_month),
    timeZone: String(row.time_zone ?? 'Asia/Tokyo'),
    allowMaybe: Boolean(row.allow_maybe),
    allowPreferred: Boolean(extra.allowPreferred),
    location: sanitizeLocation(extra.location),
    expectedMembers: sanitizeExpectedMembers(extra.expectedMembers),
    maxVotesPerSlot: sanitizeMaxVotesPerSlot(extra.maxVotesPerSlot),
    singleChoice: Boolean(extra.singleChoice),
    requiredHeadcount: sanitizeRequiredHeadcount(extra.requiredHeadcount),
    shiftRoles: sanitizeShiftRoles(extra.shiftRoles),
    shiftAssignments: sanitizeShiftAssignments(extra.shiftAssignments),
    webhookUrl: row.webhook_url ? String(row.webhook_url) : null,
    deadline: row.deadline ? String(row.deadline) : null,
    closed: Boolean(row.closed),
    decidedSlot: row.decided_slot ? String(row.decided_slot) : null,
    resultsVisibility: sanitizeVisibility(String(row.results_visibility ?? 'public')),
    allowMultipleResponses:
      row.allow_multiple_responses === undefined
        ? true
        : Boolean(row.allow_multiple_responses),
    coverImage: row.cover_image ? String(row.cover_image) : null,
    coverCredit: sanitizeCoverCredit(row.cover_credit),
    passcodeHash: row.passcode_hash ? String(row.passcode_hash) : null,
    creatorTokenHash: row.creator_token_hash ? String(row.creator_token_hash) : null,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at),
    responses,
    comments,
  });
}

function rowToStoredComment(row: Record<string, unknown>): PollComment {
  return {
    id: String(row.id),
    author: String(row.author ?? ''),
    body: String(row.body ?? ''),
    isOrganizer: Boolean(row.is_organizer),
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at),
  };
}

function rowToStoredResponse(row: Record<string, unknown>): StoredPollResponse {
  const meta =
    row.meta && typeof row.meta === 'object'
      ? (row.meta as { roleTag?: string; maxShifts?: number | null })
      : {};
  return {
    id: String(row.id),
    name: String(row.name),
    comment: String(row.comment ?? ''),
    marks: (row.marks && typeof row.marks === 'object'
      ? row.marks
      : {}) as Record<string, Availability>,
    roleTag: sanitizeRoleTag(meta.roleTag),
    maxShifts: sanitizeMaxShifts(meta.maxShifts),
    editTokenHash: row.edit_token_hash ? String(row.edit_token_hash) : null,
    passcodeHash: row.passcode_hash ? String(row.passcode_hash) : null,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : row.created_at
          ? String(row.created_at)
          : undefined,
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : String(row.updated_at),
  };
}

// ============================================================================
// Local filesystem JSON fallback (for zero-config local dev)
// ============================================================================

let localQueue: Promise<unknown> = Promise.resolve();

function withLocalLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = localQueue.then(fn, fn);
  localQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function createEmptyStore(): StoreFile {
  return { version: STORE_VERSION, events: {} };
}

function readLocalStore(): StoreFile {
  if (!fs.existsSync(STORE_PATH)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const empty = createEmptyStore();
    fs.writeFileSync(STORE_PATH, JSON.stringify(empty, null, 2), 'utf8');
    return empty;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as StoreFile;
    if (!raw || !raw.events) return createEmptyStore();
    for (const [id, ev] of Object.entries(raw.events)) {
      raw.events[id] = normalizeEvent(ev);
    }
    return raw;
  } catch {
    return createEmptyStore();
  }
}

function writeLocalStore(store: StoreFile): void {
  store.version = STORE_VERSION;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${STORE_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

// ============================================================================
// Shared validation helpers
// ============================================================================

function isValidMarkKey(ev: StoredPollEvent, key: string): boolean {
  if (ev.granularity === 'custom') {
    const match = key.match(/^(\d{4}-\d{2}-\d{2}|dow:[1-7])#([a-zA-Z0-9_-]+)$/);
    if (!match) return false;
    return Boolean(
      ev.timeConfig.customSlots?.some(
        (s) => s.date === match[1] && s.id === match[2],
      ),
    );
  }
  const allowedDates = ev.candidateDates.length > 0 ? new Set(ev.candidateDates) : null;
  if (ev.granularity === 'date') {
    if (!isCandidateDateKey(key, ev.scheduleKind)) return false;
    return !allowedDates || allowedDates.has(key);
  }
  if (ev.granularity === 'period') {
    const match = key.match(/^(\d{4}-\d{2}-\d{2}|dow:[1-7])@([a-zA-Z0-9_-]+)$/);
    if (!match) return false;
    if (!isCandidateDateKey(match[1], ev.scheduleKind)) return false;
    if (allowedDates && !allowedDates.has(match[1])) return false;
    return ev.timeConfig.periods.some((p) => p.id === match[2]);
  }
  const match = key.match(/^(\d{4}-\d{2}-\d{2}|dow:[1-7])T(\d{2}:\d{2})$/);
  if (!match) return false;
  if (!isCandidateDateKey(match[1], ev.scheduleKind)) return false;
  return !allowedDates || allowedDates.has(match[1]);
}

async function fetchStoredEventPg(id: string): Promise<StoredPollEvent | null> {
  await ensurePostgresSchema();
  const sql = getSql();
  const rows = await sql`SELECT * FROM norn_events WHERE id = ${id} LIMIT 1`;
  if (rows.length === 0) return null;
  const [respRows, commentRows] = await Promise.all([
    sql`
      SELECT * FROM norn_responses
      WHERE event_id = ${id}
      ORDER BY created_at ASC, id ASC
    `,
    sql`
      SELECT * FROM norn_comments
      WHERE event_id = ${id}
      ORDER BY created_at ASC, id ASC
    `,
  ]);
  return rowToStoredEvent(
    rows[0] as Record<string, unknown>,
    respRows.map((r) => rowToStoredResponse(r as Record<string, unknown>)),
    commentRows.map((c) => rowToStoredComment(c as Record<string, unknown>)),
  );
}

// ============================================================================
// Public Store Operations
// ============================================================================

export async function listEventsByIds(ids: string[]): Promise<PollSummary[]> {
  const cleanIds = Array.from(
    new Set(ids.map((s) => s.trim()).filter((s) => /^[a-zA-Z0-9_-]{4,32}$/.test(s))),
  ).slice(0, 50);
  if (cleanIds.length === 0) return [];

  if (getDatabaseUrl()) {
    await ensurePostgresSchema();
    const sql = getSql();
    const rows = await sql`
      SELECT e.*,
        (SELECT COUNT(*)::int FROM norn_responses r WHERE r.event_id = e.id) AS response_count
      FROM norn_events e
      WHERE e.id = ANY(${cleanIds})
      ORDER BY e.created_at DESC
    `;
    return rows.map((row) => {
      const rec = row as Record<string, unknown>;
      const ev = rowToStoredEvent(rec, []);
      return toSummary(ev, Number(rec.response_count ?? 0));
    });
  }

  return withLocalLock(async () => {
    const store = readLocalStore();
    const result: PollSummary[] = [];
    for (const id of cleanIds) {
      const ev = store.events[id];
      if (ev) result.push(toSummary(ev));
    }
    return result.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  });
}

export async function getEvent(id: string, auth?: ViewerAuth): Promise<PollEvent | null> {
  if (!/^[a-zA-Z0-9_-]{4,32}$/.test(id)) return null;

  if (getDatabaseUrl()) {
    const ev = await fetchStoredEventPg(id);
    return ev ? toPublicEvent(ev, auth) : null;
  }

  return withLocalLock(async () => {
    const store = readLocalStore();
    const ev = store.events[id];
    return ev ? toPublicEvent(ev, auth) : null;
  });
}

/** Lightweight metadata lookup for OGP tags & dynamic OG image rendering */
export async function getEventSummary(id: string): Promise<PollSummary | null> {
  const list = await listEventsByIds([id]);
  return list[0] ?? null;
}

export async function createEvent(input: {
  title: string;
  description?: string;
  granularity?: ScheduleGranularity;
  pollKind?: PollKind;
  scheduleKind?: ScheduleKind;
  timeConfig?: Partial<TimeConfig>;
  candidateDates: string[];
  defaultMonth: string;
  timeZone?: string;
  allowMaybe?: boolean;
  allowPreferred?: boolean;
  location?: string;
  expectedMembers?: string[];
  maxVotesPerSlot?: number | null;
  singleChoice?: boolean;
  requiredHeadcount?: number | null;
  shiftRoles?: string[];
  webhookUrl?: string | null;
  deadline?: string | null;
  resultsVisibility?: ResultsVisibility;
  allowMultipleResponses?: boolean;
  coverImage?: string | null;
  coverCredit?: CoverCredit | null;
  passcode?: string;
}): Promise<{ event: PollEvent; creatorToken: string } | { error: string; status: number }> {
  let cleanWebhookUrl: string | null = null;
  if (typeof input.webhookUrl === 'string' && input.webhookUrl.trim()) {
    const checked = await validateWebhookUrlSafe(input.webhookUrl);
    if ('error' in checked) {
      return { error: checked.error, status: 400 };
    }
    cleanWebhookUrl = checked.url;
  }

  const id = crypto.randomBytes(9).toString('base64url');
  const creatorToken = crypto.randomBytes(16).toString('base64url');
  const granularity: ScheduleGranularity =
    input.granularity === 'time' ||
    input.granularity === 'period' ||
    input.granularity === 'custom'
      ? input.granularity
      : 'date';
  const pollKind = sanitizePollKind(input.pollKind);
  const scheduleKind: ScheduleKind =
    granularity === 'custom' ? 'dates' : sanitizeScheduleKind(input.scheduleKind);

  const timeConfig = sanitizeTimeConfig(input.timeConfig, DEFAULT_TIME_CONFIG);

  const sortedDates =
    granularity === 'custom' && timeConfig.customSlots?.length
      ? Array.from(new Set(timeConfig.customSlots.map((s) => s.date))).sort()
      : Array.from(
          new Set(
            input.candidateDates.filter((d) => isCandidateDateKey(d, scheduleKind)),
          ),
        ).sort();

  const defaultMonth = /^\d{4}-\d{2}$/.test(input.defaultMonth)
    ? input.defaultMonth
    : scheduleKind === 'dates' && sortedDates[0] && ISO_DATE_RE.test(sortedDates[0])
      ? sortedDates[0].slice(0, 7)
      : new Date().toISOString().slice(0, 7);

  const now = new Date().toISOString();
  const ev: StoredPollEvent = {
    id,
    title: input.title.trim().slice(0, 80) || '無題の日程調整',
    description: (input.description ?? '').trim().slice(0, 400),
    granularity,
    pollKind,
    scheduleKind,
    timeConfig,
    candidateDates: sortedDates,
    defaultMonth,
    timeZone: sanitizeTimeZone(input.timeZone),
    allowMaybe: input.allowMaybe !== false,
    allowPreferred: Boolean(input.allowPreferred),
    location: sanitizeLocation(input.location),
    expectedMembers: sanitizeExpectedMembers(input.expectedMembers),
    maxVotesPerSlot: sanitizeMaxVotesPerSlot(input.maxVotesPerSlot),
    singleChoice: Boolean(input.singleChoice),
    requiredHeadcount:
      pollKind === 'shift'
        ? (sanitizeRequiredHeadcount(input.requiredHeadcount) ?? 2)
        : sanitizeRequiredHeadcount(input.requiredHeadcount),
    shiftRoles: sanitizeShiftRoles(input.shiftRoles),
    shiftAssignments: {},
    webhookUrl: cleanWebhookUrl,
    deadline: input.deadline && DEADLINE_RE.test(input.deadline) ? input.deadline : null,
    closed: false,
    decidedSlot: null,
    resultsVisibility: sanitizeVisibility(input.resultsVisibility),
    allowMultipleResponses: input.allowMultipleResponses !== false,
    coverImage: sanitizeCoverImage(input.coverImage),
    coverCredit: sanitizeCoverCredit(input.coverCredit),
    passcodeHash:
      input.passcode && input.passcode.trim() ? hashPasscode(input.passcode) : null,
    creatorTokenHash: hashCreatorToken(creatorToken),
    createdAt: now,
    responses: [],
    comments: [],
  };

  if (getDatabaseUrl()) {
    await ensurePostgresSchema();
    const sql = getSql();
    await sql`
      INSERT INTO norn_events (
        id, title, description, granularity, time_config, candidate_dates,
        default_month, time_zone, allow_maybe, deadline, closed, decided_slot,
        results_visibility, allow_multiple_responses, cover_image, cover_credit,
        extra_config, webhook_url,
        passcode_hash, creator_token_hash, created_at, updated_at
      ) VALUES (
        ${ev.id}, ${ev.title}, ${ev.description}, ${ev.granularity},
        ${JSON.stringify(ev.timeConfig)}::jsonb,
        ${JSON.stringify(ev.candidateDates)}::jsonb,
        ${ev.defaultMonth}, ${ev.timeZone}, ${ev.allowMaybe}, ${ev.deadline},
        ${ev.closed}, ${ev.decidedSlot}, ${ev.resultsVisibility},
        ${ev.allowMultipleResponses}, ${ev.coverImage},
        ${ev.coverCredit ? JSON.stringify(ev.coverCredit) : null}::jsonb,
        ${JSON.stringify(buildExtraConfig(ev))}::jsonb,
        ${ev.webhookUrl},
        ${ev.passcodeHash}, ${ev.creatorTokenHash ?? null},
        ${ev.createdAt}::timestamptz, ${ev.createdAt}::timestamptz
      )
    `;
    return { event: toPublicEvent(ev, { creatorToken }), creatorToken };
  }

  return withLocalLock(async () => {
    const store = readLocalStore();
    store.events[id] = ev;
    writeLocalStore(store);
    return { event: toPublicEvent(ev, { creatorToken }), creatorToken };
  });
}

export async function upsertResponse(
  eventId: string,
  input: {
    responseId?: string;
    name: string;
    comment?: string;
    marks: Record<string, Availability>;
    roleTag?: string;
    maxShifts?: number | null;
    editToken?: string;
    responsePasscode?: string;
    newResponsePasscode?: string;
    allowDuplicateName?: boolean;
    creatorToken?: string;
    organizerPasscode?: string;
  },
): Promise<
  | { event: PollEvent; response: PollResponse; editToken?: string }
  | { error: string; status: number; code?: string; existingResponseId?: string }
> {
  const cleanName = input.name.trim().slice(0, 32);
  if (!cleanName) return { error: '名前を入力してください', status: 400 };
  const cleanComment = (input.comment ?? '').trim().slice(0, 200);
  const cleanRoleTag = sanitizeRoleTag(input.roleTag);
  const cleanMaxShifts = sanitizeMaxShifts(input.maxShifts);

  const auth: ViewerAuth = {
    creatorToken: input.creatorToken,
    passcode: input.organizerPasscode,
    editToken: input.editToken,
    responseId: input.responseId,
  };

  const processOnEvent = (
    ev: StoredPollEvent,
  ):
    | {
        mode: 'insert' | 'update';
        target: StoredPollResponse;
        newEditToken?: string;
      }
    | { error: string; status: number; code?: string; existingResponseId?: string } => {
    if (ev.closed || isDeadlinePassed(ev.deadline, ev.timeZone)) {
      return { error: 'この日程調整は締め切られています', status: 409, code: 'CLOSED' };
    }

    const cleanMarks: Record<string, Availability> = {};
    for (const [k, v] of Object.entries(input.marks ?? {})) {
      if (v !== 'preferred' && v !== 'ok' && v !== 'maybe') continue;
      if (v === 'maybe' && !ev.allowMaybe) continue;
      if (!isValidMarkKey(ev, k)) continue;
      cleanMarks[k] = v === 'preferred' && !ev.allowPreferred ? 'ok' : v;
    }

    if (ev.singleChoice && Object.keys(cleanMarks).length > 1) {
      return {
        error: 'この日程調整は1人1枠まで選択できます',
        status: 400,
        code: 'SINGLE_CHOICE_LIMIT',
      };
    }

    if (ev.maxVotesPerSlot && ev.maxVotesPerSlot > 0) {
      for (const [k, v] of Object.entries(cleanMarks)) {
        if (v !== 'ok' && v !== 'preferred') continue;
        let otherCount = 0;
        for (const r of ev.responses) {
          if (input.responseId && r.id === input.responseId) continue;
          const rv = r.marks[k];
          if (rv === 'ok' || rv === 'preferred') otherCount += 1;
        }
        if (otherCount >= ev.maxVotesPerSlot) {
          return {
            error: '選択した枠はすでに定員に達しました。別の枠を選んでください。',
            status: 409,
            code: 'SLOT_FULL',
          };
        }
      }
    }

    const now = new Date().toISOString();
    const organizer = isOrganizerAuth(ev, auth);

    if (input.responseId) {
      const existing = ev.responses.find((r) => r.id === input.responseId);
      if (!existing) {
        return { error: '編集対象の回答が見つかりません', status: 404 };
      }

      const tokenOk = Boolean(
        input.editToken &&
          existing.editTokenHash &&
          hashEditToken(input.editToken) === existing.editTokenHash,
      );
      const respPassOk = Boolean(
        input.responsePasscode &&
          existing.passcodeHash &&
          hashResponsePasscode(input.responsePasscode) === existing.passcodeHash,
      );

      if (existing.passcodeHash && !organizer && !tokenOk && !respPassOk) {
        return {
          error: 'この回答を編集するには編集パスコードが必要です',
          status: 403,
          code: 'RESPONSE_PASSCODE_REQUIRED',
        };
      }

      // In restricted visibility polls, require editToken, response passcode, or organizer auth
      if (
        ev.resultsVisibility !== 'public' &&
        existing.editTokenHash &&
        !organizer &&
        !tokenOk &&
        !respPassOk
      ) {
        return {
          error: 'この回答を編集する権限がありません（個人編集リンクまたはパスコードが必要です）',
          status: 403,
          code: 'EDIT_FORBIDDEN',
        };
      }

      const nextPasscodeHash =
        input.newResponsePasscode !== undefined
          ? input.newResponsePasscode.trim()
            ? hashResponsePasscode(input.newResponsePasscode)
            : null
          : existing.passcodeHash ?? null;

      let issuedToken: string | undefined;
      let nextEditTokenHash = existing.editTokenHash ?? null;
      if (!nextEditTokenHash) {
        issuedToken = crypto.randomBytes(12).toString('base64url');
        nextEditTokenHash = hashEditToken(issuedToken);
      }

      const updated: StoredPollResponse = {
        ...existing,
        name: cleanName,
        comment: cleanComment,
        marks: cleanMarks,
        roleTag: cleanRoleTag,
        maxShifts: cleanMaxShifts,
        editTokenHash: nextEditTokenHash,
        passcodeHash: nextPasscodeHash,
        updatedAt: now,
      };
      return { mode: 'update', target: updated, newEditToken: issuedToken };
    }

    // Creating a new response: prevent silent overwrite when same name already exists
    const dup = ev.responses.find(
      (r) => r.name.toLowerCase() === cleanName.toLowerCase(),
    );
    if (dup && !input.allowDuplicateName) {
      return {
        error: '同じ名前の回答がすでに登録されています',
        status: 409,
        code: 'DUPLICATE_NAME',
        existingResponseId: ev.resultsVisibility === 'public' ? dup.id : undefined,
      };
    }

    const editToken = crypto.randomBytes(12).toString('base64url');
    const created: StoredPollResponse = {
      id: `r-${crypto.randomBytes(5).toString('hex')}`,
      name: cleanName,
      comment: cleanComment,
      marks: cleanMarks,
      roleTag: cleanRoleTag,
      maxShifts: cleanMaxShifts,
      editTokenHash: hashEditToken(editToken),
      passcodeHash:
        input.newResponsePasscode && input.newResponsePasscode.trim()
          ? hashResponsePasscode(input.newResponsePasscode)
          : null,
      createdAt: now,
      updatedAt: now,
    };
    return { mode: 'insert', target: created, newEditToken: editToken };
  };

  if (getDatabaseUrl()) {
    const ev = await fetchStoredEventPg(eventId);
    if (!ev) return { error: 'イベントが見つかりません', status: 404 };
    const outcome = processOnEvent(ev);
    if ('error' in outcome) return outcome;

    const sql = getSql();
    const { target } = outcome;
    const metaPayload =
      target.roleTag || target.maxShifts
        ? JSON.stringify({ roleTag: target.roleTag, maxShifts: target.maxShifts ?? null })
        : null;
    if (outcome.mode === 'insert') {
      await sql`
        INSERT INTO norn_responses (
          id, event_id, name, comment, marks, meta, edit_token_hash, passcode_hash,
          created_at, updated_at
        ) VALUES (
          ${target.id}, ${eventId}, ${target.name}, ${target.comment},
          ${JSON.stringify(target.marks)}::jsonb,
          ${metaPayload}::jsonb,
          ${target.editTokenHash ?? null}, ${target.passcodeHash ?? null},
          ${target.createdAt ?? target.updatedAt}::timestamptz,
          ${target.updatedAt}::timestamptz
        )
      `;
    } else {
      await sql`
        UPDATE norn_responses
        SET name = ${target.name},
            comment = ${target.comment},
            marks = ${JSON.stringify(target.marks)}::jsonb,
            meta = ${metaPayload}::jsonb,
            edit_token_hash = ${target.editTokenHash ?? null},
            passcode_hash = ${target.passcodeHash ?? null},
            updated_at = ${target.updatedAt}::timestamptz
        WHERE id = ${target.id} AND event_id = ${eventId}
      `;
    }

    const refreshed = await fetchStoredEventPg(eventId);
    if (!refreshed) return { error: 'イベントが見つかりません', status: 404 };
    if (refreshed.webhookUrl) {
      const respondedNames = new Set(
        refreshed.responses.map((r) => r.name.trim().toLowerCase()),
      );
      const expected = refreshed.expectedMembers;
      const allResponded =
        expected.length > 0 &&
        expected.every((m) => respondedNames.has(m.trim().toLowerCase()));
      await dispatchPollWebhook(refreshed.webhookUrl, {
        kind: 'response_submitted',
        eventId: refreshed.id,
        eventTitle: refreshed.title,
        respondentName: target.name,
        isUpdate: outcome.mode === 'update',
        responseCount: refreshed.responses.length,
        expectedCount: expected.length,
        allResponded,
      });
    }
    const effectiveAuth: ViewerAuth = {
      ...auth,
      editToken: outcome.newEditToken ?? input.editToken,
      responseId: target.id,
    };
    return {
      event: toPublicEvent(refreshed, effectiveAuth),
      response: {
        id: target.id,
        name: target.name,
        comment: target.comment,
        marks: target.marks,
        updatedAt: target.updatedAt,
        hasPasscode: Boolean(target.passcodeHash),
        isMine: true,
        roleTag: target.roleTag,
        maxShifts: target.maxShifts ?? null,
      },
      editToken: outcome.newEditToken,
    };
  }

  return withLocalLock(async () => {
    const store = readLocalStore();
    const ev = store.events[eventId];
    if (!ev) return { error: 'イベントが見つかりません', status: 404 };
    const outcome = processOnEvent(ev);
    if ('error' in outcome) return outcome;

    if (outcome.mode === 'insert') {
      ev.responses.push(outcome.target);
    } else {
      const idx = ev.responses.findIndex((r) => r.id === outcome.target.id);
      if (idx >= 0) ev.responses[idx] = outcome.target;
    }
    writeLocalStore(store);

    if (ev.webhookUrl) {
      const respondedNames = new Set(
        ev.responses.map((r) => r.name.trim().toLowerCase()),
      );
      const expected = ev.expectedMembers;
      const allResponded =
        expected.length > 0 &&
        expected.every((m) => respondedNames.has(m.trim().toLowerCase()));
      await dispatchPollWebhook(ev.webhookUrl, {
        kind: 'response_submitted',
        eventId: ev.id,
        eventTitle: ev.title,
        respondentName: outcome.target.name,
        isUpdate: outcome.mode === 'update',
        responseCount: ev.responses.length,
        expectedCount: expected.length,
        allResponded,
      });
    }

    const effectiveAuth: ViewerAuth = {
      ...auth,
      editToken: outcome.newEditToken ?? input.editToken,
      responseId: outcome.target.id,
    };
    return {
      event: toPublicEvent(ev, effectiveAuth),
      response: {
        id: outcome.target.id,
        name: outcome.target.name,
        comment: outcome.target.comment,
        marks: outcome.target.marks,
        updatedAt: outcome.target.updatedAt,
        hasPasscode: Boolean(outcome.target.passcodeHash),
        isMine: true,
        roleTag: outcome.target.roleTag,
        maxShifts: outcome.target.maxShifts ?? null,
      },
      editToken: outcome.newEditToken,
    };
  });
}

export async function deleteResponse(
  eventId: string,
  responseId: string,
  auth?: {
    editToken?: string;
    responsePasscode?: string;
    creatorToken?: string;
    organizerPasscode?: string;
  },
): Promise<{ event: PollEvent } | { error: string; status: number; code?: string }> {
  const viewerAuth: ViewerAuth = {
    creatorToken: auth?.creatorToken,
    passcode: auth?.organizerPasscode,
    editToken: auth?.editToken,
  };

  const canDelete = (ev: StoredPollEvent, target: StoredPollResponse): { ok: true } | { error: string; status: number; code?: string } => {
    if (ev.closed || isDeadlinePassed(ev.deadline, ev.timeZone)) {
      return { error: 'この日程調整は締め切られています', status: 409 };
    }
    const organizer = isOrganizerAuth(ev, viewerAuth);
    const tokenOk = Boolean(
      auth?.editToken &&
        target.editTokenHash &&
        hashEditToken(auth.editToken) === target.editTokenHash,
    );
    const passOk = Boolean(
      auth?.responsePasscode &&
        target.passcodeHash &&
        hashResponsePasscode(auth.responsePasscode) === target.passcodeHash,
    );
    if (target.passcodeHash && !organizer && !tokenOk && !passOk) {
      return {
        error: '削除するには編集パスコードが必要です',
        status: 403,
        code: 'RESPONSE_PASSCODE_REQUIRED',
      };
    }
    if (ev.resultsVisibility !== 'public' && target.editTokenHash && !organizer && !tokenOk && !passOk) {
      return { error: 'この回答を削除する権限がありません', status: 403 };
    }
    return { ok: true };
  };

  if (getDatabaseUrl()) {
    const ev = await fetchStoredEventPg(eventId);
    if (!ev) return { error: 'イベントが見つかりません', status: 404 };
    const target = ev.responses.find((r) => r.id === responseId);
    if (!target) return { error: '回答が見つかりません', status: 404 };
    const perm = canDelete(ev, target);
    if ('error' in perm) return perm;

    const sql = getSql();
    await sql`DELETE FROM norn_responses WHERE id = ${responseId} AND event_id = ${eventId}`;
    // Also prune deleted responseId from shiftAssignments if present
    let changedAssign = false;
    const prunedAssign: Record<string, string[]> = {};
    for (const [k, ids] of Object.entries(ev.shiftAssignments)) {
      const next = ids.filter((id) => id !== responseId);
      if (next.length !== ids.length) changedAssign = true;
      if (next.length > 0) prunedAssign[k] = next;
    }
    if (changedAssign) {
      ev.shiftAssignments = prunedAssign;
      await sql`
        UPDATE norn_events
        SET extra_config = ${JSON.stringify(buildExtraConfig(ev))}::jsonb,
            updated_at = NOW()
        WHERE id = ${eventId}
      `;
    }
    const refreshed = await fetchStoredEventPg(eventId);
    if (!refreshed) return { error: 'イベントが見つかりません', status: 404 };
    return { event: toPublicEvent(refreshed, viewerAuth) };
  }

  return withLocalLock(async () => {
    const store = readLocalStore();
    const ev = store.events[eventId];
    if (!ev) return { error: 'イベントが見つかりません', status: 404 };
    const target = ev.responses.find((r) => r.id === responseId);
    if (!target) return { error: '回答が見つかりません', status: 404 };
    const perm = canDelete(ev, target);
    if ('error' in perm) return perm;

    ev.responses = ev.responses.filter((r) => r.id !== responseId);
    const prunedAssign: Record<string, string[]> = {};
    for (const [k, ids] of Object.entries(ev.shiftAssignments)) {
      const next = ids.filter((id) => id !== responseId);
      if (next.length > 0) prunedAssign[k] = next;
    }
    ev.shiftAssignments = prunedAssign;
    writeLocalStore(store);
    return { event: toPublicEvent(ev, viewerAuth) };
  });
}

export async function updateEvent(
  eventId: string,
  input: {
    title?: string;
    description?: string;
    granularity?: ScheduleGranularity;
    pollKind?: PollKind;
    scheduleKind?: ScheduleKind;
    timeConfig?: Partial<TimeConfig>;
    candidateDates?: string[];
    defaultMonth?: string;
    timeZone?: string;
    allowMaybe?: boolean;
    allowPreferred?: boolean;
    location?: string;
    expectedMembers?: string[];
    maxVotesPerSlot?: number | null;
    singleChoice?: boolean;
    requiredHeadcount?: number | null;
    shiftRoles?: string[];
    shiftAssignments?: Record<string, string[]>;
    notifyShiftsPublished?: boolean;
    webhookUrl?: string | null;
    deadline?: string | null;
    closed?: boolean;
    decidedSlot?: string | null;
    resultsVisibility?: ResultsVisibility;
    allowMultipleResponses?: boolean;
    coverImage?: string | null;
    coverCredit?: CoverCredit | null;
    passcode?: string;
    creatorToken?: string;
  },
): Promise<{ event: PollEvent } | { error: string; status: number; code?: string }> {
  const viewerAuth: ViewerAuth = {
    creatorToken: input.creatorToken,
    passcode: input.passcode,
  };

  let validatedWebhook: string | null | undefined = undefined;
  if (input.webhookUrl !== undefined) {
    if (input.webhookUrl === null || !input.webhookUrl.trim()) {
      validatedWebhook = null;
    } else {
      const checked = await validateWebhookUrlSafe(input.webhookUrl);
      if ('error' in checked) {
        return { error: checked.error, status: 400 };
      }
      validatedWebhook = checked.url;
    }
  }

  const applyPatch = (
    ev: StoredPollEvent,
  ):
    | { ok: true; newlyDecidedSlot: string | null }
    | { error: string; status: number; code?: string } => {
    // Strictly require creatorToken or passcode whenever either secret is configured
    if (ev.creatorTokenHash || ev.passcodeHash) {
      if (!isOrganizerAuth(ev, viewerAuth)) {
        return {
          error: ev.passcodeHash
            ? '幹事パスコードまたは幹事専用リンクが必要です'
            : '幹事（作成者）のみこのイベントを編集できます。幹事専用リンクを開いて操作してください。',
          status: 403,
          code: ev.passcodeHash ? 'PASSCODE_REQUIRED' : 'ORGANIZER_ONLY',
        };
      }
    }

    const prevDecidedSlot = ev.decidedSlot;

    if (typeof input.title === 'string' && input.title.trim()) {
      ev.title = input.title.trim().slice(0, 80);
    }
    if (typeof input.description === 'string') {
      ev.description = input.description.trim().slice(0, 400);
    }
    if (
      ev.responses.length === 0 &&
      (input.granularity === 'date' ||
        input.granularity === 'period' ||
        input.granularity === 'time' ||
        input.granularity === 'custom')
    ) {
      ev.granularity = input.granularity;
    }
    if (ev.responses.length === 0 && input.scheduleKind !== undefined) {
      ev.scheduleKind =
        ev.granularity === 'custom' ? 'dates' : sanitizeScheduleKind(input.scheduleKind);
    }
    if (input.timeConfig && typeof input.timeConfig === 'object') {
      ev.timeConfig = sanitizeTimeConfig(input.timeConfig, ev.timeConfig);
    }
    if (ev.granularity === 'custom' && ev.timeConfig.customSlots?.length) {
      ev.candidateDates = Array.from(
        new Set(ev.timeConfig.customSlots.map((s) => s.date)),
      ).sort();
      if (
        (!input.defaultMonth || !/^\d{4}-\d{2}$/.test(input.defaultMonth)) &&
        ev.candidateDates[0] &&
        ISO_DATE_RE.test(ev.candidateDates[0])
      ) {
        ev.defaultMonth = ev.candidateDates[0].slice(0, 7);
      }
    } else if (Array.isArray(input.candidateDates)) {
      const sortedDates = Array.from(
        new Set(
          input.candidateDates.filter((d) => isCandidateDateKey(d, ev.scheduleKind)),
        ),
      ).sort();
      ev.candidateDates = sortedDates;
      if (
        sortedDates.length > 0 &&
        ISO_DATE_RE.test(sortedDates[0]) &&
        (!input.defaultMonth || !/^\d{4}-\d{2}$/.test(input.defaultMonth))
      ) {
        ev.defaultMonth = sortedDates[0].slice(0, 7);
      }
    }
    if (typeof input.defaultMonth === 'string' && /^\d{4}-\d{2}$/.test(input.defaultMonth)) {
      ev.defaultMonth = input.defaultMonth;
    }
    if (typeof input.timeZone === 'string') {
      ev.timeZone = sanitizeTimeZone(input.timeZone);
    }
    if (typeof input.allowMaybe === 'boolean') {
      ev.allowMaybe = input.allowMaybe;
    }
    if (typeof input.allowPreferred === 'boolean') {
      ev.allowPreferred = input.allowPreferred;
    }
    if (input.location !== undefined) {
      ev.location = sanitizeLocation(input.location);
    }
    if (input.expectedMembers !== undefined) {
      ev.expectedMembers = sanitizeExpectedMembers(input.expectedMembers);
    }
    if (input.maxVotesPerSlot !== undefined) {
      ev.maxVotesPerSlot = sanitizeMaxVotesPerSlot(input.maxVotesPerSlot);
    }
    if (typeof input.singleChoice === 'boolean') {
      ev.singleChoice = input.singleChoice;
    }
    if (input.pollKind !== undefined) {
      ev.pollKind = sanitizePollKind(input.pollKind);
    }
    if (input.requiredHeadcount !== undefined) {
      ev.requiredHeadcount = sanitizeRequiredHeadcount(input.requiredHeadcount);
    }
    if (input.shiftRoles !== undefined) {
      ev.shiftRoles = sanitizeShiftRoles(input.shiftRoles);
    }
    if (input.shiftAssignments !== undefined) {
      const validIds = new Set(ev.responses.map((r) => r.id));
      ev.shiftAssignments = sanitizeShiftAssignments(input.shiftAssignments, validIds);
    }
    if (validatedWebhook !== undefined) {
      ev.webhookUrl = validatedWebhook;
    }
    if (input.deadline !== undefined) {
      ev.deadline =
        input.deadline && DEADLINE_RE.test(input.deadline) ? input.deadline : null;
    }
    if (typeof input.closed === 'boolean') {
      ev.closed = input.closed;
    }
    if (input.decidedSlot !== undefined) {
      ev.decidedSlot =
        input.decidedSlot && typeof input.decidedSlot === 'string'
          ? input.decidedSlot.slice(0, 64)
          : null;
    }
    if (input.resultsVisibility !== undefined) {
      ev.resultsVisibility = sanitizeVisibility(input.resultsVisibility);
    }
    if (typeof input.allowMultipleResponses === 'boolean') {
      ev.allowMultipleResponses = input.allowMultipleResponses;
    }
    if (input.coverImage !== undefined) {
      ev.coverImage = sanitizeCoverImage(input.coverImage);
      if (!ev.coverImage) ev.coverCredit = null;
    }
    if (input.coverCredit !== undefined) {
      ev.coverCredit = ev.coverImage ? sanitizeCoverCredit(input.coverCredit) : null;
    }
    const newlyDecidedSlot =
      ev.decidedSlot && ev.decidedSlot !== prevDecidedSlot ? ev.decidedSlot : null;
    return { ok: true, newlyDecidedSlot };
  };

  if (getDatabaseUrl()) {
    const ev = await fetchStoredEventPg(eventId);
    if (!ev) return { error: 'イベントが見つかりません', status: 404 };
    const perm = applyPatch(ev);
    if ('error' in perm) return perm;

    const sql = getSql();
    await sql`
      UPDATE norn_events
      SET title = ${ev.title},
          description = ${ev.description},
          granularity = ${ev.granularity},
          time_config = ${JSON.stringify(ev.timeConfig)}::jsonb,
          candidate_dates = ${JSON.stringify(ev.candidateDates)}::jsonb,
          default_month = ${ev.defaultMonth},
          time_zone = ${ev.timeZone},
          allow_maybe = ${ev.allowMaybe},
          deadline = ${ev.deadline},
          closed = ${ev.closed},
          decided_slot = ${ev.decidedSlot},
          results_visibility = ${ev.resultsVisibility},
          allow_multiple_responses = ${ev.allowMultipleResponses},
          cover_image = ${ev.coverImage},
          cover_credit = ${ev.coverCredit ? JSON.stringify(ev.coverCredit) : null}::jsonb,
          extra_config = ${JSON.stringify(buildExtraConfig(ev))}::jsonb,
          webhook_url = ${ev.webhookUrl},
          updated_at = NOW()
      WHERE id = ${eventId}
    `;
    if (perm.newlyDecidedSlot && ev.webhookUrl) {
      await dispatchPollWebhook(ev.webhookUrl, {
        kind: 'slot_decided',
        eventId: ev.id,
        eventTitle: ev.title,
        decidedSlotLabel: formatSlotForWebhook(ev, perm.newlyDecidedSlot),
        location: ev.location || undefined,
      });
    } else if (input.notifyShiftsPublished && ev.webhookUrl) {
      const req = Math.max(1, ev.requiredHeadcount ?? 1);
      const keys = Object.keys(ev.shiftAssignments);
      const filled = keys.filter((k) => (ev.shiftAssignments[k]?.length ?? 0) >= req).length;
      const total = Math.max(keys.length, ev.candidateDates.length);
      await dispatchPollWebhook(ev.webhookUrl, {
        kind: 'shifts_published',
        eventId: ev.id,
        eventTitle: ev.title,
        filledSlots: filled,
        totalSlots: total,
        shortageSlots: Math.max(0, total - filled),
        location: ev.location || undefined,
      });
    }
    return { event: toPublicEvent(ev, viewerAuth) };
  }

  return withLocalLock(async () => {
    const store = readLocalStore();
    const ev = store.events[eventId];
    if (!ev) return { error: 'イベントが見つかりません', status: 404 };
    const perm = applyPatch(ev);
    if ('error' in perm) return perm;
    writeLocalStore(store);
    if (perm.newlyDecidedSlot && ev.webhookUrl) {
      await dispatchPollWebhook(ev.webhookUrl, {
        kind: 'slot_decided',
        eventId: ev.id,
        eventTitle: ev.title,
        decidedSlotLabel: formatSlotForWebhook(ev, perm.newlyDecidedSlot),
        location: ev.location || undefined,
      });
    } else if (input.notifyShiftsPublished && ev.webhookUrl) {
      const req = Math.max(1, ev.requiredHeadcount ?? 1);
      const keys = Object.keys(ev.shiftAssignments);
      const filled = keys.filter((k) => (ev.shiftAssignments[k]?.length ?? 0) >= req).length;
      const total = Math.max(keys.length, ev.candidateDates.length);
      await dispatchPollWebhook(ev.webhookUrl, {
        kind: 'shifts_published',
        eventId: ev.id,
        eventTitle: ev.title,
        filledSlots: filled,
        totalSlots: total,
        shortageSlots: Math.max(0, total - filled),
        location: ev.location || undefined,
      });
    }
    return { event: toPublicEvent(ev, viewerAuth) };
  });
}

export async function addComment(
  eventId: string,
  input: {
    author: string;
    body: string;
    creatorToken?: string;
    organizerPasscode?: string;
  },
): Promise<{ event: PollEvent; comment: PollComment } | { error: string; status: number; code?: string }> {
  const cleanAuthor = input.author.trim().slice(0, 32);
  const cleanBody = input.body.trim().slice(0, 400);
  if (!cleanAuthor) return { error: '名前を入力してください', status: 400 };
  if (!cleanBody) return { error: 'コメントを入力してください', status: 400 };

  const viewerAuth: ViewerAuth = {
    creatorToken: input.creatorToken,
    passcode: input.organizerPasscode,
  };

  if (getDatabaseUrl()) {
    const ev = await fetchStoredEventPg(eventId);
    if (!ev) return { error: 'イベントが見つかりません', status: 404 };
    const comment: PollComment = {
      id: `c-${crypto.randomBytes(5).toString('hex')}`,
      author: cleanAuthor,
      body: cleanBody,
      isOrganizer: isOrganizerAuth(ev, viewerAuth),
      createdAt: new Date().toISOString(),
    };
    const sql = getSql();
    await sql`
      INSERT INTO norn_comments (id, event_id, author, body, is_organizer, created_at)
      VALUES (
        ${comment.id}, ${eventId}, ${comment.author}, ${comment.body},
        ${Boolean(comment.isOrganizer)}, ${comment.createdAt}::timestamptz
      )
    `;
    const refreshed = await fetchStoredEventPg(eventId);
    if (!refreshed) return { error: 'イベントが見つかりません', status: 404 };
    return { event: toPublicEvent(refreshed, viewerAuth), comment };
  }

  return withLocalLock(async () => {
    const store = readLocalStore();
    const ev = store.events[eventId];
    if (!ev) return { error: 'イベントが見つかりません', status: 404 };
    const comment: PollComment = {
      id: `c-${crypto.randomBytes(5).toString('hex')}`,
      author: cleanAuthor,
      body: cleanBody,
      isOrganizer: isOrganizerAuth(ev, viewerAuth),
      createdAt: new Date().toISOString(),
    };
    ev.comments = [...ev.comments, comment].slice(-200);
    writeLocalStore(store);
    return { event: toPublicEvent(ev, viewerAuth), comment };
  });
}

export async function deleteComment(
  eventId: string,
  commentId: string,
  auth?: { creatorToken?: string; organizerPasscode?: string },
): Promise<{ event: PollEvent } | { error: string; status: number; code?: string }> {
  const viewerAuth: ViewerAuth = {
    creatorToken: auth?.creatorToken,
    passcode: auth?.organizerPasscode,
  };

  if (getDatabaseUrl()) {
    const ev = await fetchStoredEventPg(eventId);
    if (!ev) return { error: 'イベントが見つかりません', status: 404 };
    if ((ev.creatorTokenHash || ev.passcodeHash) && !isOrganizerAuth(ev, viewerAuth)) {
      return { error: 'コメントの削除は幹事のみ可能です', status: 403, code: 'ORGANIZER_ONLY' };
    }
    const sql = getSql();
    await sql`DELETE FROM norn_comments WHERE id = ${commentId} AND event_id = ${eventId}`;
    const refreshed = await fetchStoredEventPg(eventId);
    if (!refreshed) return { error: 'イベントが見つかりません', status: 404 };
    return { event: toPublicEvent(refreshed, viewerAuth) };
  }

  return withLocalLock(async () => {
    const store = readLocalStore();
    const ev = store.events[eventId];
    if (!ev) return { error: 'イベントが見つかりません', status: 404 };
    if ((ev.creatorTokenHash || ev.passcodeHash) && !isOrganizerAuth(ev, viewerAuth)) {
      return { error: 'コメントの削除は幹事のみ可能です', status: 403, code: 'ORGANIZER_ONLY' };
    }
    ev.comments = ev.comments.filter((c) => c.id !== commentId);
    writeLocalStore(store);
    return { event: toPublicEvent(ev, viewerAuth) };
  });
}

export async function deleteEvent(
  eventId: string,
  auth?: { passcode?: string; creatorToken?: string },
): Promise<{ ok: true } | { error: string; status: number }> {
  const viewerAuth: ViewerAuth = {
    creatorToken: auth?.creatorToken,
    passcode: auth?.passcode,
  };

  if (getDatabaseUrl()) {
    const ev = await fetchStoredEventPg(eventId);
    if (!ev) return { error: 'イベントが見つかりません', status: 404 };
    if ((ev.creatorTokenHash || ev.passcodeHash) && !isOrganizerAuth(ev, viewerAuth)) {
      return { error: '作成者のみ削除できます', status: 403 };
    }
    const sql = getSql();
    await sql`DELETE FROM norn_events WHERE id = ${eventId}`;
    return { ok: true };
  }

  return withLocalLock(async () => {
    const store = readLocalStore();
    const ev = store.events[eventId];
    if (!ev) return { error: 'イベントが見つかりません', status: 404 };
    if ((ev.creatorTokenHash || ev.passcodeHash) && !isOrganizerAuth(ev, viewerAuth)) {
      return { error: '作成者のみ削除できます', status: 403 };
    }
    delete store.events[eventId];
    writeLocalStore(store);
    return { ok: true };
  });
}

// ============================================================================
// Redirect-safe SSRF-hardened iCal URL proxy
// ============================================================================

function isPrivateIp(ip: string): boolean {
  const lower = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (lower.startsWith('::ffff:')) {
    return isPrivateIp(lower.slice(7));
  }
  const version = net.isIP(lower);
  if (version === 4) {
    const [a, b] = lower.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (version === 6) {
    if (
      lower === '::' ||
      lower === '::1' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe8') ||
      lower.startsWith('fe9') ||
      lower.startsWith('fea') ||
      lower.startsWith('feb')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

async function assertSafeUpstreamUrl(rawUrl: string): Promise<URL | { error: string; status: number }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { error: '有効なURL（https:// または webcal://）を入力してください', status: 400 };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { error: 'https:// または webcal:// のカレンダーURLを指定してください', status: 400 };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return { error: 'ローカルアドレスにはアクセスできません', status: 400 };
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      return { error: 'プライベートIPにはアクセスできません', status: 400 };
    }
    return parsed;
  }
  try {
    const resolved = await dns.lookup(host, { all: true });
    if (resolved.length === 0 || resolved.some((r) => isPrivateIp(r.address))) {
      return { error: 'プライベートネットワークへのアクセスは許可されていません', status: 400 };
    }
  } catch {
    return { error: 'カレンダーのホスト名を解決できませんでした', status: 400 };
  }
  return parsed;
}

export async function fetchIcsUrlSafe(
  rawUrl: string,
): Promise<{ ics: string } | { error: string; status: number }> {
  let currentUrl = rawUrl.trim().replace(/^webcal:\/\//i, 'https://');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    for (let hop = 0; hop <= 3; hop++) {
      const safe = await assertSafeUpstreamUrl(currentUrl);
      if ('error' in safe) return safe;

      const upstream = await fetch(safe.toString(), {
        signal: controller.signal,
        redirect: 'manual',
        headers: {
          Accept: 'text/calendar, text/plain;q=0.9, */*;q=0.1',
          'User-Agent': 'norn-calendar-sync/1.1',
        },
      });

      if (upstream.status >= 300 && upstream.status < 400) {
        const loc = upstream.headers.get('location');
        if (!loc || hop === 3) {
          return { error: 'カレンダーURLのリダイレクトが多すぎます', status: 502 };
        }
        currentUrl = new URL(loc, safe).toString().replace(/^webcal:\/\//i, 'https://');
        continue;
      }

      if (!upstream.ok) {
        return {
          error: `カレンダーの取得に失敗しました（HTTP ${upstream.status}）。非公開iCal URLが正しいか確認してください。`,
          status: 502,
        };
      }

      const contentLength = Number(upstream.headers.get('content-length') ?? '0');
      if (contentLength > 5 * 1024 * 1024) {
        return { error: 'カレンダーデータが大きすぎます（5MB上限）', status: 413 };
      }
      const text = await upstream.text();
      if (text.length > 5 * 1024 * 1024) {
        return { error: 'カレンダーデータが大きすぎます（5MB上限）', status: 413 };
      }
      if (!text.includes('BEGIN:VCALENDAR')) {
        return {
          error:
            'iCal（.ics）形式のデータではありませんでした。Googleカレンダーの「iCal形式の非公開アドレス」を貼り付けてください。',
          status: 400,
        };
      }
      return { ics: text };
    }
    return { error: 'カレンダーの取得に失敗しました', status: 502 };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '取得タイムアウト';
    return { error: `カレンダー取得に失敗しました: ${msg}`, status: 502 };
  } finally {
    clearTimeout(timer);
  }
}

import { get as blobGet, put as blobPut } from '@vercel/blob';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_PERIODS,
  DEFAULT_TIME_CONFIG,
  type Availability,
  type PollEvent,
  type PollResponse,
  type PollSummary,
  type ScheduleGranularity,
  type TimeConfig,
} from '../src/types.js';

interface StoredPollEvent extends Omit<PollEvent, 'hasPasscode'> {
  passcodeHash: string | null;
  creatorTokenHash?: string | null;
}

interface StoreFile {
  version: number;
  events: Record<string, StoredPollEvent>;
}

const STORE_VERSION = 4;
const BLOB_PATH = 'norn/store.json';
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

function useVercelBlob(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

const DEADLINE_RE = /^\d{4}-\d{2}-\d{2}(T([01]\d|2[0-3]):[0-5]\d)?$/;

function hashSecret(namespace: string, secret: string): string {
  return crypto.createHash('sha256').update(`norn-${namespace}:${secret.trim()}`).digest('hex');
}

function hashPasscode(code: string): string {
  return hashSecret('v1', code);
}

function hashCreatorToken(token: string): string {
  return hashSecret('creator-v1', token);
}

function createEmptyStore(): StoreFile {
  return {
    version: STORE_VERSION,
    events: {},
  };
}

function normalizeEvent(raw: StoredPollEvent & { decidedDate?: string | null }): StoredPollEvent {
  return {
    ...raw,
    granularity: raw.granularity ?? 'date',
    timeConfig: raw.timeConfig ?? DEFAULT_TIME_CONFIG,
    allowMaybe: raw.allowMaybe ?? true,
    deadline: raw.deadline ?? null,
    decidedSlot: raw.decidedSlot ?? raw.decidedDate ?? null,
  };
}

async function readStore(): Promise<StoreFile> {
  if (useVercelBlob()) {
    try {
      const result = await blobGet(BLOB_PATH, { access: 'private', useCache: false });
      if (result && result.statusCode === 200) {
        const text = await new Response(result.stream).text();
        const parsed = JSON.parse(text) as StoreFile;
        if (parsed && parsed.events) {
          for (const [id, ev] of Object.entries(parsed.events)) {
            parsed.events[id] = normalizeEvent(ev);
          }
          return parsed;
        }
      }
    } catch {
      // Fall through to seed on missing/uninitialized blob
    }
    const empty = createEmptyStore();
    await writeStore(empty);
    return empty;
  }

  // Local filesystem store for development
  if (!fs.existsSync(STORE_PATH)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const empty = createEmptyStore();
    fs.writeFileSync(STORE_PATH, JSON.stringify(empty, null, 2), 'utf8');
    return empty;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as StoreFile;
    if (!raw || !raw.events) {
      const empty = createEmptyStore();
      await writeStore(empty);
      return empty;
    }
    for (const [id, ev] of Object.entries(raw.events)) {
      raw.events[id] = normalizeEvent(ev);
    }
    if (raw.version !== STORE_VERSION) {
      raw.version = STORE_VERSION;
      await writeStore(raw);
    }
    return raw;
  } catch {
    const empty = createEmptyStore();
    fs.writeFileSync(STORE_PATH, JSON.stringify(empty, null, 2), 'utf8');
    return empty;
  }
}

async function writeStore(store: StoreFile): Promise<void> {
  const payload = JSON.stringify(store, null, 2);
  if (useVercelBlob()) {
    await blobPut(BLOB_PATH, payload, {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'application/json',
    });
    return;
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(STORE_PATH, payload, 'utf8');
}

function toPublicEvent(ev: StoredPollEvent): PollEvent {
  const { passcodeHash, creatorTokenHash: _cth, ...rest } = ev;
  return {
    ...rest,
    hasPasscode: Boolean(passcodeHash),
  };
}

function toSummary(e: StoredPollEvent): PollSummary {
  const sorted = [...e.candidateDates].sort();
  return {
    id: e.id,
    title: e.title,
    granularity: e.granularity,
    defaultMonth: e.defaultMonth,
    candidateCount: sorted.length,
    dateRangeStart: sorted[0] ?? null,
    dateRangeEnd: sorted[sorted.length - 1] ?? null,
    responseCount: e.responses.length,
    closed: e.closed,
    decidedSlot: e.decidedSlot,
    createdAt: e.createdAt,
  };
}

/**
 * Privacy-scoped listing: ONLY returns summaries for event IDs explicitly known
 * to the caller (created by them or opened via an invite URL). Never dumps all events.
 */
export async function listEventsByIds(ids: string[]): Promise<PollSummary[]> {
  const cleanIds = Array.from(
    new Set(ids.map((s) => s.trim()).filter((s) => /^[a-zA-Z0-9_-]{4,32}$/.test(s))),
  ).slice(0, 50);
  if (cleanIds.length === 0) return [];

  const store = await readStore();
  const result: PollSummary[] = [];
  for (const id of cleanIds) {
    const ev = store.events[id];
    if (ev) result.push(toSummary(ev));
  }
  return result.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getEvent(id: string): Promise<PollEvent | null> {
  const store = await readStore();
  const ev = store.events[id];
  return ev ? toPublicEvent(ev) : null;
}

export async function createEvent(input: {
  title: string;
  description?: string;
  granularity?: ScheduleGranularity;
  timeConfig?: Partial<TimeConfig>;
  candidateDates: string[];
  defaultMonth: string;
  allowMaybe?: boolean;
  deadline?: string | null;
  passcode?: string;
}): Promise<{ event: PollEvent; creatorToken: string }> {
  const store = await readStore();
  const id = crypto.randomBytes(9).toString('base64url');
  const creatorToken = crypto.randomBytes(16).toString('base64url');
  const granularity: ScheduleGranularity =
    input.granularity === 'time' || input.granularity === 'period' ? input.granularity : 'date';

  const sortedDates = Array.from(
    new Set(input.candidateDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))),
  ).sort();

  const defaultMonth = /^\d{4}-\d{2}$/.test(input.defaultMonth)
    ? input.defaultMonth
    : sortedDates[0]?.slice(0, 7) ?? new Date().toISOString().slice(0, 7);

  const stepRaw = input.timeConfig?.stepMinutes;
  const stepMinutes: 30 | 60 | 120 = stepRaw === 30 || stepRaw === 120 ? stepRaw : 60;
  const startMinute = Math.max(
    0,
    Math.min(22 * 60, Number(input.timeConfig?.startMinute ?? DEFAULT_TIME_CONFIG.startMinute)),
  );
  const endMinute = Math.max(
    startMinute + stepMinutes,
    Math.min(24 * 60, Number(input.timeConfig?.endMinute ?? DEFAULT_TIME_CONFIG.endMinute)),
  );
  const periods =
    Array.isArray(input.timeConfig?.periods) && input.timeConfig.periods.length > 0
      ? input.timeConfig.periods
          .slice(0, 8)
          .map((p, idx) => ({
            id: String(p.id || `p${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '') || `p${idx + 1}`,
            label: String(p.label || `枠${idx + 1}`).trim().slice(0, 20),
            start: p.start && /^\d{2}:\d{2}$/.test(p.start) ? p.start : undefined,
            end: p.end && /^\d{2}:\d{2}$/.test(p.end) ? p.end : undefined,
          }))
      : DEFAULT_PERIODS;

  const ev: StoredPollEvent = {
    id,
    title: input.title.trim().slice(0, 80) || '無題の日程調整',
    description: (input.description ?? '').trim().slice(0, 400),
    granularity,
    timeConfig: {
      startMinute,
      endMinute,
      stepMinutes,
      periods,
    },
    candidateDates: sortedDates,
    defaultMonth,
    allowMaybe: input.allowMaybe !== false,
    deadline:
      input.deadline && DEADLINE_RE.test(input.deadline) ? input.deadline : null,
    closed: false,
    decidedSlot: null,
    passcodeHash: input.passcode && input.passcode.trim() ? hashPasscode(input.passcode) : null,
    creatorTokenHash: hashCreatorToken(creatorToken),
    createdAt: new Date().toISOString(),
    responses: [],
  };

  store.events[id] = ev;
  await writeStore(store);
  return { event: toPublicEvent(ev), creatorToken };
}

function isValidMarkKey(ev: StoredPollEvent, key: string): boolean {
  const allowedDates = ev.candidateDates.length > 0 ? new Set(ev.candidateDates) : null;
  if (ev.granularity === 'date') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
    return !allowedDates || allowedDates.has(key);
  }
  if (ev.granularity === 'period') {
    const match = key.match(/^(\d{4}-\d{2}-\d{2})@([a-zA-Z0-9_-]+)$/);
    if (!match) return false;
    if (allowedDates && !allowedDates.has(match[1])) return false;
    return ev.timeConfig.periods.some((p) => p.id === match[2]);
  }
  const match = key.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/);
  if (!match) return false;
  return !allowedDates || allowedDates.has(match[1]);
}

export async function upsertResponse(
  eventId: string,
  input: {
    responseId?: string;
    name: string;
    comment?: string;
    marks: Record<string, Availability>;
  },
): Promise<{ event: PollEvent; response: PollResponse } | { error: string; status: number }> {
  const store = await readStore();
  const ev = store.events[eventId];
  if (!ev) return { error: 'イベントが見つかりません', status: 404 };
  if (ev.closed) return { error: 'この日程調整は締め切られています', status: 409 };

  const cleanName = input.name.trim().slice(0, 32);
  if (!cleanName) return { error: '名前を入力してください', status: 400 };

  const cleanMarks: Record<string, Availability> = {};
  for (const [k, v] of Object.entries(input.marks ?? {})) {
    if (v !== 'ok' && v !== 'maybe') continue;
    if (v === 'maybe' && !ev.allowMaybe) continue;
    if (!isValidMarkKey(ev, k)) continue;
    cleanMarks[k] = v;
  }

  const now = new Date().toISOString();
  let target: PollResponse | undefined;
  if (input.responseId) {
    target = ev.responses.find((r) => r.id === input.responseId);
  }
  if (!target) {
    target = ev.responses.find((r) => r.name.toLowerCase() === cleanName.toLowerCase());
  }

  if (target) {
    target.name = cleanName;
    target.comment = (input.comment ?? '').trim().slice(0, 200);
    target.marks = cleanMarks;
    target.updatedAt = now;
  } else {
    target = {
      id: `r-${crypto.randomBytes(4).toString('hex')}`,
      name: cleanName,
      comment: (input.comment ?? '').trim().slice(0, 200),
      marks: cleanMarks,
      updatedAt: now,
    };
    ev.responses.push(target);
  }

  await writeStore(store);
  return { event: toPublicEvent(ev), response: target };
}

export async function deleteResponse(
  eventId: string,
  responseId: string,
): Promise<{ event: PollEvent } | { error: string; status: number }> {
  const store = await readStore();
  const ev = store.events[eventId];
  if (!ev) return { error: 'イベントが見つかりません', status: 404 };
  if (ev.closed) return { error: 'この日程調整は締め切られています', status: 409 };

  const before = ev.responses.length;
  ev.responses = ev.responses.filter((r) => r.id !== responseId);
  if (ev.responses.length === before) {
    return { error: '回答が見つかりません', status: 404 };
  }
  await writeStore(store);
  return { event: toPublicEvent(ev) };
}

export async function updateEvent(
  eventId: string,
  input: {
    title?: string;
    description?: string;
    granularity?: ScheduleGranularity;
    timeConfig?: Partial<TimeConfig>;
    candidateDates?: string[];
    defaultMonth?: string;
    allowMaybe?: boolean;
    deadline?: string | null;
    closed?: boolean;
    decidedSlot?: string | null;
    passcode?: string;
    creatorToken?: string;
  },
): Promise<{ event: PollEvent } | { error: string; status: number }> {
  const store = await readStore();
  const ev = store.events[eventId];
  if (!ev) return { error: 'イベントが見つかりません', status: 404 };

  if (ev.passcodeHash) {
    const tokenOk = Boolean(
      ev.creatorTokenHash &&
        input.creatorToken &&
        hashCreatorToken(input.creatorToken) === ev.creatorTokenHash,
    );
    const passcodeOk = Boolean(
      input.passcode && hashPasscode(input.passcode) === ev.passcodeHash,
    );
    if (!tokenOk && !passcodeOk) {
      return { error: 'パスコードが一致しません', status: 403 };
    }
  }

  if (typeof input.title === 'string' && input.title.trim()) {
    ev.title = input.title.trim().slice(0, 80);
  }
  if (typeof input.description === 'string') {
    ev.description = input.description.trim().slice(0, 400);
  }
  // Only allow changing granularity when there are no responses yet, preserving existing answers
  if (
    ev.responses.length === 0 &&
    (input.granularity === 'date' ||
      input.granularity === 'period' ||
      input.granularity === 'time')
  ) {
    ev.granularity = input.granularity;
  }
  if (input.timeConfig && typeof input.timeConfig === 'object') {
    const stepRaw = input.timeConfig.stepMinutes;
    const stepMinutes: 30 | 60 | 120 =
      stepRaw === 30 || stepRaw === 60 || stepRaw === 120
        ? stepRaw
        : ev.timeConfig.stepMinutes;
    const startMinute =
      input.timeConfig.startMinute !== undefined
        ? Math.max(0, Math.min(22 * 60, Number(input.timeConfig.startMinute)))
        : ev.timeConfig.startMinute;
    const endMinute =
      input.timeConfig.endMinute !== undefined
        ? Math.max(
            startMinute + stepMinutes,
            Math.min(24 * 60, Number(input.timeConfig.endMinute)),
          )
        : Math.max(startMinute + stepMinutes, ev.timeConfig.endMinute);
    const periods =
      Array.isArray(input.timeConfig.periods) && input.timeConfig.periods.length > 0
        ? input.timeConfig.periods
            .slice(0, 8)
            .map((p, idx) => ({
              id:
                String(p.id || `p${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '') ||
                `p${idx + 1}`,
              label: String(p.label || `枠${idx + 1}`).trim().slice(0, 20),
              start: p.start && /^\d{2}:\d{2}$/.test(p.start) ? p.start : undefined,
              end: p.end && /^\d{2}:\d{2}$/.test(p.end) ? p.end : undefined,
            }))
        : ev.timeConfig.periods;
    ev.timeConfig = { startMinute, endMinute, stepMinutes, periods };
  }
  if (Array.isArray(input.candidateDates)) {
    const sortedDates = Array.from(
      new Set(input.candidateDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))),
    ).sort();
    ev.candidateDates = sortedDates;
    if (sortedDates.length > 0 && (!input.defaultMonth || !/^\d{4}-\d{2}$/.test(input.defaultMonth))) {
      ev.defaultMonth = sortedDates[0].slice(0, 7);
    }
  }
  if (typeof input.defaultMonth === 'string' && /^\d{4}-\d{2}$/.test(input.defaultMonth)) {
    ev.defaultMonth = input.defaultMonth;
  }
  if (typeof input.allowMaybe === 'boolean') {
    ev.allowMaybe = input.allowMaybe;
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
        ? input.decidedSlot.slice(0, 40)
        : null;
  }
  await writeStore(store);
  return { event: toPublicEvent(ev) };
}

export async function deleteEvent(
  eventId: string,
  auth?: { passcode?: string; creatorToken?: string },
): Promise<{ ok: true } | { error: string; status: number }> {
  const store = await readStore();
  const ev = store.events[eventId];
  if (!ev) return { error: 'イベントが見つかりません', status: 404 };

  const tokenOk = Boolean(
    ev.creatorTokenHash &&
      auth?.creatorToken &&
      hashCreatorToken(auth.creatorToken) === ev.creatorTokenHash,
  );
  const passcodeOk = Boolean(
    ev.passcodeHash && auth?.passcode && hashPasscode(auth.passcode) === ev.passcodeHash,
  );

  if (ev.creatorTokenHash || ev.passcodeHash) {
    if (!tokenOk && !passcodeOk) {
      return { error: '作成者のみ削除できます', status: 403 };
    }
  }
  delete store.events[eventId];
  await writeStore(store);
  return { ok: true };
}

function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    h === 'localhost' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.startsWith('127.') ||
    h.startsWith('10.') ||
    h.startsWith('192.168.') ||
    h.startsWith('169.254.') ||
    h === '0.0.0.0'
  ) {
    return true;
  }
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  return false;
}

export async function fetchIcsUrlSafe(
  rawUrl: string,
): Promise<{ ics: string } | { error: string; status: number }> {
  const normalizedUrl = rawUrl.trim().replace(/^webcal:\/\//i, 'https://');
  let parsed: URL;
  try {
    parsed = new URL(normalizedUrl);
  } catch {
    return { error: '有効なURL（https:// または webcal://）を入力してください', status: 400 };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { error: 'https:// または webcal:// のカレンダーURLを指定してください', status: 400 };
  }
  if (isBlockedHost(parsed.hostname)) {
    return { error: 'ローカルアドレスにはアクセスできません', status: 400 };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const upstream = await fetch(parsed.toString(), {
      signal: controller.signal,
      headers: {
        Accept: 'text/calendar, text/plain;q=0.9, */*;q=0.1',
        'User-Agent': 'norn-calendar-sync/1.0',
      },
    });
    if (!upstream.ok) {
      return {
        error: `カレンダーの取得に失敗しました（HTTP ${upstream.status}）。非公開iCal URLが正しいか確認してください。`,
        status: 502,
      };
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
  } catch (err) {
    const msg = err instanceof Error ? err.message : '取得タイムアウト';
    return { error: `カレンダー取得に失敗しました: ${msg}`, status: 502 };
  } finally {
    clearTimeout(timer);
  }
}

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
}

interface StoreFile {
  version: number;
  events: Record<string, StoredPollEvent>;
}

const STORE_VERSION = 3;
const BLOB_PATH = 'norn/store.json';
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

function useVercelBlob(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function hashPasscode(code: string): string {
  return crypto.createHash('sha256').update(`norn-v1:${code.trim()}`).digest('hex');
}

function createSeedStore(): StoreFile {
  const march2027: string[] = [];
  for (let d = 1; d <= 31; d++) {
    march2027.push(`2027-03-${d < 10 ? `0${d}` : d}`);
  }

  return {
    version: STORE_VERSION,
    events: {
      'spring-walk': {
        id: 'spring-walk',
        title: '春の撮影会・日程調整',
        description:
          '桜の時期に合わせて日帰りで撮りに行く予定です。行ける日をなぞって回答してください。',
        granularity: 'date',
        timeConfig: DEFAULT_TIME_CONFIG,
        candidateDates: march2027,
        defaultMonth: '2027-03',
        allowMaybe: true,
        deadline: null,
        closed: false,
        decidedSlot: null,
        passcodeHash: null,
        createdAt: '2027-02-20T09:00:00.000Z',
        responses: [
          {
            id: 'r-aoi',
            name: 'あおい',
            comment: '早朝スタートでも大丈夫です',
            marks: {
              '2027-03-09': 'ok',
              '2027-03-10': 'ok',
              '2027-03-13': 'ok',
              '2027-03-14': 'ok',
              '2027-03-17': 'ok',
              '2027-03-20': 'ok',
              '2027-03-21': 'maybe',
              '2027-03-27': 'ok',
            },
            updatedAt: '2027-02-21T11:20:00.000Z',
          },
          {
            id: 'r-haruto',
            name: 'はると',
            comment: '20日は午後から合流なら行けます',
            marks: {
              '2027-03-06': 'ok',
              '2027-03-07': 'ok',
              '2027-03-13': 'ok',
              '2027-03-14': 'ok',
              '2027-03-18': 'maybe',
              '2027-03-19': 'ok',
              '2027-03-20': 'maybe',
              '2027-03-21': 'ok',
              '2027-03-27': 'ok',
              '2027-03-28': 'ok',
            },
            updatedAt: '2027-02-21T14:05:00.000Z',
          },
          {
            id: 'r-mio',
            name: 'みお',
            comment: '雨天順延なら21日も空けておきます',
            marks: {
              '2027-03-10': 'maybe',
              '2027-03-11': 'ok',
              '2027-03-12': 'ok',
              '2027-03-13': 'maybe',
              '2027-03-14': 'ok',
              '2027-03-20': 'ok',
              '2027-03-21': 'ok',
              '2027-03-27': 'maybe',
            },
            updatedAt: '2027-02-22T08:40:00.000Z',
          },
          {
            id: 'r-ren',
            name: 'れん',
            comment: '三脚とNDフィルター持っていきます',
            marks: {
              '2027-03-09': 'ok',
              '2027-03-10': 'ok',
              '2027-03-13': 'ok',
              '2027-03-14': 'ok',
              '2027-03-17': 'maybe',
              '2027-03-20': 'ok',
              '2027-03-26': 'ok',
              '2027-03-27': 'ok',
            },
            updatedAt: '2027-02-22T19:15:00.000Z',
          },
          {
            id: 'r-saki',
            name: 'さき',
            comment: '14日か20日が動きやすいです',
            marks: {
              '2027-03-13': 'ok',
              '2027-03-14': 'ok',
              '2027-03-19': 'maybe',
              '2027-03-20': 'ok',
              '2027-03-21': 'ok',
              '2027-03-27': 'ok',
              '2027-03-28': 'maybe',
            },
            updatedAt: '2027-02-23T10:30:00.000Z',
          },
        ],
      },
      'exhibition-mtg': {
        id: 'exhibition-mtg',
        title: '展示打ち合わせ・時間調整',
        description:
          'レイアウトとプリント発注の確認で1〜2時間ほど集まります。空いている時間帯をなぞってください。',
        granularity: 'time',
        timeConfig: {
          startMinute: 10 * 60,
          endMinute: 21 * 60,
          stepMinutes: 60,
          periods: DEFAULT_PERIODS,
        },
        candidateDates: [
          '2027-03-13',
          '2027-03-14',
          '2027-03-15',
          '2027-03-16',
          '2027-03-17',
          '2027-03-18',
          '2027-03-19',
          '2027-03-20',
          '2027-03-21',
        ],
        defaultMonth: '2027-03',
        allowMaybe: true,
        deadline: null,
        closed: false,
        decidedSlot: null,
        passcodeHash: null,
        createdAt: '2027-02-24T10:00:00.000Z',
        responses: [
          {
            id: 'r-mtg-1',
            name: 'あおい',
            comment: '14日の午後なら長めに取れます',
            marks: {
              '2027-03-13T13:00': 'ok',
              '2027-03-13T14:00': 'ok',
              '2027-03-13T15:00': 'ok',
              '2027-03-14T13:00': 'ok',
              '2027-03-14T14:00': 'ok',
              '2027-03-14T15:00': 'ok',
              '2027-03-14T16:00': 'ok',
              '2027-03-15T18:00': 'ok',
              '2027-03-15T19:00': 'ok',
              '2027-03-16T18:00': 'maybe',
              '2027-03-16T19:00': 'ok',
              '2027-03-20T14:00': 'ok',
              '2027-03-20T15:00': 'ok',
            },
            updatedAt: '2027-02-24T12:00:00.000Z',
          },
          {
            id: 'r-mtg-2',
            name: 'はると',
            comment: '平日は18時以降ならオンライン可',
            marks: {
              '2027-03-13T14:00': 'maybe',
              '2027-03-13T15:00': 'ok',
              '2027-03-14T13:00': 'ok',
              '2027-03-14T14:00': 'ok',
              '2027-03-14T15:00': 'ok',
              '2027-03-15T18:00': 'ok',
              '2027-03-15T19:00': 'ok',
              '2027-03-15T20:00': 'ok',
              '2027-03-17T18:00': 'ok',
              '2027-03-17T19:00': 'ok',
              '2027-03-20T14:00': 'ok',
              '2027-03-20T15:00': 'maybe',
            },
            updatedAt: '2027-02-24T14:15:00.000Z',
          },
          {
            id: 'r-mtg-3',
            name: 'みお',
            comment: '14日13時〜16時がベストです',
            marks: {
              '2027-03-13T10:00': 'ok',
              '2027-03-13T11:00': 'ok',
              '2027-03-14T12:00': 'maybe',
              '2027-03-14T13:00': 'ok',
              '2027-03-14T14:00': 'ok',
              '2027-03-14T15:00': 'ok',
              '2027-03-14T16:00': 'ok',
              '2027-03-16T18:00': 'ok',
              '2027-03-16T19:00': 'ok',
              '2027-03-21T13:00': 'ok',
              '2027-03-21T14:00': 'ok',
            },
            updatedAt: '2027-02-24T16:30:00.000Z',
          },
          {
            id: 'r-mtg-4',
            name: 'れん',
            comment: 'パネル見本持っていきます',
            marks: {
              '2027-03-13T13:00': 'ok',
              '2027-03-13T14:00': 'ok',
              '2027-03-13T15:00': 'maybe',
              '2027-03-14T13:00': 'ok',
              '2027-03-14T14:00': 'ok',
              '2027-03-14T15:00': 'ok',
              '2027-03-15T18:00': 'maybe',
              '2027-03-15T19:00': 'ok',
              '2027-03-20T14:00': 'ok',
              '2027-03-20T15:00': 'ok',
            },
            updatedAt: '2027-02-25T09:10:00.000Z',
          },
        ],
      },
      'sunset-shoot': {
        id: 'sunset-shoot',
        title: '鴨川〜東山 撮影ロケ（時間帯調整）',
        description: '早朝・日中・夕景のどの時間帯が集まりやすいか確認します。',
        granularity: 'period',
        timeConfig: {
          startMinute: 6 * 60,
          endMinute: 20 * 60,
          stepMinutes: 60,
          periods: [
            { id: 'early', label: '早朝', start: '06:00', end: '09:00' },
            { id: 'day', label: '日中', start: '10:00', end: '15:00' },
            { id: 'golden', label: '夕景〜夜', start: '16:00', end: '20:00' },
          ],
        },
        candidateDates: ['2027-03-20', '2027-03-21', '2027-03-27', '2027-03-28'],
        defaultMonth: '2027-03',
        allowMaybe: true,
        deadline: null,
        closed: false,
        decidedSlot: null,
        passcodeHash: null,
        createdAt: '2027-02-25T10:00:00.000Z',
        responses: [
          {
            id: 'r-ss-1',
            name: 'あおい',
            comment: '夕景狙いたいです',
            marks: {
              '2027-03-20@day': 'ok',
              '2027-03-20@golden': 'ok',
              '2027-03-21@golden': 'ok',
              '2027-03-27@early': 'maybe',
              '2027-03-27@golden': 'ok',
            },
            updatedAt: '2027-02-25T11:00:00.000Z',
          },
          {
            id: 'r-ss-2',
            name: 'はると',
            comment: '20日の夕方なら三脚持参します',
            marks: {
              '2027-03-20@golden': 'ok',
              '2027-03-21@day': 'ok',
              '2027-03-21@golden': 'maybe',
              '2027-03-27@day': 'ok',
              '2027-03-27@golden': 'ok',
            },
            updatedAt: '2027-02-25T12:30:00.000Z',
          },
          {
            id: 'r-ss-3',
            name: 'さき',
            comment: '早朝は少し厳しいかも',
            marks: {
              '2027-03-20@day': 'maybe',
              '2027-03-20@golden': 'ok',
              '2027-03-28@day': 'ok',
              '2027-03-28@golden': 'ok',
            },
            updatedAt: '2027-02-25T15:00:00.000Z',
          },
        ],
      },
    },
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
    const seed = createSeedStore();
    await writeStore(seed);
    return seed;
  }

  // Local filesystem store for development
  if (!fs.existsSync(STORE_PATH)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const seed = createSeedStore();
    fs.writeFileSync(STORE_PATH, JSON.stringify(seed, null, 2), 'utf8');
    return seed;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as StoreFile;
    if (!raw || raw.version !== STORE_VERSION) {
      const seed = createSeedStore();
      const merged: Record<string, StoredPollEvent> = { ...seed.events };
      if (raw?.events) {
        for (const [id, ev] of Object.entries(raw.events)) {
          if (!merged[id]) merged[id] = normalizeEvent(ev);
        }
      }
      const next: StoreFile = { version: STORE_VERSION, events: merged };
      await writeStore(next);
      return next;
    }
    for (const [id, ev] of Object.entries(raw.events)) {
      raw.events[id] = normalizeEvent(ev);
    }
    return raw;
  } catch {
    const seed = createSeedStore();
    fs.writeFileSync(STORE_PATH, JSON.stringify(seed, null, 2), 'utf8');
    return seed;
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
  const { passcodeHash, ...rest } = ev;
  return {
    ...rest,
    hasPasscode: Boolean(passcodeHash),
  };
}

export async function listEvents(): Promise<PollSummary[]> {
  const store = await readStore();
  return Object.values(store.events)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((e) => ({
      id: e.id,
      title: e.title,
      granularity: e.granularity,
      defaultMonth: e.defaultMonth,
      candidateCount: e.candidateDates.length,
      responseCount: e.responses.length,
      closed: e.closed,
      decidedSlot: e.decidedSlot,
      createdAt: e.createdAt,
    }));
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
}): Promise<PollEvent> {
  const store = await readStore();
  const id = crypto.randomBytes(4).toString('hex');
  const granularity: ScheduleGranularity =
    input.granularity === 'time' || input.granularity === 'period' ? input.granularity : 'date';

  const sortedDates = Array.from(
    new Set(input.candidateDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))),
  ).sort();

  const defaultMonth = /^\d{4}-\d{2}$/.test(input.defaultMonth)
    ? input.defaultMonth
    : sortedDates[0]?.slice(0, 7) ?? '2027-03';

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
      input.deadline && /^\d{4}-\d{2}-\d{2}$/.test(input.deadline) ? input.deadline : null,
    closed: false,
    decidedSlot: null,
    passcodeHash: input.passcode && input.passcode.trim() ? hashPasscode(input.passcode) : null,
    createdAt: new Date().toISOString(),
    responses: [],
  };

  store.events[id] = ev;
  await writeStore(store);
  return toPublicEvent(ev);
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
    deadline?: string | null;
    closed?: boolean;
    decidedSlot?: string | null;
    passcode?: string;
  },
): Promise<{ event: PollEvent } | { error: string; status: number }> {
  const store = await readStore();
  const ev = store.events[eventId];
  if (!ev) return { error: 'イベントが見つかりません', status: 404 };

  if (ev.passcodeHash) {
    if (!input.passcode || hashPasscode(input.passcode) !== ev.passcodeHash) {
      return { error: 'パスコードが一致しません', status: 403 };
    }
  }

  if (typeof input.title === 'string' && input.title.trim()) {
    ev.title = input.title.trim().slice(0, 80);
  }
  if (typeof input.description === 'string') {
    ev.description = input.description.trim().slice(0, 400);
  }
  if (input.deadline !== undefined) {
    ev.deadline =
      input.deadline && /^\d{4}-\d{2}-\d{2}$/.test(input.deadline) ? input.deadline : null;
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
  passcode?: string,
): Promise<{ ok: true } | { error: string; status: number }> {
  const store = await readStore();
  const ev = store.events[eventId];
  if (!ev) return { error: 'イベントが見つかりません', status: 404 };
  if (ev.passcodeHash) {
    if (!passcode || hashPasscode(passcode) !== ev.passcodeHash) {
      return { error: 'パスコードが一致しません', status: 403 };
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

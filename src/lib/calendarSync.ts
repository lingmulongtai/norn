import type { Availability, PollEvent } from '../types';
import {
  buildTimeRows,
  getAllValidSlotKeys,
  getMonthDates,
  hhmmToMinutes,
  makeSlotKey,
  minutesToHHMM,
  parseIsoDate,
} from './dates';
import { parseIcsText, type ExternalCalendarEvent } from './icsParser';

const ICAL_URL_STORAGE_KEY = 'norn_ical_url_v1';
const GOOGLE_CLIENT_ID_STORAGE_KEY = 'norn_google_client_id_v1';

export function getSavedIcalUrl(): string {
  try {
    return window.localStorage.getItem(ICAL_URL_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setSavedIcalUrl(url: string): void {
  try {
    if (url.trim()) window.localStorage.setItem(ICAL_URL_STORAGE_KEY, url.trim());
    else window.localStorage.removeItem(ICAL_URL_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function getGoogleClientId(): string {
  const fromEnv = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim();
  if (fromEnv) return fromEnv;
  try {
    return window.localStorage.getItem(GOOGLE_CLIENT_ID_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setCustomGoogleClientId(id: string): void {
  try {
    if (id.trim()) window.localStorage.setItem(GOOGLE_CLIENT_ID_STORAGE_KEY, id.trim());
    else window.localStorage.removeItem(GOOGLE_CLIENT_ID_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/** Determine the [startMs, endMs] window covering an event's candidate dates (with margin). */
export function getEventCalendarWindow(event: PollEvent): { startMs: number; endMs: number } {
  const dates =
    event.candidateDates.length > 0
      ? event.candidateDates
      : getMonthDates(event.defaultMonth);

  const first = dates[0] ?? `${event.defaultMonth}-01`;
  const last = dates[dates.length - 1] ?? `${event.defaultMonth}-28`;
  const p0 = parseIsoDate(first);
  const p1 = parseIsoDate(last);

  // Add ±2 weeks buffer so browsing adjacent months also displays imported events smoothly
  const startMs = new Date(p0.year, p0.month - 1, p0.day - 14, 0, 0, 0).getTime();
  const endMs = new Date(p1.year, p1.month - 1, p1.day + 35, 23, 59, 59).getTime();
  return { startMs, endMs };
}

/** Fetch an external iCal URL (Google / Apple / Outlook) via local safe proxy and parse it. */
export async function fetchIcalFromUrl(
  url: string,
  windowStartMs: number,
  windowEndMs: number,
): Promise<ExternalCalendarEvent[]> {
  const res = await fetch('/api/calendar/fetch-ics', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: url.trim() }),
  });
  const data = (await res.json().catch(() => ({}))) as { ics?: string; error?: string };
  if (!res.ok || !data.ics) {
    throw new Error(data.error ?? 'カレンダーURLの読み込みに失敗しました');
  }
  return parseIcsText(data.ics, windowStartMs, windowEndMs, 'iCal URL');
}

/** Load Google Identity Services script dynamically and request a short-lived calendar.readonly token. */
function loadGisScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    const win = window as unknown as { google?: { accounts?: { oauth2?: unknown } } };
    if (win.google?.accounts?.oauth2) {
      resolve();
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Google認証スクリプトを読み込めませんでした')), {
        once: true,
      });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Google認証スクリプトを読み込めませんでした'));
    document.head.appendChild(script);
  });
}

interface GoogleCalendarListEntry {
  id?: string;
  summary?: string;
  primary?: boolean;
  selected?: boolean;
  hidden?: boolean;
  deleted?: boolean;
}

interface GoogleCalendarItem {
  id?: string;
  summary?: string;
  status?: string;
  transparency?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

function isHolidayOrContactCalendar(calId: string): boolean {
  return (
    calId.includes('#holiday@group.v.calendar.google.com') ||
    calId.includes('#contacts@group.v.calendar.google.com')
  );
}

export async function fetchGoogleCalendarEvents(
  clientId: string,
  windowStartMs: number,
  windowEndMs: number,
): Promise<ExternalCalendarEvent[]> {
  await loadGisScript();

  const token = await new Promise<string>((resolve, reject) => {
    const win = window as unknown as {
      google?: {
        accounts?: {
          oauth2?: {
            initTokenClient: (cfg: {
              client_id: string;
              scope: string;
              callback: (resp: { access_token?: string; error?: string }) => void;
              error_callback?: (err: { message?: string; type?: string }) => void;
            }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
          };
        };
      };
    };

    const oauth2 = win.google?.accounts?.oauth2;
    if (!oauth2) {
      reject(new Error('Google OAuthクライアントを初期化できませんでした'));
      return;
    }

    const tokenClient = oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope: 'https://www.googleapis.com/auth/calendar.readonly',
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error ?? 'Googleログインがキャンセルされました'));
        } else {
          resolve(resp.access_token);
        }
      },
      error_callback: (err) => {
        reject(new Error(err.message ?? 'Google認証ウィンドウを開けませんでした'));
      },
    });
    tokenClient.requestAccessToken({ prompt: '' });
  });

  const headers = { Authorization: `Bearer ${token}` };

  // Fetch user's visible calendars via calendarList (so sub-calendars like classes & clubs are included)
  let targetCalendars: { id: string; label: string }[] = [
    { id: 'primary', label: 'Googleカレンダー' },
  ];
  try {
    const listRes = await fetch(
      'https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=freeBusyReader&showHidden=false',
      { headers },
    );
    if (listRes.ok) {
      const listData = (await listRes.json()) as { items?: GoogleCalendarListEntry[] };
      const picked = (listData.items ?? [])
        .filter(
          (c) =>
            c.id &&
            !c.deleted &&
            !c.hidden &&
            (c.primary || c.selected !== false) &&
            !isHolidayOrContactCalendar(c.id),
        )
        .slice(0, 10)
        .map((c) => ({
          id: c.id!,
          label: c.primary ? 'Googleカレンダー' : c.summary || 'Googleカレンダー',
        }));
      if (picked.length > 0) targetCalendars = picked;
    }
  } catch {
    // Fall back to primary calendar if calendarList fails
  }

  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    timeMin: new Date(windowStartMs).toISOString(),
    timeMax: new Date(windowEndMs).toISOString(),
    maxResults: '250',
  });

  const fetchedLists = await Promise.all(
    targetCalendars.map(async (cal) => {
      const res = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cal.id)}/events?${params.toString()}`,
        { headers },
      );
      if (!res.ok) {
        if (cal.id === 'primary') {
          throw new Error(`Googleカレンダー取得エラー (${res.status})`);
        }
        return [] as ExternalCalendarEvent[];
      }
      const data = (await res.json()) as { items?: GoogleCalendarItem[] };
      const list: ExternalCalendarEvent[] = [];
      for (const item of data.items ?? []) {
        if (item.status === 'cancelled' || item.transparency === 'transparent') continue;
        if (item.start?.date) {
          const s = parseIsoDate(item.start.date);
          const startMs = new Date(s.year, s.month - 1, s.day, 0, 0, 0).getTime();
          const e = item.end?.date ? parseIsoDate(item.end.date) : null;
          const endMs = e
            ? new Date(e.year, e.month - 1, e.day, 0, 0, 0).getTime()
            : startMs + 24 * 60 * 60 * 1000;
          list.push({
            id: `${cal.id}:${item.id ?? list.length}`,
            title: item.summary || '予定あり',
            startMs,
            endMs: Math.max(startMs + 24 * 60 * 60 * 1000, endMs),
            allDay: true,
            source: cal.label,
          });
        } else if (item.start?.dateTime && item.end?.dateTime) {
          const startMs = new Date(item.start.dateTime).getTime();
          const endMs = new Date(item.end.dateTime).getTime();
          if (!Number.isNaN(startMs) && !Number.isNaN(endMs)) {
            list.push({
              id: `${cal.id}:${item.id ?? list.length}`,
              title: item.summary || '予定あり',
              startMs,
              endMs: Math.max(startMs + 15 * 60 * 1000, endMs),
              allDay: false,
              source: cal.label,
            });
          }
        }
      }
      return list;
    }),
  );

  // Deduplicate identical start/end/title events shared across calendars
  const seen = new Set<string>();
  const out: ExternalCalendarEvent[] = [];
  for (const list of fetchedLists) {
    for (const ev of list) {
      const sig = `${ev.startMs}:${ev.endMs}:${ev.title}`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      out.push(ev);
    }
  }
  return out.sort((a, b) => a.startMs - b.startMs);
}

/** Generate realistic sample busy events aligned to the current poll's candidate dates for quick testing. */
export function buildSampleCalendarEvents(event: PollEvent): ExternalCalendarEvent[] {
  const dates =
    event.candidateDates.length > 0
      ? event.candidateDates
      : getMonthDates(event.defaultMonth);

  const pick = (index: number) => dates[Math.min(index, Math.max(0, dates.length - 1))];
  const makeTimed = (
    id: string,
    iso: string,
    startH: number,
    startM: number,
    endH: number,
    endM: number,
    title: string,
  ): ExternalCalendarEvent => {
    const p = parseIsoDate(iso);
    return {
      id,
      title,
      startMs: new Date(p.year, p.month - 1, p.day, startH, startM, 0).getTime(),
      endMs: new Date(p.year, p.month - 1, p.day, endH, endM, 0).getTime(),
      allDay: false,
      source: 'サンプル予定',
    };
  };

  const makeAllDay = (id: string, iso: string, title: string): ExternalCalendarEvent => {
    const p = parseIsoDate(iso);
    const startMs = new Date(p.year, p.month - 1, p.day, 0, 0, 0).getTime();
    return {
      id,
      title,
      startMs,
      endMs: startMs + 24 * 60 * 60 * 1000,
      allDay: true,
      source: 'サンプル予定',
    };
  };

  if (dates.length === 0) return [];

  if (event.granularity === 'date') {
    const list: ExternalCalendarEvent[] = [];
    const idxList = [2, 5, 9, 14, 17, 23, 25];
    const titles = [
      'ゼミ発表準備',
      'アルバイト（終日）',
      '歯医者・用事',
      '実家へ帰省',
      '授業・レポート締切',
      '友人との食事',
      'アルバイト',
    ];
    idxList.forEach((idx, i) => {
      if (idx < dates.length) {
        list.push(
          i % 3 === 1
            ? makeAllDay(`sample-${i}`, dates[idx], titles[i])
            : makeTimed(`sample-${i}`, dates[idx], 13, 0, 17, 0, titles[i]),
        );
      }
    });
    return list;
  }

  // Time or period granularity: realistic mix across candidate days
  const list: ExternalCalendarEvent[] = [];
  if (dates[0]) {
    list.push(makeTimed('sample-t1', pick(0), 10, 0, 12, 0, 'ゼミ・授業'));
    list.push(makeTimed('sample-t2', pick(0), 17, 0, 21, 0, 'アルバイト'));
  }
  if (dates[1]) {
    list.push(makeTimed('sample-t3', pick(1), 10, 0, 12, 0, '機材メンテ・買出し'));
  }
  if (dates[2]) {
    list.push(makeTimed('sample-t4', pick(2), 13, 0, 17, 0, '研究室ミーティング'));
  }
  if (dates[3]) {
    list.push(makeAllDay('sample-t5', pick(3), '終日予定（帰省）'));
  }
  if (dates[4]) {
    list.push(makeTimed('sample-t6', pick(4), 10, 0, 15, 0, '講義・演習'));
  }
  return list;
}

function getSlotTimeBounds(
  event: PollEvent,
  slotKey: string,
): { startMs: number; endMs: number } | null {
  if (event.granularity === 'date') {
    const p = parseIsoDate(slotKey);
    const startMs = new Date(p.year, p.month - 1, p.day, 0, 0, 0).getTime();
    return { startMs, endMs: startMs + 24 * 60 * 60 * 1000 };
  }
  if (event.granularity === 'period') {
    const [date, pid] = slotKey.split('@');
    const p = parseIsoDate(date);
    const period = event.timeConfig.periods.find((item) => item.id === pid);
    const startMin = period?.start ? hhmmToMinutes(period.start) : 9 * 60;
    const endMin = period?.end ? hhmmToMinutes(period.end) : startMin + 180;
    const startMs = new Date(p.year, p.month - 1, p.day, 0, startMin, 0).getTime();
    const endMs = new Date(p.year, p.month - 1, p.day, 0, endMin, 0).getTime();
    return { startMs, endMs };
  }
  // time mode: YYYY-MM-DDTHH:MM
  const [date, hhmm] = slotKey.split('T');
  if (!hhmm) return null;
  const p = parseIsoDate(date);
  const startMin = hhmmToMinutes(hhmm);
  const endMin = startMin + event.timeConfig.stepMinutes;
  const startMs = new Date(p.year, p.month - 1, p.day, 0, startMin, 0).getTime();
  const endMs = new Date(p.year, p.month - 1, p.day, 0, endMin, 0).getTime();
  return { startMs, endMs };
}

/**
 * Compute map of slotKey -> overlapping ExternalCalendarEvent[]
 * respecting bufferMinutes (for timed events) and treatAllDayAsBusy.
 */
export function buildBusyMap(
  event: PollEvent,
  externalEvents: ExternalCalendarEvent[],
  options: { bufferMinutes: number; treatAllDayAsBusy: boolean; extraMonth?: string },
): Map<string, ExternalCalendarEvent[]> {
  const map = new Map<string, ExternalCalendarEvent[]>();
  if (externalEvents.length === 0) return map;

  const bufferMs = Math.max(0, options.bufferMinutes) * 60 * 1000;
  const keys = new Set<string>(getAllValidSlotKeys(event));
  if (event.granularity === 'date' && options.extraMonth) {
    for (const d of getMonthDates(options.extraMonth)) keys.add(d);
  }
  if (event.granularity !== 'date' && keys.size === 0 && event.candidateDates.length > 0) {
    const rows = buildTimeRows(event.granularity, event.timeConfig);
    for (const d of event.candidateDates) {
      for (const r of rows) keys.add(makeSlotKey(event.granularity, d, r.id));
    }
  }

  for (const key of keys) {
    const bounds = getSlotTimeBounds(event, key);
    if (!bounds) continue;
    const conflicts: ExternalCalendarEvent[] = [];

    for (const ev of externalEvents) {
      if (ev.allDay && !options.treatAllDayAsBusy) continue;
      const evStart = ev.allDay ? ev.startMs : ev.startMs - bufferMs;
      const evEnd = ev.allDay ? ev.endMs : ev.endMs + bufferMs;
      if (evStart < bounds.endMs && evEnd > bounds.startMs) {
        conflicts.push(ev);
      }
    }

    if (conflicts.length > 0) {
      map.set(key, conflicts);
    }
  }

  return map;
}

/** Generate auto-filled marks setting every non-busy valid candidate slot to 'ok'. */
export function computeAutoFillFreeMarks(
  event: PollEvent,
  busyMap: Map<string, ExternalCalendarEvent[]>,
  visibleMonth?: string,
): Record<string, Availability> {
  const keys =
    event.granularity === 'date' && event.candidateDates.length === 0
      ? getMonthDates(visibleMonth ?? event.defaultMonth)
      : getAllValidSlotKeys(event);

  const next: Record<string, Availability> = {};
  for (const key of keys) {
    if (!busyMap.has(key)) {
      next[key] = 'ok';
    }
  }
  return next;
}

export function formatExternalEventTime(ev: ExternalCalendarEvent): string {
  if (ev.allDay) return '終日';
  const s = new Date(ev.startMs);
  const e = new Date(ev.endMs);
  return `${minutesToHHMM(s.getHours() * 60 + s.getMinutes())}–${minutesToHHMM(
    e.getHours() * 60 + e.getMinutes(),
  )}`;
}

export interface MergedBusyBlock {
  id: string;
  colIdx: number;
  startRow: number;
  endRow: number; // inclusive
  title: string;
  timeText: string;
  allDay: boolean;
  extraCount: number;
}

export interface BufferOnlyCell {
  key: string;
  colIdx: number;
  rowIdx: number;
}

/**
 * Group busy calendar events into clean, continuous vertical blocks per date column
 * (matching Google/Apple Calendar block layout), separating core event spans from
 * buffer-only extension cells.
 */
export function buildMergedBusyLayout(
  event: PollEvent,
  externalEvents: ExternalCalendarEvent[],
  busyMap: Map<string, ExternalCalendarEvent[]>,
  treatAllDayAsBusy: boolean,
): { blocks: MergedBusyBlock[]; bufferCells: BufferOnlyCell[] } {
  if (event.granularity === 'date' || externalEvents.length === 0) {
    return { blocks: [], bufferCells: [] };
  }

  const dates = event.candidateDates;
  const rows = buildTimeRows(event.granularity, event.timeConfig);
  const blocks: MergedBusyBlock[] = [];
  const coveredCells = new Set<string>();

  for (let colIdx = 0; colIdx < dates.length; colIdx++) {
    const date = dates[colIdx];
    const rowBounds = rows.map((tr) => {
      const key = makeSlotKey(event.granularity, date, tr.id);
      return { key, bounds: getSlotTimeBounds(event, key) };
    });

    // Collect core (non-buffer) row spans per external event in this column
    const rawSpans: {
      ev: ExternalCalendarEvent;
      startRow: number;
      endRow: number;
    }[] = [];

    for (const ev of externalEvents) {
      if (ev.allDay && !treatAllDayAsBusy) continue;
      let startRow = -1;
      let endRow = -1;
      for (let r = 0; r < rowBounds.length; r++) {
        const b = rowBounds[r].bounds;
        if (!b) continue;
        if (ev.startMs < b.endMs && ev.endMs > b.startMs) {
          if (startRow === -1) startRow = r;
          endRow = r;
        }
      }
      if (startRow !== -1) {
        rawSpans.push({ ev, startRow, endRow });
      }
    }

    // Sort by startRow, then longer span first; merge overlapping spans cleanly
    rawSpans.sort((a, b) =>
      a.startRow !== b.startRow
        ? a.startRow - b.startRow
        : b.endRow - b.startRow - (a.endRow - a.startRow),
    );

    const colBlocks: MergedBusyBlock[] = [];
    for (const span of rawSpans) {
      const prev = colBlocks[colBlocks.length - 1];
      if (prev && span.startRow <= prev.endRow) {
        // Overlapping core event in the same column: extend & note extra count
        prev.endRow = Math.max(prev.endRow, span.endRow);
        prev.extraCount += 1;
      } else {
        colBlocks.push({
          id: `${date}:${span.ev.id}:${span.startRow}`,
          colIdx,
          startRow: span.startRow,
          endRow: span.endRow,
          title: span.ev.title,
          timeText: formatExternalEventTime(span.ev),
          allDay: span.ev.allDay,
          extraCount: 0,
        });
      }
    }

    for (const blk of colBlocks) {
      blocks.push(blk);
      for (let r = blk.startRow; r <= blk.endRow; r++) {
        coveredCells.add(`${colIdx}:${r}`);
      }
    }
  }

  // Remaining cells present in busyMap are blocked strictly by travel buffer
  const bufferCells: BufferOnlyCell[] = [];
  for (let colIdx = 0; colIdx < dates.length; colIdx++) {
    const date = dates[colIdx];
    for (let rowIdx = 0; rowIdx < rows.length; rowIdx++) {
      const key = makeSlotKey(event.granularity, date, rows[rowIdx].id);
      if (busyMap.has(key) && !coveredCells.has(`${colIdx}:${rowIdx}`)) {
        bufferCells.push({ key, colIdx, rowIdx });
      }
    }
  }

  return { blocks, bufferCells };
}

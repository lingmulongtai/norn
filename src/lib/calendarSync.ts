import type { Availability, PollEvent } from '../types';
import {
  buildTimeRows,
  getAllValidSlotKeys,
  getMonthDates,
  hhmmToMinutes,
  isWeekdayKey,
  makeSlotKey,
  minutesToHHMM,
  nextDateForWeekdayKey,
  parseIsoDate,
  zonedWallClockToUtcMs,
} from './dates';
import { parseIcsText, type ExternalCalendarEvent } from './icsParser';
import { translate, type Locale } from './i18n';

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

function resolveConcreteDateKey(dateKey: string): string {
  return isWeekdayKey(dateKey) ? nextDateForWeekdayKey(dateKey) : dateKey;
}

/** Determine the [startMs, endMs] window covering an event's candidate dates (with margin). */
export function getEventCalendarWindow(event: PollEvent): { startMs: number; endMs: number } {
  const rawDates =
    event.candidateDates.length > 0
      ? event.candidateDates
      : getMonthDates(event.defaultMonth);
  const dates = rawDates.map(resolveConcreteDateKey).sort();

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
  locale: Locale = 'ja',
): Promise<ExternalCalendarEvent[]> {
  const res = await fetch('/api/calendar/fetch-ics', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: url.trim() }),
  });
  const data = (await res.json().catch(() => ({}))) as { ics?: string; error?: string };
  if (!res.ok || !data.ics) {
    throw new Error(data.error ?? translate(locale, 'cal.toastLoadFailed'));
  }
  return parseIcsText(
    data.ics,
    windowStartMs,
    windowEndMs,
    'iCal URL',
    translate(locale, 'cal.busyFallbackTitle'),
  );
}

/** Load Google Identity Services script dynamically and request a short-lived calendar.readonly token. */
function loadGisScript(locale: Locale): Promise<void> {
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
      existing.addEventListener(
        'error',
        () => reject(new Error(translate(locale, 'cal.errGisLoad'))),
        { once: true },
      );
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(translate(locale, 'cal.errGisLoad')));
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
  locale: Locale = 'ja',
): Promise<ExternalCalendarEvent[]> {
  await loadGisScript(locale);
  const googleCalLabel = translate(locale, 'cal.googleCalendarLabel');
  const busyFallbackTitle = translate(locale, 'cal.busyFallbackTitle');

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
      reject(new Error(translate(locale, 'cal.errOauthInit')));
      return;
    }

    const tokenClient = oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope: 'https://www.googleapis.com/auth/calendar.readonly',
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error ?? translate(locale, 'cal.errCancelled')));
        } else {
          resolve(resp.access_token);
        }
      },
      error_callback: (err) => {
        reject(new Error(err.message ?? translate(locale, 'cal.errPopup')));
      },
    });
    tokenClient.requestAccessToken({ prompt: '' });
  });

  const headers = { Authorization: `Bearer ${token}` };

  // Fetch user's visible calendars via calendarList (so sub-calendars like classes & clubs are included)
  let targetCalendars: { id: string; label: string }[] = [
    { id: 'primary', label: googleCalLabel },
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
          label: c.primary ? googleCalLabel : c.summary || googleCalLabel,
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
          throw new Error(translate(locale, 'cal.errFetch', { status: res.status }));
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
            title: item.summary || busyFallbackTitle,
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
              title: item.summary || busyFallbackTitle,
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

const SAMPLE_DATE_TITLES: Record<Locale, readonly string[]> = {
  ja: [
    'ゼミ発表準備',
    'アルバイト（終日）',
    '歯医者・用事',
    '実家へ帰省',
    '授業・レポート締切',
    '友人との食事',
    'アルバイト',
  ],
  en: [
    'Seminar prep',
    'Part-time shift (All day)',
    'Dentist & errands',
    'Family visit',
    'Lecture & report due',
    'Dinner with friends',
    'Part-time shift',
  ],
  zh: [
    '研讨会准备',
    '兼职（全天）',
    '看牙 / 办事',
    '回家探亲',
    '课程与报告截止',
    '朋友聚餐',
    '兼职',
  ],
  'zh-TW': [
    '研討會準備',
    '打工（全天）',
    '看牙 / 辦事',
    '返家探親',
    '課程與報告截止',
    '朋友聚餐',
    '打工',
  ],
  ko: [
    '세미나 발표 준비',
    '아르바이트 (종일)',
    '치과 · 개인 용무',
    '본가 방문',
    '수업 · 과제 마감',
    '친구와 식사',
    '아르바이트',
  ],
  es: [
    'Prep. seminario',
    'Turno trabajo (Todo el día)',
    'Dentista y recados',
    'Visita familiar',
    'Clase y entrega',
    'Cena con amigos',
    'Turno trabajo',
  ],
};

const SAMPLE_TIME_TITLES: Record<Locale, readonly string[]> = {
  ja: [
    'ゼミ・授業',
    'アルバイト',
    '機材メンテ・買出し',
    '研究室ミーティング',
    '終日予定（帰省）',
    '講義・演習',
  ],
  en: [
    'Seminar & lecture',
    'Part-time shift',
    'Gear prep & errands',
    'Lab meeting',
    'All-day trip',
    'Workshop & class',
  ],
  zh: [
    '研讨与课程',
    '兼职',
    '器材整理与采购',
    '实验室例会',
    '全天行程',
    '课程与实验',
  ],
  'zh-TW': [
    '研討與課程',
    '打工',
    '器材整理與採買',
    '實驗室會議',
    '全天行程',
    '課程與實習',
  ],
  ko: [
    '세미나 · 수업',
    '아르바이트',
    '장비 점검 · 준비',
    '연구실 미팅',
    '종일 일정',
    '강의 · 실습',
  ],
  es: [
    'Clase y seminario',
    'Trabajo',
    'Preparar equipo',
    'Reunión de grupo',
    'Viaje (todo el día)',
    'Taller y clase',
  ],
};

/** Generate realistic sample busy events aligned to the current poll's candidate dates for quick testing. */
export function buildSampleCalendarEvents(
  event: PollEvent,
  locale: Locale = 'ja',
): ExternalCalendarEvent[] {
  const sampleSource = translate(locale, 'cal.sampleSourceLabel');
  const rawDates =
    event.candidateDates.length > 0
      ? event.candidateDates
      : getMonthDates(event.defaultMonth);
  const dates = rawDates.map(resolveConcreteDateKey);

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
      source: sampleSource,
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
      source: sampleSource,
    };
  };

  if (dates.length === 0) return [];

  if (event.granularity === 'date') {
    const list: ExternalCalendarEvent[] = [];
    const idxList = [2, 5, 9, 14, 17, 23, 25];
    const titles = SAMPLE_DATE_TITLES[locale] ?? SAMPLE_DATE_TITLES.en;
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
  const tTitles = SAMPLE_TIME_TITLES[locale] ?? SAMPLE_TIME_TITLES.en;
  if (dates[0]) {
    list.push(makeTimed('sample-t1', pick(0), 10, 0, 12, 0, tTitles[0]));
    list.push(makeTimed('sample-t2', pick(0), 17, 0, 21, 0, tTitles[1]));
  }
  if (dates[1]) {
    list.push(makeTimed('sample-t3', pick(1), 10, 0, 12, 0, tTitles[2]));
  }
  if (dates[2]) {
    list.push(makeTimed('sample-t4', pick(2), 13, 0, 17, 0, tTitles[3]));
  }
  if (dates[3]) {
    list.push(makeAllDay('sample-t5', pick(3), tTitles[4]));
  }
  if (dates[4]) {
    list.push(makeTimed('sample-t6', pick(4), 10, 0, 15, 0, tTitles[5]));
  }
  return list;
}

function getSlotTimeBounds(
  event: PollEvent,
  slotKey: string,
): { startMs: number; endMs: number } | null {
  const tz = event.timeZone || 'Asia/Tokyo';
  if (event.granularity === 'date') {
    const concrete = resolveConcreteDateKey(slotKey);
    const p = parseIsoDate(concrete);
    const startMs = new Date(p.year, p.month - 1, p.day, 0, 0, 0).getTime();
    return { startMs, endMs: startMs + 24 * 60 * 60 * 1000 };
  }
  if (event.granularity === 'custom') {
    const [rawDate, cid] = slotKey.split('#');
    const date = resolveConcreteDateKey(rawDate);
    const slot = event.timeConfig.customSlots?.find((s) => s.id === cid && s.date === rawDate);
    if (!slot?.start) {
      const p = parseIsoDate(date);
      const startMs = new Date(p.year, p.month - 1, p.day, 0, 0, 0).getTime();
      return { startMs, endMs: startMs + 24 * 60 * 60 * 1000 };
    }
    const startMin = hhmmToMinutes(slot.start);
    const endMin = slot.end ? hhmmToMinutes(slot.end) : Math.min(24 * 60, startMin + 60);
    return {
      startMs: zonedWallClockToUtcMs(date, startMin, tz),
      endMs: zonedWallClockToUtcMs(date, endMin, tz),
    };
  }
  if (event.granularity === 'period') {
    const [rawDate, pid] = slotKey.split('@');
    const date = resolveConcreteDateKey(rawDate);
    const period = event.timeConfig.periods.find((item) => item.id === pid);
    const startMin = period?.start ? hhmmToMinutes(period.start) : 9 * 60;
    const endMin = period?.end ? hhmmToMinutes(period.end) : startMin + 180;
    return {
      startMs: zonedWallClockToUtcMs(date, startMin, tz),
      endMs: zonedWallClockToUtcMs(date, endMin, tz),
    };
  }
  // time mode: YYYY-MM-DDTHH:MM or dow:1THH:MM
  const [rawDate, hhmm] = slotKey.split('T');
  if (!hhmm) return null;
  const date = resolveConcreteDateKey(rawDate);
  const startMin = hhmmToMinutes(hhmm);
  const endMin = startMin + event.timeConfig.stepMinutes;
  return {
    startMs: zonedWallClockToUtcMs(date, startMin, tz),
    endMs: zonedWallClockToUtcMs(date, endMin, tz),
  };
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
  if (
    (event.granularity === 'period' || event.granularity === 'time') &&
    keys.size === 0 &&
    event.candidateDates.length > 0
  ) {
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

export function formatExternalEventTime(
  ev: ExternalCalendarEvent,
  locale: Locale = 'ja',
): string {
  if (ev.allDay) return translate(locale, 'cal.allDayTag');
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
  locale: Locale = 'ja',
): { blocks: MergedBusyBlock[]; bufferCells: BufferOnlyCell[] } {
  if (event.granularity === 'date' || event.granularity === 'custom' || externalEvents.length === 0) {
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
          timeText: formatExternalEventTime(span.ev, locale),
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

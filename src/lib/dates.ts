import type {
  CandidateBlock,
  PeriodOption,
  PollEvent,
  PollResponse,
  SlotAggregate,
  TimeConfig,
} from '../types';
import { getDefaultPeriods, type Locale } from './i18n';

export interface CalendarCell {
  iso: string;
  year: number;
  month: number;
  day: number;
  inCurrentMonth: boolean;
  row: number;
  col: number;
}

export interface TimeRowSpec {
  id: string;
  label: string;
  subLabel?: string;
  startMinute?: number;
  endMinute?: number;
}

export const WEEKDAYS_JA = ['月', '火', '水', '木', '金', '土', '日'] as const;

const WEEKDAYS_BY_LOCALE: Record<Locale, readonly string[]> = {
  ja: ['月', '火', '水', '木', '金', '土', '日'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  zh: ['一', '二', '三', '四', '五', '六', '日'],
  'zh-TW': ['一', '二', '三', '四', '五', '六', '日'],
  ko: ['월', '화', '수', '목', '금', '토', '일'],
  es: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'],
};

const EN_MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const EN_MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const ES_MONTHS_LONG = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

const ES_MONTHS_SHORT = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
] as const;

export function getWeekdays(locale: Locale = 'ja'): readonly string[] {
  return WEEKDAYS_BY_LOCALE[locale] ?? WEEKDAYS_BY_LOCALE.en;
}

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function minutesToHHMM(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function parseIsoDate(iso: string): { year: number; month: number; day: number } {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return { year: y, month: m, day: d };
}

export function parseYearMonth(ym: string): { year: number; month: number } {
  const [y, m] = ym.split('-').map(Number);
  return { year: y, month: m };
}

export function formatYearMonth(year: number, month: number): string {
  return `${year}-${pad2(month)}`;
}

export function shiftMonth(ym: string, delta: number): string {
  const { year, month } = parseYearMonth(ym);
  const d = new Date(year, month - 1 + delta, 1);
  return formatYearMonth(d.getFullYear(), d.getMonth() + 1);
}

export function buildMonthGrid(ym: string): { cells: CalendarCell[]; rows: number } {
  const { year, month } = parseYearMonth(ym);
  const first = new Date(year, month - 1, 1);
  const startOffset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month, 0).getDate();
  const totalNeeded = startOffset + daysInMonth;
  const rows = totalNeeded <= 35 ? 5 : 6;
  const totalCells = rows * 7;

  const cells: CalendarCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const d = new Date(year, month - 1, 1 - startOffset + i);
    const cy = d.getFullYear();
    const cm = d.getMonth() + 1;
    const cd = d.getDate();
    cells.push({
      iso: toIsoDate(cy, cm, cd),
      year: cy,
      month: cm,
      day: cd,
      inCurrentMonth: cy === year && cm === month,
      row: Math.floor(i / 7),
      col: i % 7,
    });
  }
  return { cells, rows };
}

export function formatMonthHeading(ym: string, locale: Locale = 'ja'): string {
  const { year, month } = parseYearMonth(ym);
  if (locale === 'ja' || locale === 'zh' || locale === 'zh-TW') {
    return `${year}年${month}月`;
  }
  if (locale === 'ko') {
    return `${year}년 ${month}월`;
  }
  if (locale === 'es') {
    return `${ES_MONTHS_LONG[month - 1] ?? ''} ${year}`;
  }
  return `${EN_MONTHS_LONG[month - 1] ?? ''} ${year}`;
}

export function formatDateJa(iso: string, locale: Locale = 'ja'): string {
  const { year, month, day } = parseIsoDate(iso);
  const d = new Date(year, month - 1, day);
  const dow = getWeekdays(locale)[(d.getDay() + 6) % 7];
  if (locale === 'ja' || locale === 'zh' || locale === 'zh-TW') {
    return `${month}月${day}日（${dow}）`;
  }
  if (locale === 'ko') {
    return `${month}월 ${day}일 (${dow})`;
  }
  if (locale === 'es') {
    return `${day} ${ES_MONTHS_SHORT[month - 1] ?? ''} (${dow})`;
  }
  return `${EN_MONTHS_SHORT[month - 1] ?? ''} ${day} (${dow})`;
}

export function formatDateShortJa(iso: string, locale: Locale = 'ja'): string {
  const { year, month, day } = parseIsoDate(iso);
  const d = new Date(year, month - 1, day);
  const dow = getWeekdays(locale)[(d.getDay() + 6) % 7];
  if (locale === 'ja' || locale === 'zh' || locale === 'zh-TW' || locale === 'ko') {
    return `${month}/${day} (${dow})`;
  }
  if (locale === 'es') {
    return `${day} ${ES_MONTHS_SHORT[month - 1] ?? ''} (${dow})`;
  }
  return `${EN_MONTHS_SHORT[month - 1] ?? ''} ${day} (${dow})`;
}

export function formatColDateHeader(
  iso: string,
  locale: Locale = 'ja',
): { md: string; dow: string } {
  const { year, month, day } = parseIsoDate(iso);
  const d = new Date(year, month - 1, day);
  const dow = getWeekdays(locale)[(d.getDay() + 6) % 7];
  if (locale === 'en') {
    return { md: `${EN_MONTHS_SHORT[month - 1] ?? ''} ${day}`, dow };
  }
  if (locale === 'es') {
    return { md: `${day} ${ES_MONTHS_SHORT[month - 1] ?? ''}`, dow };
  }
  return { md: `${month}/${day}`, dow };
}

export function formatCalendarDayAria(
  month: number,
  day: number,
  locale: Locale = 'ja',
): string {
  if (locale === 'ja' || locale === 'zh' || locale === 'zh-TW') return `${month}月${day}日`;
  if (locale === 'ko') return `${month}월 ${day}일`;
  if (locale === 'es') return `${day} ${ES_MONTHS_SHORT[month - 1] ?? ''}`;
  return `${EN_MONTHS_SHORT[month - 1] ?? ''} ${day}`;
}

export function formatCreatedDateLocalized(iso: string, locale: Locale = 'ja'): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10).replace(/-/g, '/');
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  if (locale === 'en') {
    return `${EN_MONTHS_SHORT[m - 1] ?? ''} ${day}, ${y}`;
  }
  if (locale === 'es') {
    return `${day} ${ES_MONTHS_SHORT[m - 1] ?? ''} ${y}`;
  }
  return `${y}/${pad2(m)}/${pad2(day)}`;
}

export function formatRangeSeparator(locale: Locale = 'ja'): string {
  return locale === 'ja' ? '〜' : '–';
}

export function getMonthDates(ym: string): string[] {
  const { year, month } = parseYearMonth(ym);
  const count = new Date(year, month, 0).getDate();
  const list: string[] = [];
  for (let day = 1; day <= count; day++) {
    list.push(toIsoDate(year, month, day));
  }
  return list;
}

export function getMonthWeekends(ym: string): string[] {
  return getMonthDates(ym).filter((iso) => {
    const { year, month, day } = parseIsoDate(iso);
    const dow = new Date(year, month - 1, day).getDay();
    return dow === 0 || dow === 6;
  });
}

export function getUpcomingRange(startDate: Date, days: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
    out.push(toIsoDate(d.getFullYear(), d.getMonth() + 1, d.getDate()));
  }
  return out;
}

/** Build ordered row specs for 'time' or 'period' granularity */
export function buildTimeRows(
  granularity: 'period' | 'time',
  timeConfig: TimeConfig,
  locale: Locale = 'ja',
): TimeRowSpec[] {
  if (granularity === 'period') {
    const periods: PeriodOption[] =
      timeConfig.periods.length > 0 ? timeConfig.periods : getDefaultPeriods(locale);
    return periods.map((p) => ({
      id: p.id,
      label: p.label,
      subLabel: p.start && p.end ? `${p.start}–${p.end}` : undefined,
      startMinute: p.start ? hhmmToMinutes(p.start) : undefined,
      endMinute: p.end ? hhmmToMinutes(p.end) : undefined,
    }));
  }

  const start = Math.max(0, Math.min(23 * 60, timeConfig.startMinute));
  const end = Math.max(start + timeConfig.stepMinutes, Math.min(24 * 60, timeConfig.endMinute));
  const step = timeConfig.stepMinutes || 60;
  const rows: TimeRowSpec[] = [];
  for (let m = start; m < end; m += step) {
    const hhmm = minutesToHHMM(m);
    rows.push({
      id: hhmm,
      label: hhmm,
      startMinute: m,
      endMinute: Math.min(end, m + step),
    });
  }
  return rows;
}

export function makeSlotKey(
  granularity: 'date' | 'period' | 'time',
  date: string,
  rowId?: string,
): string {
  if (granularity === 'date') return date;
  if (granularity === 'period') return `${date}@${rowId ?? ''}`;
  return `${date}T${rowId ?? '09:00'}`;
}

export function getAllValidSlotKeys(event: PollEvent): string[] {
  if (event.granularity === 'date') {
    return event.candidateDates;
  }
  const rows = buildTimeRows(event.granularity, event.timeConfig);
  const keys: string[] = [];
  for (const date of event.candidateDates) {
    for (const row of rows) {
      keys.push(makeSlotKey(event.granularity, date, row.id));
    }
  }
  return keys;
}

export function formatSlotKeyJa(
  event: PollEvent,
  slotKey: string,
  locale: Locale = 'ja',
): string {
  const sep = formatRangeSeparator(locale);
  if (event.granularity === 'date') {
    return formatDateJa(slotKey, locale);
  }
  if (event.granularity === 'period') {
    const [date, pid] = slotKey.split('@');
    const period = event.timeConfig.periods.find((p) => p.id === pid);
    const suffix = period
      ? period.start && period.end
        ? locale === 'ja' || locale === 'zh' || locale === 'zh-TW'
          ? `${period.label}（${period.start}–${period.end}）`
          : `${period.label} (${period.start}–${period.end})`
        : period.label
      : pid;
    return `${formatDateJa(date, locale)} ${suffix}`;
  }
  // time mode: either "YYYY-MM-DDTHH:MM" or merged "YYYY-MM-DDTHH:MM~HH:MM"
  const [date, timePart = ''] = slotKey.split('T');
  if (timePart.includes('~')) {
    const [s, e] = timePart.split('~');
    return `${formatDateJa(date, locale)} ${s}${sep}${e}`;
  }
  const startMin = hhmmToMinutes(timePart);
  const endMin = startMin + event.timeConfig.stepMinutes;
  return `${formatDateJa(date, locale)} ${timePart}${sep}${minutesToHHMM(endMin)}`;
}

export function computeSlotAggregates(
  event: PollEvent,
  extraKeys: string[] = [],
): Map<string, SlotAggregate> {
  const keySet = new Set<string>(getAllValidSlotKeys(event));
  for (const k of extraKeys) keySet.add(k);
  for (const r of event.responses) {
    for (const k of Object.keys(r.marks)) keySet.add(k);
  }

  const totalRespondents = event.responses.length;
  const map = new Map<string, SlotAggregate>();

  for (const key of keySet) {
    const date = key.slice(0, 10);
    const ok: PollResponse[] = [];
    const maybe: PollResponse[] = [];
    const unavailable: PollResponse[] = [];

    for (const r of event.responses) {
      const m = r.marks[key];
      if (m === 'ok') ok.push(r);
      else if (m === 'maybe') maybe.push(r);
      else unavailable.push(r);
    }

    const score = ok.length + maybe.length * 0.45;
    const ratio = totalRespondents > 0 ? score / totalRespondents : 0;

    map.set(key, {
      key,
      date,
      ok,
      maybe,
      unavailable,
      okCount: ok.length,
      maybeCount: maybe.length,
      totalAvailable: ok.length + maybe.length,
      score,
      ratio,
    });
  }

  return map;
}

/**
 * Rank top candidate dates or merged consecutive time blocks.
 * In 'time' mode, adjacent slots with the exact same OK + Maybe participant set are merged
 * into clean time ranges like "3/14 (日) 13:00〜16:00".
 */
export function getTopCandidateBlocks(
  event: PollEvent,
  limit = 5,
  locale: Locale = 'ja',
): CandidateBlock[] {
  const aggMap = computeSlotAggregates(event);
  const sep = formatRangeSeparator(locale);

  if (event.granularity === 'date') {
    return Array.from(aggMap.values())
      .filter((d) => d.totalAvailable > 0)
      .sort((a, b) => {
        if (b.okCount !== a.okCount) return b.okCount - a.okCount;
        if (b.totalAvailable !== a.totalAvailable) return b.totalAvailable - a.totalAvailable;
        return a.key.localeCompare(b.key);
      })
      .slice(0, limit)
      .map((d) => ({
        id: d.key,
        date: d.date,
        slotKeys: [d.key],
        label: formatDateShortJa(d.date, locale),
        ok: d.ok,
        maybe: d.maybe,
        okCount: d.okCount,
        maybeCount: d.maybeCount,
        totalAvailable: d.totalAvailable,
        score: d.score,
      }));
  }

  if (event.granularity === 'period') {
    return Array.from(aggMap.values())
      .filter((d) => d.totalAvailable > 0)
      .sort((a, b) => {
        if (b.okCount !== a.okCount) return b.okCount - a.okCount;
        if (b.totalAvailable !== a.totalAvailable) return b.totalAvailable - a.totalAvailable;
        return a.key.localeCompare(b.key);
      })
      .slice(0, limit)
      .map((d) => {
        const [, pid] = d.key.split('@');
        const period = event.timeConfig.periods.find((p) => p.id === pid);
        const pLabel = period ? period.label : pid;
        return {
          id: d.key,
          date: d.date,
          slotKeys: [d.key],
          label: `${formatDateShortJa(d.date, locale)} ${pLabel}`,
          shortTimeLabel: period?.start && period?.end ? `${period.start}–${period.end}` : pLabel,
          startMinute: period?.start ? hhmmToMinutes(period.start) : undefined,
          endMinute: period?.end ? hhmmToMinutes(period.end) : undefined,
          ok: d.ok,
          maybe: d.maybe,
          okCount: d.okCount,
          maybeCount: d.maybeCount,
          totalAvailable: d.totalAvailable,
          score: d.score,
        };
      });
  }

  // Time-slot mode: merge consecutive slots per date that share the same participant signature
  const rows = buildTimeRows('time', event.timeConfig, locale);
  const blocks: CandidateBlock[] = [];

  for (const date of event.candidateDates) {
    let run: {
      keys: string[];
      startMin: number;
      endMin: number;
      sig: string;
      agg: SlotAggregate;
    } | null = null;

    const flush = () => {
      if (!run) return;
      const startStr = minutesToHHMM(run.startMin);
      const endStr = minutesToHHMM(run.endMin);
      const id =
        run.keys.length === 1 ? run.keys[0] : `${date}T${startStr}~${endStr}`;
      blocks.push({
        id,
        date,
        slotKeys: run.keys,
        label: `${formatDateShortJa(date, locale)} ${startStr}${sep}${endStr}`,
        shortTimeLabel: `${startStr}${sep}${endStr}`,
        startMinute: run.startMin,
        endMinute: run.endMin,
        ok: run.agg.ok,
        maybe: run.agg.maybe,
        okCount: run.agg.okCount,
        maybeCount: run.agg.maybeCount,
        totalAvailable: run.agg.totalAvailable,
        score: run.agg.score,
      });
      run = null;
    };

    for (const row of rows) {
      const key = makeSlotKey('time', date, row.id);
      const agg = aggMap.get(key);
      if (!agg || agg.totalAvailable === 0) {
        flush();
        continue;
      }
      const sig = `${agg.ok.map((r) => r.id).join(',')}|${agg.maybe.map((r) => r.id).join(',')}`;
      if (run && run.sig === sig && run.endMin === row.startMinute) {
        run.keys.push(key);
        run.endMin = row.endMinute ?? run.endMin + event.timeConfig.stepMinutes;
      } else {
        flush();
        run = {
          keys: [key],
          startMin: row.startMinute ?? 0,
          endMin: row.endMinute ?? event.timeConfig.stepMinutes,
          sig,
          agg,
        };
      }
    }
    flush();
  }

  return blocks
    .sort((a, b) => {
      if (b.okCount !== a.okCount) return b.okCount - a.okCount;
      if (b.totalAvailable !== a.totalAvailable) return b.totalAvailable - a.totalAvailable;
      const durA = (a.endMinute ?? 0) - (a.startMinute ?? 0);
      const durB = (b.endMinute ?? 0) - (b.startMinute ?? 0);
      if (durB !== durA) return durB - durA;
      return a.id.localeCompare(b.id);
    })
    .slice(0, limit);
}

function parseCalendarRange(
  event: PollEvent,
  slotKey: string,
): { allDay: boolean; start: string; end: string; fileTag: string } {
  if (event.granularity === 'date') {
    const { year, month, day } = parseIsoDate(slotKey);
    const start = `${year}${pad2(month)}${pad2(day)}`;
    const next = new Date(year, month - 1, day + 1);
    const end = `${next.getFullYear()}${pad2(next.getMonth() + 1)}${pad2(next.getDate())}`;
    return { allDay: true, start, end, fileTag: slotKey };
  }

  const date = slotKey.slice(0, 10);
  const { year, month, day } = parseIsoDate(date);
  const ymd = `${year}${pad2(month)}${pad2(day)}`;

  let startMin: number | undefined;
  let endMin: number | undefined;

  if (event.granularity === 'period') {
    const [, pid] = slotKey.split('@');
    const p = event.timeConfig.periods.find((item) => item.id === pid);
    if (p?.start && p?.end) {
      startMin = hhmmToMinutes(p.start);
      endMin = hhmmToMinutes(p.end);
    }
  } else {
    const [, timePart = ''] = slotKey.split('T');
    if (timePart.includes('~')) {
      const [s, e] = timePart.split('~');
      startMin = hhmmToMinutes(s);
      endMin = hhmmToMinutes(e);
    } else if (timePart) {
      startMin = hhmmToMinutes(timePart);
      endMin = startMin + event.timeConfig.stepMinutes;
    }
  }

  if (startMin === undefined || endMin === undefined) {
    const next = new Date(year, month - 1, day + 1);
    const end = `${next.getFullYear()}${pad2(next.getMonth() + 1)}${pad2(next.getDate())}`;
    return { allDay: true, start: ymd, end, fileTag: date };
  }

  const fmtTime = (mins: number) => `${pad2(Math.floor(mins / 60))}${pad2(mins % 60)}00`;
  return {
    allDay: false,
    start: `${ymd}T${fmtTime(startMin)}`,
    end: `${ymd}T${fmtTime(endMin)}`,
    fileTag: `${date}_${pad2(Math.floor(startMin / 60))}${pad2(startMin % 60)}`,
  };
}

export function buildGoogleCalendarUrl(event: PollEvent, slotKey: string): string {
  const range = parseCalendarRange(event, slotKey);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${range.start}/${range.end}`,
    details: event.description,
    ctz: 'Asia/Tokyo',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function downloadIcsFile(event: PollEvent, slotKey: string): void {
  const range = parseCalendarRange(event, slotKey);
  const uid = `${range.fileTag}-${Math.random().toString(36).slice(2, 8)}@norn.lingmulongtai.dev`;
  const esc = (s: string) =>
    s
      .replace(/\\/g, '\\\\')
      .replace(/\n/g, '\\n')
      .replace(/,/g, '\\,')
      .replace(/;/g, '\\;');

  const dtLines = range.allDay
    ? [`DTSTART;VALUE=DATE:${range.start}`, `DTEND;VALUE=DATE:${range.end}`]
    : [
        `DTSTART;TZID=Asia/Tokyo:${range.start}`,
        `DTEND;TZID=Asia/Tokyo:${range.end}`,
      ];

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//norn//Schedule//JA',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    ...dtLines,
    `SUMMARY:${esc(event.title)}`,
    `DESCRIPTION:${esc(event.description)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${event.title.replace(/[\\/:*?"<>|]/g, '_')}_${range.fileTag}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function formatDeadlineJa(raw: string, locale: Locale = 'ja'): string {
  const datePart = raw.slice(0, 10);
  const timePart = raw.length >= 16 && raw[10] === 'T' ? raw.slice(11, 16) : null;
  return timePart
    ? `${formatDateJa(datePart, locale)} ${timePart}`
    : formatDateJa(datePart, locale);
}

export function formatDeadlineShortJa(raw: string, locale: Locale = 'ja'): string {
  const datePart = raw.slice(0, 10);
  const timePart = raw.length >= 16 && raw[10] === 'T' ? raw.slice(11, 16) : null;
  return timePart
    ? `${formatDateShortJa(datePart, locale)} ${timePart}`
    : formatDateShortJa(datePart, locale);
}

export function isEventClosed(event: PollEvent): boolean {
  if (event.closed) return true;
  if (!event.deadline) return false;
  const now = new Date();
  if (event.deadline.length >= 16 && event.deadline[10] === 'T') {
    const { year, month, day } = parseIsoDate(event.deadline);
    const [hh, mm] = event.deadline.slice(11, 16).split(':').map(Number);
    const limit = new Date(year, month - 1, day, hh || 0, mm || 0, 59, 999);
    return now.getTime() > limit.getTime();
  }
  const todayIso = toIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
  return todayIso > event.deadline;
}

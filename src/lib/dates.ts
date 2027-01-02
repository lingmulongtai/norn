import type {
  CandidateBlock,
  CustomSlotOption,
  PeriodOption,
  PollEvent,
  PollResponse,
  SlotAggregate,
  TimeConfig,
} from '../types';
import { getDefaultPeriods, type Locale } from './i18n';

export const COMMON_TIMEZONES = [
  'Asia/Tokyo',
  'Asia/Seoul',
  'Asia/Taipei',
  'Asia/Shanghai',
  'Asia/Singapore',
  'Australia/Sydney',
  'Europe/London',
  'Europe/Paris',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'UTC',
] as const;

export function getBrowserTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) return tz;
  } catch {
    // ignore
  }
  return 'Asia/Tokyo';
}

export function getTimeZoneOffsetMinutes(timeZone: string, date: Date): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
    const rawHour = get('hour');
    const hour = rawHour === 24 ? 0 : rawHour;
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), hour, get('minute'), get('second'));
    return Math.round((asUtc - date.getTime()) / 60000);
  } catch {
    return 0;
  }
}

/** Convert wall-clock date/time in `fromTz` into an exact UTC epoch timestamp (ms). */
export function zonedWallClockToUtcMs(
  dateIso: string,
  minuteOfDay: number,
  fromTz: string,
): number {
  const concrete = isWeekdayKey(dateIso) ? nextDateForWeekdayKey(dateIso) : dateIso;
  const { year, month, day } = parseIsoDate(concrete);
  const hh = Math.floor(minuteOfDay / 60);
  const mm = minuteOfDay % 60;
  const guessUtc = Date.UTC(year, month - 1, day, hh, mm, 0);
  const off1 = getTimeZoneOffsetMinutes(fromTz, new Date(guessUtc));
  const refined = guessUtc - off1 * 60000;
  const off2 = getTimeZoneOffsetMinutes(fromTz, new Date(refined));
  return guessUtc - off2 * 60000;
}

/** Format a wall-clock time authored in `fromTz` for display in `toTz`. */
export function convertWallClock(
  dateIso: string,
  hhmm: string,
  fromTz: string,
  toTz: string,
): { date: string; hhmm: string; dayDelta: number } {
  if (!fromTz || !toTz || fromTz === toTz) {
    return { date: dateIso, hhmm, dayDelta: 0 };
  }
  const concrete = isWeekdayKey(dateIso) ? nextDateForWeekdayKey(dateIso) : dateIso;
  const utcMs = zonedWallClockToUtcMs(concrete, hhmmToMinutes(hhmm), fromTz);
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: toTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date(utcMs));
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
    const nextDate = `${get('year')}-${get('month')}-${get('day')}`;
    const rawH = get('hour');
    const nextHHMM = `${rawH === '24' ? '00' : rawH}:${get('minute')}`;
    const origP = parseIsoDate(concrete);
    const nextP = parseIsoDate(nextDate);
    const origDay = Date.UTC(origP.year, origP.month - 1, origP.day);
    const nextDay = Date.UTC(nextP.year, nextP.month - 1, nextP.day);
    const dayDelta = Math.round((nextDay - origDay) / (24 * 60 * 60 * 1000));
    return { date: nextDate, hhmm: nextHHMM, dayDelta };
  } catch {
    return { date: dateIso, hhmm, dayDelta: 0 };
  }
}

export function formatTimeZoneShort(tz: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      timeZoneName: 'short',
    }).formatToParts(new Date());
    const abbr = parts.find((p) => p.type === 'timeZoneName')?.value;
    const city = tz.split('/').pop()?.replace(/_/g, ' ') ?? tz;
    return abbr ? `${city} (${abbr})` : city;
  } catch {
    return tz;
  }
}

export function formatCustomSlotLabel(
  slot: CustomSlotOption,
  locale: Locale = 'ja',
  fromTz?: string,
  displayTz?: string,
): string {
  const sep = formatRangeSeparator(locale);
  let dateStr = formatDateShortJa(slot.date, locale);
  let timeStr = '';
  if (slot.start && slot.end) {
    if (fromTz && displayTz && fromTz !== displayTz) {
      const s = convertWallClock(slot.date, slot.start, fromTz, displayTz);
      const e = convertWallClock(slot.date, slot.end, fromTz, displayTz);
      dateStr = formatDateShortJa(s.date, locale);
      timeStr = `${s.hhmm}${sep}${e.hhmm}`;
    } else {
      timeStr = `${slot.start}${sep}${slot.end}`;
    }
  } else if (slot.start) {
    if (fromTz && displayTz && fromTz !== displayTz) {
      const s = convertWallClock(slot.date, slot.start, fromTz, displayTz);
      dateStr = formatDateShortJa(s.date, locale);
      timeStr = `${s.hhmm}${sep}`;
    } else {
      timeStr = `${slot.start}${sep}`;
    }
  }
  const parts = [dateStr, timeStr, slot.label].filter(Boolean);
  return parts.join(' ');
}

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

export function isWeekdayKey(raw: string): boolean {
  return /^dow:[1-7]$/.test(raw);
}

export function getWeekdayIndex(raw: string): number {
  const m = raw.match(/^dow:([1-7])$/);
  return m ? Number(m[1]) - 1 : 0; // 0 = Mon .. 6 = Sun
}

export function extractSlotDatePart(slotKey: string): string {
  const idx = slotKey.search(/[T@#]/);
  return idx === -1 ? slotKey : slotKey.slice(0, idx);
}

/** Map a recurring weekday key ("dow:1".."dow:7") onto the canonical ref week (2027-01-04 is Monday) */
function weekdayKeyToRefIso(dowKey: string): string {
  const idx = getWeekdayIndex(dowKey);
  return toIsoDate(2027, 1, 4 + idx);
}

function isoToWeekdayKey(iso: string): string {
  const { year, month, day } = parseIsoDate(iso);
  const d = new Date(year, month - 1, day);
  const monBased = (d.getDay() + 6) % 7; // 0=Mon..6=Sun
  return `dow:${monBased + 1}`;
}

/** Resolve a recurring weekday key to the next upcoming calendar date (for calendar export) */
export function nextDateForWeekdayKey(dowKey: string, fromDate = new Date()): string {
  const targetMonBased = getWeekdayIndex(dowKey); // 0=Mon..6=Sun
  const todayMonBased = (fromDate.getDay() + 6) % 7;
  let delta = (targetMonBased - todayMonBased + 7) % 7;
  if (delta === 0) delta = 7;
  const d = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate() + delta);
  return toIsoDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

export function formatWeekdayLong(dowKey: string, locale: Locale = 'ja'): string {
  const idx = getWeekdayIndex(dowKey);
  const short = getWeekdays(locale)[idx] ?? '';
  if (locale === 'ja') return `毎週${short}曜`;
  if (locale === 'zh' || locale === 'zh-TW') return `每周${short}`;
  if (locale === 'ko') return `매주 ${short}요일`;
  const enFull = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const esFull = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  return locale === 'es' ? esFull[idx] ?? short : enFull[idx] ?? short;
}

export function formatDateJa(iso: string, locale: Locale = 'ja'): string {
  if (isWeekdayKey(iso)) return formatWeekdayLong(iso, locale);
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
  if (isWeekdayKey(iso)) {
    const idx = getWeekdayIndex(iso);
    const short = getWeekdays(locale)[idx] ?? '';
    if (locale === 'ja') return `${short}曜`;
    if (locale === 'zh' || locale === 'zh-TW') return `周${short}`;
    if (locale === 'ko') return `${short}요일`;
    return short;
  }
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
  if (isWeekdayKey(iso)) {
    const idx = getWeekdayIndex(iso);
    const short = getWeekdays(locale)[idx] ?? '';
    if (locale === 'ja') return { md: `${short}曜`, dow: '毎週' };
    if (locale === 'zh' || locale === 'zh-TW') return { md: `周${short}`, dow: '每周' };
    if (locale === 'ko') return { md: `${short}요일`, dow: '매주' };
    return { md: short, dow: locale === 'es' ? 'Sem.' : 'Weekly' };
  }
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
  granularity: 'date' | 'period' | 'time' | 'custom',
  date: string,
  rowId?: string,
): string {
  if (granularity === 'date') return date;
  if (granularity === 'period') return `${date}@${rowId ?? ''}`;
  if (granularity === 'custom') return `${date}#${rowId ?? ''}`;
  return `${date}T${rowId ?? '09:00'}`;
}

export function getAllValidSlotKeys(event: PollEvent): string[] {
  if (event.granularity === 'date') {
    return event.candidateDates;
  }
  if (event.granularity === 'custom') {
    return (event.timeConfig.customSlots ?? []).map((s) =>
      makeSlotKey('custom', s.date, s.id),
    );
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
  displayTimeZone?: string,
): string {
  const sep = formatRangeSeparator(locale);
  const fromTz = event.timeZone || 'Asia/Tokyo';
  const toTz = displayTimeZone || fromTz;

  if (event.granularity === 'date') {
    return formatDateJa(slotKey, locale);
  }
  if (event.granularity === 'custom') {
    const [date, cid] = slotKey.split('#');
    const slot = event.timeConfig.customSlots?.find(
      (s) => s.id === cid && s.date === date,
    );
    if (slot) {
      return formatCustomSlotLabel(slot, locale, fromTz, toTz);
    }
    return formatDateJa(date, locale);
  }
  if (event.granularity === 'period') {
    const [date, pid] = slotKey.split('@');
    const period = event.timeConfig.periods.find((p) => p.id === pid);
    let shownDate = date;
    let timeText = period?.start && period?.end ? `${period.start}–${period.end}` : '';
    if (period?.start && period?.end && fromTz !== toTz) {
      const refDate = isWeekdayKey(date) ? weekdayKeyToRefIso(date) : date;
      const s = convertWallClock(refDate, period.start, fromTz, toTz);
      const e = convertWallClock(refDate, period.end, fromTz, toTz);
      shownDate = isWeekdayKey(date) ? isoToWeekdayKey(s.date) : s.date;
      timeText = `${s.hhmm}–${e.hhmm}`;
    }
    const suffix = period
      ? timeText
        ? locale === 'ja' || locale === 'zh' || locale === 'zh-TW'
          ? `${period.label}（${timeText}）`
          : `${period.label} (${timeText})`
        : period.label
      : pid;
    return `${formatDateJa(shownDate, locale)} ${suffix}`;
  }
  // time mode: either "<date>THH:MM" or merged "<date>THH:MM~HH:MM"
  const [date, timePart = ''] = slotKey.split('T');
  if (timePart.includes('~')) {
    const [s, e] = timePart.split('~');
    if (fromTz !== toTz) {
      const refDate = isWeekdayKey(date) ? weekdayKeyToRefIso(date) : date;
      const cs = convertWallClock(refDate, s, fromTz, toTz);
      const ce = convertWallClock(refDate, e, fromTz, toTz);
      const shownDate = isWeekdayKey(date) ? isoToWeekdayKey(cs.date) : cs.date;
      return `${formatDateJa(shownDate, locale)} ${cs.hhmm}${sep}${ce.hhmm}`;
    }
    return `${formatDateJa(date, locale)} ${s}${sep}${e}`;
  }
  const startMin = hhmmToMinutes(timePart);
  const endMin = startMin + event.timeConfig.stepMinutes;
  const endStr = minutesToHHMM(endMin);
  if (fromTz !== toTz) {
    const refDate = isWeekdayKey(date) ? weekdayKeyToRefIso(date) : date;
    const cs = convertWallClock(refDate, timePart, fromTz, toTz);
    const ce = convertWallClock(refDate, endStr, fromTz, toTz);
    const shownDate = isWeekdayKey(date) ? isoToWeekdayKey(cs.date) : cs.date;
    return `${formatDateJa(shownDate, locale)} ${cs.hhmm}${sep}${ce.hhmm}`;
  }
  return `${formatDateJa(date, locale)} ${timePart}${sep}${endStr}`;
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
    const date = extractSlotDatePart(key);
    const preferred: PollResponse[] = [];
    const ok: PollResponse[] = [];
    const maybe: PollResponse[] = [];
    const unavailable: PollResponse[] = [];

    for (const r of event.responses) {
      const m = r.marks[key];
      if (m === 'preferred') {
        preferred.push(r);
        ok.push(r);
      } else if (m === 'ok') {
        ok.push(r);
      } else if (m === 'maybe') {
        maybe.push(r);
      } else {
        unavailable.push(r);
      }
    }

    // preferred counts as full OK plus a tie-breaker preference bonus (+0.12)
    const score = ok.length + preferred.length * 0.12 + maybe.length * 0.45;
    const ratio = totalRespondents > 0 ? Math.min(1, (ok.length + maybe.length * 0.45) / totalRespondents) : 0;

    map.set(key, {
      key,
      date,
      preferred,
      ok,
      maybe,
      unavailable,
      preferredCount: preferred.length,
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
  displayTimeZone?: string,
): CandidateBlock[] {
  const aggMap = computeSlotAggregates(event);
  const sep = formatRangeSeparator(locale);
  const fromTz = event.timeZone || 'Asia/Tokyo';
  const toTz = displayTimeZone || fromTz;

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

  if (event.granularity === 'custom') {
    return Array.from(aggMap.values())
      .filter((d) => d.totalAvailable > 0)
      .sort((a, b) => {
        if (b.okCount !== a.okCount) return b.okCount - a.okCount;
        if (b.totalAvailable !== a.totalAvailable) return b.totalAvailable - a.totalAvailable;
        return a.key.localeCompare(b.key);
      })
      .slice(0, limit)
      .map((d) => {
        const [date, cid] = d.key.split('#');
        const slot = event.timeConfig.customSlots?.find(
          (s) => s.id === cid && s.date === date,
        );
        return {
          id: d.key,
          date: d.date,
          slotKeys: [d.key],
          label: slot
            ? formatCustomSlotLabel(slot, locale, fromTz, toTz)
            : formatDateShortJa(d.date, locale),
          ok: d.ok,
          maybe: d.maybe,
          okCount: d.okCount,
          maybeCount: d.maybeCount,
          totalAvailable: d.totalAvailable,
          score: d.score,
        };
      });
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
        let dateStr = formatDateShortJa(d.date, locale);
        let shortTime = period?.start && period?.end ? `${period.start}–${period.end}` : pLabel;
        if (period?.start && period?.end && fromTz !== toTz) {
          const cs = convertWallClock(d.date, period.start, fromTz, toTz);
          const ce = convertWallClock(d.date, period.end, fromTz, toTz);
          dateStr = formatDateShortJa(cs.date, locale);
          shortTime = `${cs.hhmm}–${ce.hhmm}`;
        }
        return {
          id: d.key,
          date: d.date,
          slotKeys: [d.key],
          label: `${dateStr} ${pLabel}`,
          shortTimeLabel: shortTime,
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
      let displayDate = formatDateShortJa(date, locale);
      let displayRange = `${startStr}${sep}${endStr}`;
      if (fromTz !== toTz) {
        const refDate = isWeekdayKey(date) ? weekdayKeyToRefIso(date) : date;
        const cs = convertWallClock(refDate, startStr, fromTz, toTz);
        const ce = convertWallClock(refDate, endStr, fromTz, toTz);
        displayDate = formatDateShortJa(
          isWeekdayKey(date) ? isoToWeekdayKey(cs.date) : cs.date,
          locale,
        );
        displayRange = `${cs.hhmm}${sep}${ce.hhmm}`;
      }
      blocks.push({
        id,
        date,
        slotKeys: run.keys,
        label: `${displayDate} ${displayRange}`,
        shortTimeLabel: displayRange,
        startMinute: run.startMin,
        endMinute: run.endMin,
        preferred: run.agg.preferred,
        ok: run.agg.ok,
        maybe: run.agg.maybe,
        preferredCount: run.agg.preferredCount,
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
      if ((b.preferredCount ?? 0) !== (a.preferredCount ?? 0)) {
        return (b.preferredCount ?? 0) - (a.preferredCount ?? 0);
      }
      if (b.totalAvailable !== a.totalAvailable) return b.totalAvailable - a.totalAvailable;
      const durA = (a.endMinute ?? 0) - (a.startMinute ?? 0);
      const durB = (b.endMinute ?? 0) - (b.startMinute ?? 0);
      if (durB !== durA) return durB - durA;
      return a.id.localeCompare(b.id);
    })
    .slice(0, limit);
}

/**
 * Sliding-window contiguous duration finder for 'time' polls.
 * Finds the best contiguous N-minute blocks where each counted person is available across EVERY slot in the window.
 */
export function getTopDurationBlocks(
  event: PollEvent,
  durationMinutes: number,
  limit = 5,
  locale: Locale = 'ja',
  displayTimeZone?: string,
  requiredMemberIds?: Set<string>,
): { blocks: CandidateBlock[]; qualifyingSlotScores: Map<string, number> } {
  const qualifyingSlotScores = new Map<string, number>();
  if (event.granularity !== 'time' || durationMinutes <= 0) {
    return { blocks: [], qualifyingSlotScores };
  }

  const step = event.timeConfig.stepMinutes || 60;
  const slotsNeeded = Math.max(1, Math.ceil(durationMinutes / step));
  const rows = buildTimeRows('time', event.timeConfig, locale);
  const sep = formatRangeSeparator(locale);
  const fromTz = event.timeZone || 'Asia/Tokyo';
  const toTz = displayTimeZone || fromTz;
  const totalResp = event.responses.length;

  const blocks: CandidateBlock[] = [];

  for (const date of event.candidateDates) {
    for (let i = 0; i <= rows.length - slotsNeeded; i++) {
      const slice = rows.slice(i, i + slotsNeeded);
      const keys = slice.map((r) => makeSlotKey('time', date, r.id));

      const preferred: PollResponse[] = [];
      const ok: PollResponse[] = [];
      const maybe: PollResponse[] = [];

      for (const resp of event.responses) {
        let allPreferred = true;
        let allOk = true;
        let allAvail = true;
        for (const k of keys) {
          const m = resp.marks[k];
          if (m !== 'preferred') allPreferred = false;
          if (m !== 'ok' && m !== 'preferred') allOk = false;
          if (!m) {
            allAvail = false;
            break;
          }
        }
        if (!allAvail) continue;
        if (allOk) {
          ok.push(resp);
          if (allPreferred) preferred.push(resp);
        } else {
          maybe.push(resp);
        }
      }

      if (requiredMemberIds && requiredMemberIds.size > 0) {
        const okIds = new Set(ok.map((r) => r.id));
        let allReq = true;
        for (const reqId of requiredMemberIds) {
          if (!okIds.has(reqId)) {
            allReq = false;
            break;
          }
        }
        if (!allReq) continue;
      }

      const totalAvailable = ok.length + maybe.length;
      if (totalAvailable === 0) continue;

      const score = ok.length + preferred.length * 0.12 + maybe.length * 0.45;
      const ratio = totalResp > 0 ? Math.min(1, (ok.length + maybe.length * 0.45) / totalResp) : 0;
      for (const k of keys) {
        const prev = qualifyingSlotScores.get(k) ?? 0;
        if (ratio > prev) qualifyingSlotScores.set(k, ratio);
      }

      const startMin = slice[0].startMinute ?? 0;
      const endMin = slice[slice.length - 1].endMinute ?? startMin + slotsNeeded * step;
      const startStr = minutesToHHMM(startMin);
      const endStr = minutesToHHMM(endMin);
      const id = keys.length === 1 ? keys[0] : `${date}T${startStr}~${endStr}`;

      let displayDate = formatDateShortJa(date, locale);
      let displayRange = `${startStr}${sep}${endStr}`;
      if (fromTz !== toTz) {
        const refDate = isWeekdayKey(date) ? weekdayKeyToRefIso(date) : date;
        const cs = convertWallClock(refDate, startStr, fromTz, toTz);
        const ce = convertWallClock(refDate, endStr, fromTz, toTz);
        displayDate = formatDateShortJa(
          isWeekdayKey(date) ? isoToWeekdayKey(cs.date) : cs.date,
          locale,
        );
        displayRange = `${cs.hhmm}${sep}${ce.hhmm}`;
      }

      blocks.push({
        id,
        date,
        slotKeys: keys,
        label: `${displayDate} ${displayRange}`,
        shortTimeLabel: displayRange,
        startMinute: startMin,
        endMinute: endMin,
        preferred,
        ok,
        maybe,
        preferredCount: preferred.length,
        okCount: ok.length,
        maybeCount: maybe.length,
        totalAvailable,
        score,
      });
    }
  }

  blocks.sort((a, b) => {
    if (b.okCount !== a.okCount) return b.okCount - a.okCount;
    if ((b.preferredCount ?? 0) !== (a.preferredCount ?? 0)) {
      return (b.preferredCount ?? 0) - (a.preferredCount ?? 0);
    }
    if (b.totalAvailable !== a.totalAvailable) return b.totalAvailable - a.totalAvailable;
    return a.id.localeCompare(b.id);
  });

  // Deduplicate overlapping windows that have identical dates and lower/equal counts when picking top N
  const picked: CandidateBlock[] = [];
  for (const cand of blocks) {
    if (picked.length >= limit) break;
    const overlapsBetter = picked.some(
      (p) =>
        p.date === cand.date &&
        (p.startMinute ?? 0) < (cand.endMinute ?? 0) &&
        (cand.startMinute ?? 0) < (p.endMinute ?? 0) &&
        p.okCount >= cand.okCount,
    );
    if (!overlapsBetter) picked.push(cand);
  }

  return { blocks: picked, qualifyingSlotScores };
}

function parseCalendarRange(
  event: PollEvent,
  slotKey: string,
): { allDay: boolean; start: string; end: string; isoStart: string; isoEnd: string; fileTag: string; recurring: boolean } {
  const rawDate = extractSlotDatePart(slotKey);
  const recurring = isWeekdayKey(rawDate);
  const resolvedIso = recurring ? nextDateForWeekdayKey(rawDate) : rawDate;

  if (event.granularity === 'date') {
    const { year, month, day } = parseIsoDate(resolvedIso);
    const start = `${year}${pad2(month)}${pad2(day)}`;
    const next = new Date(year, month - 1, day + 1);
    const end = `${next.getFullYear()}${pad2(next.getMonth() + 1)}${pad2(next.getDate())}`;
    const isoEnd = toIsoDate(next.getFullYear(), next.getMonth() + 1, next.getDate());
    return { allDay: true, start, end, isoStart: resolvedIso, isoEnd, fileTag: resolvedIso, recurring };
  }

  const { year, month, day } = parseIsoDate(resolvedIso);
  const ymd = `${year}${pad2(month)}${pad2(day)}`;

  let startMin: number | undefined;
  let endMin: number | undefined;

  if (event.granularity === 'custom') {
    const [, cid] = slotKey.split('#');
    const slot = event.timeConfig.customSlots?.find(
      (s) => s.id === cid && s.date === rawDate,
    );
    if (slot?.start) {
      startMin = hhmmToMinutes(slot.start);
      endMin = slot.end ? hhmmToMinutes(slot.end) : Math.min(24 * 60, startMin + 60);
    }
  } else if (event.granularity === 'period') {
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
    const isoEnd = toIsoDate(next.getFullYear(), next.getMonth() + 1, next.getDate());
    return { allDay: true, start: ymd, end, isoStart: resolvedIso, isoEnd, fileTag: resolvedIso, recurring };
  }

  const fmtTime = (mins: number) => `${pad2(Math.floor(mins / 60))}${pad2(mins % 60)}00`;
  const fmtIsoTime = (mins: number) => `${pad2(Math.floor(mins / 60))}:${pad2(mins % 60)}:00`;
  return {
    allDay: false,
    start: `${ymd}T${fmtTime(startMin)}`,
    end: `${ymd}T${fmtTime(endMin)}`,
    isoStart: `${resolvedIso}T${fmtIsoTime(startMin)}`,
    isoEnd: `${resolvedIso}T${fmtIsoTime(endMin)}`,
    fileTag: `${resolvedIso}_${pad2(Math.floor(startMin / 60))}${pad2(startMin % 60)}`,
    recurring,
  };
}

export function buildGoogleCalendarUrl(event: PollEvent, slotKey: string): string {
  const range = parseCalendarRange(event, slotKey);
  const tz = event.timeZone || 'Asia/Tokyo';
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${range.start}/${range.end}`,
    details: event.description,
    ctz: tz,
  });
  if (event.location) params.set('location', event.location);
  if (range.recurring) params.set('recur', 'RRULE:FREQ=WEEKLY');
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildOutlookCalendarUrl(event: PollEvent, slotKey: string): string {
  const range = parseCalendarRange(event, slotKey);
  const params = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: event.title,
    startdt: range.isoStart,
    enddt: range.isoEnd,
    body: event.description,
  });
  if (range.allDay) params.set('allday', 'true');
  if (event.location) params.set('location', event.location);
  return `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
}

function escapeIcsText(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function downloadIcsFile(event: PollEvent, slotKey: string): void {
  const range = parseCalendarRange(event, slotKey);
  const tz = event.timeZone || 'Asia/Tokyo';
  const uid = `${range.fileTag}-${Math.random().toString(36).slice(2, 8)}@norn.lingmulongtai.dev`;

  const dtLines = range.allDay
    ? [`DTSTART;VALUE=DATE:${range.start}`, `DTEND;VALUE=DATE:${range.end}`]
    : [
        `DTSTART;TZID=${tz}:${range.start}`,
        `DTEND;TZID=${tz}:${range.end}`,
      ];

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//norn//Schedule//JA',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    ...dtLines,
    ...(range.recurring ? ['RRULE:FREQ=WEEKLY'] : []),
    `SUMMARY:${escapeIcsText(event.title)}`,
    `DESCRIPTION:${escapeIcsText(event.description)}`,
    ...(event.location ? [`LOCATION:${escapeIcsText(event.location)}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${event.title.replace(/[\\/:*?"<>|]/g, '_')}_${range.fileTag}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Export a respondent's OK/preferred slots as tentative "[仮]" calendar holds (.ics) */
export function downloadTentativeHoldsIcs(
  event: PollEvent,
  marks: Record<string, string>,
  prefix = '[仮]',
): number {
  const okKeys = Object.entries(marks)
    .filter(([, v]) => v === 'ok' || v === 'preferred')
    .map(([k]) => k)
    .sort();
  if (okKeys.length === 0) return 0;

  const tz = event.timeZone || 'Asia/Tokyo';
  const vevents: string[] = [];

  for (const key of okKeys.slice(0, 40)) {
    const range = parseCalendarRange(event, key);
    const uid = `hold-${range.fileTag}-${Math.random().toString(36).slice(2, 7)}@norn.lingmulongtai.dev`;
    const dtLines = range.allDay
      ? [`DTSTART;VALUE=DATE:${range.start}`, `DTEND;VALUE=DATE:${range.end}`]
      : [`DTSTART;TZID=${tz}:${range.start}`, `DTEND;TZID=${tz}:${range.end}`];
    vevents.push(
      [
        'BEGIN:VEVENT',
        `UID:${uid}`,
        ...dtLines,
        ...(range.recurring ? ['RRULE:FREQ=WEEKLY'] : []),
        'STATUS:TENTATIVE',
        `SUMMARY:${escapeIcsText(`${prefix} ${event.title}`)}`,
        `DESCRIPTION:${escapeIcsText(event.description)}`,
        ...(event.location ? [`LOCATION:${escapeIcsText(event.location)}`] : []),
        'END:VEVENT',
      ].join('\r\n'),
    );
  }

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//norn//Schedule//JA',
    ...vevents,
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${event.title.replace(/[\\/:*?"<>|]/g, '_')}_tentative.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return vevents.length;
}

/** Format live countdown until deadline in the event's authored timezone */
export function formatDeadlineCountdown(
  deadline: string | null,
  timeZone: string,
  locale: Locale = 'ja',
  nowMs = Date.now(),
): { text: string; urgent: boolean; expired: boolean } | null {
  if (!deadline) return null;
  const datePart = deadline.slice(0, 10);
  const timePart = deadline.length >= 16 && deadline[10] === 'T' ? deadline.slice(11, 16) : '23:59';
  const targetMs = zonedWallClockToUtcMs(
    datePart,
    hhmmToMinutes(timePart),
    timeZone || 'Asia/Tokyo',
  );
  const diffMs = targetMs - nowMs;

  if (diffMs <= 0) {
    return {
      text: locale === 'ja' ? '締切済み' : 'Closed',
      urgent: false,
      expired: true,
    };
  }

  const totalMins = Math.ceil(diffMs / 60000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;

  if (days >= 2) {
    return {
      text: locale === 'ja' ? `あと ${days}日` : `${days}d left`,
      urgent: false,
      expired: false,
    };
  }
  if (days === 1) {
    return {
      text: locale === 'ja' ? `あと 1日${hours > 0 ? `${hours}時間` : ''}` : `1d ${hours}h left`,
      urgent: false,
      expired: false,
    };
  }
  if (hours >= 1) {
    return {
      text: locale === 'ja' ? `あと ${hours}時間${mins}分` : `${hours}h ${mins}m left`,
      urgent: hours < 6,
      expired: false,
    };
  }
  return {
    text: locale === 'ja' ? `あと ${mins}分` : `${mins}m left`,
    urgent: true,
    expired: false,
  };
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
  const tz = event.timeZone || 'Asia/Tokyo';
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
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
    const curDate = `${get('year')}-${get('month')}-${get('day')}`;
    const rawH = get('hour');
    const curDT = `${curDate}T${rawH === '24' ? '00' : rawH}:${get('minute')}`;
    if (event.deadline.length >= 16 && event.deadline[10] === 'T') {
      return curDT > event.deadline.slice(0, 16);
    }
    return curDate > event.deadline.slice(0, 10);
  } catch {
    return false;
  }
}

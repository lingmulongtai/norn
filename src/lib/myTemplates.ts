import type { Availability, PollEvent } from '../types';
import {
  buildTimeRows,
  extractSlotDatePart,
  getAllValidSlotKeys,
  getWeekdayIndex,
  isWeekdayKey,
  makeSlotKey,
  parseIsoDate,
} from './dates';

const TEMPLATE_KEY = 'norn_my_availability_template_v1';

export interface WeeklyAvailabilityTemplate {
  /** Mon(0)..Sun(6) -> available date-level flag */
  days: Record<number, Availability>;
  /** "<dow0..6>|<HH:MM>" -> Availability (30m/15m/60m wall-clock slot) */
  times: Record<string, Availability>;
  /** "<dow0..6>|<periodId>" -> Availability */
  periods: Record<string, Availability>;
  updatedAt: string;
}

function getDow0FromDatePart(datePart: string): number {
  if (isWeekdayKey(datePart)) return getWeekdayIndex(datePart);
  const { year, month, day } = parseIsoDate(datePart);
  const d = new Date(year, month - 1, day);
  return (d.getDay() + 6) % 7; // 0=Mon..6=Sun
}

export function loadMyTemplate(): WeeklyAvailabilityTemplate | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(TEMPLATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WeeklyAvailabilityTemplate;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveMarksAsMyTemplate(
  event: PollEvent,
  marks: Record<string, Availability>,
): WeeklyAvailabilityTemplate {
  const existing = loadMyTemplate() ?? {
    days: {},
    times: {},
    periods: {},
    updatedAt: new Date().toISOString(),
  };
  const next: WeeklyAvailabilityTemplate = {
    days: { ...existing.days },
    times: { ...existing.times },
    periods: { ...existing.periods },
    updatedAt: new Date().toISOString(),
  };

  for (const [key, val] of Object.entries(marks)) {
    const datePart = extractSlotDatePart(key);
    const dow = getDow0FromDatePart(datePart);
    if (event.granularity === 'date') {
      next.days[dow] = val;
    } else if (event.granularity === 'period') {
      const [, pid] = key.split('@');
      if (pid) next.periods[`${dow}|${pid}`] = val;
    } else if (event.granularity === 'time') {
      const [, hhmm] = key.split('T');
      if (hhmm) next.times[`${dow}|${hhmm}`] = val;
    }
  }

  try {
    window.localStorage.setItem(TEMPLATE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function applyMyTemplateToEvent(
  event: PollEvent,
  template: WeeklyAvailabilityTemplate,
): Record<string, Availability> {
  const next: Record<string, Availability> = {};
  const clampVal = (v: Availability): Availability => {
    if (v === 'preferred' && !event.allowPreferred) return 'ok';
    if (v === 'maybe' && !event.allowMaybe) return 'ok';
    return v;
  };

  if (event.granularity === 'date') {
    const valid = getAllValidSlotKeys(event);
    for (const dateKey of valid) {
      const dow = getDow0FromDatePart(dateKey);
      const saved = template.days[dow];
      if (saved) next[dateKey] = clampVal(saved);
    }
    return next;
  }

  if (event.granularity === 'period') {
    const rows = buildTimeRows('period', event.timeConfig);
    for (const dateKey of event.candidateDates) {
      const dow = getDow0FromDatePart(dateKey);
      for (const row of rows) {
        const saved = template.periods[`${dow}|${row.id}`] ?? template.days[dow];
        if (saved) next[makeSlotKey('period', dateKey, row.id)] = clampVal(saved);
      }
    }
    return next;
  }

  if (event.granularity === 'time') {
    const rows = buildTimeRows('time', event.timeConfig);
    for (const dateKey of event.candidateDates) {
      const dow = getDow0FromDatePart(dateKey);
      for (const row of rows) {
        const exact = template.times[`${dow}|${row.id}`];
        // Also match nearest hour slot if saved at 60m and applied to 30m/15m
        const hourFallback = template.times[`${dow}|${row.id.slice(0, 2)}:00`];
        const saved = exact ?? hourFallback;
        if (saved) next[makeSlotKey('time', dateKey, row.id)] = clampVal(saved);
      }
    }
    return next;
  }

  // Custom slots: match by weekday + start time or weekday fallback
  for (const slot of event.timeConfig.customSlots ?? []) {
    const dow = getDow0FromDatePart(slot.date);
    const exact = slot.start ? template.times[`${dow}|${slot.start}`] : undefined;
    const saved = exact ?? template.days[dow];
    if (saved) next[makeSlotKey('custom', slot.date, slot.id)] = clampVal(saved);
  }
  return next;
}

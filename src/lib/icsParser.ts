export interface ExternalCalendarEvent {
  id: string;
  title: string;
  /** Local timestamp in ms (inclusive) */
  startMs: number;
  /** Local timestamp in ms (exclusive) */
  endMs: number;
  allDay: boolean;
  /** Source label e.g. "Googleカレンダー" / "iCal URL" / "schedule.ics" */
  source: string;
}

const WEEKDAY_MAP: Record<string, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
};

function unfoldIcsLines(raw: string): string[] {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = normalized.split('\n');
  const unfolded: string[] = [];
  for (const line of rawLines) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += line.slice(1);
    } else {
      unfolded.push(line);
    }
  }
  return unfolded;
}

function unescapeIcsText(text: string): string {
  return text
    .replace(/\\n/gi, ' ')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

function parseIcsDateValue(
  rawValue: string,
  params: string,
): { ms: number; allDay: boolean } | null {
  const v = rawValue.trim();
  // All-day: YYYYMMDD
  const dateOnly = v.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnly || params.toUpperCase().includes('VALUE=DATE')) {
    const m = v.match(/^(\d{4})(\d{2})(\d{2})/);
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0);
    return { ms: d.getTime(), allDay: true };
  }

  // Date-time: YYYYMMDDTHHMMSS(Z)?
  const dt = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
  if (!dt) return null;
  const year = Number(dt[1]);
  const month = Number(dt[2]) - 1;
  const day = Number(dt[3]);
  const hour = Number(dt[4]);
  const min = Number(dt[5]);
  const sec = Number(dt[6] ?? '0');
  const isUtc = Boolean(dt[7]);

  if (isUtc) {
    return { ms: Date.UTC(year, month, day, hour, min, sec), allDay: false };
  }
  // Floating or TZID (assume user's local timezone / Asia/Tokyo for Japanese calendars)
  return { ms: new Date(year, month, day, hour, min, sec).getTime(), allDay: false };
}

function parseIsoDurationMs(raw: string): number {
  const m = raw
    .trim()
    .match(/^(-)?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i);
  if (!m) return 60 * 60 * 1000;
  const sign = m[1] ? -1 : 1;
  const weeks = Number(m[2] ?? 0);
  const days = Number(m[3] ?? 0);
  const hours = Number(m[4] ?? 0);
  const mins = Number(m[5] ?? 0);
  const secs = Number(m[6] ?? 0);
  return sign * (((weeks * 7 + days) * 24 + hours) * 3600 + mins * 60 + secs) * 1000;
}

interface ParsedRRule {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  interval: number;
  count?: number;
  untilMs?: number;
  byDay?: number[];
}

function parseRRule(raw: string): ParsedRRule | null {
  const parts: Record<string, string> = {};
  for (const token of raw.trim().split(';')) {
    const eq = token.indexOf('=');
    if (eq === -1) continue;
    parts[token.slice(0, eq).toUpperCase()] = token.slice(eq + 1).toUpperCase();
  }
  const freq = parts.FREQ as ParsedRRule['freq'] | undefined;
  if (!freq || !['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq)) return null;
  const interval = Math.max(1, Number(parts.INTERVAL ?? '1') || 1);
  const count = parts.COUNT ? Math.max(1, Number(parts.COUNT)) : undefined;
  let untilMs: number | undefined;
  if (parts.UNTIL) {
    const parsed = parseIcsDateValue(parts.UNTIL, '');
    if (parsed) {
      untilMs = parsed.allDay ? parsed.ms + 24 * 60 * 60 * 1000 - 1 : parsed.ms;
    }
  }
  let byDay: number[] | undefined;
  if (parts.BYDAY) {
    const mapped = parts.BYDAY.split(',')
      .map((code) => WEEKDAY_MAP[code.slice(-2)])
      .filter((d): d is number => d !== undefined);
    if (mapped.length > 0) byDay = Array.from(new Set(mapped)).sort((a, b) => a - b);
  }
  return { freq, interval, count, untilMs, byDay };
}

function expandEventInstances(
  base: ExternalCalendarEvent,
  rruleRaw: string | null,
  exdates: Set<number>,
  windowStartMs: number,
  windowEndMs: number,
): ExternalCalendarEvent[] {
  const duration = Math.max(base.allDay ? 24 * 60 * 60 * 1000 : 15 * 60 * 1000, base.endMs - base.startMs);

  const overlapsWindow = (s: number, e: number) => e > windowStartMs && s < windowEndMs;
  const isExcluded = (s: number) => {
    if (exdates.has(s)) return true;
    // Also check same calendar day for all-day EXDATEs
    if (base.allDay) {
      const d = new Date(s);
      const dayMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      if (exdates.has(dayMidnight)) return true;
    }
    return false;
  };

  if (!rruleRaw) {
    if (overlapsWindow(base.startMs, base.endMs) && !isExcluded(base.startMs)) {
      return [base];
    }
    return [];
  }

  const rule = parseRRule(rruleRaw);
  if (!rule) {
    return overlapsWindow(base.startMs, base.endMs) ? [base] : [];
  }

  const out: ExternalCalendarEvent[] = [];
  const hardEnd = rule.untilMs !== undefined ? Math.min(rule.untilMs, windowEndMs) : windowEndMs;
  const maxOccurrences = rule.count ?? 400;
  let emittedCount = 0;

  const startDate = new Date(base.startMs);
  const startHours = startDate.getHours();
  const startMins = startDate.getMinutes();
  const startSecs = startDate.getSeconds();

  const pushIfValid = (instStartMs: number) => {
    if (instStartMs < base.startMs) return true;
    if (instStartMs > hardEnd) return false;
    emittedCount++;
    if (emittedCount > maxOccurrences) return false;
    const instEndMs = instStartMs + duration;
    if (!isExcluded(instStartMs) && overlapsWindow(instStartMs, instEndMs)) {
      out.push({
        ...base,
        id: `${base.id}@${instStartMs}`,
        startMs: instStartMs,
        endMs: instEndMs,
      });
    }
    return emittedCount < maxOccurrences;
  };

  const MAX_ITER = 1200;

  if (rule.freq === 'DAILY') {
    for (let step = 0; step < MAX_ITER; step++) {
      const d = new Date(
        startDate.getFullYear(),
        startDate.getMonth(),
        startDate.getDate() + step * rule.interval,
        startHours,
        startMins,
        startSecs,
      );
      if (!pushIfValid(d.getTime())) break;
    }
  } else if (rule.freq === 'WEEKLY') {
    const days = rule.byDay ?? [startDate.getDay()];
    const weekStart = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate() - startDate.getDay(),
      startHours,
      startMins,
      startSecs,
    );
    let stopped = false;
    for (let w = 0; w < 300 && !stopped; w++) {
      for (const dow of days) {
        const d = new Date(
          weekStart.getFullYear(),
          weekStart.getMonth(),
          weekStart.getDate() + w * 7 * rule.interval + dow,
          startHours,
          startMins,
          startSecs,
        );
        if (d.getTime() < base.startMs) continue;
        if (!pushIfValid(d.getTime())) {
          stopped = true;
          break;
        }
      }
    }
  } else if (rule.freq === 'MONTHLY') {
    for (let m = 0; m < 120; m++) {
      const d = new Date(
        startDate.getFullYear(),
        startDate.getMonth() + m * rule.interval,
        startDate.getDate(),
        startHours,
        startMins,
        startSecs,
      );
      if (!pushIfValid(d.getTime())) break;
    }
  } else if (rule.freq === 'YEARLY') {
    for (let y = 0; y < 20; y++) {
      const d = new Date(
        startDate.getFullYear() + y * rule.interval,
        startDate.getMonth(),
        startDate.getDate(),
        startHours,
        startMins,
        startSecs,
      );
      if (!pushIfValid(d.getTime())) break;
    }
  }

  return out;
}

/**
 * Parse RFC 5545 iCalendar (.ics) text into busy ExternalCalendarEvent instances
 * within [windowStartMs, windowEndMs].
 */
export function parseIcsText(
  icsText: string,
  windowStartMs: number,
  windowEndMs: number,
  source: string,
  fallbackTitle = 'Busy',
): ExternalCalendarEvent[] {
  const lines = unfoldIcsLines(icsText);
  const events: ExternalCalendarEvent[] = [];

  let inEvent = false;
  let uid = '';
  let summary = '';
  let startParsed: { ms: number; allDay: boolean } | null = null;
  let endParsed: { ms: number; allDay: boolean } | null = null;
  let durationMs: number | null = null;
  let rrule: string | null = null;
  let exdates = new Set<number>();
  let transparent = false;
  let cancelled = false;
  let counter = 0;

  const reset = () => {
    uid = '';
    summary = '';
    startParsed = null;
    endParsed = null;
    durationMs = null;
    rrule = null;
    exdates = new Set<number>();
    transparent = false;
    cancelled = false;
  };

  for (const line of lines) {
    const upper = line.trim().toUpperCase();
    if (upper === 'BEGIN:VEVENT') {
      inEvent = true;
      reset();
      continue;
    }
    if (upper === 'END:VEVENT') {
      inEvent = false;
      if (startParsed && !transparent && !cancelled) {
        counter++;
        const startMs = startParsed.ms;
        const allDay = startParsed.allDay;
        let endMs = endParsed?.ms ?? null;
        if (endMs === null) {
          endMs =
            durationMs !== null
              ? startMs + durationMs
              : allDay
                ? startMs + 24 * 60 * 60 * 1000
                : startMs + 60 * 60 * 1000;
        }
        if (endMs <= startMs) {
          endMs = allDay ? startMs + 24 * 60 * 60 * 1000 : startMs + 30 * 60 * 1000;
        }

        const base: ExternalCalendarEvent = {
          id: uid || `ev-${counter}`,
          title: summary || fallbackTitle,
          startMs,
          endMs,
          allDay,
          source,
        };
        events.push(...expandEventInstances(base, rrule, exdates, windowStartMs, windowEndMs));
      }
      continue;
    }

    if (!inEvent) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const head = line.slice(0, colonIdx);
    const val = line.slice(colonIdx + 1);
    const semiIdx = head.indexOf(';');
    const propName = (semiIdx === -1 ? head : head.slice(0, semiIdx)).toUpperCase();
    const params = semiIdx === -1 ? '' : head.slice(semiIdx + 1);

    switch (propName) {
      case 'UID':
        uid = val.trim();
        break;
      case 'SUMMARY':
        summary = unescapeIcsText(val);
        break;
      case 'DTSTART':
        startParsed = parseIcsDateValue(val, params);
        break;
      case 'DTEND':
        endParsed = parseIcsDateValue(val, params);
        break;
      case 'DURATION':
        durationMs = parseIsoDurationMs(val);
        break;
      case 'RRULE':
        rrule = val.trim();
        break;
      case 'EXDATE':
        for (const item of val.split(',')) {
          const ex = parseIcsDateValue(item, params);
          if (ex) exdates.add(ex.ms);
        }
        break;
      case 'TRANSP':
        if (val.trim().toUpperCase() === 'TRANSPARENT') transparent = true;
        break;
      case 'STATUS':
        if (val.trim().toUpperCase() === 'CANCELLED') cancelled = true;
        break;
      default:
        break;
    }
  }

  return events.sort((a, b) => a.startMs - b.startMs);
}

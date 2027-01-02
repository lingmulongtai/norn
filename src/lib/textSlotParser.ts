import type { CustomSlotOption } from '../types';
import { pad2, toIsoDate } from './dates';

const EN_MONTHS: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function inferYear(month: number, day: number, now: Date): number {
  const curY = now.getFullYear();
  const curM = now.getMonth() + 1;
  const curD = now.getDate();
  // If date is > 2 months in the past, assume next year
  if (month < curM - 1 || (month === curM - 1 && day < curD)) {
    return curY + 1;
  }
  return curY;
}

function normalizeTimeToken(hStr: string, mStr?: string): string | undefined {
  const h = Number(hStr);
  const m = mStr ? Number(mStr) : 0;
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 24 || m < 0 || m > 59) {
    return undefined;
  }
  if (h === 24 && m > 0) return undefined;
  return `${pad2(h)}:${pad2(m)}`;
}

function makeSlotId(seedIdx: number): string {
  return `p-${Date.now().toString(36).slice(-4)}${seedIdx.toString(36)}${Math.random().toString(36).slice(2, 4)}`;
}

/**
 * Parse Chouseisan-style multi-line Japanese / English schedule text into structured CustomSlotOption[].
 * Examples:
 * - "5/10(土) 19:00-21:00 1次会"
 * - "2027/5/12 18:30〜 渋谷"
 * - "5月15日 14時〜16時半"
 * - "May 18 14:00-16:00 Online"
 */
export function parseTextToCustomSlots(
  rawText: string,
  defaults: { start?: string; end?: string } = {},
  now = new Date(),
): CustomSlotOption[] {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim().replace(/^[・•\-*●○◎▶︎▷]\s*/, ''))
    .filter(Boolean);

  const parsed: CustomSlotOption[] = [];

  for (let idx = 0; idx < lines.length && parsed.length < 40; idx++) {
    let rest = lines[idx];
    let year: number | null = null;
    let month: number | null = null;
    let day: number | null = null;

    // 1. YYYY/MM/DD or YYYY-MM-DD or YYYY年M月D日
    const ymdMatch = rest.match(
      /(?:^|\s)(20\d{2})\s*[/\-年.]\s*(\d{1,2})\s*[/\-月.]\s*(\d{1,2})日?/,
    );
    if (ymdMatch) {
      year = Number(ymdMatch[1]);
      month = Number(ymdMatch[2]);
      day = Number(ymdMatch[3]);
      rest = rest.slice(0, ymdMatch.index) + ' ' + rest.slice((ymdMatch.index ?? 0) + ymdMatch[0].length);
    } else {
      // 2. M/D or M月D日
      const mdMatch = rest.match(/(?:^|\s)(\d{1,2})\s*(?:\/|月)\s*(\d{1,2})日?/);
      if (mdMatch) {
        month = Number(mdMatch[1]);
        day = Number(mdMatch[2]);
        year = inferYear(month, day, now);
        rest = rest.slice(0, mdMatch.index) + ' ' + rest.slice((mdMatch.index ?? 0) + mdMatch[0].length);
      } else {
        // 3. English "May 18" / "18 May"
        const enMatch = rest.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/);
        if (enMatch && EN_MONTHS[enMatch[1].toLowerCase()]) {
          month = EN_MONTHS[enMatch[1].toLowerCase()];
          day = Number(enMatch[2]);
          year = inferYear(month, day, now);
          rest = rest.slice(0, enMatch.index) + ' ' + rest.slice((enMatch.index ?? 0) + enMatch[0].length);
        }
      }
    }

    if (!year || !month || !day || month < 1 || month > 12 || day < 1 || day > 31) {
      continue;
    }

    // Validate real calendar date
    const testDate = new Date(year, month - 1, day);
    if (
      testDate.getFullYear() !== year ||
      testDate.getMonth() + 1 !== month ||
      testDate.getDate() !== day
    ) {
      continue;
    }

    const iso = toIsoDate(year, month, day);

    // Strip parenthesized weekday like (土), （火）, (Mon)
    rest = rest.replace(/[\(（]\s*[日月火水木金土A-Za-z]{1,3}\s*[\)）]/g, ' ');

    let start: string | undefined;
    let end: string | undefined;
    let openRange = false;

    // Match time range: "19:00-21:00", "19:00〜21:30", "19時〜21時半", "19:00~"
    const rangeMatch = rest.match(
      /(\d{1,2})(?::(\d{2})|時(?:(\d{1,2})分|(半))?)\s*(?:[~〜\-–ー]|から)\s*(?:(\d{1,2})(?::(\d{2})|時(?:(\d{1,2})分|(半))?))?/,
    );
    if (rangeMatch) {
      const sMin = rangeMatch[2] ?? rangeMatch[3] ?? (rangeMatch[4] ? '30' : '00');
      start = normalizeTimeToken(rangeMatch[1], sMin);
      if (rangeMatch[5]) {
        const eMin = rangeMatch[6] ?? rangeMatch[7] ?? (rangeMatch[8] ? '30' : '00');
        end = normalizeTimeToken(rangeMatch[5], eMin);
      } else {
        openRange = true;
      }
      rest =
        rest.slice(0, rangeMatch.index) +
        ' ' +
        rest.slice((rangeMatch.index ?? 0) + rangeMatch[0].length);
    } else {
      const singleMatch = rest.match(/(\d{1,2})(?::(\d{2})|時(?:(\d{1,2})分|(半))?)/);
      if (singleMatch) {
        const sMin = singleMatch[2] ?? singleMatch[3] ?? (singleMatch[4] ? '30' : '00');
        start = normalizeTimeToken(singleMatch[1], sMin);
        rest =
          rest.slice(0, singleMatch.index) +
          ' ' +
          rest.slice((singleMatch.index ?? 0) + singleMatch[0].length);
      }
    }

    if (start && !end) {
      const [sh, sm] = start.split(':').map(Number);
      const addMins = openRange ? 120 : 60;
      const totalEnd = Math.min(24 * 60, sh * 60 + sm + addMins);
      end = `${pad2(Math.floor(totalEnd / 60))}:${pad2(totalEnd % 60)}`;
    }

    const label = rest.replace(/\s+/g, ' ').trim().slice(0, 32) || undefined;

    parsed.push({
      id: makeSlotId(idx),
      date: iso,
      start: start ?? defaults.start,
      end: end ?? defaults.end,
      label,
    });
  }

  return parsed;
}

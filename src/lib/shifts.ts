import type { PollEvent, PollResponse } from '../types';
import {
  formatSlotKeyJa,
  getAllValidSlotKeys,
  hhmmToMinutes,
  isWeekdayKey,
  nextDateForWeekdayKey,
  pad2,
} from './dates';
import type { Locale } from './i18n';

export interface ShiftSlotStat {
  key: string;
  label: string;
  durationHours: number | null;
  required: number;
  assignedIds: string[];
  assigned: PollResponse[];
  preferredApplicants: PollResponse[];
  okApplicants: PollResponse[];
  maybeApplicants: PollResponse[];
  shortage: number;
  isFilled: boolean;
  isUnderApplied: boolean;
}

export interface ShiftStaffWorkload {
  response: PollResponse;
  assignedSlotKeys: string[];
  assignedCount: number;
  totalHours: number | null;
  maxShifts: number | null;
  overLimit: boolean;
}

export interface ShiftBoardStats {
  slots: ShiftSlotStat[];
  workloads: ShiftStaffWorkload[];
  workloadById: Map<string, ShiftStaffWorkload>;
  totalSlots: number;
  filledSlots: number;
  shortageSlots: number;
  totalMissingSeats: number;
  totalAssignedSeats: number;
  hasHours: boolean;
}

/** Compute real duration in hours for timed/period/custom slots; null for date-only slots. */
export function getSlotDurationHours(event: PollEvent, slotKey: string): number | null {
  if (event.granularity === 'date') return null;
  if (event.granularity === 'time') {
    return (event.timeConfig.stepMinutes || 60) / 60;
  }
  if (event.granularity === 'period') {
    const [, pid] = slotKey.split('@');
    const period = event.timeConfig.periods.find((p) => p.id === pid);
    if (period?.start && period?.end) {
      const diff = hhmmToMinutes(period.end) - hhmmToMinutes(period.start);
      if (diff > 0) return diff / 60;
    }
    return null;
  }
  if (event.granularity === 'custom') {
    const [date, cid] = slotKey.split('#');
    const slot = event.timeConfig.customSlots?.find((s) => s.date === date && s.id === cid);
    if (slot?.start && slot?.end) {
      const diff = hhmmToMinutes(slot.end) - hhmmToMinutes(slot.start);
      if (diff > 0) return diff / 60;
    }
    return null;
  }
  return null;
}

export function computeShiftBoardStats(
  event: PollEvent,
  locale: Locale = 'ja',
  displayTimeZone?: string,
): ShiftBoardStats {
  const validKeys = getAllValidSlotKeys(event);
  const slotKeys =
    validKeys.length > 0
      ? validKeys
      : Array.from(
          new Set([
            ...Object.keys(event.shiftAssignments ?? {}),
            ...event.responses.flatMap((r) => Object.keys(r.marks)),
          ]),
        ).sort();

  const required = Math.max(1, event.requiredHeadcount ?? 1);
  const respById = new Map<string, PollResponse>();
  for (const r of event.responses) respById.set(r.id, r);

  const assignments = event.shiftAssignments ?? {};
  const staffSlotMap = new Map<string, string[]>();
  const staffHoursMap = new Map<string, number>();
  for (const r of event.responses) {
    staffSlotMap.set(r.id, []);
    staffHoursMap.set(r.id, 0);
  }

  let hasHours = false;
  const slots: ShiftSlotStat[] = slotKeys.map((key) => {
    const durationHours = getSlotDurationHours(event, key);
    if (durationHours !== null) hasHours = true;

    const rawIds = assignments[key] ?? [];
    const seen = new Set<string>();
    const assignedIds: string[] = [];
    const assigned: PollResponse[] = [];
    for (const id of rawIds) {
      if (seen.has(id)) continue;
      const r = respById.get(id);
      if (!r) continue;
      seen.add(id);
      assignedIds.push(id);
      assigned.push(r);
      staffSlotMap.get(id)?.push(key);
      if (durationHours !== null) {
        staffHoursMap.set(id, (staffHoursMap.get(id) ?? 0) + durationHours);
      }
    }

    const preferredApplicants: PollResponse[] = [];
    const okApplicants: PollResponse[] = [];
    const maybeApplicants: PollResponse[] = [];
    for (const r of event.responses) {
      const m = r.marks[key];
      if (m === 'preferred') preferredApplicants.push(r);
      else if (m === 'ok') okApplicants.push(r);
      else if (m === 'maybe') maybeApplicants.push(r);
    }

    const shortage = Math.max(0, required - assigned.length);
    const totalOkApplicants = preferredApplicants.length + okApplicants.length;
    return {
      key,
      label: formatSlotKeyJa(event, key, locale, displayTimeZone),
      durationHours,
      required,
      assignedIds,
      assigned,
      preferredApplicants,
      okApplicants,
      maybeApplicants,
      shortage,
      isFilled: shortage === 0,
      isUnderApplied: totalOkApplicants < required,
    };
  });

  const workloads: ShiftStaffWorkload[] = event.responses.map((r) => {
    const assignedSlotKeys = staffSlotMap.get(r.id) ?? [];
    const assignedCount = assignedSlotKeys.length;
    const totalH = hasHours ? Math.round((staffHoursMap.get(r.id) ?? 0) * 10) / 10 : null;
    const maxShifts = r.maxShifts ?? null;
    return {
      response: r,
      assignedSlotKeys,
      assignedCount,
      totalHours: totalH,
      maxShifts,
      overLimit: Boolean(maxShifts && maxShifts > 0 && assignedCount > maxShifts),
    };
  });

  const workloadById = new Map<string, ShiftStaffWorkload>();
  for (const w of workloads) workloadById.set(w.response.id, w);

  let filledSlots = 0;
  let shortageSlots = 0;
  let totalMissingSeats = 0;
  let totalAssignedSeats = 0;
  for (const s of slots) {
    if (s.isFilled) filledSlots++;
    else {
      shortageSlots++;
      totalMissingSeats += s.shortage;
    }
    totalAssignedSeats += s.assigned.length;
  }

  return {
    slots,
    workloads,
    workloadById,
    totalSlots: slots.length,
    filledSlots,
    shortageSlots,
    totalMissingSeats,
    totalAssignedSeats,
    hasHours,
  };
}

/**
 * Fair greedy auto-assigner:
 * - Assigns scarcest slots first (fewest eligible applicants).
 * - Prioritizes ◎ preferred over ○ ok (never auto-assigns △ unless no one else? Skip △ by default so only confirmed availability is assigned).
 * - Respects each respondent's maxShifts cap and balances total shift count evenly.
 */
export function autoAssignShiftsBalanced(event: PollEvent): Record<string, string[]> {
  const validKeys = getAllValidSlotKeys(event);
  const slotKeys =
    validKeys.length > 0
      ? validKeys
      : Array.from(new Set(event.responses.flatMap((r) => Object.keys(r.marks)))).sort();
  const required = Math.max(1, event.requiredHeadcount ?? 1);

  const countByStaff = new Map<string, number>();
  for (const r of event.responses) countByStaff.set(r.id, 0);

  // Build candidate pool per slot and order scarcest first
  const candidatesPerSlot = slotKeys.map((key) => {
    const eligible = event.responses.filter(
      (r) => r.marks[key] === 'preferred' || r.marks[key] === 'ok',
    );
    return { key, eligible };
  });

  candidatesPerSlot.sort((a, b) =>
    a.eligible.length !== b.eligible.length
      ? a.eligible.length - b.eligible.length
      : a.key.localeCompare(b.key),
  );

  const nextAssignments: Record<string, string[]> = {};

  for (const { key, eligible } of candidatesPerSlot) {
    const picked: string[] = [];
    const pool = [...eligible];

    while (picked.length < required) {
      // Filter to staff under their maxShifts limit and not yet picked for this slot
      const available = pool.filter((r) => {
        if (picked.includes(r.id)) return false;
        const cur = countByStaff.get(r.id) ?? 0;
        if (r.maxShifts && r.maxShifts > 0 && cur >= r.maxShifts) return false;
        return true;
      });
      if (available.length === 0) break;

      // Sort by fewest assigned shifts first, then ◎ preferred first, then stable name order
      available.sort((a, b) => {
        const ca = countByStaff.get(a.id) ?? 0;
        const cb = countByStaff.get(b.id) ?? 0;
        if (ca !== cb) return ca - cb;
        const pa = a.marks[key] === 'preferred' ? 0 : 1;
        const pb = b.marks[key] === 'preferred' ? 0 : 1;
        if (pa !== pb) return pa - pb;
        return a.name.localeCompare(b.name);
      });

      const chosen = available[0];
      picked.push(chosen.id);
      countByStaff.set(chosen.id, (countByStaff.get(chosen.id) ?? 0) + 1);
    }

    if (picked.length > 0) {
      nextAssignments[key] = picked;
    }
  }

  return nextAssignments;
}

export function buildShortageHelpMessage(
  event: PollEvent,
  stats: ShiftBoardStats,
  shareUrl: string,
  locale: Locale = 'ja',
): string {
  const missing = stats.slots.filter((s) => s.shortage > 0);
  if (missing.length === 0) return '';

  const isJa = locale === 'ja';
  const lines: string[] = [
    isJa
      ? `【シフトヘルプ募集】${event.title}`
      : `[Shift Help Needed] ${event.title}`,
  ];
  if (event.location) {
    lines.push(isJa ? `場所: ${event.location}` : `Location: ${event.location}`);
  }
  for (const s of missing.slice(0, 20)) {
    lines.push(
      isJa
        ? `・${s.label}：あと${s.shortage}名（現在 ${s.assigned.length}/${s.required}名）`
        : `• ${s.label}: need ${s.shortage} more (${s.assigned.length}/${s.required})`,
    );
  }
  if (missing.length > 20) {
    lines.push(isJa ? `…ほか ${missing.length - 20}枠` : `…and ${missing.length - 20} more slots`);
  }
  lines.push(
    isJa
      ? `入れる枠があればこちらから回答をお願いします！\n${shareUrl}`
      : `Please submit your availability here:\n${shareUrl}`,
  );
  return lines.join('\n');
}

export function buildShiftTableText(
  event: PollEvent,
  stats: ShiftBoardStats,
  shareUrl: string,
  locale: Locale = 'ja',
): string {
  const isJa = locale === 'ja';
  const lines: string[] = [
    isJa ? `【確定シフト表】${event.title}` : `[Shift Schedule] ${event.title}`,
  ];
  if (event.location) {
    lines.push(isJa ? `場所: ${event.location}` : `Location: ${event.location}`);
  }
  for (const s of stats.slots) {
    const names =
      s.assigned.length > 0
        ? s.assigned.map((r) => (r.roleTag ? `${r.name}(${r.roleTag})` : r.name)).join('・')
        : isJa
          ? '未割当'
          : 'Unassigned';
    const warn = s.shortage > 0 ? (isJa ? ` [あと${s.shortage}名]` : ` [-${s.shortage}]`) : '';
    lines.push(`・${s.label}: ${names}${warn}`);
  }
  lines.push(shareUrl);
  return lines.join('\n');
}

export function buildShiftTableCsv(
  _event: PollEvent,
  stats: ShiftBoardStats,
  locale: Locale = 'ja',
): string {
  const isJa = locale === 'ja';
  const header = isJa
    ? ['シフト枠', '必要人数', '割当人数', '状態', '担当スタッフ']
    : ['Shift Slot', 'Required', 'Assigned', 'Status', 'Assigned Staff'];
  const rows = stats.slots.map((s) => [
    s.label,
    String(s.required),
    String(s.assigned.length),
    s.isFilled ? (isJa ? '充足' : 'Filled') : isJa ? `不足(${s.shortage})` : `Short(${s.shortage})`,
    s.assigned.map((r) => (r.roleTag ? `${r.name}(${r.roleTag})` : r.name)).join(' / '),
  ]);
  return [header, ...rows]
    .map((line) => line.map((c) => `"${c.replace(/"/g, '""')}"`).join(','))
    .join('\n');
}

function escapeIcsText(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function slotKeyToIcsBounds(
  event: PollEvent,
  slotKey: string,
): {
  allDay: boolean;
  startStr: string;
  endStr: string;
  rrule?: string;
} | null {
  const rawDate = slotKey.split(/[T@#]/)[0];
  const recurring = isWeekdayKey(rawDate);
  const concreteDate = recurring ? nextDateForWeekdayKey(rawDate) : rawDate;
  const [y, m, d] = concreteDate.split('-').map(Number);
  if (!y || !m || !d) return null;
  const dateCompact = `${y}${pad2(m)}${pad2(d)}`;
  const rrule = recurring ? 'RRULE:FREQ=WEEKLY' : undefined;

  if (event.granularity === 'date') {
    const next = new Date(y, m - 1, d + 1);
    const nextCompact = `${next.getFullYear()}${pad2(next.getMonth() + 1)}${pad2(next.getDate())}`;
    return { allDay: true, startStr: dateCompact, endStr: nextCompact, rrule };
  }

  let startMin = 9 * 60;
  let endMin = 17 * 60;
  if (event.granularity === 'time') {
    const hhmm = slotKey.split('T')[1];
    if (!hhmm) return null;
    startMin = hhmmToMinutes(hhmm);
    endMin = startMin + (event.timeConfig.stepMinutes || 60);
  } else if (event.granularity === 'period') {
    const pid = slotKey.split('@')[1];
    const p = event.timeConfig.periods.find((item) => item.id === pid);
    startMin = p?.start ? hhmmToMinutes(p.start) : 9 * 60;
    endMin = p?.end ? hhmmToMinutes(p.end) : startMin + 180;
  } else if (event.granularity === 'custom') {
    const cid = slotKey.split('#')[1];
    const c = event.timeConfig.customSlots?.find((item) => item.id === cid && item.date === rawDate);
    if (!c?.start) {
      const next = new Date(y, m - 1, d + 1);
      const nextCompact = `${next.getFullYear()}${pad2(next.getMonth() + 1)}${pad2(next.getDate())}`;
      return { allDay: true, startStr: dateCompact, endStr: nextCompact, rrule };
    }
    startMin = hhmmToMinutes(c.start);
    endMin = c.end ? hhmmToMinutes(c.end) : startMin + 60;
  }

  const fmtTime = (mins: number) => {
    const clamped = Math.min(24 * 60, Math.max(0, mins));
    if (clamped === 24 * 60) {
      const next = new Date(y, m - 1, d + 1);
      return `${next.getFullYear()}${pad2(next.getMonth() + 1)}${pad2(next.getDate())}T000000`;
    }
    return `${dateCompact}T${pad2(Math.floor(clamped / 60))}${pad2(clamped % 60)}00`;
  };

  return {
    allDay: false,
    startStr: fmtTime(startMin),
    endStr: fmtTime(endMin),
    rrule,
  };
}

/**
 * Download ONE .ics file containing ALL confirmed shifts assigned to a specific staff member.
 * Adjacent time-step slots on the same date are automatically merged into clean continuous shifts!
 */
export function downloadPersonalShiftsIcs(
  event: PollEvent,
  staff: PollResponse,
  assignedSlotKeys: string[],
): number {
  if (assignedSlotKeys.length === 0) return 0;

  const tz = event.timeZone || 'Asia/Tokyo';
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const vevents: string[] = [];

  // Merge adjacent time slots in 'time' mode so e.g. 09:00, 09:30, 10:00 become one 09:00-10:30 shift!
  if (event.granularity === 'time') {
    const step = event.timeConfig.stepMinutes || 60;
    const byDate = new Map<string, number[]>();
    for (const key of assignedSlotKeys) {
      const [date, hhmm] = key.split('T');
      if (!date || !hhmm) continue;
      const arr = byDate.get(date) ?? [];
      arr.push(hhmmToMinutes(hhmm));
      byDate.set(date, arr);
    }
    for (const [rawDate, minsList] of Array.from(byDate.entries()).sort((a, b) =>
      a[0].localeCompare(b[0]),
    )) {
      const sorted = Array.from(new Set(minsList)).sort((a, b) => a - b);
      const runs: [number, number][] = [];
      for (const m of sorted) {
        const last = runs[runs.length - 1];
        if (last && m === last[1]) last[1] = m + step;
        else runs.push([m, m + step]);
      }
      const recurring = isWeekdayKey(rawDate);
      const concreteDate = recurring ? nextDateForWeekdayKey(rawDate) : rawDate;
      const [y, mo, d] = concreteDate.split('-').map(Number);
      if (!y || !mo || !d) continue;
      const dateCompact = `${y}${pad2(mo)}${pad2(d)}`;
      const fmtT = (mins: number) => {
        if (mins >= 24 * 60) {
          const next = new Date(y, mo - 1, d + 1);
          return `${next.getFullYear()}${pad2(next.getMonth() + 1)}${pad2(next.getDate())}T000000`;
        }
        return `${dateCompact}T${pad2(Math.floor(mins / 60))}${pad2(mins % 60)}00`;
      };
      runs.forEach(([sMin, eMin], idx) => {
        const summary = staff.roleTag ? `${event.title}（${staff.roleTag}）` : event.title;
        vevents.push(
          [
            'BEGIN:VEVENT',
            `UID:norn-shift-${event.id}-${staff.id}-${rawDate}-${idx}@norn`,
            `DTSTAMP:${nowStamp}`,
            `DTSTART;TZID=${tz}:${fmtT(sMin)}`,
            `DTEND;TZID=${tz}:${fmtT(eMin)}`,
            recurring ? 'RRULE:FREQ=WEEKLY' : null,
            `SUMMARY:${escapeIcsText(summary)}`,
            event.location ? `LOCATION:${escapeIcsText(event.location)}` : null,
            event.description ? `DESCRIPTION:${escapeIcsText(event.description)}` : null,
            'STATUS:CONFIRMED',
            'END:VEVENT',
          ]
            .filter(Boolean)
            .join('\r\n'),
        );
      });
    }
  } else {
    const sortedKeys = [...assignedSlotKeys].sort();
    sortedKeys.forEach((key, idx) => {
      const b = slotKeyToIcsBounds(event, key);
      if (!b) return;
      let slotTag = '';
      if (event.granularity === 'period') {
        const pid = key.split('@')[1];
        slotTag = event.timeConfig.periods.find((p) => p.id === pid)?.label ?? '';
      } else if (event.granularity === 'custom') {
        const [d, cid] = key.split('#');
        slotTag =
          event.timeConfig.customSlots?.find((c) => c.date === d && c.id === cid)?.label ?? '';
      }
      const extra = [slotTag, staff.roleTag].filter(Boolean).join(' · ');
      const summary = extra ? `${event.title}（${extra}）` : event.title;
      vevents.push(
        [
          'BEGIN:VEVENT',
          `UID:norn-shift-${event.id}-${staff.id}-${idx}@norn`,
          `DTSTAMP:${nowStamp}`,
          b.allDay ? `DTSTART;VALUE=DATE:${b.startStr}` : `DTSTART;TZID=${tz}:${b.startStr}`,
          b.allDay ? `DTEND;VALUE=DATE:${b.endStr}` : `DTEND;TZID=${tz}:${b.endStr}`,
          b.rrule ?? null,
          `SUMMARY:${escapeIcsText(summary)}`,
          event.location ? `LOCATION:${escapeIcsText(event.location)}` : null,
          event.description ? `DESCRIPTION:${escapeIcsText(event.description)}` : null,
          'STATUS:CONFIRMED',
          'END:VEVENT',
        ]
          .filter(Boolean)
          .join('\r\n'),
      );
    });
  }

  if (vevents.length === 0) return 0;

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//norn//Shift Schedule//JP',
    'CALSCALE:GREGORIAN',
    ...vevents,
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${event.title.replace(/[\\/:*?"<>|]/g, '_')}_${staff.name.replace(/[\\/:*?"<>|]/g, '_')}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return vevents.length;
}

/**
 * Render a crisp 2x Retina PNG shift assignment card ready for LINE / Slack / workplace sharing.
 */
export async function exportShiftSchedulePng({
  event,
  stats,
  locale,
  theme,
}: {
  event: PollEvent;
  stats: ShiftBoardStats;
  locale: Locale;
  theme: 'light' | 'dark';
}): Promise<void> {
  const isDark = theme === 'dark';
  const bg = isDark ? '#0f1014' : '#f9fbf8';
  const card = isDark ? '#15171d' : '#fefffd';
  const border = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(23,22,27,0.1)';
  const ink = isDark ? '#f4f6f3' : '#17161b';
  const muted = isDark ? '#9ea3ad' : '#5e605c';
  const subtleBg = isDark ? '#1e212a' : '#f2f4f0';
  const pillBg = isDark ? '#f4f6f3' : '#17161b';
  const pillFg = isDark ? '#14151a' : '#fefffd';
  const warnBg = isDark ? 'rgba(214,69,61,0.22)' : 'rgba(207,62,54,0.12)';
  const warnFg = isDark ? '#ff8b84' : '#b8322a';

  const slots = stats.slots.slice(0, 32);
  const scale = 2;
  const width = 920;
  const rowH = 44;
  const headerH = event.location ? 124 : 104;
  const footerH = 56;
  const height = headerH + Math.max(1, slots.length) * rowH + footerH + 40;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);

  // Canvas background
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Outer Paper & Ink card
  const pad = 20;
  const cardX = pad;
  const cardY = pad;
  const cardW = width - pad * 2;
  const cardH = height - pad * 2;

  ctx.fillStyle = card;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 24);
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Header
  const isJa = locale === 'ja';
  ctx.fillStyle = ink;
  ctx.font = '700 22px "Inter", "Noto Sans JP", sans-serif';
  ctx.fillText(event.title.slice(0, 36), cardX + 28, cardY + 46);

  ctx.fillStyle = muted;
  ctx.font = '500 13px "Inter", "Noto Sans JP", sans-serif';
  const summaryMeta = isJa
    ? `シフト表 · 充足 ${stats.filledSlots}/${stats.totalSlots}枠 · スタッフ ${stats.workloads.length}名`
    : `Shift Schedule · Filled ${stats.filledSlots}/${stats.totalSlots} · ${stats.workloads.length} staff`;
  ctx.fillText(summaryMeta, cardX + 28, cardY + 72);

  if (event.location) {
    ctx.fillText(`📍 ${event.location.slice(0, 56)}`, cardX + 28, cardY + 94);
  }

  // Status badge on top-right
  const badgeText =
    stats.shortageSlots === 0
      ? isJa
        ? '全枠充足'
        : 'All Filled'
      : isJa
        ? `不足 ${stats.shortageSlots}枠`
        : `${stats.shortageSlots} Short`;
  ctx.font = '600 12px "Inter", "Noto Sans JP", sans-serif';
  const bw = ctx.measureText(badgeText).width + 24;
  ctx.fillStyle = stats.shortageSlots === 0 ? pillBg : warnBg;
  ctx.beginPath();
  ctx.roundRect(cardX + cardW - 28 - bw, cardY + 26, bw, 28, 14);
  ctx.fill();
  ctx.fillStyle = stats.shortageSlots === 0 ? pillFg : warnFg;
  ctx.fillText(badgeText, cardX + cardW - 28 - bw + 12, cardY + 44);

  // Rows
  let y = cardY + headerH;
  slots.forEach((slot, idx) => {
    if (idx % 2 === 1) {
      ctx.fillStyle = subtleBg;
      ctx.fillRect(cardX + 16, y, cardW - 32, rowH);
    }

    // Slot label
    ctx.fillStyle = ink;
    ctx.font = '600 13px "Inter", "Noto Sans JP", sans-serif';
    ctx.fillText(slot.label.slice(0, 26), cardX + 28, y + 27);

    // Count pill
    const cntText = `${slot.assigned.length}/${slot.required}`;
    const cw = 48;
    ctx.fillStyle = slot.isFilled ? subtleBg : warnBg;
    ctx.beginPath();
    ctx.roundRect(cardX + 250, y + 11, cw, 22, 11);
    ctx.fill();
    ctx.fillStyle = slot.isFilled ? muted : warnFg;
    ctx.font = '600 11.5px "Inter", "Noto Sans JP", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(cntText, cardX + 250 + cw / 2, y + 26);
    ctx.textAlign = 'left';

    // Assigned staff pills
    let px = cardX + 312;
    const maxPx = cardX + cardW - 28;
    if (slot.assigned.length === 0) {
      ctx.fillStyle = muted;
      ctx.font = '500 12px "Inter", "Noto Sans JP", sans-serif';
      ctx.fillText(isJa ? '未割当' : 'Unassigned', px, y + 27);
    } else {
      ctx.font = '500 12px "Inter", "Noto Sans JP", sans-serif';
      for (const r of slot.assigned) {
        const tag = r.roleTag ? `${r.name} (${r.roleTag})` : r.name;
        const pw = ctx.measureText(tag).width + 18;
        if (px + pw > maxPx) break;
        ctx.fillStyle = pillBg;
        ctx.beginPath();
        ctx.roundRect(px, y + 10, pw, 24, 12);
        ctx.fill();
        ctx.fillStyle = pillFg;
        ctx.fillText(tag, px + 9, y + 26);
        px += pw + 6;
      }
    }

    y += rowH;
  });

  // Footer
  ctx.fillStyle = muted;
  ctx.font = '500 11.5px "Inter", "Noto Sans JP", sans-serif';
  ctx.fillText('norn — norn.lingmulongtai.dev', cardX + 28, cardY + cardH - 20);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${event.title.replace(/[\\/:*?"<>|]/g, '_')}_shift.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

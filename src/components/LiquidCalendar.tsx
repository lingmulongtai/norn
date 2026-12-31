import {
  GlassButton,
  GlassToolbar,
  GlassToolbarButton,
} from '@glass-hq/liquid-glass/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  buildMonthGrid,
  formatDateShortJa,
  formatMonthHeading,
  toIsoDate,
  WEEKDAYS_JA,
  type CalendarCell,
} from '../lib/dates';
import type { ExternalCalendarEvent } from '../lib/icsParser';
import type { Availability, SlotAggregate } from '../types';
import {
  LiquidMetaballCanvas,
  type CellLiquidTarget,
} from './LiquidMetaballCanvas';

export type CalendarMode = 'answer' | 'heatmap' | 'create';
export type HeatmapFilter = 'all' | 'majority' | 'best';

interface LiquidCalendarProps {
  mode: CalendarMode;
  month: string;
  onMonthChange: (nextYm: string) => void;
  allowedDates?: Set<string> | null;
  marks: Record<string, Availability>;
  brush?: Availability;
  allowMaybe?: boolean;
  onChangeMarks?: (next: Record<string, Availability>) => void;
  statusText: string;
  actionLabel?: string;
  actionDisabled?: boolean;
  onAction?: () => void;
  aggregates?: Map<string, SlotAggregate>;
  totalRespondents?: number;
  heatmapFilter?: HeatmapFilter;
  focusedRespondentMarks?: Record<string, Availability> | null;
  inspectedSlot?: string | null;
  onInspectSlot?: (key: string | null) => void;
  onHoverSlot?: (key: string | null) => void;
  decidedSlot?: string | null;
  busyMap?: Map<string, ExternalCalendarEvent[]>;
  onHoverBusy?: (iso: string | null) => void;
  readOnly?: boolean;
  /** Optional deadline date (YYYY-MM-DD) rendered as a distinct red water droplet */
  deadline?: string | null;
  /** When true, clicking a date picks/toggles the deadline instead of painting candidate marks */
  pickingDeadline?: boolean;
  onSelectDeadline?: (iso: string) => void;
  onFinishPickingDeadline?: () => void;
}

export function LiquidCalendar({
  mode,
  month,
  onMonthChange,
  allowedDates,
  marks,
  brush = 'ok',
  allowMaybe = true,
  onChangeMarks,
  statusText,
  actionLabel,
  actionDisabled = false,
  onAction,
  aggregates,
  totalRespondents = 0,
  heatmapFilter = 'all',
  focusedRespondentMarks,
  inspectedSlot,
  onInspectSlot,
  onHoverSlot,
  decidedSlot,
  busyMap,
  onHoverBusy,
  readOnly = false,
  deadline = null,
  pickingDeadline = false,
  onSelectDeadline,
  onFinishPickingDeadline,
}: LiquidCalendarProps) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [pointerNorm, setPointerNorm] = useState({ x: 0.5, y: 0.5, active: false });

  const todayIso = useMemo(() => {
    const now = new Date();
    return toIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }, []);

  const dragRef = useRef<{
    active: boolean;
    paintValue: Availability | null;
    visited: Set<string>;
    workingMarks: Record<string, Availability>;
  }>({
    active: false,
    paintValue: 'ok',
    visited: new Set(),
    workingMarks: {},
  });

  const { cells, rows } = useMemo(() => buildMonthGrid(month), [month]);

  const isSelectable = useCallback(
    (cell: CalendarCell): boolean => {
      if (readOnly && mode === 'answer') return false;
      if (!cell.inCurrentMonth) return false;
      if (allowedDates && allowedDates.size > 0 && mode !== 'create') {
        return allowedDates.has(cell.iso);
      }
      return true;
    },
    [allowedDates, mode, readOnly],
  );

  const maxOkCount = useMemo(() => {
    if (!aggregates) return 0;
    let best = 0;
    for (const d of aggregates.values()) {
      if (d.okCount > best) best = d.okCount;
    }
    return best;
  }, [aggregates]);

  const maxTotalCount = useMemo(() => {
    if (!aggregates) return 0;
    let best = 0;
    for (const d of aggregates.values()) {
      if (d.totalAvailable > best) best = d.totalAvailable;
    }
    return best;
  }, [aggregates]);

  const { liquidTargets, darkTextFlags, cellMeta } = useMemo(() => {
    const targets: CellLiquidTarget[] = [];
    const darkFlags: boolean[] = [];
    const meta: { subLabel: string | null }[] = [];

    const useSingleMarks =
      mode === 'answer' || mode === 'create' || Boolean(focusedRespondentMarks);
    const activeMarks = focusedRespondentMarks ?? marks;

    for (const cell of cells) {
      if (useSingleMarks) {
        const val = cell.inCurrentMonth ? activeMarks[cell.iso] : undefined;
        const isOk = val === 'ok';
        const isMaybe = val === 'maybe';
        targets.push({ l0: 0, l1: isMaybe ? 1 : 0, l2: 0, l3: isOk ? 1 : 0 });
        darkFlags.push(isOk);
        meta.push({ subLabel: isMaybe ? '△' : null });
      } else {
        const agg = cell.inCurrentMonth ? aggregates?.get(cell.iso) : undefined;
        if (!agg || agg.totalAvailable === 0 || totalRespondents === 0) {
          targets.push({ l0: 0, l1: 0, l2: 0, l3: 0 });
          darkFlags.push(false);
          meta.push({ subLabel: null });
          continue;
        }

        const isBest =
          maxOkCount > 0
            ? agg.okCount === maxOkCount && agg.okCount > 0
            : agg.totalAvailable === maxTotalCount && maxTotalCount > 0;
        const isMajority = agg.totalAvailable >= Math.ceil(totalRespondents / 2);

        let visible = true;
        if (heatmapFilter === 'best') visible = isBest;
        else if (heatmapFilter === 'majority') visible = isMajority;

        if (!visible) {
          targets.push({ l0: 0, l1: 0, l2: 0, l3: 0 });
          darkFlags.push(false);
          meta.push({ subLabel: null });
          continue;
        }

        let tier = 1;
        if (
          heatmapFilter === 'best' ||
          (isBest && agg.okCount >= Math.max(2, totalRespondents - 1)) ||
          agg.ratio >= 0.72 ||
          isBest
        ) {
          tier = 4;
        } else if (agg.ratio >= 0.5) {
          tier = 3;
        } else if (agg.ratio >= 0.25) {
          tier = 2;
        } else {
          tier = 1;
        }

        targets.push({
          l0: tier >= 1 ? 1 : 0,
          l1: tier >= 2 ? 1 : 0,
          l2: tier >= 3 ? 1 : 0,
          l3: tier >= 4 ? 1 : 0,
        });
        darkFlags.push(tier >= 3);
        const sub = agg.maybeCount > 0 ? `${agg.okCount}+${agg.maybeCount}` : `${agg.okCount}`;
        meta.push({ subLabel: sub });
      }
    }

    return { liquidTargets: targets, darkTextFlags: darkFlags, cellMeta: meta };
  }, [
    cells,
    mode,
    marks,
    focusedRespondentMarks,
    aggregates,
    totalRespondents,
    heatmapFilter,
    maxOkCount,
    maxTotalCount,
  ]);

  const applyPaintToCell = useCallback(
    (cell: CalendarCell) => {
      if (!onChangeMarks || !isSelectable(cell)) return;
      const d = dragRef.current;
      if (d.visited.has(cell.iso)) return;
      d.visited.add(cell.iso);

      const next = { ...d.workingMarks };
      if (d.paintValue === null) delete next[cell.iso];
      else next[cell.iso] = d.paintValue;
      d.workingMarks = next;
      onChangeMarks(next);
    },
    [isSelectable, onChangeMarks],
  );

  const updatePointerPos = useCallback((clientX: number, clientY: number, active: boolean) => {
    const el = gridRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    setPointerNorm({ x: nx, y: ny, active });
  }, []);

  const handleCellPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    cell: CalendarCell,
    idx: number,
  ) => {
    if (e.button !== 0 && e.button !== 2) return;

    // Separated deadline picking mode: tap a date to place/move/toggle the red droplet
    if (pickingDeadline && onSelectDeadline) {
      if (!cell.inCurrentMonth) return;
      e.preventDefault();
      setHoveredIndex(idx);
      onSelectDeadline(deadline === cell.iso ? '' : cell.iso);
      return;
    }

    if (mode === 'heatmap') {
      if (cell.inCurrentMonth && onInspectSlot) {
        onInspectSlot(inspectedSlot === cell.iso ? null : cell.iso);
      }
      return;
    }

    if (!isSelectable(cell) || !onChangeMarks) return;
    e.preventDefault();

    const effectiveBrush: Availability =
      mode === 'create'
        ? 'ok'
        : allowMaybe && (e.shiftKey || e.button === 2)
          ? 'maybe'
          : allowMaybe
            ? brush
            : 'ok';

    const current = marks[cell.iso];
    const paintValue: Availability | null =
      current === effectiveBrush ? null : effectiveBrush;

    const next = { ...marks };
    if (paintValue === null) delete next[cell.iso];
    else next[cell.iso] = paintValue;

    dragRef.current = {
      active: true,
      paintValue,
      visited: new Set([cell.iso]),
      workingMarks: next,
    };

    setHoveredIndex(idx);
    updatePointerPos(e.clientX, e.clientY, true);
    onChangeMarks(next);

    const onWinPointerUp = () => {
      dragRef.current.active = false;
      window.removeEventListener('pointerup', onWinPointerUp);
      window.removeEventListener('pointercancel', onWinPointerUp);
    };
    window.addEventListener('pointerup', onWinPointerUp);
    window.addEventListener('pointercancel', onWinPointerUp);
  };

  const handleGridPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    updatePointerPos(e.clientX, e.clientY, true);

    const el = gridRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;
    if (relX < 0 || relY < 0 || relX >= rect.width || relY >= rect.height) return;

    const col = Math.min(6, Math.max(0, Math.floor((relX / rect.width) * 7)));
    const row = Math.min(rows - 1, Math.max(0, Math.floor((relY / rect.height) * rows)));
    const idx = row * 7 + col;
    const cell = cells[idx];
    if (!cell) return;

    if (cell.inCurrentMonth && (pickingDeadline || mode === 'heatmap' || isSelectable(cell))) {
      setHoveredIndex(idx);
      if (!pickingDeadline && mode === 'heatmap' && onHoverSlot) onHoverSlot(cell.iso);
      if (!pickingDeadline && mode === 'answer' && onHoverBusy) {
        onHoverBusy(busyMap?.has(cell.iso) ? cell.iso : null);
      }
    } else {
      setHoveredIndex(null);
      if (mode === 'heatmap' && onHoverSlot) onHoverSlot(null);
      if (mode === 'answer' && onHoverBusy) onHoverBusy(null);
    }

    if (!pickingDeadline && dragRef.current.active && (mode === 'answer' || mode === 'create')) {
      applyPaintToCell(cell);
    }
  };

  const handleGridPointerLeave = () => {
    setHoveredIndex(null);
    setPointerNorm((p) => ({ ...p, active: false }));
    if (mode === 'heatmap' && onHoverSlot) onHoverSlot(null);
    if (mode === 'answer' && onHoverBusy) onHoverBusy(null);
  };

  const handleMonthStep = (delta: number) => {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    onMonthChange(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  return (
    <div
      className={`bezel-frame select-none transition-shadow duration-200 ${
        pickingDeadline
          ? 'ring-1 ring-[#d42f29]/35 shadow-[0_0_0_4px_rgba(212,47,41,0.06)]'
          : ''
      }`}
    >
      <div className="bezel-card px-4 pt-4 pb-5 sm:px-7 sm:pt-6 sm:pb-7">
        <div className="mb-4 flex items-center justify-between gap-2 sm:mb-5 sm:gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="whitespace-nowrap text-[17px] font-semibold tracking-[-0.025em] text-[#17161b] tabular-nums sm:text-[22px]">
              {formatMonthHeading(month)}
            </h2>
            <GlassToolbar aria-label="月を切り替え">
              <GlassToolbarButton
                type="button"
                aria-label="前の月"
                onClick={() => handleMonthStep(-1)}
              >
                <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />
              </GlassToolbarButton>
              <GlassToolbarButton
                type="button"
                aria-label="次の月"
                onClick={() => handleMonthStep(1)}
              >
                <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
              </GlassToolbarButton>
            </GlassToolbar>
          </div>

          <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
            {pickingDeadline ? (
              <>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] font-medium text-[#c92a2a] tabular-nums sm:text-[13px]">
                  <span className="h-2 w-2 rounded-full bg-[#e0342d]" />
                  <span>
                    {deadline ? `締切 ${formatDateShortJa(deadline)}` : '締切日をタップ'}
                  </span>
                </span>
                {onFinishPickingDeadline && (
                  <GlassButton
                    type="button"
                    tint="#d42f29"
                    style={{ color: '#fefffd' }}
                    onClick={onFinishPickingDeadline}
                    className="text-[12.5px] font-medium"
                  >
                    完了
                  </GlassButton>
                )}
              </>
            ) : (
              <>
                <span className="whitespace-nowrap text-[12px] font-normal text-[#5e605c] tabular-nums sm:text-[14px]">
                  {statusText}
                </span>
                {actionLabel && onAction && (
                  <GlassButton
                    type="button"
                    disabled={actionDisabled}
                    onClick={onAction}
                    className="text-[13px] font-medium"
                  >
                    {actionLabel}
                  </GlassButton>
                )}
              </>
            )}
          </div>
        </div>

        <div className="mb-1.5 grid grid-cols-7">
          {WEEKDAYS_JA.map((day) => (
            <div
              key={day}
              className="py-1.5 text-center text-[12px] font-medium text-[#757873] sm:text-[13px]"
            >
              {day}
            </div>
          ))}
        </div>

        <div
          ref={gridRef}
          role="grid"
          aria-label={formatMonthHeading(month)}
          onPointerMove={handleGridPointerMove}
          onPointerLeave={handleGridPointerLeave}
          onContextMenu={(e) => {
            if (mode === 'answer') e.preventDefault();
          }}
          className="relative grid grid-cols-7 touch-none"
        >
          <LiquidMetaballCanvas
            rows={rows}
            cols={7}
            targets={liquidTargets}
            hoveredIndex={pickingDeadline ? null : hoveredIndex}
            pointerNorm={pointerNorm}
            snapKey={month}
          />

          {cells.map((cell, idx) => {
            const selectable = isSelectable(cell);
            const isDark = darkTextFlags[idx];
            const info = cellMeta[idx];
            const isInspected = mode === 'heatmap' && inspectedSlot === cell.iso;
            const isDecided = decidedSlot === cell.iso;
            const isToday = cell.inCurrentMonth && cell.iso === todayIso;
            const isDeadline = cell.inCurrentMonth && Boolean(deadline) && deadline === cell.iso;
            const isDeadlineHover =
              pickingDeadline && cell.inCurrentMonth && hoveredIndex === idx && !isDeadline;
            const isRestrictedOut =
              !pickingDeadline &&
              cell.inCurrentMonth &&
              mode === 'answer' &&
              allowedDates &&
              allowedDates.size > 0 &&
              !allowedDates.has(cell.iso);

            let textClass = 'text-[#17161b]';
            if (!cell.inCurrentMonth || isRestrictedOut) {
              textClass = 'text-[#c6c8c4]';
            } else if (isDeadline || isDark) {
              textClass = 'text-[#fefffd]';
            }

            const isCandidateHint =
              mode === 'answer' &&
              cell.inCurrentMonth &&
              allowedDates &&
              allowedDates.size > 0 &&
              allowedDates.size < 28 &&
              allowedDates.has(cell.iso) &&
              !marks[cell.iso];

            const busyEvents =
              mode === 'answer' && cell.inCurrentMonth ? busyMap?.get(cell.iso) : undefined;

            const isDisabled = pickingDeadline
              ? !cell.inCurrentMonth
              : !cell.inCurrentMonth || (mode !== 'heatmap' && !selectable);

            return (
              <button
                key={cell.iso}
                type="button"
                role="gridcell"
                aria-label={`${cell.month}月${cell.day}日${isToday ? '（今日）' : ''}${isDeadline ? '（締切日）' : ''}`}
                aria-pressed={
                  pickingDeadline
                    ? isDeadline
                    : mode !== 'heatmap'
                      ? Boolean(marks[cell.iso])
                      : isInspected
                }
                disabled={isDisabled}
                onPointerDown={(e) => handleCellPointerDown(e, cell, idx)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    if (pickingDeadline && onSelectDeadline && cell.inCurrentMonth) {
                      e.preventDefault();
                      onSelectDeadline(deadline === cell.iso ? '' : cell.iso);
                      return;
                    }
                    if (mode !== 'heatmap') {
                      e.preventDefault();
                      if (!selectable || !onChangeMarks) return;
                      const effectiveBrush: Availability =
                        mode === 'create' ? 'ok' : allowMaybe ? brush : 'ok';
                      const next = { ...marks };
                      if (next[cell.iso] === effectiveBrush) delete next[cell.iso];
                      else next[cell.iso] = effectiveBrush;
                      onChangeMarks(next);
                    }
                  }
                }}
                className={`focus-ring relative z-10 flex aspect-[1.26/1] w-full flex-col items-center justify-center rounded-2xl transition-colors duration-150 ${
                  isDisabled ? 'cursor-default' : 'cursor-pointer'
                }`}
              >
                {/* Today indicator ring (when not overridden by deadline droplet) */}
                {isToday && !isDeadline && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute h-[84%] aspect-square rounded-full transition-colors duration-150 ${
                      isDark
                        ? 'ring-1 ring-[#fefffd]/32'
                        : 'bg-[#17161b]/[0.03] ring-[1.5px] ring-[#17161b]/24'
                    }`}
                  />
                )}

                {/* Hover preview droplet while in deadline-picking mode */}
                {isDeadlineHover && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute h-[78%] aspect-square rounded-full transition-all duration-150 ${
                      isDark
                        ? 'bg-[#ff5449]/32 ring-1 ring-[#ff9a92]/60'
                        : 'bg-[#e03e36]/12 ring-1 ring-[#e03e36]/32'
                    }`}
                  />
                )}

                {/* Crimson liquid water droplet for the deadline date (floats on top of black ink if also selected!) */}
                {isDeadline && (
                  <span
                    key={`droplet-${cell.iso}`}
                    aria-hidden="true"
                    className={`pointer-events-none absolute rounded-full ${
                      isDark
                        ? 'deadline-droplet-ink h-[78%] aspect-square'
                        : 'deadline-droplet-paper h-[84%] aspect-square'
                    }`}
                  />
                )}

                {isInspected && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-[5px] rounded-[15px] ring-[1.5px] ring-inset ${
                      isDark ? 'ring-[#fefffd]/65' : 'ring-[#17161b]/30'
                    }`}
                  />
                )}

                {isDecided && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute top-1.5 right-2 h-1.5 w-1.5 rounded-full ${
                      isDark ? 'bg-[#fefffd]' : 'bg-[#17161b]'
                    }`}
                  />
                )}

                <span
                  className={`relative z-10 text-[15px] leading-none tabular-nums transition-colors duration-150 sm:text-[17px] ${
                    isToday || isDeadline ? 'font-semibold' : 'font-normal'
                  } ${textClass}`}
                >
                  {cell.day}
                </span>

                {isDeadline ? (
                  <span className="relative z-10 mt-0.5 text-[8.5px] leading-none font-semibold tracking-[0.02em] text-[#fefffd]/92 sm:text-[9px]">
                    締切
                  </span>
                ) : info.subLabel ? (
                  <span
                    className={`relative z-10 mt-0.5 text-[10px] leading-none font-medium tabular-nums transition-colors duration-150 ${
                      isDark ? 'text-[#fefffd]/75' : 'text-[#484a46]'
                    }`}
                  >
                    {info.subLabel}
                  </span>
                ) : isToday ? (
                  <span
                    className={`relative z-10 mt-0.5 text-[8.5px] leading-none font-semibold tracking-[0.02em] sm:text-[9px] ${
                      isDark ? 'text-[#fefffd]/72' : 'text-[#757873]'
                    }`}
                  >
                    今日
                  </span>
                ) : busyEvents ? (
                  <span
                    aria-hidden="true"
                    title={busyEvents.map((ev) => ev.title).join(' / ')}
                    className={`relative z-10 mt-1 h-1.5 w-1.5 rounded-full ${
                      isDark ? 'bg-[#f2b8a2]' : 'bg-[#b85d3b]'
                    }`}
                  />
                ) : isCandidateHint ? (
                  <span
                    aria-hidden="true"
                    className="relative z-10 mt-1 h-1 w-1 rounded-full bg-[#17161b]/25"
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

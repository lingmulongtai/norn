import { GlassButton, GlassSegmented, GlassSegmentedItem } from '@glass-hq/liquid-glass/react';
import { Hand, Move } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  buildTimeRows,
  convertWallClock,
  formatColDateHeader,
  formatRangeSeparator,
  makeSlotKey,
  toIsoDate,
} from '../lib/dates';
import { useI18n } from '../lib/i18n';
import type { BufferOnlyCell, MergedBusyBlock } from '../lib/calendarSync';
import type { ExternalCalendarEvent } from '../lib/icsParser';
import { useTheme } from '../lib/theme';
import type { Availability, SlotAggregate, TimeConfig } from '../types';
import type { HeatmapFilter } from './LiquidCalendar';
import {
  DARK_PALETTE,
  DEFAULT_PALETTE,
  LiquidMetaballCanvas,
  type CellLiquidTarget,
} from './LiquidMetaballCanvas';

interface LiquidTimeGridProps {
  mode: 'answer' | 'heatmap';
  granularity: 'period' | 'time';
  candidateDates: string[];
  timeConfig: TimeConfig;
  marks: Record<string, Availability>;
  brush: Availability;
  allowMaybe: boolean;
  onChangeMarks?: (next: Record<string, Availability>) => void;
  statusText: string;
  actionLabel?: string;
  actionDisabled?: boolean;
  onAction?: () => void;
  aggregates?: Map<string, SlotAggregate>;
  totalRespondents?: number;
  heatmapFilter?: HeatmapFilter;
  focusedRespondentMarks?: Record<string, Availability> | null;
  highlightedSlots?: Set<string> | null;
  onInspectSlot?: (key: string | null) => void;
  onHoverSlot?: (key: string | null) => void;
  decidedSlotKeys?: Set<string> | null;
  /** Personal busy calendar events per slotKey (answer mode only, never shared) */
  busyMap?: Map<string, ExternalCalendarEvent[]>;
  /** Unified vertical blocks for readable event titles */
  busyBlocks?: MergedBusyBlock[];
  /** Cells blocked only by travel buffer */
  bufferCells?: BufferOnlyCell[];
  bufferMinutes?: number;
  onHoverBusy?: (slotKey: string | null) => void;
  readOnly?: boolean;
  /** Event's authored IANA timezone */
  eventTimeZone?: string;
  /** Viewer's selected display IANA timezone */
  displayTimeZone?: string;
}

export function LiquidTimeGrid({
  mode,
  granularity,
  candidateDates,
  timeConfig,
  marks,
  brush,
  allowMaybe,
  onChangeMarks,
  statusText,
  actionLabel,
  actionDisabled = false,
  onAction,
  aggregates,
  totalRespondents = 0,
  heatmapFilter = 'all',
  focusedRespondentMarks,
  highlightedSlots,
  onInspectSlot,
  onHoverSlot,
  decidedSlotKeys,
  busyMap,
  busyBlocks,
  bufferCells,
  bufferMinutes = 0,
  onHoverBusy,
  readOnly = false,
  eventTimeZone = 'Asia/Tokyo',
  displayTimeZone,
}: LiquidTimeGridProps) {
  const { locale, t } = useI18n();
  const { resolved: theme } = useTheme();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [pointerNorm, setPointerNorm] = useState({ x: 0.5, y: 0.5, active: false });
  const [touchMode, setTouchMode] = useState<'scroll' | 'paint'>('scroll');

  const activeDisplayTz = displayTimeZone || eventTimeZone;
  const tzDiffers = Boolean(activeDisplayTz && eventTimeZone && activeDisplayTz !== eventTimeZone);

  const todayIso = useMemo(() => {
    const now = new Date();
    return toIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }, []);

  const timeRows = useMemo(
    () => buildTimeRows(granularity, timeConfig, locale),
    [granularity, timeConfig, locale],
  );

  const cols = candidateDates.length;
  const rows = timeRows.length;

  const flatSlots = useMemo(() => {
    const list: { key: string; date: string; rowIdx: number; colIdx: number; timeLabel: string }[] =
      [];
    for (let r = 0; r < rows; r++) {
      const tr = timeRows[r];
      for (let c = 0; c < cols; c++) {
        const date = candidateDates[c];
        list.push({
          key: makeSlotKey(granularity, date, tr.id),
          date,
          rowIdx: r,
          colIdx: c,
          timeLabel: tr.label,
        });
      }
    }
    return list;
  }, [rows, cols, timeRows, candidateDates, granularity]);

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

  const { liquidTargets, darkTextFlags, cellLabels } = useMemo(() => {
    const targets: CellLiquidTarget[] = [];
    const darkFlags: boolean[] = [];
    const labels: (string | null)[] = [];

    const useSingleMarks = mode === 'answer' || Boolean(focusedRespondentMarks);
    const activeMarks = focusedRespondentMarks ?? marks;

    for (const slot of flatSlots) {
      if (useSingleMarks) {
        const val = activeMarks[slot.key];
        const isOk = val === 'ok';
        const isMaybe = val === 'maybe';
        targets.push({ l0: 0, l1: isMaybe ? 1 : 0, l2: 0, l3: isOk ? 1 : 0 });
        darkFlags.push(isOk);
        labels.push(isMaybe ? '△' : isOk && granularity === 'period' ? '○' : null);
      } else {
        const agg = aggregates?.get(slot.key);
        if (!agg || agg.totalAvailable === 0 || totalRespondents === 0) {
          targets.push({ l0: 0, l1: 0, l2: 0, l3: 0 });
          darkFlags.push(false);
          labels.push(null);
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
          labels.push(null);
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
        labels.push(
          agg.maybeCount > 0 ? `${agg.okCount}+${agg.maybeCount}` : `${agg.okCount}`,
        );
      }
    }

    return { liquidTargets: targets, darkTextFlags: darkFlags, cellLabels: labels };
  }, [
    flatSlots,
    mode,
    marks,
    focusedRespondentMarks,
    granularity,
    aggregates,
    totalRespondents,
    heatmapFilter,
    maxOkCount,
    maxTotalCount,
  ]);

  const applyPaint = useCallback(
    (slotKey: string) => {
      if (!onChangeMarks || readOnly) return;
      const d = dragRef.current;
      if (d.visited.has(slotKey)) return;
      d.visited.add(slotKey);

      const next = { ...d.workingMarks };
      if (d.paintValue === null) delete next[slotKey];
      else next[slotKey] = d.paintValue;
      d.workingMarks = next;
      onChangeMarks(next);
    },
    [onChangeMarks, readOnly],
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

  const handleSlotPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    slotKey: string,
    idx: number,
  ) => {
    if (e.button !== 0 && e.button !== 2) return;
    if (mode === 'heatmap') {
      if (onInspectSlot) {
        const already = highlightedSlots?.size === 1 && highlightedSlots.has(slotKey);
        onInspectSlot(already ? null : slotKey);
      }
      return;
    }

    if (readOnly || !onChangeMarks) return;

    // Allow smooth touch drag-painting when touchMode === 'paint' (otherwise preserve native 2-axis scroll)
    const allowDrag = e.pointerType !== 'touch' || touchMode === 'paint';
    if (allowDrag) {
      e.preventDefault();
    }

    const effectiveBrush: Availability =
      allowMaybe && (e.shiftKey || e.button === 2)
        ? 'maybe'
        : allowMaybe
          ? brush
          : 'ok';

    const current = marks[slotKey];
    const paintValue: Availability | null =
      current === effectiveBrush ? null : effectiveBrush;

    const next = { ...marks };
    if (paintValue === null) delete next[slotKey];
    else next[slotKey] = paintValue;

    setHoveredIndex(idx);
    updatePointerPos(e.clientX, e.clientY, true);
    onChangeMarks(next);

    if (!allowDrag) return;

    dragRef.current = {
      active: true,
      paintValue,
      visited: new Set([slotKey]),
      workingMarks: next,
    };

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

    // Edge auto-scroll when dragging across wide/tall time grids
    if (dragRef.current.active && scrollRef.current) {
      const sc = scrollRef.current;
      const sr = sc.getBoundingClientRect();
      const margin = 36;
      const speed = 12;
      if (e.clientX > sr.right - margin) sc.scrollLeft += speed;
      else if (e.clientX < sr.left + margin + 54) sc.scrollLeft -= speed;
      if (e.clientY > sr.bottom - margin) sc.scrollTop += speed;
      else if (e.clientY < sr.top + margin + 40) sc.scrollTop -= speed;
    }

    const el = gridRef.current;
    if (!el || cols === 0 || rows === 0) return;
    const rect = el.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;
    if (relX < 0 || relY < 0 || relX >= rect.width || relY >= rect.height) return;

    const col = Math.min(cols - 1, Math.max(0, Math.floor((relX / rect.width) * cols)));
    const row = Math.min(rows - 1, Math.max(0, Math.floor((relY / rect.height) * rows)));
    const idx = row * cols + col;
    const slot = flatSlots[idx];
    if (!slot) return;

    setHoveredIndex(idx);
    if (mode === 'heatmap' && onHoverSlot) onHoverSlot(slot.key);
    if (mode === 'answer' && onHoverBusy) {
      onHoverBusy(busyMap?.has(slot.key) ? slot.key : null);
    }
    if (dragRef.current.active && mode === 'answer') {
      applyPaint(slot.key);
    }
  };

  const handleGridPointerLeave = () => {
    setHoveredIndex(null);
    setPointerNorm((p) => ({ ...p, active: false }));
    if (mode === 'heatmap' && onHoverSlot) onHoverSlot(null);
    if (mode === 'answer' && onHoverBusy) onHoverBusy(null);
  };

  const headingRange = useMemo(() => {
    if (candidateDates.length === 0) return t('grid.noCandidates');
    const first = formatColDateHeader(candidateDates[0], locale);
    if (candidateDates.length === 1) return `${first.md} (${first.dow})`;
    const last = formatColDateHeader(candidateDates[candidateDates.length - 1], locale);
    const sep = formatRangeSeparator(locale);
    return `${first.md} ${sep} ${last.md}`;
  }, [candidateDates, locale, t]);

  const rowHeightClass =
    granularity === 'period'
      ? 'h-[62px] sm:h-[68px]'
      : rows > 14
        ? 'h-[32px] sm:h-[34px]'
        : 'h-[38px] sm:h-[42px]';

  const axisWidthClass =
    granularity === 'period' ? 'w-[74px] sm:w-[86px]' : 'w-[48px] sm:w-[56px]';

  // Ensure roomy columns with native horizontal scroll whenever many candidate days exist
  const minColPx = granularity === 'period' ? 88 : 76;
  const gridMinWidthPx = cols * minColPx;

  const toggleColumn = useCallback(
    (date: string) => {
      if (mode !== 'answer' || readOnly || !onChangeMarks) return;
      const effectiveBrush: Availability = allowMaybe ? brush : 'ok';
      const keys = timeRows.map((tr) => makeSlotKey(granularity, date, tr.id));
      const allMarked = keys.every((k) => marks[k] === effectiveBrush);
      const next = { ...marks };
      for (const k of keys) {
        if (allMarked) delete next[k];
        else next[k] = effectiveBrush;
      }
      onChangeMarks(next);
    },
    [mode, readOnly, onChangeMarks, allowMaybe, brush, timeRows, granularity, marks],
  );

  const toggleRow = useCallback(
    (rowId: string) => {
      if (mode !== 'answer' || readOnly || !onChangeMarks) return;
      const effectiveBrush: Availability = allowMaybe ? brush : 'ok';
      const keys = candidateDates.map((d) => makeSlotKey(granularity, d, rowId));
      const allMarked = keys.every((k) => marks[k] === effectiveBrush);
      const next = { ...marks };
      for (const k of keys) {
        if (allMarked) delete next[k];
        else next[k] = effectiveBrush;
      }
      onChangeMarks(next);
    },
    [mode, readOnly, onChangeMarks, allowMaybe, brush, candidateDates, granularity, marks],
  );

  const refDateForTz = candidateDates[0] ?? todayIso;
  const formatRowLabelForTz = (tr: (typeof timeRows)[number]): { label: string; subLabel?: string } => {
    if (!tzDiffers) return { label: tr.label, subLabel: tr.subLabel };
    if (granularity === 'time') {
      const conv = convertWallClock(refDateForTz, tr.id, eventTimeZone, activeDisplayTz);
      const daySuffix = conv.dayDelta > 0 ? '+1' : conv.dayDelta < 0 ? '-1' : undefined;
      return { label: conv.hhmm, subLabel: daySuffix };
    }
    if (tr.subLabel && tr.subLabel.includes('–')) {
      const [s, e] = tr.subLabel.split('–');
      const cs = convertWallClock(refDateForTz, s, eventTimeZone, activeDisplayTz);
      const ce = convertWallClock(refDateForTz, e, eventTimeZone, activeDisplayTz);
      return { label: tr.label, subLabel: `${cs.hhmm}–${ce.hhmm}` };
    }
    return { label: tr.label, subLabel: tr.subLabel };
  };

  if (cols === 0) {
    return (
      <div className="bezel-frame">
        <div className="bezel-card px-6 py-12 text-center text-[14px] text-[#8a8d87]">
          {t('grid.noCandidatesBody')}
        </div>
      </div>
    );
  }

  return (
    <div className="bezel-frame select-none">
      <div className="bezel-card px-4 pt-4 pb-5 sm:px-6 sm:pt-6 sm:pb-6">
        {/* Card Header */}
        <div className="mb-4 flex items-center justify-between gap-2 sm:mb-5 sm:gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="whitespace-nowrap text-[17px] font-semibold tracking-[-0.025em] text-[#17161b] tabular-nums sm:text-[21px]">
              {headingRange}
            </h2>
            {cols > 6 && (
              <span className="hidden whitespace-nowrap text-[11px] text-[#8a8d87] sm:inline">
                {t('grid.scrollHint', { count: cols })}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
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
          </div>
        </div>

        {/* Mobile touch-mode toggle (Scroll vs Drag-Paint) + bulk select hint in answer mode */}
        {mode === 'answer' && !readOnly && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 sm:hidden">
            <span className="text-[11px] text-[#8a8d87]">
              {t('grid.bulkSelectHint')}
            </span>
            <GlassSegmented
              aria-label={t('grid.touchModeAria')}
              value={touchMode}
              onValueChange={(v) => setTouchMode(v as 'scroll' | 'paint')}
            >
              <GlassSegmentedItem value="scroll">
                <Move className="h-3 w-3" strokeWidth={1.85} />
                <span>{t('grid.touchScroll')}</span>
              </GlassSegmentedItem>
              <GlassSegmentedItem value="paint">
                <Hand className="h-3 w-3" strokeWidth={1.85} />
                <span>{t('grid.touchPaint')}</span>
              </GlassSegmentedItem>
            </GlassSegmented>
          </div>
        )}

        {/* Native Horizontal & Vertical Scrollable Matrix with Sticky Headers & Sticky Time Axis */}
        <div
          ref={scrollRef}
          className="max-h-[480px] overflow-auto overscroll-contain rounded-xl sm:max-h-[540px]"
        >
          <div style={{ minWidth: `${gridMinWidthPx + (granularity === 'period' ? 86 : 56)}px` }}>
            {/* Sticky Top Date Header Row */}
            <div className="sticky top-0 z-20 flex items-end bg-[#fefffd] pb-1.5">
              {/* Sticky Top-Left Corner Spacer */}
              <div className={`sticky left-0 z-30 shrink-0 bg-[#fefffd] ${axisWidthClass}`} />
              <div
                className="grid flex-1"
                style={{ gridTemplateColumns: `repeat(${cols}, minmax(${minColPx}px, 1fr))` }}
              >
                {candidateDates.map((iso) => {
                  const { md, dow } = formatColDateHeader(iso, locale);
                  const isToday = iso === todayIso;
                  const canBulk = mode === 'answer' && !readOnly;
                  return (
                    <button
                      key={iso}
                      type="button"
                      disabled={!canBulk}
                      title={canBulk ? t('grid.bulkColTitle') : undefined}
                      onClick={() => toggleColumn(iso)}
                      className={`focus-ring relative rounded-lg py-1 pb-2 text-center transition-colors ${
                        canBulk ? 'cursor-pointer hover:bg-[var(--surface-chip)]' : 'cursor-default'
                      }`}
                    >
                      <div className="text-[12px] font-medium text-[#17161b] tabular-nums sm:text-[13px]">
                        {md}
                      </div>
                      <div className="text-[11px] text-[#8a8d87]">{dow}</div>
                      {isToday && (
                        <span
                          aria-label={t('common.today')}
                          className="mx-auto mt-0.5 block h-[4.5px] w-[4.5px] rounded-full bg-[#17161b]"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Body: Sticky Left Time Labels + Continuous Liquid Grid */}
            <div className="flex items-stretch">
              <div
                className={`sticky left-0 z-20 flex shrink-0 flex-col bg-[#fefffd] pr-2.5 sm:pr-3 ${axisWidthClass}`}
              >
                {timeRows.map((tr) => {
                  const canBulk = mode === 'answer' && !readOnly;
                  const disp = formatRowLabelForTz(tr);
                  return (
                    <button
                      key={tr.id}
                      type="button"
                      disabled={!canBulk}
                      title={canBulk ? t('grid.bulkRowTitle') : undefined}
                      onClick={() => toggleRow(tr.id)}
                      className={`focus-ring flex flex-col justify-center rounded-lg px-1 text-right transition-colors ${rowHeightClass} ${
                        canBulk ? 'cursor-pointer hover:bg-[var(--surface-chip)]' : 'cursor-default'
                      }`}
                    >
                      <span
                        className={`leading-tight tabular-nums ${
                          granularity === 'period'
                            ? 'text-[12px] font-medium text-[#17161b] sm:text-[13px]'
                            : tr.id.endsWith(':00')
                              ? 'text-[11px] font-medium text-[#5e605c] sm:text-[12px]'
                              : 'text-[10px] text-[#8a8d87]'
                        }`}
                      >
                        {disp.label}
                      </span>
                      {disp.subLabel && (
                        <span className="mt-0.5 text-[9.5px] text-[#8a8d87] tabular-nums">
                          {disp.subLabel}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div
                ref={gridRef}
                role="grid"
                aria-label={t('grid.ariaLabel')}
                onPointerMove={handleGridPointerMove}
                onPointerLeave={handleGridPointerLeave}
                onContextMenu={(e) => {
                  if (mode === 'answer') e.preventDefault();
                }}
                className={`relative grid flex-1 ${
                  mode === 'answer' && touchMode === 'paint' ? 'touch-none' : ''
                }`}
                style={{ gridTemplateColumns: `repeat(${cols}, minmax(${minColPx}px, 1fr))` }}
              >
                {/* Quiet background grid lines */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 grid"
                  style={{
                    gridTemplateColumns: `repeat(${cols}, minmax(${minColPx}px, 1fr))`,
                    gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
                  }}
                >
                  {flatSlots.map((slot) => (
                    <div
                      key={`g-${slot.key}`}
                      className="border-r border-b border-[var(--hairline)]"
                      style={{
                        borderTopWidth: slot.rowIdx === 0 ? 1 : 0,
                        borderLeftWidth: slot.colIdx === 0 ? 1 : 0,
                      }}
                    />
                  ))}
                </div>

                {/* Personal Busy Calendar Unified Event Blocks (rendered cleanly underneath liquid ink) */}
                {mode === 'answer' &&
                  ((busyBlocks && busyBlocks.length > 0) ||
                    (bufferCells && bufferCells.length > 0)) && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 z-[1] grid"
                      style={{
                        gridTemplateColumns: `repeat(${cols}, minmax(${minColPx}px, 1fr))`,
                        gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
                      }}
                    >
                      {bufferCells?.map((bc) => (
                        <div
                          key={`buf-${bc.key}`}
                          style={{
                            gridColumn: `${bc.colIdx + 1} / span 1`,
                            gridRow: `${bc.rowIdx + 1} / span 1`,
                          }}
                          className="p-[2px]"
                        >
                          <div className="flex h-full w-full items-center justify-center rounded-[9px] bg-[var(--busy-buf-bg)]">
                            {bufferMinutes > 0 && (
                              <span className="text-[9.5px] font-normal text-[#b17e6b] tabular-nums">
                                {t('grid.bufferTag', { mins: bufferMinutes })}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}

                      {busyBlocks?.map((blk) => {
                        const span = blk.endRow - blk.startRow + 1;
                        return (
                          <div
                            key={blk.id}
                            style={{
                              gridColumn: `${blk.colIdx + 1} / span 1`,
                              gridRow: `${blk.startRow + 1} / ${blk.endRow + 2}`,
                            }}
                            className="p-[2.5px]"
                          >
                            <div className="flex h-full w-full flex-col justify-start overflow-hidden rounded-[11px] bg-[#f4ebe7] px-2 py-1.5 ring-1 ring-inset ring-[#b85d3b]/15">
                              <div className="flex items-start gap-1">
                                <span className="mt-[4px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#b85d3b]" />
                                <span
                                  className={`text-[10.5px] leading-[1.3] font-medium break-words text-[#853f25] ${
                                    span === 1
                                      ? 'line-clamp-1'
                                      : span === 2
                                        ? 'line-clamp-2'
                                        : 'line-clamp-4'
                                  }`}
                                >
                                  {blk.title}
                                  {blk.extraCount > 0 ? ` +${blk.extraCount}` : ''}
                                </span>
                              </div>
                              {span >= 2 && (
                                <span className="mt-0.5 pl-2.5 text-[9.5px] leading-tight text-[#a86a52] tabular-nums">
                                  {blk.timeText}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                <div className="pointer-events-none absolute inset-0 z-[2]">
                  <LiquidMetaballCanvas
                    rows={rows}
                    cols={cols}
                    targets={liquidTargets}
                    hoveredIndex={hoveredIndex}
                    pointerNorm={pointerNorm}
                    palette={theme === 'dark' ? DARK_PALETTE : DEFAULT_PALETTE}
                    snapKey={`${granularity}:${cols}:${candidateDates[0] ?? ''}`}
                  />
                </div>

                {flatSlots.map((slot, idx) => {
                  const isDark = darkTextFlags[idx];
                  const label = cellLabels[idx];
                  const busyEvents = mode === 'answer' ? busyMap?.get(slot.key) : undefined;
                  const isSelected = mode === 'answer' && Boolean(marks[slot.key]);
                  const isHighlighted =
                    mode === 'heatmap' && Boolean(highlightedSlots?.has(slot.key));
                  const aboveHighlighted =
                    isHighlighted &&
                    slot.rowIdx > 0 &&
                    Boolean(highlightedSlots?.has(flatSlots[idx - cols]?.key ?? ''));
                  const belowHighlighted =
                    isHighlighted &&
                    slot.rowIdx < rows - 1 &&
                    Boolean(highlightedSlots?.has(flatSlots[idx + cols]?.key ?? ''));
                  const isDecided = decidedSlotKeys?.has(slot.key);

                  return (
                    <button
                      key={slot.key}
                      type="button"
                      role="gridcell"
                      aria-label={`${slot.date} ${slot.timeLabel}`}
                      aria-pressed={mode === 'answer' ? isSelected : isHighlighted}
                      disabled={mode === 'answer' && readOnly}
                      onPointerDown={(e) => handleSlotPointerDown(e, slot.key, idx)}
                      onKeyDown={(e) => {
                        if (
                          (e.key === 'Enter' || e.key === ' ') &&
                          mode === 'answer' &&
                          !readOnly &&
                          onChangeMarks
                        ) {
                          e.preventDefault();
                          const effectiveBrush: Availability = allowMaybe ? brush : 'ok';
                          const next = { ...marks };
                          if (next[slot.key] === effectiveBrush) delete next[slot.key];
                          else next[slot.key] = effectiveBrush;
                          onChangeMarks(next);
                        }
                      }}
                      className={`focus-ring relative z-10 flex w-full items-center justify-center overflow-hidden rounded-xl px-1 transition-colors duration-150 ${rowHeightClass} ${
                        mode === 'answer' && readOnly ? 'cursor-default' : 'cursor-pointer'
                      }`}
                    >
                      {isHighlighted && (
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none absolute inset-x-[4px] border-x-[1.5px] ${
                            aboveHighlighted
                              ? 'top-0'
                              : 'top-[4px] rounded-t-[10px] border-t-[1.5px]'
                          } ${
                            belowHighlighted
                              ? 'bottom-0'
                              : 'bottom-[4px] rounded-b-[10px] border-b-[1.5px]'
                          } ${isDark ? 'border-[var(--ink-inverse)] opacity-70' : 'border-[var(--ink-muted)]'}`}
                        />
                      )}

                      {isDecided && (
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none absolute top-1 right-1.5 h-1.5 w-1.5 rounded-full ${
                            isDark ? 'bg-[#fefffd]' : 'bg-[#17161b]'
                          }`}
                        />
                      )}

                      {/* Quiet overlap warning dot if user selects over an imported busy slot */}
                      {busyEvents && isSelected && (
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full ${
                            isDark ? 'bg-[#f2b8a2]' : 'bg-[#b85d3b]'
                          }`}
                        />
                      )}

                      {label && (
                        <span
                          className={`text-[11px] leading-none font-medium tabular-nums transition-colors duration-150 ${
                            isDark ? 'text-[var(--ink-inverse)] opacity-90' : 'text-[var(--ink-secondary)]'
                          }`}
                        >
                          {label}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

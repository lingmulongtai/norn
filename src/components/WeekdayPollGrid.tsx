import { Check, Repeat } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { formatColDateHeader, formatWeekdayLong } from '../lib/dates';
import { useI18n } from '../lib/i18n';
import { useTheme } from '../lib/theme';
import { WEEKDAY_KEYS, type Availability, type SlotAggregate } from '../types';
import {
  DARK_PALETTE,
  DEFAULT_PALETTE,
  LiquidMetaballCanvas,
  type CellLiquidTarget,
} from './LiquidMetaballCanvas';
import type { HeatmapFilter } from './LiquidCalendar';
import { InkButton } from './gooey';

interface WeekdayPollGridProps {
  mode: 'answer' | 'heatmap' | 'create';
  allowedKeys?: Set<string> | null;
  marks: Record<string, Availability>;
  brush?: Availability;
  allowMaybe?: boolean;
  allowPreferred?: boolean;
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
  showLiveOverlap?: boolean;
  maxVotesPerSlot?: number | null;
  slotVoteCounts?: Map<string, number>;
  singleChoice?: boolean;
  readOnly?: boolean;
}

/**
 * 7-column Mon–Sun liquid-ink selector for recurring weekday polls
 * (both CreateEventView weekday picker and PollView weekday date-granularity mode).
 */
export function WeekdayPollGrid({
  mode,
  allowedKeys,
  marks,
  brush = 'ok',
  allowMaybe = true,
  allowPreferred = false,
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
  showLiveOverlap = false,
  maxVotesPerSlot = null,
  slotVoteCounts,
  singleChoice = false,
  readOnly = false,
}: WeekdayPollGridProps) {
  const { locale, t } = useI18n();
  const { resolved: theme } = useTheme();
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [pointerNorm, setPointerNorm] = useState({ x: 0.5, y: 0.5, active: false });

  const keys = useMemo(() => {
    if (mode === 'create' || !allowedKeys || allowedKeys.size === 0) {
      return [...WEEKDAY_KEYS];
    }
    return WEEKDAY_KEYS.filter((k) => allowedKeys.has(k));
  }, [mode, allowedKeys]);

  const isSlotFull = useCallback(
    (key: string): boolean => {
      if (mode !== 'answer' || !maxVotesPerSlot || maxVotesPerSlot <= 0) return false;
      const mine = marks[key];
      if (mine === 'ok' || mine === 'preferred') return false;
      return (slotVoteCounts?.get(key) ?? 0) >= maxVotesPerSlot;
    },
    [mode, maxVotesPerSlot, slotVoteCounts, marks],
  );

  const resolveBrush = useCallback(
    (shiftOrRight = false): Availability => {
      if (mode === 'create') return 'ok';
      if (allowMaybe && shiftOrRight) return 'maybe';
      if (brush === 'maybe' && !allowMaybe) return 'ok';
      if (brush === 'preferred' && !allowPreferred) return 'ok';
      return brush;
    },
    [mode, allowMaybe, allowPreferred, brush],
  );

  const maxOkCount = useMemo(() => {
    if (!aggregates) return 0;
    let best = 0;
    for (const d of aggregates.values()) if (d.okCount > best) best = d.okCount;
    return best;
  }, [aggregates]);

  const maxTotalCount = useMemo(() => {
    if (!aggregates) return 0;
    let best = 0;
    for (const d of aggregates.values()) if (d.totalAvailable > best) best = d.totalAvailable;
    return best;
  }, [aggregates]);

  const { liquidTargets, darkTextFlags, cellMeta } = useMemo(() => {
    const targets: CellLiquidTarget[] = [];
    const darkFlags: boolean[] = [];
    const meta: { subLabel: string | null }[] = [];

    const useSingle = mode === 'answer' || mode === 'create' || Boolean(focusedRespondentMarks);
    const activeMarks = focusedRespondentMarks ?? marks;

    for (const key of keys) {
      if (useSingle) {
        const val = activeMarks[key];
        const isPref = val === 'preferred';
        const isOk = val === 'ok' || isPref;
        const isMaybe = val === 'maybe';
        const agg =
          mode === 'answer' && !focusedRespondentMarks && showLiveOverlap
            ? aggregates?.get(key)
            : undefined;
        const full = isSlotFull(key);
        const capUsed =
          mode === 'answer' && maxVotesPerSlot
            ? (slotVoteCounts?.get(key) ?? 0) + (isOk ? 1 : 0)
            : 0;

        if (isOk) {
          targets.push({ l0: 0, l1: 0, l2: 0, l3: 1 });
          darkFlags.push(true);
          meta.push({
            subLabel: isPref
              ? '◎'
              : maxVotesPerSlot
                ? `${capUsed}/${maxVotesPerSlot}`
                : agg && agg.totalAvailable > 0
                  ? `${agg.okCount}`
                  : mode === 'create'
                    ? null
                    : '○',
          });
        } else if (isMaybe) {
          targets.push({ l0: 0, l1: 1, l2: 0, l3: 0 });
          darkFlags.push(false);
          meta.push({ subLabel: '△' });
        } else if (agg && agg.totalAvailable > 0 && totalRespondents > 0 && !full) {
          targets.push({ l0: 1, l1: agg.ratio >= 0.5 ? 1 : 0, l2: 0, l3: 0 });
          darkFlags.push(false);
          meta.push({ subLabel: `${agg.okCount}` });
        } else {
          targets.push({ l0: 0, l1: 0, l2: 0, l3: 0 });
          darkFlags.push(false);
          meta.push({
            subLabel: full
              ? t('poll.slotFull')
              : mode === 'answer' && maxVotesPerSlot && (slotVoteCounts?.get(key) ?? 0) > 0
                ? `${slotVoteCounts?.get(key) ?? 0}/${maxVotesPerSlot}`
                : null,
          });
        }
      } else {
        const agg = aggregates?.get(key);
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
        const visible =
          heatmapFilter === 'best'
            ? isBest
            : heatmapFilter === 'majority'
              ? isMajority
              : true;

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
        } else if (agg.ratio >= 0.5) tier = 3;
        else if (agg.ratio >= 0.25) tier = 2;

        targets.push({
          l0: tier >= 1 ? 1 : 0,
          l1: tier >= 2 ? 1 : 0,
          l2: tier >= 3 ? 1 : 0,
          l3: tier >= 4 ? 1 : 0,
        });
        darkFlags.push(tier >= 3);
        const pref = agg.preferredCount > 0 ? '◎' : '';
        meta.push({
          subLabel:
            agg.maybeCount > 0
              ? `${pref}${agg.okCount}+${agg.maybeCount}`
              : `${pref}${agg.okCount}`,
        });
      }
    }

    return { liquidTargets: targets, darkTextFlags: darkFlags, cellMeta: meta };
  }, [
    keys,
    mode,
    marks,
    focusedRespondentMarks,
    aggregates,
    totalRespondents,
    heatmapFilter,
    maxOkCount,
    maxTotalCount,
    showLiveOverlap,
    maxVotesPerSlot,
    slotVoteCounts,
    isSlotFull,
    t,
  ]);

  const dragRef = useRef<{
    active: boolean;
    paintValue: Availability | null;
    visited: Set<string>;
    workingMarks: Record<string, Availability>;
  }>({ active: false, paintValue: 'ok', visited: new Set(), workingMarks: {} });

  const applyPreset = (presetKeys: readonly string[]) => {
    if (!onChangeMarks || mode !== 'create') return;
    const next: Record<string, Availability> = {};
    for (const k of presetKeys) next[k] = 'ok';
    onChangeMarks(next);
  };

  const handlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    key: string,
    idx: number,
  ) => {
    if (e.button !== 0 && e.button !== 2) return;
    if (mode === 'heatmap') {
      onInspectSlot?.(inspectedSlot === key ? null : key);
      return;
    }
    if (readOnly || !onChangeMarks || isSlotFull(key)) return;
    e.preventDefault();

    const effective = resolveBrush(e.shiftKey || e.button === 2);
    const paintValue: Availability | null = marks[key] === effective ? null : effective;
    const next = singleChoice && mode === 'answer' ? {} : { ...marks };
    if (paintValue === null) delete next[key];
    else next[key] = paintValue;
    setHoveredIndex(idx);
    onChangeMarks(next);

    if (singleChoice && mode === 'answer') return;

    dragRef.current = {
      active: true,
      paintValue,
      visited: new Set([key]),
      workingMarks: next,
    };
    const onUp = () => {
      dragRef.current.active = false;
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = gridRef.current;
    if (!el || keys.length === 0) return;
    const rect = el.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setPointerNorm({ x: nx, y: ny, active: true });

    const idx = Math.min(keys.length - 1, Math.max(0, Math.floor(nx * keys.length)));
    const key = keys[idx];
    if (!key) return;
    setHoveredIndex(idx);
    if (mode === 'heatmap') onHoverSlot?.(key);

    if (dragRef.current.active && onChangeMarks && !readOnly && !isSlotFull(key)) {
      const d = dragRef.current;
      if (d.visited.has(key)) return;
      d.visited.add(key);
      const next = { ...d.workingMarks };
      if (d.paintValue === null) delete next[key];
      else next[key] = d.paintValue;
      d.workingMarks = next;
      onChangeMarks(next);
    }
  };

  return (
    <div className="bezel-frame select-none">
      <div className="bezel-card px-4 pt-4 pb-5 sm:px-7 sm:pt-6 sm:pb-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 sm:mb-5">
          <div className="flex items-center gap-2">
            <Repeat className="h-4 w-4 text-[#5e605c]" strokeWidth={1.85} />
            <h2 className="text-[17px] font-semibold tracking-[-0.025em] text-[#17161b] sm:text-[21px]">
              {t('create.scheduleWeekdays')}
            </h2>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <span className="whitespace-nowrap text-[12px] text-[#5e605c] tabular-nums sm:text-[13.5px]">
              {statusText}
            </span>
            {actionLabel && onAction && (
              <InkButton
                variant="secondary"
                size="sm"
                disabled={actionDisabled}
                onClick={onAction}
              >
                {actionLabel}
              </InkButton>
            )}
          </div>
        </div>

        {mode === 'create' && (
          <div className="mb-4 flex flex-wrap items-center gap-1.5">
            <InkButton
              variant="secondary"
              size="xs"
              onClick={() => applyPreset(['dow:1', 'dow:2', 'dow:3', 'dow:4', 'dow:5'])}
            >
              {t('create.weekdayWeekdays')}
            </InkButton>
            <InkButton
              variant="secondary"
              size="xs"
              onClick={() => applyPreset(['dow:6', 'dow:7'])}
            >
              {t('create.weekdayWeekends')}
            </InkButton>
            <InkButton
              variant="secondary"
              size="xs"
              onClick={() => applyPreset(WEEKDAY_KEYS)}
            >
              {t('create.weekdayAll')}
            </InkButton>
          </div>
        )}

        <div
          ref={gridRef}
          role="grid"
          aria-label={t('create.scheduleWeekdays')}
          onPointerMove={handleMove}
          onPointerLeave={() => {
            setHoveredIndex(null);
            setPointerNorm((p) => ({ ...p, active: false }));
            if (mode === 'heatmap') onHoverSlot?.(null);
          }}
          onContextMenu={(e) => {
            if (mode === 'answer') e.preventDefault();
          }}
          className="relative grid touch-none"
          style={{ gridTemplateColumns: `repeat(${keys.length}, minmax(0, 1fr))` }}
        >
          <LiquidMetaballCanvas
            rows={1}
            cols={keys.length}
            targets={liquidTargets}
            hoveredIndex={hoveredIndex}
            pointerNorm={pointerNorm}
            palette={theme === 'dark' ? DARK_PALETTE : DEFAULT_PALETTE}
            snapKey={`dow:${keys.join(',')}`}
          />

          {keys.map((key, idx) => {
            const { md } = formatColDateHeader(key, locale);
            const isDark = darkTextFlags[idx];
            const info = cellMeta[idx];
            const isInspected = mode === 'heatmap' && inspectedSlot === key;
            const isDecided = decidedSlot === key;
            const full = isSlotFull(key);

            return (
              <button
                key={key}
                type="button"
                role="gridcell"
                aria-label={formatWeekdayLong(key, locale)}
                aria-pressed={mode === 'heatmap' ? isInspected : Boolean(marks[key])}
                disabled={mode === 'answer' && (readOnly || full)}
                onPointerDown={(e) => handlePointerDown(e, key, idx)}
                className={`focus-ring relative z-10 flex aspect-[0.95/1] w-full flex-col items-center justify-center rounded-2xl transition-colors sm:aspect-[1.15/1] ${
                  mode === 'answer' && (readOnly || full)
                    ? 'cursor-default opacity-50'
                    : 'cursor-pointer'
                }`}
              >
                {isInspected && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-[3px] rounded-[14px] ring-[1.5px] ring-inset ${
                      isDark ? 'ring-[var(--ink-inverse)] opacity-65' : 'ring-[var(--ink)] opacity-30'
                    }`}
                  />
                )}
                {isDecided && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full ${
                      isDark ? 'bg-[#fefffd] text-[#17161b]' : 'bg-[#17161b] text-[#fefffd]'
                    }`}
                  >
                    <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                  </span>
                )}
                <span
                  className={`relative z-10 text-[13.5px] font-medium tabular-nums sm:text-[15.5px] ${
                    isDark ? 'text-[#fefffd]' : 'text-[#17161b]'
                  }`}
                >
                  {md}
                </span>
                {info.subLabel && (
                  <span
                    className={`relative z-10 mt-1 text-[10px] leading-none font-medium tabular-nums ${
                      isDark ? 'text-[var(--ink-inverse)] opacity-80' : 'text-[var(--ink-secondary)]'
                    }`}
                  >
                    {info.subLabel}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

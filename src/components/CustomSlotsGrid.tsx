import { GlassButton } from '@glass-hq/liquid-glass/react';
import { Check } from 'lucide-react';
import { formatCustomSlotLabel, makeSlotKey } from '../lib/dates';
import { useI18n } from '../lib/i18n';
import type { ExternalCalendarEvent } from '../lib/icsParser';
import type { Availability, CustomSlotOption, SlotAggregate } from '../types';
import type { HeatmapFilter } from './LiquidCalendar';

interface CustomSlotsGridProps {
  mode: 'answer' | 'heatmap';
  slots: CustomSlotOption[];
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
  inspectedSlot?: string | null;
  onInspectSlot?: (key: string | null) => void;
  onHoverSlot?: (key: string | null) => void;
  decidedSlot?: string | null;
  busyMap?: Map<string, ExternalCalendarEvent[]>;
  onHoverBusy?: (key: string | null) => void;
  readOnly?: boolean;
  eventTimeZone?: string;
  displayTimeZone?: string;
}

export function CustomSlotsGrid({
  mode,
  slots,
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
  inspectedSlot,
  onInspectSlot,
  onHoverSlot,
  decidedSlot,
  busyMap,
  onHoverBusy,
  readOnly = false,
  eventTimeZone = 'Asia/Tokyo',
  displayTimeZone,
}: CustomSlotsGridProps) {
  const { locale, t } = useI18n();

  const maxOk = aggregates
    ? Math.max(0, ...Array.from(aggregates.values()).map((a) => a.okCount))
    : 0;

  const toggleSlot = (key: string, forceValue?: Availability | null) => {
    if (mode !== 'answer' || readOnly || !onChangeMarks) return;
    const effective = allowMaybe ? brush : 'ok';
    const next = { ...marks };
    if (forceValue !== undefined) {
      if (forceValue === null) delete next[key];
      else next[key] = forceValue;
    } else if (next[key] === effective) {
      delete next[key];
    } else {
      next[key] = effective;
    }
    onChangeMarks(next);
  };

  const selectAll = () => {
    if (mode !== 'answer' || readOnly || !onChangeMarks) return;
    const effective = allowMaybe ? brush : 'ok';
    const next: Record<string, Availability> = {};
    for (const s of slots) next[makeSlotKey('custom', s.date, s.id)] = effective;
    onChangeMarks(next);
  };

  return (
    <div className="bezel-frame select-none">
      <div className="bezel-card px-4 pt-4 pb-5 sm:px-6 sm:pt-6 sm:pb-6">
        <div className="mb-4 flex items-center justify-between gap-2 sm:mb-5">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-[17px] font-semibold tracking-[-0.025em] text-[#17161b] sm:text-[21px]">
              {t('custom.gridHeading')}
            </h2>
            <span className="text-[12px] text-[#8a8d87] tabular-nums">
              {slots.length}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="whitespace-nowrap text-[12px] text-[#5e605c] tabular-nums sm:text-[13.5px]">
              {statusText}
            </span>
            {mode === 'answer' && !readOnly && slots.length > 1 && (
              <GlassButton
                type="button"
                onClick={selectAll}
                className="text-[12px] font-medium"
              >
                {t('custom.selectAll')}
              </GlassButton>
            )}
            {actionLabel && onAction && (
              <GlassButton
                type="button"
                disabled={actionDisabled}
                onClick={onAction}
                className="text-[12.5px] font-medium"
              >
                {actionLabel}
              </GlassButton>
            )}
          </div>
        </div>

        {slots.length === 0 ? (
          <div className="py-10 text-center text-[13.5px] text-[#8a8d87]">
            {t('custom.empty')}
          </div>
        ) : (
          <div className="space-y-2">
            {slots.map((slot) => {
              const key = makeSlotKey('custom', slot.date, slot.id);
              const label = formatCustomSlotLabel(
                slot,
                locale,
                eventTimeZone,
                displayTimeZone || eventTimeZone,
              );
              const activeMarks = focusedRespondentMarks ?? marks;
              const markVal = activeMarks[key];
              const busyEvents = mode === 'answer' ? busyMap?.get(key) : undefined;
              const isDecided = decidedSlot === key;
              const isInspected = mode === 'heatmap' && inspectedSlot === key;

              const agg = aggregates?.get(key);
              const isBest = Boolean(agg && maxOk > 0 && agg.okCount === maxOk);
              const isMajority = Boolean(
                agg && totalRespondents > 0 && agg.totalAvailable >= Math.ceil(totalRespondents / 2),
              );
              const dimmed =
                mode === 'heatmap' &&
                !focusedRespondentMarks &&
                ((heatmapFilter === 'best' && !isBest) ||
                  (heatmapFilter === 'majority' && !isMajority));

              const pctOk =
                agg && totalRespondents > 0 ? (agg.okCount / totalRespondents) * 100 : 0;
              const pctMaybe =
                agg && totalRespondents > 0 ? (agg.maybeCount / totalRespondents) * 100 : 0;

              return (
                <div
                  key={key}
                  onMouseEnter={() => {
                    if (mode === 'heatmap') onHoverSlot?.(key);
                    if (mode === 'answer') onHoverBusy?.(busyEvents ? key : null);
                  }}
                  onMouseLeave={() => {
                    if (mode === 'heatmap') onHoverSlot?.(null);
                    if (mode === 'answer') onHoverBusy?.(null);
                  }}
                  onClick={() => {
                    if (mode === 'heatmap') {
                      onInspectSlot?.(inspectedSlot === key ? null : key);
                    } else if (!readOnly) {
                      toggleSlot(key);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (mode === 'heatmap') onInspectSlot?.(inspectedSlot === key ? null : key);
                      else if (!readOnly) toggleSlot(key);
                    }
                  }}
                  className={`focus-ring relative overflow-hidden rounded-2xl border px-3.5 py-3 transition-all ${
                    mode === 'answer' && !readOnly ? 'cursor-pointer' : 'cursor-pointer'
                  } ${
                    dimmed ? 'opacity-35' : 'opacity-100'
                  } ${
                    mode === 'answer' || focusedRespondentMarks
                      ? markVal === 'ok'
                        ? 'border-transparent bg-[var(--ink)] text-[var(--ink-inverse)]'
                        : markVal === 'maybe'
                          ? 'border-transparent bg-[var(--maybe-liquid)] text-[var(--ink)]'
                          : 'border-[var(--hairline)] bg-[var(--surface-subtle)] text-[var(--ink)] hover:bg-[var(--surface-chip)]'
                      : isInspected
                        ? 'border-[var(--ink-muted)] bg-[var(--surface-chip)]'
                        : 'border-[var(--hairline)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-chip)]'
                  }`}
                >
                  <div className="relative z-10 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-medium tabular-nums">
                          {label}
                        </span>
                        {isDecided && (
                          <span
                            className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
                              markVal === 'ok' && (mode === 'answer' || focusedRespondentMarks)
                                ? 'bg-[#fefffd] text-[#17161b]'
                                : 'bg-[#17161b] text-[#fefffd]'
                            }`}
                          >
                            <Check className="h-3 w-3" strokeWidth={2.2} />
                            <span>{t('poll.decidedBadge')}</span>
                          </span>
                        )}
                      </div>
                      {busyEvents && (
                        <div
                          className={`mt-1 flex items-center gap-1.5 text-[11px] ${
                            markVal === 'ok' ? 'text-[#f2b8a2]' : 'text-[#9b4d31]'
                          }`}
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-[#b85d3b]" />
                          <span className="truncate">
                            {busyEvents.map((ev) => ev.title).join(' · ')}
                          </span>
                        </div>
                      )}
                    </div>

                    {mode === 'answer' && !readOnly ? (
                      <div
                        className="flex shrink-0 items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSlot(key, markVal === 'ok' ? null : 'ok')}
                          className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[13px] font-semibold transition-colors ${
                            markVal === 'ok'
                              ? 'bg-[var(--ink-inverse)] text-[var(--ink)]'
                              : 'bg-[var(--card-bg)] text-[var(--ink)] ring-1 ring-[var(--hairline-strong)] hover:bg-[var(--ink)] hover:text-[var(--ink-inverse)]'
                          }`}
                        >
                          ○
                        </button>
                        {allowMaybe && (
                          <button
                            type="button"
                            onClick={() =>
                              toggleSlot(key, markVal === 'maybe' ? null : 'maybe')
                            }
                            className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[13px] font-semibold transition-colors ${
                              markVal === 'maybe'
                                ? 'bg-[var(--ink)] text-[var(--ink-inverse)]'
                                : 'bg-[var(--card-bg)] text-[var(--ink-secondary)] ring-1 ring-[var(--hairline-strong)] hover:bg-[var(--maybe-liquid)] hover:text-[var(--ink)]'
                            }`}
                          >
                            △
                          </button>
                        )}
                      </div>
                    ) : focusedRespondentMarks ? (
                      <span className="shrink-0 text-[13px] font-semibold">
                        {markVal === 'ok' ? '○' : markVal === 'maybe' ? '△' : '×'}
                      </span>
                    ) : (
                      <div className="shrink-0 text-right tabular-nums">
                        <span className="text-[13.5px] font-semibold text-[#17161b]">
                          ○ {agg?.okCount ?? 0}
                        </span>
                        {(agg?.maybeCount ?? 0) > 0 && (
                          <span className="ml-1.5 text-[12px] text-[#5e605c]">
                            △ {agg?.maybeCount}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {mode === 'heatmap' && !focusedRespondentMarks && totalRespondents > 0 && (
                    <div className="mt-2.5 flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--hairline-strong)]">
                      <div
                        className="h-full bg-[#17161b] transition-[width] duration-200"
                        style={{ width: `${pctOk}%` }}
                      />
                      <div
                        className="h-full bg-[#a8ada5] transition-[width] duration-200"
                        style={{ width: `${pctMaybe}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

import { ArrowLeftRight, Check, Copy, ImageDown, Star } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatSlotKeyJa, getAllValidSlotKeys } from '../lib/dates';
import { exportMatrixAsPng } from '../lib/exportPng';
import { useI18n } from '../lib/i18n';
import { useTheme } from '../lib/theme';
import type { PollEvent, SlotAggregate } from '../types';
import { GooeyTabItem, GooeyTabs, InkButton } from './gooey';

interface ResultsMatrixViewProps {
  event: PollEvent;
  aggregates: Map<string, SlotAggregate>;
  requiredMemberIds: Set<string>;
  onToggleRequiredMember: (id: string) => void;
  inspectedSlot: string | null;
  onInspectSlot: (key: string) => void;
  displayTimeZone?: string;
  onToast: (msg: string) => void;
}

export function ResultsMatrixView({
  event,
  aggregates,
  requiredMemberIds,
  onToggleRequiredMember,
  inspectedSlot,
  onInspectSlot,
  displayTimeZone,
  onToast,
}: ResultsMatrixViewProps) {
  const { locale, t } = useI18n();
  const { resolved: theme } = useTheme();
  const [sortMode, setSortMode] = useState<'chrono' | 'popular'>('chrono');
  const [transposed, setTransposed] = useState<boolean>(false);

  const baseSlotKeys = useMemo(() => {
    const valid = getAllValidSlotKeys(event);
    if (valid.length > 0) return valid;
    return Array.from(aggregates.keys()).sort();
  }, [event, aggregates]);

  const slotKeys = useMemo(() => {
    if (sortMode === 'chrono') return baseSlotKeys;
    return [...baseSlotKeys].sort((a, b) => {
      const aa = aggregates.get(a);
      const bb = aggregates.get(b);
      const sa = aa?.score ?? 0;
      const sb = bb?.score ?? 0;
      if (sb !== sa) return sb - sa;
      const oa = aa?.okCount ?? 0;
      const ob = bb?.okCount ?? 0;
      if (ob !== oa) return ob - oa;
      return a.localeCompare(b);
    });
  }, [baseSlotKeys, sortMode, aggregates]);

  const maxScore = useMemo(() => {
    let best = 0;
    for (const k of slotKeys) {
      const agg = aggregates.get(k);
      if (agg && agg.score > best) best = agg.score;
    }
    return best;
  }, [slotKeys, aggregates]);

  const requiredMatches = (key: string): boolean => {
    if (requiredMemberIds.size === 0) return true;
    for (const id of requiredMemberIds) {
      const resp = event.responses.find((r) => r.id === id);
      if (!resp) continue;
      const v = resp.marks[key];
      if (v !== 'ok' && v !== 'preferred') return false;
    }
    return true;
  };

  const handleCopyCsv = async () => {
    const header = [
      t('matrix.colSlot'),
      ...(event.allowPreferred ? ['◎'] : []),
      '○',
      '△',
      ...event.responses.map((r) => r.name),
    ];
    const rows = slotKeys.map((k) => {
      const agg = aggregates.get(k);
      return [
        formatSlotKeyJa(event, k, locale, displayTimeZone),
        ...(event.allowPreferred ? [String(agg?.preferredCount ?? 0)] : []),
        String(agg?.okCount ?? 0),
        String(agg?.maybeCount ?? 0),
        ...event.responses.map((r) => {
          const v = r.marks[k];
          return v === 'preferred' ? '◎' : v === 'ok' ? '○' : v === 'maybe' ? '△' : '×';
        }),
      ];
    });
    const csv = [header, ...rows]
      .map((line) => line.map((c) => `"${c.replace(/"/g, '""')}"`).join(','))
      .join('\n');
    try {
      await navigator.clipboard.writeText(csv);
      onToast(t('matrix.toastCopiedCsv'));
    } catch {
      onToast(t('app.toast.copyFailed'));
    }
  };

  const handleExportPng = async () => {
    try {
      await exportMatrixAsPng({
        event,
        aggregates,
        sortedKeys: slotKeys,
        locale,
        displayTimeZone,
        theme,
      });
      onToast(t('matrix.toastExportedPng'));
    } catch {
      onToast(t('app.toast.copyFailed'));
    }
  };

  const renderMarkBadge = (m: string | undefined) => {
    if (m === 'preferred') {
      return (
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#17161b] text-[10.5px] font-semibold text-[#fefffd] ring-1 ring-[#17161b]/30 ring-offset-1">
          ◎
        </span>
      );
    }
    if (m === 'ok') {
      return (
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#17161b] text-[11px] font-semibold text-[#fefffd]">
          ○
        </span>
      );
    }
    if (m === 'maybe') {
      return (
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#d8dcd5] text-[11px] font-semibold text-[#17161b]">
          △
        </span>
      );
    }
    return <span className="text-[#c6c8c4]">×</span>;
  };

  return (
    <div className="bezel-frame">
      <div className="bezel-card px-4 pt-4 pb-5 sm:px-6 sm:pt-5 sm:pb-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold tracking-[-0.02em] text-[#17161b] sm:text-[18px]">
              {t('matrix.heading')}
            </h2>
            <p className="mt-0.5 hidden text-[11.5px] text-[#8a8d87] sm:block">
              {t('matrix.requiredHint')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <GooeyTabs
              size="sm"
              aria-label={t('matrix.heading')}
              value={sortMode}
              onValueChange={(v) => setSortMode(v as 'chrono' | 'popular')}
            >
              <GooeyTabItem value="chrono">{t('matrix.sortChrono')}</GooeyTabItem>
              <GooeyTabItem value="popular">{t('matrix.sortPopular')}</GooeyTabItem>
            </GooeyTabs>
            <InkButton
              variant={transposed ? 'primary' : 'secondary'}
              size="xs"
              onClick={() => setTransposed((v) => !v)}
            >
              <ArrowLeftRight className="h-3 w-3" strokeWidth={1.85} />
              <span>{t('matrix.transpose')}</span>
            </InkButton>
            <InkButton
              variant="secondary"
              size="xs"
              disabled={event.responses.length === 0 || slotKeys.length === 0}
              onClick={() => void handleExportPng()}
            >
              <ImageDown className="h-3 w-3" strokeWidth={1.85} />
              <span>{t('matrix.exportPng')}</span>
            </InkButton>
            <InkButton
              variant="secondary"
              size="xs"
              onClick={() => void handleCopyCsv()}
            >
              <Copy className="h-3 w-3" strokeWidth={1.85} />
              <span>{t('matrix.copyCsv')}</span>
            </InkButton>
          </div>
        </div>

        {event.responses.length === 0 || slotKeys.length === 0 ? (
          <div className="py-10 text-center text-[13px] text-[#8a8d87]">
            {t('poll.noResponses')}
          </div>
        ) : !transposed ? (
          <div className="max-h-[500px] overflow-auto overscroll-contain rounded-xl border border-[var(--hairline)]">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead className="sticky top-0 z-20 bg-[#fefffd]">
                <tr className="border-b border-[var(--hairline)]">
                  <th className="sticky left-0 z-30 min-w-[148px] bg-[#fefffd] px-3 py-2.5 font-medium text-[#5e605c]">
                    {t('matrix.colSlot')}
                  </th>
                  <th className="px-2 py-2.5 text-center font-medium text-[#17161b] tabular-nums">
                    ○
                  </th>
                  {event.allowMaybe && (
                    <th className="px-2 py-2.5 text-center font-medium text-[#5e605c] tabular-nums">
                      △
                    </th>
                  )}
                  {event.responses.map((resp) => {
                    const isReq = requiredMemberIds.has(resp.id);
                    return (
                      <th key={resp.id} className="min-w-[68px] px-2 py-2 text-center font-medium">
                        <button
                          type="button"
                          onClick={() => onToggleRequiredMember(resp.id)}
                          title={t('matrix.toggleRequiredTitle', { name: resp.name })}
                          className={`inline-flex max-w-[92px] cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] transition-colors ${
                            isReq
                              ? 'bg-[#17161b] text-[#fefffd]'
                              : 'text-[#17161b] hover:bg-[#ebedea]'
                          }`}
                        >
                          <Star
                            className={`h-2.5 w-2.5 shrink-0 ${
                              isReq ? 'fill-current' : 'opacity-40'
                            }`}
                            strokeWidth={2}
                          />
                          <span className="truncate">{resp.name}</span>
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hairline)]">
                {slotKeys.map((key) => {
                  const agg = aggregates.get(key);
                  const matchesReq = requiredMatches(key);
                  const isBest = Boolean(agg && maxScore > 0 && agg.score === maxScore && matchesReq);
                  const isDecided = event.decidedSlot === key;
                  const isSelected = inspectedSlot === key;

                  return (
                    <tr
                      key={key}
                      onClick={() => onInspectSlot(key)}
                      className={`cursor-pointer transition-colors ${
                        !matchesReq
                          ? 'opacity-30'
                          : isSelected
                            ? 'bg-[#ebedea]'
                            : isBest
                              ? 'bg-[var(--surface-subtle)]'
                              : 'hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      <td className="sticky left-0 z-10 bg-inherit px-3 py-2 font-medium whitespace-nowrap text-[#17161b] tabular-nums">
                        <span className="inline-flex items-center gap-1.5">
                          <span>{formatSlotKeyJa(event, key, locale, displayTimeZone)}</span>
                          {isDecided && (
                            <span className="inline-flex items-center rounded-full bg-[#17161b] p-0.5 text-[#fefffd]">
                              <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-center font-semibold text-[#17161b] tabular-nums">
                        {(agg?.preferredCount ?? 0) > 0 && (
                          <span className="mr-0.5 text-[10px] opacity-75">◎</span>
                        )}
                        {agg?.okCount ?? 0}
                      </td>
                      {event.allowMaybe && (
                        <td className="px-2 py-2 text-center text-[#5e605c] tabular-nums">
                          {agg?.maybeCount ?? 0}
                        </td>
                      )}
                      {event.responses.map((resp) => (
                        <td key={resp.id} className="px-2 py-2 text-center">
                          {renderMarkBadge(resp.marks[key])}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* Transposed Table: Rows = Participants, Columns = Candidate Slots */
          <div className="max-h-[500px] overflow-auto overscroll-contain rounded-xl border border-[var(--hairline)]">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead className="sticky top-0 z-20 bg-[#fefffd]">
                <tr className="border-b border-[var(--hairline)]">
                  <th className="sticky left-0 z-30 min-w-[112px] bg-[#fefffd] px-3 py-2.5 font-medium text-[#5e605c]">
                    {t('poll.respondentsHeading')}
                  </th>
                  {slotKeys.map((key) => {
                    const agg = aggregates.get(key);
                    const matchesReq = requiredMatches(key);
                    const isBest = Boolean(agg && maxScore > 0 && agg.score === maxScore && matchesReq);
                    const isDecided = event.decidedSlot === key;
                    return (
                      <th
                        key={key}
                        onClick={() => onInspectSlot(key)}
                        className={`min-w-[84px] cursor-pointer px-2 py-2 text-center font-medium whitespace-nowrap tabular-nums transition-colors ${
                          !matchesReq
                            ? 'opacity-30'
                            : inspectedSlot === key
                              ? 'bg-[#ebedea]'
                              : isBest
                                ? 'bg-[var(--surface-subtle)]'
                                : ''
                        }`}
                      >
                        <div className="text-[11px] text-[#17161b]">
                          {formatSlotKeyJa(event, key, locale, displayTimeZone)}
                        </div>
                        <div className="mt-0.5 text-[10.5px] font-semibold text-[#5e605c]">
                          ○ {agg?.okCount ?? 0}
                          {isDecided ? ' ✓' : ''}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hairline)]">
                {event.responses.map((resp) => {
                  const isReq = requiredMemberIds.has(resp.id);
                  return (
                    <tr key={resp.id} className="hover:bg-[var(--surface-subtle)]">
                      <td className="sticky left-0 z-10 bg-[#fefffd] px-3 py-2 font-medium whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onToggleRequiredMember(resp.id)}
                          title={t('matrix.toggleRequiredTitle', { name: resp.name })}
                          className={`inline-flex max-w-[116px] cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] transition-colors ${
                            isReq
                              ? 'bg-[#17161b] text-[#fefffd]'
                              : 'text-[#17161b] hover:bg-[#ebedea]'
                          }`}
                        >
                          <Star
                            className={`h-2.5 w-2.5 shrink-0 ${
                              isReq ? 'fill-current' : 'opacity-40'
                            }`}
                            strokeWidth={2}
                          />
                          <span className="truncate">{resp.name}</span>
                        </button>
                      </td>
                      {slotKeys.map((key) => (
                        <td
                          key={key}
                          onClick={() => onInspectSlot(key)}
                          className={`cursor-pointer px-2 py-2 text-center ${
                            !requiredMatches(key) ? 'opacity-30' : ''
                          }`}
                        >
                          {renderMarkBadge(resp.marks[key])}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

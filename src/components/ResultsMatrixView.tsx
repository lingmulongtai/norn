import { GlassButton } from '@glass-hq/liquid-glass/react';
import { Check, Copy, Star } from 'lucide-react';
import { useMemo } from 'react';
import {
  formatSlotKeyJa,
  getAllValidSlotKeys,
} from '../lib/dates';
import { useI18n } from '../lib/i18n';
import type { PollEvent, SlotAggregate } from '../types';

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

  const slotKeys = useMemo(() => {
    const valid = getAllValidSlotKeys(event);
    if (valid.length > 0) return valid;
    return Array.from(aggregates.keys()).sort();
  }, [event, aggregates]);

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
      if (resp.marks[key] !== 'ok') return false;
    }
    return true;
  };

  const handleCopyCsv = async () => {
    const header = [
      t('matrix.colSlot'),
      '○',
      '△',
      ...event.responses.map((r) => r.name),
    ];
    const rows = slotKeys.map((k) => {
      const agg = aggregates.get(k);
      return [
        formatSlotKeyJa(event, k, locale, displayTimeZone),
        String(agg?.okCount ?? 0),
        String(agg?.maybeCount ?? 0),
        ...event.responses.map((r) =>
          r.marks[k] === 'ok' ? '○' : r.marks[k] === 'maybe' ? '△' : '×',
        ),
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

  return (
    <div className="bezel-frame">
      <div className="bezel-card px-4 pt-4 pb-5 sm:px-6 sm:pt-5 sm:pb-6">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold tracking-[-0.02em] text-[#17161b] sm:text-[18px]">
              {t('matrix.heading')}
            </h2>
            <p className="mt-0.5 hidden text-[11.5px] text-[#8a8d87] sm:block">
              {t('matrix.requiredHint')}
            </p>
          </div>
          <GlassButton
            type="button"
            onClick={() => void handleCopyCsv()}
            className="shrink-0 text-[12px] font-medium"
          >
            <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>{t('matrix.copyCsv')}</span>
          </GlassButton>
        </div>

        {event.responses.length === 0 || slotKeys.length === 0 ? (
          <div className="py-10 text-center text-[13px] text-[#8a8d87]">
            {t('poll.noResponses')}
          </div>
        ) : (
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
                        {agg?.okCount ?? 0}
                      </td>
                      {event.allowMaybe && (
                        <td className="px-2 py-2 text-center text-[#5e605c] tabular-nums">
                          {agg?.maybeCount ?? 0}
                        </td>
                      )}
                      {event.responses.map((resp) => {
                        const m = resp.marks[key];
                        return (
                          <td key={resp.id} className="px-2 py-2 text-center">
                            {m === 'ok' ? (
                              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#17161b] text-[11px] font-semibold text-[#fefffd]">
                                ○
                              </span>
                            ) : m === 'maybe' ? (
                              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#d8dcd5] text-[11px] font-semibold text-[#17161b]">
                                △
                              </span>
                            ) : (
                              <span className="text-[#c6c8c4]">×</span>
                            )}
                          </td>
                        );
                      })}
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

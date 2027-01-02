import {
  AlertTriangle,
  Bell,
  Check,
  Copy,
  ImageDown,
  Megaphone,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useI18n } from '../lib/i18n';
import {
  autoAssignShiftsBalanced,
  buildShiftTableCsv,
  buildShiftTableText,
  buildShortageHelpMessage,
  exportShiftSchedulePng,
  type ShiftBoardStats,
} from '../lib/shifts';
import { useTheme } from '../lib/theme';
import type { PollEvent, PollResponse } from '../types';
import { GooeyTabItem, GooeyTabs, InkButton } from './gooey';

interface ShiftBoardViewProps {
  event: PollEvent;
  stats: ShiftBoardStats;
  canEdit: boolean;
  saving: boolean;
  shareUrl: string;
  onUpdateAssignments: (
    next: Record<string, string[]>,
    opts?: { notify?: boolean; toastMsg?: string },
  ) => void;
  onToast: (msg: string) => void;
}

export function ShiftBoardView({
  event,
  stats,
  canEdit,
  saving,
  shareUrl,
  onUpdateAssignments,
  onToast,
}: ShiftBoardViewProps) {
  const { locale, t } = useI18n();
  const { resolved: theme } = useTheme();
  const [filter, setFilter] = useState<'all' | 'shortage'>('all');

  const visibleSlots = useMemo(
    () => (filter === 'shortage' ? stats.slots.filter((s) => s.shortage > 0) : stats.slots),
    [stats.slots, filter],
  );

  const toggleAssign = (slotKey: string, responseId: string) => {
    if (!canEdit || saving) return;
    const current = event.shiftAssignments ?? {};
    const list = current[slotKey] ?? [];
    const nextList = list.includes(responseId)
      ? list.filter((id) => id !== responseId)
      : [...list, responseId];
    const next: Record<string, string[]> = { ...current };
    if (nextList.length === 0) delete next[slotKey];
    else next[slotKey] = nextList;
    onUpdateAssignments(next);
  };

  const handleAutoAssign = () => {
    if (!canEdit || saving) return;
    const balanced = autoAssignShiftsBalanced(event);
    onUpdateAssignments(balanced, { toastMsg: t('shift.toastAutoAssigned') });
  };

  const handleClearAll = () => {
    if (!canEdit || saving) return;
    onUpdateAssignments({}, { toastMsg: t('shift.toastSaved') });
  };

  const copyText = async (text: string, msg: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      onToast(msg);
    } catch {
      onToast(t('app.toast.copyFailed'));
    }
  };

  const handleExportPng = async () => {
    try {
      await exportShiftSchedulePng({
        event,
        stats,
        locale,
        theme,
      });
      onToast(t('shift.toastExportedPng'));
    } catch {
      onToast(t('app.toast.copyFailed'));
    }
  };

  const renderApplicantButton = (
    slotKey: string,
    resp: PollResponse,
    mark: 'preferred' | 'ok' | 'maybe',
    assignedSet: Set<string>,
  ) => {
    const isAssigned = assignedSet.has(resp.id);
    const workload = stats.workloadById.get(resp.id);
    const atLimit = Boolean(
      !isAssigned &&
        workload?.maxShifts &&
        workload.assignedCount >= workload.maxShifts,
    );
    const symbol = mark === 'preferred' ? '◎' : mark === 'ok' ? '○' : '△';

    return (
      <button
        key={resp.id}
        type="button"
        disabled={saving}
        onClick={() => toggleAssign(slotKey, resp.id)}
        title={
          atLimit && workload?.maxShifts
            ? t('shift.staffOverLimit', { max: workload.maxShifts })
            : undefined
        }
        className={`focus-ring inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors disabled:opacity-50 ${
          isAssigned
            ? 'bg-[#17161b] text-[#fefffd]'
            : atLimit
              ? 'bg-[var(--danger-surface)] text-[var(--danger-ink)] ring-1 ring-[var(--danger-border)] hover:bg-[var(--danger-surface-hover)]'
              : mark === 'maybe'
                ? 'bg-[#ebedea] text-[#5e605c] hover:text-[#17161b]'
                : 'bg-[#fefffd] text-[#17161b] ring-1 ring-[var(--hairline-strong)] hover:bg-[#ebedea]'
        }`}
      >
        <span className="text-[10.5px] opacity-80">{isAssigned ? '✓' : symbol}</span>
        <span>{resp.name}</span>
        {resp.roleTag && (
          <span
            className={`text-[10px] ${
              isAssigned ? 'text-[var(--ink-inverse)] opacity-75' : 'text-[#8a8d87]'
            }`}
          >
            {resp.roleTag}
          </span>
        )}
        {workload && (
          <span
            className={`text-[10px] tabular-nums ${
              isAssigned
                ? 'text-[var(--ink-inverse)] opacity-70'
                : atLimit
                  ? 'text-[var(--danger-ink)]'
                  : 'text-[#8a8d87]'
            }`}
          >
            {workload.assignedCount}
            {workload.maxShifts ? `/${workload.maxShifts}` : ''}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="bezel-frame">
      <div className="bezel-card px-4 pt-4 pb-5 sm:px-6 sm:pt-5 sm:pb-6">
        {/* Header & Staffing KPI pills */}
        <div className="mb-3.5 flex flex-wrap items-start justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[16px] font-semibold tracking-[-0.02em] text-[#17161b] sm:text-[18px]">
                {t('shift.boardHeading')}
              </h2>
              <span className="rounded-full bg-[#ebedea] px-2.5 py-0.5 text-[11.5px] font-medium text-[#5e605c] tabular-nums">
                {t('shift.filledSummary', {
                  filled: stats.filledSlots,
                  total: stats.totalSlots,
                })}
              </span>
              {stats.totalSlots > 0 &&
                (stats.shortageSlots === 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#17161b] px-2.5 py-0.5 text-[11.5px] font-medium text-[#fefffd]">
                    <Check className="h-3 w-3" strokeWidth={2.4} />
                    <span>{t('shift.allFilledBadge')}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--danger-surface)] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--danger-ink)] tabular-nums">
                    <AlertTriangle className="h-3 w-3" strokeWidth={2} />
                    <span>
                      {t('shift.shortageSummary', {
                        slots: stats.shortageSlots,
                        seats: stats.totalMissingSeats,
                      })}
                    </span>
                  </span>
                ))}
            </div>
            <p className="mt-1 text-[11.5px] text-[#8a8d87]">
              {canEdit ? t('shift.organizerAssignHint') : t('shift.viewerReadOnlyHint')}
            </p>
          </div>

          <GooeyTabs
            size="sm"
            aria-label={t('shift.boardHeading')}
            value={filter}
            onValueChange={(v) => setFilter(v as 'all' | 'shortage')}
          >
            <GooeyTabItem value="all">{t('shift.filterAll')}</GooeyTabItem>
            <GooeyTabItem value="shortage">
              <span>{t('shift.filterShortage')}</span>
              {stats.shortageSlots > 0 && (
                <span className="ml-0.5 text-[11px] opacity-75 tabular-nums">
                  {stats.shortageSlots}
                </span>
              )}
            </GooeyTabItem>
          </GooeyTabs>
        </div>

        {/* Action toolbar */}
        <div className="mb-4 flex flex-wrap items-center gap-1.5">
          {canEdit && event.responses.length > 0 && (
            <InkButton
              variant="primary"
              size="xs"
              disabled={saving}
              onClick={handleAutoAssign}
            >
              <Sparkles className="h-3 w-3" strokeWidth={1.9} />
              <span>{t('shift.autoAssignBtn')}</span>
            </InkButton>
          )}
          {stats.shortageSlots > 0 && (
            <InkButton
              variant="secondary"
              size="xs"
              onClick={() =>
                void copyText(
                  buildShortageHelpMessage(event, stats, shareUrl, locale),
                  t('shift.toastCopiedHelp'),
                )
              }
            >
              <Megaphone className="h-3 w-3" strokeWidth={1.85} />
              <span>{t('shift.helpCopyBtn')}</span>
            </InkButton>
          )}
          <InkButton
            variant="secondary"
            size="xs"
            disabled={stats.totalSlots === 0}
            onClick={() => void handleExportPng()}
          >
            <ImageDown className="h-3 w-3" strokeWidth={1.85} />
            <span>{t('shift.pngExportBtn')}</span>
          </InkButton>
          <InkButton
            variant="secondary"
            size="xs"
            disabled={stats.totalSlots === 0}
            onClick={() =>
              void copyText(
                buildShiftTableText(event, stats, shareUrl, locale),
                t('shift.toastCopiedText'),
              )
            }
          >
            <Copy className="h-3 w-3" strokeWidth={1.85} />
            <span>{t('shift.textCopyBtn')}</span>
          </InkButton>
          <InkButton
            variant="secondary"
            size="xs"
            disabled={stats.totalSlots === 0}
            onClick={() =>
              void copyText(
                buildShiftTableCsv(event, stats, locale),
                t('shift.toastCopiedCsv'),
              )
            }
          >
            <span>{t('shift.csvCopyBtn')}</span>
          </InkButton>
          {canEdit && event.hasWebhook && (
            <InkButton
              variant="secondary"
              size="xs"
              disabled={saving}
              onClick={() =>
                onUpdateAssignments(event.shiftAssignments ?? {}, {
                  notify: true,
                  toastMsg: t('shift.toastNotified'),
                })
              }
            >
              <Bell className="h-3 w-3" strokeWidth={1.85} />
              <span>{t('shift.notifyBtn')}</span>
            </InkButton>
          )}
          {canEdit && stats.totalAssignedSeats > 0 && (
            <InkButton
              variant="ghost"
              size="xs"
              disabled={saving}
              onClick={handleClearAll}
            >
              <Trash2 className="h-3 w-3" strokeWidth={1.85} />
              <span>{t('shift.clearAssignBtn')}</span>
            </InkButton>
          )}
        </div>

        {/* Slot-by-slot assignment cards */}
        {visibleSlots.length === 0 ? (
          <div className="py-10 text-center text-[13px] text-[#8a8d87]">
            {filter === 'shortage' ? t('shift.allSlotsFilledHint') : t('poll.noResponses')}
          </div>
        ) : (
          <div className="max-h-[520px] space-y-2.5 overflow-y-auto overscroll-contain pr-0.5">
            {visibleSlots.map((slot) => {
              const assignedSet = new Set(slot.assignedIds);
              const allApplicants = [
                ...slot.preferredApplicants.map((r) => ({ r, mark: 'preferred' as const })),
                ...slot.okApplicants.map((r) => ({ r, mark: 'ok' as const })),
                ...slot.maybeApplicants.map((r) => ({ r, mark: 'maybe' as const })),
              ];

              return (
                <div
                  key={slot.key}
                  className={`rounded-2xl border p-3.5 transition-colors ${
                    slot.isFilled
                      ? 'border-[var(--hairline)] bg-[var(--surface-subtle)]'
                      : 'border-[var(--danger-border)] bg-[var(--danger-card)]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13.5px] font-semibold text-[#17161b] tabular-nums">
                        {slot.label}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                          slot.isFilled
                            ? 'bg-[#17161b] text-[#fefffd]'
                            : 'bg-[var(--danger-surface)] text-[var(--danger-ink)]'
                        }`}
                      >
                        <span>
                          {slot.assigned.length}/{slot.required}
                        </span>
                        <span>
                          {slot.isFilled
                            ? t('shift.slotFilled')
                            : t('shift.slotShort', { count: slot.shortage })}
                        </span>
                      </span>
                    </div>

                    {/* Assigned staff summary pills (quick remove when organizer) */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {slot.assigned.length === 0 ? (
                        <span className="text-[11.5px] text-[#8a8d87]">
                          {t('shift.unassigned')}
                        </span>
                      ) : (
                        slot.assigned.map((r) => (
                          <span
                            key={r.id}
                            className="inline-flex items-center gap-1 rounded-full bg-[#17161b] px-2.5 py-0.5 text-[11.5px] font-medium text-[#fefffd]"
                          >
                            <span>{r.name}</span>
                            {r.roleTag && (
                              <span className="text-[10px] opacity-75">({r.roleTag})</span>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                aria-label={t('common.delete')}
                                onClick={() => toggleAssign(slot.key, r.id)}
                                className="ml-0.5 cursor-pointer opacity-70 hover:opacity-100"
                              >
                                <X className="h-3 w-3" strokeWidth={2.2} />
                              </button>
                            )}
                          </span>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Organizer quick-assign applicant chips */}
                  {canEdit && (
                    <div className="mt-2.5 border-t border-[var(--hairline)] pt-2.5">
                      {allApplicants.length === 0 ? (
                        <span className="text-[11.5px] text-[#8a8d87]">
                          {t('shift.noApplicants')}
                        </span>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {allApplicants.map(({ r, mark }) =>
                            renderApplicantButton(slot.key, r, mark, assignedSet),
                          )}
                        </div>
                      )}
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

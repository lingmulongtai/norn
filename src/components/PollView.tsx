import {
  GlassButton,
  GlassGroup,
  GlassSegmented,
  GlassSegmentedItem,
} from '@glass-hq/liquid-glass/react';
import {
  CalendarPlus,
  Check,
  Download,
  Eye,
  Link2,
  Lock,
  Pencil,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  deleteResponseApi,
  submitResponseApi,
  updateEventApi,
} from '../lib/api';
import {
  buildGoogleCalendarUrl,
  computeSlotAggregates,
  downloadIcsFile,
  formatDeadlineShortJa,
  formatSlotKeyJa,
  getTopCandidateBlocks,
  isEventClosed,
} from '../lib/dates';
import {
  buildBusyMap,
  buildMergedBusyLayout,
  computeAutoFillFreeMarks,
  formatExternalEventTime,
} from '../lib/calendarSync';
import { useI18n } from '../lib/i18n';
import type { ExternalCalendarEvent } from '../lib/icsParser';
import {
  clearSavedIdentity,
  getSavedIdentity,
  getTrackedEvent,
  setSavedIdentity,
} from '../lib/localHistory';
import type { Availability, CandidateBlock, PollEvent, PollResponse } from '../types';
import { CalendarImportPanel } from './CalendarImportPanel';
import { LiquidCalendar, type HeatmapFilter } from './LiquidCalendar';
import { LiquidTimeGrid } from './LiquidTimeGrid';

interface PollViewProps {
  event: PollEvent;
  viewMode: 'answer' | 'results';
  justCreated?: boolean;
  onDismissCreated?: () => void;
  onViewModeChange: (next: 'answer' | 'results') => void;
  onEditEvent: () => void;
  onEventUpdated: (ev: PollEvent) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onCopyUrl: (kind: 'answer' | 'results') => void;
  onToast: (message: string) => void;
}

function expandDecidedSlotKeys(event: PollEvent, decided: string | null): Set<string> {
  if (!decided) return new Set();
  if (event.granularity !== 'time' || !decided.includes('~')) {
    return new Set([decided]);
  }
  // Merged range "YYYY-MM-DDTHH:MM~HH:MM"
  const [date, rangePart] = decided.split('T');
  const [startStr, endStr] = rangePart.split('~');
  const [sh, sm] = startStr.split(':').map(Number);
  const [eh, em] = endStr.split(':').map(Number);
  const startMin = sh * 60 + sm;
  const endMin = eh * 60 + em;
  const step = event.timeConfig.stepMinutes || 60;
  const keys = new Set<string>();
  for (let m = startMin; m < endMin; m += step) {
    const hh = String(Math.floor(m / 60)).padStart(2, '0');
    const mm = String(m % 60).padStart(2, '0');
    keys.add(`${date}T${hh}:${mm}`);
  }
  return keys;
}

export function PollView({
  event,
  viewMode,
  justCreated = false,
  onDismissCreated,
  onViewModeChange,
  onEditEvent,
  onEventUpdated,
  onDirtyChange,
  onCopyUrl,
  onToast,
}: PollViewProps) {
  const { locale, t } = useI18n();
  const [month, setMonth] = useState<string>(event.defaultMonth);
  const [brush, setBrush] = useState<Availability>('ok');

  // Draft answer / edit state
  const [myIdentityId, setMyIdentityId] = useState<string | null>(null);
  const [editingResponseId, setEditingResponseId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [comment, setComment] = useState('');
  const [draftMarks, setDraftMarks] = useState<Record<string, Availability>>({});
  const [clearedBackup, setClearedBackup] = useState<Record<string, Availability> | null>(null);
  const [saving, setSaving] = useState(false);

  // Results / Heatmap state
  const [heatmapFilter, setHeatmapFilter] = useState<HeatmapFilter>('all');
  const [hoveredMemberId, setHoveredMemberId] = useState<string | null>(null);
  const [pinnedMemberId, setPinnedMemberId] = useState<string | null>(null);
  const [inspectedBlockId, setInspectedBlockId] = useState<string | null>(null);
  const [hoveredSlotKey, setHoveredSlotKey] = useState<string | null>(null);

  // Passcode prompt for organizer actions
  const [passcodeInput, setPasscodeInput] = useState('');
  const [pendingAction, setPendingAction] = useState<
    null | { type: 'decide'; slotKey: string } | { type: 'toggleClose' }
  >(null);

  // Personal imported calendar state (strictly client-side, never uploaded)
  const [importedEvents, setImportedEvents] = useState<ExternalCalendarEvent[]>([]);
  const [importedSource, setImportedSource] = useState<string | null>(null);
  const [bufferMinutes, setBufferMinutes] = useState<number>(30);
  const [treatAllDayAsBusy, setTreatAllDayAsBusy] = useState<boolean>(true);
  const [hoveredBusyKey, setHoveredBusyKey] = useState<string | null>(null);

  const closed = isEventClosed(event);

  useEffect(() => {
    setMonth(event.defaultMonth);
    setHoveredMemberId(null);
    setPinnedMemberId(null);
    setHoveredSlotKey(null);
    setHoveredBusyKey(null);
    setClearedBackup(null);
    setPendingAction(null);
    setPasscodeInput('');
    if (!event.allowMaybe) setBrush('ok');

    const saved = getSavedIdentity(event.id);
    const existing = saved
      ? event.responses.find((r) => r.id === saved.responseId)
      : undefined;

    if (existing) {
      setMyIdentityId(existing.id);
      setEditingResponseId(existing.id);
      setName(existing.name);
      setComment(existing.comment);
      setDraftMarks({ ...existing.marks });
    } else {
      setMyIdentityId(null);
      setEditingResponseId(null);
      setName('');
      setComment('');
      setDraftMarks({});
    }

    const top = getTopCandidateBlocks(event, 1, locale)[0];
    setInspectedBlockId(event.decidedSlot ?? top?.id ?? null);
  }, [event.id]);

  const allowedDates = useMemo(
    () => (event.candidateDates.length > 0 ? new Set(event.candidateDates) : null),
    [event.candidateDates],
  );

  const aggregates = useMemo(() => computeSlotAggregates(event), [event]);
  const topBlocks = useMemo(() => getTopCandidateBlocks(event, 5, locale), [event, locale]);
  const decidedSlotKeys = useMemo(
    () => expandDecidedSlotKeys(event, event.decidedSlot),
    [event],
  );

  const busyMap = useMemo(
    () =>
      buildBusyMap(event, importedEvents, {
        bufferMinutes: event.granularity === 'date' ? 0 : bufferMinutes,
        treatAllDayAsBusy,
        extraMonth: month,
      }),
    [event, importedEvents, bufferMinutes, treatAllDayAsBusy, month],
  );

  const mergedBusyLayout = useMemo(
    () => buildMergedBusyLayout(event, importedEvents, busyMap, treatAllDayAsBusy, locale),
    [event, importedEvents, busyMap, treatAllDayAsBusy, locale],
  );

  const hoveredBusyEvents = hoveredBusyKey ? busyMap.get(hoveredBusyKey) ?? null : null;

  const mySavedResponse = useMemo(
    () => (myIdentityId ? event.responses.find((r) => r.id === myIdentityId) ?? null : null),
    [myIdentityId, event.responses],
  );

  const editingTarget = useMemo(
    () =>
      editingResponseId
        ? event.responses.find((r) => r.id === editingResponseId) ?? null
        : null,
    [editingResponseId, event.responses],
  );

  const isDirty = useMemo(() => {
    if (closed) return false;
    if (editingTarget) {
      if (name !== editingTarget.name) return true;
      if (comment !== editingTarget.comment) return true;
      const draftKeys = Object.keys(draftMarks);
      const savedKeys = Object.keys(editingTarget.marks);
      if (draftKeys.length !== savedKeys.length) return true;
      for (const k of draftKeys) {
        if (draftMarks[k] !== editingTarget.marks[k]) return true;
      }
      return false;
    }
    return (
      name.trim().length > 0 ||
      comment.trim().length > 0 ||
      Object.keys(draftMarks).length > 0
    );
  }, [closed, editingTarget, name, comment, draftMarks]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  const { okCount, maybeCount, totalSelected } = useMemo(() => {
    let ok = 0;
    let maybe = 0;
    for (const v of Object.values(draftMarks)) {
      if (v === 'ok') ok++;
      else if (v === 'maybe') maybe++;
    }
    return { okCount: ok, maybeCount: maybe, totalSelected: ok + maybe };
  }, [draftMarks]);

  const unitLabel =
    event.granularity === 'date' ? t('common.unit.day') : t('common.unit.slot');

  const activeMemberId = hoveredMemberId ?? pinnedMemberId;
  const activeMember = useMemo(
    () => (activeMemberId ? event.responses.find((r) => r.id === activeMemberId) ?? null : null),
    [activeMemberId, event.responses],
  );

  // Active inspected detail (hovered slot takes live priority, otherwise pinned block/slot, otherwise top candidate)
  const activeDetail = useMemo<{
    slotKey: string;
    label: string;
    ok: PollResponse[];
    maybe: PollResponse[];
    unavailable: PollResponse[];
    highlightKeys: Set<string>;
  } | null>(() => {
    if (hoveredSlotKey) {
      const agg = aggregates.get(hoveredSlotKey);
      if (agg) {
        return {
          slotKey: hoveredSlotKey,
          label: formatSlotKeyJa(event, hoveredSlotKey, locale),
          ok: agg.ok,
          maybe: agg.maybe,
          unavailable: agg.unavailable,
          highlightKeys: new Set([hoveredSlotKey]),
        };
      }
    }

    const targetId = inspectedBlockId ?? topBlocks[0]?.id ?? null;
    if (!targetId) return null;

    const matchedBlock: CandidateBlock | undefined = topBlocks.find((b) => b.id === targetId);
    if (matchedBlock) {
      const okSet = new Set(matchedBlock.ok.map((r) => r.id));
      const maybeSet = new Set(matchedBlock.maybe.map((r) => r.id));
      const unavailable = event.responses.filter(
        (r) => !okSet.has(r.id) && !maybeSet.has(r.id),
      );
      return {
        slotKey: matchedBlock.id,
        label: formatSlotKeyJa(event, matchedBlock.id, locale),
        ok: matchedBlock.ok,
        maybe: matchedBlock.maybe,
        unavailable,
        highlightKeys: new Set(matchedBlock.slotKeys),
      };
    }

    const singleAgg = aggregates.get(targetId);
    if (singleAgg) {
      return {
        slotKey: targetId,
        label: formatSlotKeyJa(event, targetId, locale),
        ok: singleAgg.ok,
        maybe: singleAgg.maybe,
        unavailable: singleAgg.unavailable,
        highlightKeys: new Set([targetId]),
      };
    }

    // Fallback for a decided merged range not in top 5
    const keys = expandDecidedSlotKeys(event, targetId);
    const firstKey = Array.from(keys)[0];
    const firstAgg = firstKey ? aggregates.get(firstKey) : undefined;
    if (firstAgg) {
      return {
        slotKey: targetId,
        label: formatSlotKeyJa(event, targetId, locale),
        ok: firstAgg.ok,
        maybe: firstAgg.maybe,
        unavailable: firstAgg.unavailable,
        highlightKeys: keys,
      };
    }
    return null;
  }, [hoveredSlotKey, inspectedBlockId, topBlocks, aggregates, event, locale]);

  const handleDraftChange = (next: Record<string, Availability>) => {
    setClearedBackup(null);
    setDraftMarks(next);
  };

  const handleClear = () => {
    if (totalSelected === 0) return;
    setClearedBackup({ ...draftMarks });
    setDraftMarks({});
  };

  const handleUndoClear = () => {
    if (!clearedBackup) return;
    setDraftMarks(clearedBackup);
    setClearedBackup(null);
  };

  const handleAutoFillFree = () => {
    const autoMarks = computeAutoFillFreeMarks(event, busyMap, month);
    const count = Object.keys(autoMarks).length;
    setClearedBackup(totalSelected > 0 ? { ...draftMarks } : null);
    setDraftMarks(autoMarks);
    onToast(t('poll.toastAutoFilled', { count, unit: unitLabel }));
  };

  const handlePruneBusy = () => {
    let removed = 0;
    const next: Record<string, Availability> = {};
    for (const [k, v] of Object.entries(draftMarks)) {
      if (busyMap.has(k)) {
        removed++;
      } else {
        next[k] = v;
      }
    }
    if (removed === 0) {
      onToast(t('poll.toastNoOverlap'));
      return;
    }
    setClearedBackup({ ...draftMarks });
    setDraftMarks(next);
    onToast(t('poll.toastPruned', { count: removed, unit: unitLabel }));
  };

  const startEditingResponse = (resp: PollResponse) => {
    setEditingResponseId(resp.id);
    setName(resp.name);
    setComment(resp.comment);
    setDraftMarks({ ...resp.marks });
    setClearedBackup(null);
    onViewModeChange('answer');
  };

  const startFreshResponse = () => {
    setEditingResponseId(null);
    setName('');
    setComment('');
    setDraftMarks({});
    setClearedBackup(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onToast(t('poll.toastNeedName'));
      return;
    }
    if (totalSelected === 0) {
      onToast(t('poll.toastNeedSlot', { unit: unitLabel }));
      return;
    }
    setSaving(true);
    try {
      const result = await submitResponseApi(event.id, {
        responseId: editingResponseId ?? undefined,
        name: name.trim(),
        comment: comment.trim(),
        marks: draftMarks,
      });
      setSavedIdentity(event.id, {
        responseId: result.response.id,
        name: result.response.name,
        updatedAt: result.response.updatedAt,
      });
      setMyIdentityId(result.response.id);
      setEditingResponseId(result.response.id);
      onEventUpdated(result.event);
      onToast(
        editingResponseId
          ? t('poll.toastResponseUpdated')
          : t('poll.toastResponseSaved'),
      );
      onViewModeChange('results');
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('poll.toastSaveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteResponse = async (respId: string) => {
    setSaving(true);
    try {
      const result = await deleteResponseApi(event.id, respId);
      if (editingResponseId === respId) {
        startFreshResponse();
      }
      if (myIdentityId === respId) {
        clearSavedIdentity(event.id);
        setMyIdentityId(null);
      }
      if (pinnedMemberId === respId) setPinnedMemberId(null);
      onEventUpdated(result.event);
      onToast(t('poll.toastResponseDeleted'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('poll.toastDeleteFailed'));
    } finally {
      setSaving(false);
    }
  };

  const executeOrganizerAction = async (
    action: { type: 'decide'; slotKey: string } | { type: 'toggleClose' },
    passcode?: string,
  ) => {
    const creatorToken = getTrackedEvent(event.id)?.creatorToken;
    try {
      if (action.type === 'decide') {
        const nextDecided = event.decidedSlot === action.slotKey ? null : action.slotKey;
        const result = await updateEventApi(event.id, {
          decidedSlot: nextDecided,
          passcode,
          creatorToken,
        });
        onEventUpdated(result.event);
        onToast(
          nextDecided
            ? t('poll.toastDecided', {
                slot: formatSlotKeyJa(event, nextDecided, locale),
              })
            : t('poll.toastUndecided'),
        );
      } else {
        const result = await updateEventApi(event.id, {
          closed: !event.closed,
          passcode,
          creatorToken,
        });
        onEventUpdated(result.event);
        onToast(result.event.closed ? t('poll.toastClosed') : t('poll.toastReopened'));
      }
      setPendingAction(null);
      setPasscodeInput('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('poll.toastUpdateFailed'));
    }
  };

  const triggerOrganizerAction = (
    action: { type: 'decide'; slotKey: string } | { type: 'toggleClose' },
  ) => {
    const creatorToken = getTrackedEvent(event.id)?.creatorToken;
    if (event.hasPasscode && !creatorToken) {
      setPendingAction(action);
      return;
    }
    void executeOrganizerAction(action);
  };

  const cardStatusText = useMemo(() => {
    if (viewMode === 'answer') {
      if (totalSelected === 0) return t('poll.statusUnselected');
      if (maybeCount > 0 && okCount > 0) return `○ ${okCount} · △ ${maybeCount}`;
      if (maybeCount > 0) return `△ ${maybeCount}${unitLabel}`;
      return t('poll.statusSelected', { count: okCount, unit: unitLabel });
    }
    if (activeMember) {
      const mCount = Object.keys(activeMember.marks).length;
      return `${activeMember.name} · ${mCount}${unitLabel}`;
    }
    return t('poll.statusResponses', { count: event.responses.length });
  }, [
    viewMode,
    totalSelected,
    okCount,
    maybeCount,
    unitLabel,
    activeMember,
    event.responses.length,
    t,
  ]);

  const cardActionLabel =
    viewMode === 'answer'
      ? t('common.clear')
      : pinnedMemberId
        ? t('poll.actionResetFilter')
        : heatmapFilter !== 'all'
          ? t('poll.actionShowAll')
          : undefined;

  const handleCardAction = () => {
    if (viewMode === 'answer') {
      handleClear();
    } else if (pinnedMemberId) {
      setPinnedMemberId(null);
    } else if (heatmapFilter !== 'all') {
      setHeatmapFilter('all');
    }
  };

  const granularityText =
    event.granularity === 'date'
      ? t('common.granularity.date')
      : event.granularity === 'period'
        ? t('common.granularity.period')
        : t('common.granularity.minutes', { minutes: event.timeConfig.stepMinutes });

  return (
    <main className="mx-auto w-full max-w-[1060px] px-4 pb-16 sm:px-8">
      {/* Newly created share banner */}
      {justCreated && (
        <div className="animate-gentle-in mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--hairline-strong)] bg-[#fefffd] px-4 py-3">
          <div className="text-[13.5px] text-[#17161b]">
            <span className="font-semibold">{t('poll.createdBannerLead')}</span>
            <span className="ml-1.5 text-[#5e605c]">{t('poll.createdBannerSub')}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <GlassButton
              type="button"
              tint="#17161b"
              style={{ color: '#fefffd' }}
              onClick={() => onCopyUrl('answer')}
              className="text-[12px] font-medium"
            >
              <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>{t('poll.copyAnswerBtn')}</span>
            </GlassButton>
            <GlassButton
              type="button"
              onClick={() => onCopyUrl('results')}
              className="text-[12px] font-medium"
            >
              <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>{t('poll.copyResultsBtn')}</span>
            </GlassButton>
            {onDismissCreated && (
              <GlassButton
                type="button"
                aria-label={t('common.close')}
                onClick={onDismissCreated}
                className="lg-round"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
              </GlassButton>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-col items-start gap-8 lg:flex-row lg:gap-10">
        {/* Left primary stage: Mode Switcher + Double-Bezel Liquid Surface */}
        <section className="w-full flex-1 lg:max-w-[616px]">
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5 px-1">
            {/* Authentic @glass-hq/liquid-glass floating segmented controls */}
            <GlassSegmented
              glass
              kind="tabs"
              aria-label={t('poll.modeSwitchAria')}
              value={viewMode}
              onValueChange={(v) => onViewModeChange(v as 'answer' | 'results')}
            >
              <GlassSegmentedItem value="answer">
                {editingResponseId ? t('poll.tabEditAnswer') : t('poll.tabAnswer')}
              </GlassSegmentedItem>
              <GlassSegmentedItem value="results">
                <span>{t('poll.tabResults')}</span>
                <span className="text-[12px] opacity-55 tabular-nums">
                  {event.responses.length}
                </span>
              </GlassSegmentedItem>
            </GlassSegmented>

            {viewMode === 'answer' ? (
              event.allowMaybe ? (
                <GlassSegmented
                  glass
                  aria-label={t('poll.brushAria')}
                  value={brush}
                  onValueChange={(v) => setBrush(v as Availability)}
                >
                  <GlassSegmentedItem value="ok">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#17161b]" />
                    <span>{t('poll.brushOk')}</span>
                  </GlassSegmentedItem>
                  <GlassSegmentedItem value="maybe">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#b8bdb5]" />
                    <span>{t('poll.brushMaybe')}</span>
                  </GlassSegmentedItem>
                </GlassSegmented>
              ) : (
                <span className="text-[12px] text-[#8a8d87]">
                  {t('poll.okOnlyNotice')}
                </span>
              )
            ) : (
              <GlassSegmented
                glass
                aria-label={t('poll.filterAria')}
                value={pinnedMemberId ? 'all' : heatmapFilter}
                onValueChange={(key) => {
                  setPinnedMemberId(null);
                  setHeatmapFilter(key as HeatmapFilter);
                }}
              >
                <GlassSegmentedItem value="all">{t('poll.filterAll')}</GlassSegmentedItem>
                <GlassSegmentedItem value="majority">
                  {t('poll.filterMajority')}
                </GlassSegmentedItem>
                <GlassSegmentedItem value="best">{t('poll.filterBest')}</GlassSegmentedItem>
              </GlassSegmented>
            )}
          </div>

          {/* Centerpiece Liquid Surface: Monthly Calendar OR Time-Slot Grid */}
          {event.granularity === 'date' ? (
            <LiquidCalendar
              mode={viewMode === 'answer' ? 'answer' : 'heatmap'}
              month={month}
              onMonthChange={setMonth}
              allowedDates={allowedDates}
              marks={draftMarks}
              brush={brush}
              allowMaybe={event.allowMaybe}
              onChangeMarks={handleDraftChange}
              statusText={cardStatusText}
              actionLabel={cardActionLabel}
              actionDisabled={viewMode === 'answer' && totalSelected === 0}
              onAction={handleCardAction}
              aggregates={aggregates}
              totalRespondents={event.responses.length}
              heatmapFilter={heatmapFilter}
              focusedRespondentMarks={
                viewMode === 'results' ? activeMember?.marks ?? null : null
              }
              inspectedSlot={activeDetail?.slotKey ?? null}
              onInspectSlot={setInspectedBlockId}
              onHoverSlot={setHoveredSlotKey}
              decidedSlot={event.decidedSlot}
              deadline={event.deadline}
              busyMap={busyMap}
              onHoverBusy={setHoveredBusyKey}
              readOnly={closed}
            />
          ) : (
            <LiquidTimeGrid
              mode={viewMode === 'answer' ? 'answer' : 'heatmap'}
              granularity={event.granularity}
              candidateDates={event.candidateDates}
              timeConfig={event.timeConfig}
              marks={draftMarks}
              brush={brush}
              allowMaybe={event.allowMaybe}
              onChangeMarks={handleDraftChange}
              statusText={cardStatusText}
              actionLabel={cardActionLabel}
              actionDisabled={viewMode === 'answer' && totalSelected === 0}
              onAction={handleCardAction}
              aggregates={aggregates}
              totalRespondents={event.responses.length}
              heatmapFilter={heatmapFilter}
              focusedRespondentMarks={
                viewMode === 'results' ? activeMember?.marks ?? null : null
              }
              highlightedSlots={activeDetail?.highlightKeys ?? null}
              onInspectSlot={setInspectedBlockId}
              onHoverSlot={setHoveredSlotKey}
              decidedSlotKeys={decidedSlotKeys}
              busyMap={busyMap}
              busyBlocks={mergedBusyLayout.blocks}
              bufferCells={mergedBusyLayout.bufferCells}
              bufferMinutes={bufferMinutes}
              onHoverBusy={setHoveredBusyKey}
              readOnly={closed}
            />
          )}

          {/* Quiet caption / live personal busy event readout below card */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-2 text-[12px] text-[#8a8d87]">
            {viewMode === 'answer' ? (
              hoveredBusyEvents && hoveredBusyKey ? (
                <span className="inline-flex items-center gap-1.5 text-[#9b4d31]">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#b85d3b]" />
                  <span>
                    {t('poll.myBusyPrefix')}
                    {hoveredBusyEvents
                      .map((ev) => `${formatExternalEventTime(ev, locale)} ${ev.title}`)
                      .join(' · ')}
                  </span>
                </span>
              ) : (
                <>
                  <span>
                    {closed
                      ? t('poll.closedNotice')
                      : event.allowMaybe
                        ? t('poll.hintWithMaybe')
                        : t('poll.hintNoMaybe')}
                  </span>
                  <div className="flex items-center gap-3">
                    {importedEvents.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-[#9b4d31]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#b85d3b]" />
                        <span>{t('poll.busyPrivateTag')}</span>
                      </span>
                    )}
                    {clearedBackup && (
                      <button
                        type="button"
                        onClick={handleUndoClear}
                        className="focus-ring inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium text-[#17161b] transition-colors hover:bg-[#ebedea]"
                      >
                        <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                        <span>{t('poll.undoClear')}</span>
                      </button>
                    )}
                  </div>
                </>
              )
            ) : activeMember ? (
              <span>{t('poll.showingMember', { name: activeMember.name })}</span>
            ) : (
              <>
                <span>{t('poll.heatmapHint')}</span>
                <div className="flex items-center gap-1.5">
                  <span>{t('poll.scaleLow')}</span>
                  <span className="h-2.5 w-2.5 rounded-full bg-[#e8ebe6]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#d4d8d2]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#565860]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#17161b]" />
                  <span>{t('poll.scaleHigh')}</span>
                </div>
              </>
            )}
          </div>
        </section>

        {/* Right contextual panel */}
        <aside className="w-full shrink-0 lg:w-[356px] lg:pt-1">
          {/* Event meta header */}
          <div className="border-b border-[var(--hairline)] pb-5">
            <div className="flex items-start justify-between gap-2.5">
              <h1 className="text-[20px] leading-snug font-semibold tracking-[-0.02em] text-[#17161b]">
                {event.title}
              </h1>
              <div className="flex shrink-0 items-center gap-1.5">
                <GlassButton
                  type="button"
                  onClick={onEditEvent}
                  aria-label={t('poll.editEventAria')}
                  title={t('poll.editEventAria')}
                  className="text-[12px] font-medium"
                >
                  <SlidersHorizontal className="h-3 w-3" strokeWidth={1.75} />
                  <span>{t('common.edit')}</span>
                </GlassButton>
                <GlassButton
                  type="button"
                  onClick={() => triggerOrganizerAction({ type: 'toggleClose' })}
                  title={closed ? t('poll.reopenTitle') : t('poll.closeTitle')}
                  className="text-[12px] font-medium"
                >
                  {closed ? (
                    <>
                      <Lock className="h-3 w-3" strokeWidth={1.75} />
                      <span>{t('poll.statusClosed')}</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="h-3 w-3" strokeWidth={1.75} />
                      <span>{t('poll.statusOpen')}</span>
                    </>
                  )}
                </GlassButton>
              </div>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-[#8a8d87] tabular-nums">
              <span>{granularityText}</span>
              {event.deadline && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#cf3e36]" />
                    <span>
                      {t('poll.deadlineLabel', {
                        deadline: formatDeadlineShortJa(event.deadline, locale),
                      })}
                    </span>
                  </span>
                </>
              )}
            </div>

            {event.description && (
              <p className="mt-2.5 text-[13.5px] leading-relaxed text-[#5e605c]">
                {event.description}
              </p>
            )}

            {/* Decided slot banner */}
            {event.decidedSlot && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#ebedea] px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[#5e605c]">
                    {t('poll.decidedTitle')}
                  </div>
                  <div className="text-[13.5px] font-semibold text-[#17161b] tabular-nums">
                    {formatSlotKeyJa(event, event.decidedSlot, locale)}
                  </div>
                </div>
                <GlassGroup spacing={6} className="flex items-center gap-1.5">
                  <GlassButton
                    render={
                      <a
                        href={buildGoogleCalendarUrl(event, event.decidedSlot)}
                        target="_blank"
                        rel="noreferrer"
                      />
                    }
                    className="text-[12px] font-medium"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Google</span>
                  </GlassButton>
                  <GlassButton
                    type="button"
                    onClick={() => downloadIcsFile(event, event.decidedSlot!)}
                    className="text-[12px] font-medium"
                  >
                    <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>.ics</span>
                  </GlassButton>
                </GlassGroup>
              </div>
            )}

            {/* Inline organizer passcode prompt */}
            {pendingAction && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void executeOrganizerAction(pendingAction, passcodeInput);
                }}
                className="mt-3 flex items-center gap-2 rounded-2xl border border-[var(--hairline-strong)] bg-[#fefffd] p-2"
              >
                <input
                  type="password"
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder={t('poll.passcodePlaceholder')}
                  autoFocus
                  className="min-w-0 flex-1 bg-transparent px-2 text-[13px] text-[#17161b] placeholder:text-[#8a8d87] focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-full bg-[#17161b] px-3 py-1 text-[12px] font-medium text-[#fefffd]"
                >
                  {t('poll.passcodeConfirm')}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingAction(null)}
                  className="px-1.5 text-[12px] text-[#8a8d87] hover:text-[#17161b]"
                >
                  {t('poll.passcodeCancel')}
                </button>
              </form>
            )}
          </div>

          {viewMode === 'answer' ? (
            /* Answer / Edit Form Panel */
            <div className="pt-5">
              {/* Inline Google / iCal / .ics Calendar Import Panel */}
              {!closed && (
                <CalendarImportPanel
                  event={event}
                  importedEvents={importedEvents}
                  sourceLabel={importedSource}
                  bufferMinutes={bufferMinutes}
                  treatAllDayAsBusy={treatAllDayAsBusy}
                  onChangeBuffer={setBufferMinutes}
                  onChangeTreatAllDay={setTreatAllDayAsBusy}
                  onEventsLoaded={(evs, src) => {
                    setImportedEvents(evs);
                    setImportedSource(src);
                  }}
                  onClearImported={() => {
                    setImportedEvents([]);
                    setImportedSource(null);
                    setHoveredBusyKey(null);
                    onToast(t('poll.toastClearedImported'));
                  }}
                  onAutoFillFree={handleAutoFillFree}
                  onPruneBusy={handlePruneBusy}
                  onToast={onToast}
                />
              )}

              {/* Clear indicator when editing an existing response */}
              {editingResponseId && (
                <div className="mb-4 flex items-center justify-between gap-2 rounded-2xl bg-[#ebedea] px-3.5 py-2.5 text-[12.5px]">
                  <span className="font-medium text-[#17161b]">
                    {t('poll.editingBanner', {
                      name: name || t('poll.editingFallbackName'),
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={startFreshResponse}
                    className="focus-ring inline-flex items-center gap-1 rounded-full bg-[#fefffd] px-2.5 py-1 text-[11.5px] font-medium text-[#5e605c] hover:text-[#17161b]"
                  >
                    <UserPlus className="h-3 w-3" strokeWidth={1.75} />
                    <span>{t('poll.newPersonBtn')}</span>
                  </button>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="norn-name"
                    className="mb-1.5 block text-[13px] font-medium text-[#17161b]"
                  >
                    {t('poll.nameLabel')}
                  </label>
                  <input
                    id="norn-name"
                    type="text"
                    maxLength={32}
                    disabled={closed}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t('poll.namePlaceholder')}
                    className="apple-input w-full px-3.5 py-2.5 text-[14px] text-[#17161b] placeholder:text-[#8a8d87] disabled:opacity-50"
                  />
                </div>

                <div>
                  <label
                    htmlFor="norn-comment"
                    className="mb-1.5 block text-[13px] font-medium text-[#17161b]"
                  >
                    {t('poll.commentLabel')}
                    <span className="ml-1.5 text-[12px] font-normal text-[#8a8d87]">
                      {t('common.optional')}
                    </span>
                  </label>
                  <input
                    id="norn-comment"
                    type="text"
                    maxLength={200}
                    disabled={closed}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder={t('poll.commentPlaceholder')}
                    className="apple-input w-full px-3.5 py-2.5 text-[14px] text-[#17161b] placeholder:text-[#8a8d87] disabled:opacity-50"
                  />
                </div>

                <div className="flex items-center justify-between text-[13px] text-[#5e605c] tabular-nums">
                  <span>{t('poll.selectedSummary')}</span>
                  <span>
                    ○ {okCount}
                    {unitLabel}
                    {maybeCount > 0 ? ` · △ ${maybeCount}${unitLabel}` : ''}
                  </span>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <GlassButton
                    type="submit"
                    tint="#17161b"
                    style={
                      {
                        color: '#fefffd',
                        '--lg-button-height': '40px',
                      } as React.CSSProperties
                    }
                    disabled={saving || closed || !name.trim() || totalSelected === 0}
                    className="flex-1 text-[14px] font-medium"
                  >
                    {saving
                      ? t('poll.saveSaving')
                      : editingResponseId
                        ? t('poll.saveUpdate')
                        : t('poll.saveNew')}
                  </GlassButton>

                  {editingResponseId && !closed && (
                    <GlassButton
                      type="button"
                      disabled={saving}
                      onClick={() => void handleDeleteResponse(editingResponseId)}
                      aria-label={t('poll.deleteResponseAria')}
                      title={t('poll.deleteResponseTitle')}
                      style={{ '--lg-button-height': '40px' } as React.CSSProperties}
                      className="lg-round"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                    </GlassButton>
                  )}
                </div>
              </form>

              {/* Edit existing responses from any device */}
              {event.responses.length > 0 && (
                <div className="mt-7 border-t border-[var(--hairline)] pt-5">
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="text-[12px] font-medium text-[#5e605c]">
                      {t('poll.existingHeading')}
                    </span>
                    <span className="text-[12px] text-[#8a8d87] tabular-nums">
                      {t('common.personCount', { count: event.responses.length })}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {event.responses.map((resp) => {
                      const active = editingResponseId === resp.id;
                      const isMine = myIdentityId === resp.id;
                      return (
                        <button
                          key={resp.id}
                          type="button"
                          onClick={() =>
                            active ? startFreshResponse() : startEditingResponse(resp)
                          }
                          className={`focus-ring inline-flex items-center gap-1 rounded-full px-3 py-1 text-[13px] font-medium transition-colors ${
                            active
                              ? 'bg-[#17161b] text-[#fefffd]'
                              : 'bg-[#ebedea] text-[#17161b] hover:bg-[#e1e4df]'
                          }`}
                        >
                          <span>{resp.name}</span>
                          {isMine && (
                            <span
                              className={`text-[10px] ${
                                active ? 'text-[#fefffd]/70' : 'text-[#8a8d87]'
                              }`}
                            >
                              {t('poll.meBadge')}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Results-Only View Panel */
            <div className="space-y-6 pt-5">
              {/* Quick self-edit / participate bar */}
              {!closed && (
                <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--hairline)] bg-[#fefffd] px-3.5 py-2.5">
                  {mySavedResponse ? (
                    <>
                      <span className="truncate text-[13px] text-[#5e605c]">
                        <strong className="font-medium text-[#17161b]">
                          {mySavedResponse.name}
                        </strong>{' '}
                        {t('poll.answeredAs')}
                      </span>
                      <GlassButton
                        type="button"
                        tint="#17161b"
                        style={{ color: '#fefffd' }}
                        onClick={() => startEditingResponse(mySavedResponse)}
                        className="shrink-0 text-[12px] font-medium"
                      >
                        <Pencil className="h-3 w-3" strokeWidth={1.75} />
                        <span>{t('poll.tabEditAnswer')}</span>
                      </GlassButton>
                    </>
                  ) : (
                    <>
                      <span className="text-[13px] text-[#5e605c]">
                        {t('poll.notAnsweredYet')}
                      </span>
                      <GlassButton
                        type="button"
                        tint="#17161b"
                        style={{ color: '#fefffd' }}
                        onClick={() => onViewModeChange('answer')}
                        className="shrink-0 text-[12px] font-medium"
                      >
                        <Pencil className="h-3 w-3" strokeWidth={1.75} />
                        <span>{t('poll.answerNowBtn')}</span>
                      </GlassButton>
                    </>
                  )}
                </div>
              )}

              {/* Top Merged Candidate Blocks */}
              <div>
                <div className="mb-2.5 flex items-center justify-between">
                  <h3 className="text-[13px] font-medium text-[#5e605c]">
                    {event.granularity === 'date'
                      ? t('poll.topDatesHeading')
                      : t('poll.topSlotsHeading')}
                  </h3>
                  <span className="text-[12px] text-[#8a8d87] tabular-nums">
                    {t('poll.ofTotal', { count: event.responses.length })}
                  </span>
                </div>

                {topBlocks.length === 0 ? (
                  <p className="text-[13px] text-[#8a8d87]">{t('poll.noResponses')}</p>
                ) : (
                  <div className="space-y-1.5">
                    {topBlocks.map((block) => {
                      const isActive = activeDetail?.slotKey === block.id;
                      const isDecided = event.decidedSlot === block.id;
                      const pctOk =
                        event.responses.length > 0
                          ? (block.okCount / event.responses.length) * 100
                          : 0;
                      const pctMaybe =
                        event.responses.length > 0
                          ? (block.maybeCount / event.responses.length) * 100
                          : 0;

                      return (
                        <button
                          key={block.id}
                          type="button"
                          onClick={() => {
                            setPinnedMemberId(null);
                            setInspectedBlockId(block.id);
                            if (event.granularity === 'date') {
                              const ym = block.date.slice(0, 7);
                              if (ym !== month) setMonth(ym);
                            }
                          }}
                          className={`focus-ring flex w-full flex-col gap-1.5 rounded-2xl px-3.5 py-2.5 text-left transition-colors ${
                            isActive ? 'bg-[#ebedea]' : 'bg-transparent hover:bg-[#f1f3ef]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="truncate text-[13.5px] font-medium text-[#17161b] tabular-nums">
                                {block.label}
                              </span>
                              {isDecided && (
                                <span className="shrink-0 rounded-full bg-[#17161b] px-2 py-0.5 text-[10px] font-medium text-[#fefffd]">
                                  {t('poll.decidedBadge')}
                                </span>
                              )}
                            </div>
                            <span className="shrink-0 text-[13px] font-medium text-[#17161b] tabular-nums">
                              ○ {block.okCount}
                              {block.maybeCount > 0 && (
                                <span className="ml-1.5 font-normal text-[#5e605c]">
                                  △ {block.maybeCount}
                                </span>
                              )}
                            </span>
                          </div>
                          <div className="flex h-1 w-full overflow-hidden rounded-full bg-[#17161b]/10">
                            <div
                              className="h-full bg-[#17161b] transition-[width] duration-200"
                              style={{ width: `${pctOk}%` }}
                            />
                            <div
                              className="h-full bg-[#a8ada5] transition-[width] duration-200"
                              style={{ width: `${pctMaybe}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Active Slot Breakdown */}
              {activeDetail && (
                <div className="border-t border-[var(--hairline)] pt-5">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-[13.5px] font-semibold text-[#17161b] tabular-nums">
                      {activeDetail.label}
                    </h3>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <GlassButton
                        type="button"
                        tint={event.decidedSlot === activeDetail.slotKey ? '#17161b' : undefined}
                        style={
                          event.decidedSlot === activeDetail.slotKey
                            ? { color: '#fefffd' }
                            : undefined
                        }
                        onClick={() =>
                          triggerOrganizerAction({
                            type: 'decide',
                            slotKey: activeDetail.slotKey,
                          })
                        }
                        className="text-[11.5px] font-medium"
                      >
                        <Check className="h-3 w-3" strokeWidth={2} />
                        <span>
                          {event.decidedSlot === activeDetail.slotKey
                            ? t('poll.decidedBtnActive')
                            : t('poll.decideBtn')}
                        </span>
                      </GlassButton>
                      <GlassButton
                        type="button"
                        title={t('poll.icsDownloadTitle')}
                        aria-label={t('poll.icsDownloadAria')}
                        onClick={() => downloadIcsFile(event, activeDetail.slotKey)}
                        className="lg-round"
                      >
                        <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </GlassButton>
                    </div>
                  </div>

                  <div className="space-y-2.5 text-[13px]">
                    <div className="flex items-baseline gap-2.5">
                      <span className="w-11 shrink-0 font-medium text-[#17161b] tabular-nums">
                        ○ {activeDetail.ok.length}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {activeDetail.ok.length > 0 ? (
                          activeDetail.ok.map((r) => (
                            <span
                              key={r.id}
                              className="rounded-full bg-[#17161b] px-2.5 py-0.5 text-[12px] text-[#fefffd]"
                            >
                              {r.name}
                            </span>
                          ))
                        ) : (
                          <span className="text-[#8a8d87]">{t('common.none')}</span>
                        )}
                      </div>
                    </div>

                    {activeDetail.maybe.length > 0 && (
                      <div className="flex items-baseline gap-2.5">
                        <span className="w-11 shrink-0 font-medium text-[#5e605c] tabular-nums">
                          △ {activeDetail.maybe.length}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {activeDetail.maybe.map((r) => (
                            <span
                              key={r.id}
                              className="rounded-full bg-[#d8dcd5] px-2.5 py-0.5 text-[12px] text-[#17161b]"
                            >
                              {r.name}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {activeDetail.unavailable.length > 0 && (
                      <div className="flex items-baseline gap-2.5">
                        <span className="w-11 shrink-0 text-[#8a8d87] tabular-nums">
                          × {activeDetail.unavailable.length}
                        </span>
                        <span className="text-[12px] text-[#8a8d87]">
                          {activeDetail.unavailable.map((r) => r.name).join(' · ')}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Respondents list with hover-to-morph + direct Edit button */}
              <div className="border-t border-[var(--hairline)] pt-5">
                <div className="mb-2.5 flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-[13px] font-medium text-[#5e605c]">
                    <Users className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>{t('poll.respondentsHeading')}</span>
                  </h3>
                  <span className="text-[11px] text-[#8a8d87]">
                    {t('poll.hoverHint')}
                  </span>
                </div>

                {event.responses.length === 0 ? (
                  <p className="text-[13px] text-[#8a8d87]">{t('poll.noResponses')}</p>
                ) : (
                  <div className="divide-y divide-[var(--hairline)]">
                    {event.responses.map((resp) => {
                      const isPinned = pinnedMemberId === resp.id;
                      const isHovered = hoveredMemberId === resp.id;
                      const isMine = myIdentityId === resp.id;
                      const respOk = Object.values(resp.marks).filter((m) => m === 'ok').length;
                      const respMaybe = Object.values(resp.marks).filter(
                        (m) => m === 'maybe',
                      ).length;

                      return (
                        <div
                          key={resp.id}
                          onMouseEnter={() => setHoveredMemberId(resp.id)}
                          onMouseLeave={() =>
                            setHoveredMemberId((cur) => (cur === resp.id ? null : cur))
                          }
                          onClick={() =>
                            setPinnedMemberId((cur) => (cur === resp.id ? null : resp.id))
                          }
                          className={`group cursor-pointer rounded-xl px-2.5 py-2.5 transition-colors ${
                            isPinned
                              ? 'bg-[#ebedea]'
                              : isHovered
                                ? 'bg-[#f1f3ef]'
                                : 'bg-transparent'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span className="truncate text-[13.5px] font-medium text-[#17161b]">
                                {resp.name}
                              </span>
                              {isMine && (
                                <span className="rounded-full bg-[#17161b] px-1.5 py-0.5 text-[10px] font-medium text-[#fefffd]">
                                  {t('poll.meBadge')}
                                </span>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              <span className="text-[12px] text-[#5e605c] tabular-nums">
                                ○ {respOk}
                                {respMaybe > 0 ? ` · △ ${respMaybe}` : ''}
                              </span>
                              {!closed && (
                                <button
                                  type="button"
                                  title={t('poll.editMemberTitle', { name: resp.name })}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    startEditingResponse(resp);
                                  }}
                                  className="focus-ring rounded-full bg-[#fefffd] px-2 py-0.5 text-[11px] font-medium text-[#5e605c] ring-1 ring-[var(--hairline)] transition-colors hover:text-[#17161b]"
                                >
                                  {t('common.edit')}
                                </button>
                              )}
                            </div>
                          </div>
                          {resp.comment && (
                            <p className="mt-0.5 text-[12px] leading-snug text-[#8a8d87]">
                              {resp.comment}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}

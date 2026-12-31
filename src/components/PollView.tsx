import {
  CalendarPlus,
  Check,
  Download,
  Eye,
  Link2,
  Lock,
  Pencil,
  RotateCcw,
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
import type { ExternalCalendarEvent } from '../lib/icsParser';
import {
  clearSavedIdentity,
  getSavedIdentity,
  setSavedIdentity,
} from '../lib/localHistory';
import type { Availability, CandidateBlock, PollEvent, PollResponse } from '../types';
import { CalendarImportPanel } from './CalendarImportPanel';
import { LiquidCalendar, type HeatmapFilter } from './LiquidCalendar';
import { LiquidSegmentedControl } from './LiquidSegmentedControl';
import { LiquidTimeGrid } from './LiquidTimeGrid';

interface PollViewProps {
  event: PollEvent;
  viewMode: 'answer' | 'results';
  justCreated?: boolean;
  onDismissCreated?: () => void;
  onViewModeChange: (next: 'answer' | 'results') => void;
  onEventUpdated: (ev: PollEvent) => void;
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
  onEventUpdated,
  onCopyUrl,
  onToast,
}: PollViewProps) {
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

    const top = getTopCandidateBlocks(event, 1)[0];
    setInspectedBlockId(event.decidedSlot ?? top?.id ?? null);
  }, [event.id]);

  const allowedDates = useMemo(
    () => (event.candidateDates.length > 0 ? new Set(event.candidateDates) : null),
    [event.candidateDates],
  );

  const aggregates = useMemo(() => computeSlotAggregates(event), [event]);
  const topBlocks = useMemo(() => getTopCandidateBlocks(event, 5), [event]);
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
    () => buildMergedBusyLayout(event, importedEvents, busyMap, treatAllDayAsBusy),
    [event, importedEvents, busyMap, treatAllDayAsBusy],
  );

  const hoveredBusyEvents = hoveredBusyKey ? busyMap.get(hoveredBusyKey) ?? null : null;

  const mySavedResponse = useMemo(
    () => (myIdentityId ? event.responses.find((r) => r.id === myIdentityId) ?? null : null),
    [myIdentityId, event.responses],
  );

  const { okCount, maybeCount, totalSelected } = useMemo(() => {
    let ok = 0;
    let maybe = 0;
    for (const v of Object.values(draftMarks)) {
      if (v === 'ok') ok++;
      else if (v === 'maybe') maybe++;
    }
    return { okCount: ok, maybeCount: maybe, totalSelected: ok + maybe };
  }, [draftMarks]);

  const unitLabel = event.granularity === 'date' ? '日' : '枠';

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
          label: formatSlotKeyJa(event, hoveredSlotKey),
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
        label: formatSlotKeyJa(event, matchedBlock.id),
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
        label: formatSlotKeyJa(event, targetId),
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
        label: formatSlotKeyJa(event, targetId),
        ok: firstAgg.ok,
        maybe: firstAgg.maybe,
        unavailable: firstAgg.unavailable,
        highlightKeys: keys,
      };
    }
    return null;
  }, [hoveredSlotKey, inspectedBlockId, topBlocks, aggregates, event]);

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
    onToast(`空いている${count}${unitLabel}を自動で ○ にしました`);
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
      onToast('予定と重なっている選択はありませんでした');
      return;
    }
    setClearedBackup({ ...draftMarks });
    setDraftMarks(next);
    onToast(`予定と重なる${removed}${unitLabel}を外しました`);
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
      onToast('名前を入力してください');
      return;
    }
    if (totalSelected === 0) {
      onToast(`候補を1${unitLabel}以上選んでください`);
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
      onToast(editingResponseId ? '回答を更新しました' : '回答を保存しました');
      onViewModeChange('results');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '保存に失敗しました');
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
      onToast('回答を削除しました');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '削除に失敗しました');
    } finally {
      setSaving(false);
    }
  };

  const executeOrganizerAction = async (
    action: { type: 'decide'; slotKey: string } | { type: 'toggleClose' },
    passcode?: string,
  ) => {
    try {
      if (action.type === 'decide') {
        const nextDecided = event.decidedSlot === action.slotKey ? null : action.slotKey;
        const result = await updateEventApi(event.id, {
          decidedSlot: nextDecided,
          passcode,
        });
        onEventUpdated(result.event);
        onToast(
          nextDecided
            ? `${formatSlotKeyJa(event, nextDecided)} に決定しました`
            : '決定日程を解除しました',
        );
      } else {
        const result = await updateEventApi(event.id, {
          closed: !event.closed,
          passcode,
        });
        onEventUpdated(result.event);
        onToast(result.event.closed ? '回答を締め切りました' : '回答を再開しました');
      }
      setPendingAction(null);
      setPasscodeInput('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '更新に失敗しました');
    }
  };

  const triggerOrganizerAction = (
    action: { type: 'decide'; slotKey: string } | { type: 'toggleClose' },
  ) => {
    if (event.hasPasscode) {
      setPendingAction(action);
      return;
    }
    void executeOrganizerAction(action);
  };

  const cardStatusText = useMemo(() => {
    if (viewMode === 'answer') {
      if (totalSelected === 0) return '未選択';
      if (maybeCount > 0 && okCount > 0) return `○ ${okCount} · △ ${maybeCount}`;
      if (maybeCount > 0) return `△ ${maybeCount}${unitLabel}`;
      return `${okCount}${unitLabel}選択`;
    }
    if (activeMember) {
      const mCount = Object.keys(activeMember.marks).length;
      return `${activeMember.name} · ${mCount}${unitLabel}`;
    }
    return `${event.responses.length}人が回答`;
  }, [viewMode, totalSelected, okCount, maybeCount, unitLabel, activeMember, event.responses.length]);

  const cardActionLabel =
    viewMode === 'answer'
      ? 'クリア'
      : pinnedMemberId
        ? '解除'
        : heatmapFilter !== 'all'
          ? 'すべて表示'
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
      ? '日単位'
      : event.granularity === 'period'
        ? '時間帯'
        : `${event.timeConfig.stepMinutes}分刻み`;

  return (
    <main className="mx-auto w-full max-w-[1060px] px-4 pb-16 sm:px-8">
      {/* Newly created share banner */}
      {justCreated && (
        <div className="animate-gentle-in mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--hairline-strong)] bg-[#fefffd] px-4 py-3">
          <div className="text-[13.5px] text-[#17161b]">
            <span className="font-semibold">アンケートを作成しました。</span>
            <span className="ml-1.5 text-[#5e605c]">
              URLを共有して回答を集められます。
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onCopyUrl('answer')}
              className="focus-ring inline-flex items-center gap-1.5 rounded-full bg-[#17161b] px-3.5 py-1.5 text-[12px] font-medium text-[#fefffd] hover:bg-[#2a2931]"
            >
              <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>回答用URLをコピー</span>
            </button>
            <button
              type="button"
              onClick={() => onCopyUrl('results')}
              className="focus-ring inline-flex items-center gap-1.5 rounded-full bg-[#ebedea] px-3.5 py-1.5 text-[12px] font-medium text-[#17161b] hover:bg-[#e1e4df]"
            >
              <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>結果URLをコピー</span>
            </button>
            {onDismissCreated && (
              <button
                type="button"
                aria-label="閉じる"
                onClick={onDismissCreated}
                className="flex h-7 w-7 items-center justify-center rounded-full text-[#8a8d87] hover:bg-[#ebedea] hover:text-[#17161b]"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-col items-start gap-8 lg:flex-row lg:gap-10">
        {/* Left primary stage: Mode Switcher + Double-Bezel Liquid Surface */}
        <section className="w-full flex-1 lg:max-w-[616px]">
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5 px-1">
            {/* Answer vs Results-only Liquid Glass sliding tab bar */}
            <LiquidSegmentedControl<'answer' | 'results'>
              role="tablist"
              ariaLabel="画面切替"
              value={viewMode}
              onChange={onViewModeChange}
              options={[
                {
                  value: 'answer',
                  label: editingResponseId ? '回答を編集' : '回答する',
                },
                {
                  value: 'results',
                  label: (
                    <>
                      <span>結果を見る</span>
                      <span className="text-[12px] text-[#8a8d87] tabular-nums">
                        {event.responses.length}
                      </span>
                    </>
                  ),
                },
              ]}
            />

            {/* Right contextual brush or heatmap filter — Liquid Glass sliding control */}
            {viewMode === 'answer' ? (
              event.allowMaybe ? (
                <LiquidSegmentedControl<Availability>
                  ariaLabel="選択スタンプ"
                  value={brush}
                  onChange={setBrush}
                  options={[
                    {
                      value: 'ok',
                      label: (
                        <>
                          <span className="h-2.5 w-2.5 rounded-full bg-[#17161b]" />
                          <span>参加OK</span>
                        </>
                      ),
                    },
                    {
                      value: 'maybe',
                      label: (
                        <>
                          <span className="h-2.5 w-2.5 rounded-full bg-[#b8bdb5]" />
                          <span>調整可 △</span>
                        </>
                      ),
                    },
                  ]}
                />
              ) : (
                <span className="text-[12px] text-[#8a8d87]">○ 参加OKのみ受付</span>
              )
            ) : (
              <LiquidSegmentedControl<HeatmapFilter>
                ariaLabel="集計フィルター"
                size="sm"
                value={pinnedMemberId ? 'all' : heatmapFilter}
                onChange={(key) => {
                  setPinnedMemberId(null);
                  setHeatmapFilter(key);
                }}
                options={[
                  { value: 'all', label: 'すべて' },
                  { value: 'majority', label: '過半数' },
                  { value: 'best', label: '最多のみ' },
                ]}
              />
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
                    自分の予定：
                    {hoveredBusyEvents
                      .map((ev) => `${formatExternalEventTime(ev)} ${ev.title}`)
                      .join(' · ')}
                  </span>
                </span>
              ) : (
                <>
                  <span>
                    {closed
                      ? 'この日程調整は締め切られています'
                      : event.allowMaybe
                        ? 'ドラッグで連続選択 · Shift押しで △ 調整可 · 縦横スクロール対応'
                        : 'ドラッグで連続選択 · 縦横スクロール対応'}
                  </span>
                  <div className="flex items-center gap-3">
                    {importedEvents.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-[#9b4d31]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#b85d3b]" />
                        <span>予定あり（非公開）</span>
                      </span>
                    )}
                    {clearedBackup && (
                      <button
                        type="button"
                        onClick={handleUndoClear}
                        className="focus-ring inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium text-[#17161b] transition-colors hover:bg-[#ebedea]"
                      >
                        <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                        <span>クリアを戻す</span>
                      </button>
                    )}
                  </div>
                </>
              )
            ) : activeMember ? (
              <span>{activeMember.name} の回答を表示中</span>
            ) : (
              <>
                <span>枠をクリックして参加メンバーを確認</span>
                <div className="flex items-center gap-1.5">
                  <span>少</span>
                  <span className="h-2.5 w-2.5 rounded-full bg-[#e8ebe6]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#d4d8d2]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#565860]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#17161b]" />
                  <span>多</span>
                </div>
              </>
            )}
          </div>
        </section>

        {/* Right contextual panel */}
        <aside className="w-full shrink-0 lg:w-[356px] lg:pt-1">
          {/* Event meta header */}
          <div className="border-b border-[var(--hairline)] pb-5">
            <div className="flex items-start justify-between gap-3">
              <h1 className="text-[20px] leading-snug font-semibold tracking-[-0.02em] text-[#17161b]">
                {event.title}
              </h1>
              <button
                type="button"
                onClick={() => triggerOrganizerAction({ type: 'toggleClose' })}
                title={closed ? '回答を再開する' : '回答を締め切る'}
                className="focus-ring mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--hairline)] bg-[#fefffd] px-2.5 py-1 text-[11px] font-medium text-[#5e605c] transition-colors hover:border-[var(--hairline-strong)] hover:text-[#17161b]"
              >
                {closed ? (
                  <>
                    <Lock className="h-3 w-3" strokeWidth={1.75} />
                    <span>締切済</span>
                  </>
                ) : (
                  <>
                    <Unlock className="h-3 w-3" strokeWidth={1.75} />
                    <span>受付中</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-[#8a8d87] tabular-nums">
              <span>{granularityText}</span>
              {event.deadline && (
                <>
                  <span>·</span>
                  <span>締切 {event.deadline}</span>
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
                  <div className="text-[11px] font-medium text-[#5e605c]">決定日時</div>
                  <div className="text-[13.5px] font-semibold text-[#17161b] tabular-nums">
                    {formatSlotKeyJa(event, event.decidedSlot)}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <a
                    href={buildGoogleCalendarUrl(event, event.decidedSlot)}
                    target="_blank"
                    rel="noreferrer"
                    className="focus-ring inline-flex items-center gap-1 rounded-full bg-[#fefffd] px-2.5 py-1 text-[12px] font-medium text-[#17161b] transition-colors hover:bg-[#17161b] hover:text-[#fefffd]"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Google</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => downloadIcsFile(event, event.decidedSlot!)}
                    className="focus-ring inline-flex items-center gap-1 rounded-full bg-[#fefffd] px-2.5 py-1 text-[12px] font-medium text-[#17161b] transition-colors hover:bg-[#17161b] hover:text-[#fefffd]"
                  >
                    <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>.ics</span>
                  </button>
                </div>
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
                  placeholder="幹事パスコード"
                  autoFocus
                  className="min-w-0 flex-1 bg-transparent px-2 text-[13px] text-[#17161b] placeholder:text-[#8a8d87] focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-full bg-[#17161b] px-3 py-1 text-[12px] font-medium text-[#fefffd]"
                >
                  確定
                </button>
                <button
                  type="button"
                  onClick={() => setPendingAction(null)}
                  className="px-1.5 text-[12px] text-[#8a8d87] hover:text-[#17161b]"
                >
                  中止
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
                    onToast('読み込んだ予定をクリアしました');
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
                    「{name || '回答'}」を編集中
                  </span>
                  <button
                    type="button"
                    onClick={startFreshResponse}
                    className="focus-ring inline-flex items-center gap-1 rounded-full bg-[#fefffd] px-2.5 py-1 text-[11.5px] font-medium text-[#5e605c] hover:text-[#17161b]"
                  >
                    <UserPlus className="h-3 w-3" strokeWidth={1.75} />
                    <span>別の人で新規回答</span>
                  </button>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="norn-name"
                    className="mb-1.5 block text-[13px] font-medium text-[#17161b]"
                  >
                    名前
                  </label>
                  <input
                    id="norn-name"
                    type="text"
                    maxLength={32}
                    disabled={closed}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="表示名を入力"
                    className="focus-ring w-full rounded-xl border border-[var(--hairline-strong)] bg-[#fefffd] px-3.5 py-2.5 text-[14px] text-[#17161b] placeholder:text-[#8a8d87] transition-colors disabled:opacity-50"
                  />
                </div>

                <div>
                  <label
                    htmlFor="norn-comment"
                    className="mb-1.5 block text-[13px] font-medium text-[#17161b]"
                  >
                    ひとことメモ
                    <span className="ml-1.5 text-[12px] font-normal text-[#8a8d87]">任意</span>
                  </label>
                  <input
                    id="norn-comment"
                    type="text"
                    maxLength={200}
                    disabled={closed}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="例：遅れて合流可、機材あり"
                    className="focus-ring w-full rounded-xl border border-[var(--hairline-strong)] bg-[#fefffd] px-3.5 py-2.5 text-[14px] text-[#17161b] placeholder:text-[#8a8d87] transition-colors disabled:opacity-50"
                  />
                </div>

                <div className="flex items-center justify-between text-[13px] text-[#5e605c] tabular-nums">
                  <span>選択中</span>
                  <span>
                    ○ {okCount}
                    {unitLabel}
                    {maybeCount > 0 ? ` · △ ${maybeCount}${unitLabel}` : ''}
                  </span>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={saving || closed || !name.trim() || totalSelected === 0}
                    className="focus-ring flex-1 rounded-full bg-[#17161b] px-5 py-2.5 text-[14px] font-medium text-[#fefffd] transition-[background-color,transform,opacity] duration-150 hover:bg-[#2a2931] active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    {saving
                      ? '保存中...'
                      : editingResponseId
                        ? '回答を更新する'
                        : '回答を保存する'}
                  </button>

                  {editingResponseId && !closed && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleDeleteResponse(editingResponseId)}
                      aria-label="回答を削除"
                      title="この回答を削除"
                      className="focus-ring flex h-10 w-10 items-center justify-center rounded-full bg-[#ebedea] text-[#5e605c] transition-colors hover:bg-[#e1e4df] hover:text-[#17161b]"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  )}
                </div>
              </form>

              {/* Edit existing responses from any device */}
              {event.responses.length > 0 && (
                <div className="mt-7 border-t border-[var(--hairline)] pt-5">
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="text-[12px] font-medium text-[#5e605c]">
                      登録済みの回答を編集（タップで読込）
                    </span>
                    <span className="text-[12px] text-[#8a8d87] tabular-nums">
                      {event.responses.length}人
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
                              自分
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
                        で回答済み
                      </span>
                      <button
                        type="button"
                        onClick={() => startEditingResponse(mySavedResponse)}
                        className="focus-ring inline-flex shrink-0 items-center gap-1 rounded-full bg-[#17161b] px-3 py-1 text-[12px] font-medium text-[#fefffd] hover:bg-[#2a2931]"
                      >
                        <Pencil className="h-3 w-3" strokeWidth={1.75} />
                        <span>回答を編集</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="text-[13px] text-[#5e605c]">
                        まだ回答していません
                      </span>
                      <button
                        type="button"
                        onClick={() => onViewModeChange('answer')}
                        className="focus-ring inline-flex shrink-0 items-center gap-1 rounded-full bg-[#17161b] px-3 py-1 text-[12px] font-medium text-[#fefffd] hover:bg-[#2a2931]"
                      >
                        <Pencil className="h-3 w-3" strokeWidth={1.75} />
                        <span>自分も回答する</span>
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Top Merged Candidate Blocks */}
              <div>
                <div className="mb-2.5 flex items-center justify-between">
                  <h3 className="text-[13px] font-medium text-[#5e605c]">
                    {event.granularity === 'date' ? '有力な候補日' : '有力な候補日時'}
                  </h3>
                  <span className="text-[12px] text-[#8a8d87] tabular-nums">
                    全{event.responses.length}人中
                  </span>
                </div>

                {topBlocks.length === 0 ? (
                  <p className="text-[13px] text-[#8a8d87]">まだ回答がありません</p>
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
                                  決定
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
                      <button
                        type="button"
                        onClick={() =>
                          triggerOrganizerAction({
                            type: 'decide',
                            slotKey: activeDetail.slotKey,
                          })
                        }
                        className={`focus-ring inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          event.decidedSlot === activeDetail.slotKey
                            ? 'bg-[#17161b] text-[#fefffd]'
                            : 'bg-[#ebedea] text-[#17161b] hover:bg-[#e1e4df]'
                        }`}
                      >
                        <Check className="h-3 w-3" strokeWidth={2} />
                        <span>
                          {event.decidedSlot === activeDetail.slotKey ? '決定中' : 'これに決定'}
                        </span>
                      </button>
                      <button
                        type="button"
                        title=".icsカレンダーファイルを保存"
                        onClick={() => downloadIcsFile(event, activeDetail.slotKey)}
                        className="focus-ring flex h-6 w-6 items-center justify-center rounded-full bg-[#ebedea] text-[#5e605c] transition-colors hover:text-[#17161b]"
                      >
                        <Download className="h-3 w-3" strokeWidth={1.75} />
                      </button>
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
                          <span className="text-[#8a8d87]">なし</span>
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
                          {activeDetail.unavailable.map((r) => r.name).join('・')}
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
                    <span>回答者一覧</span>
                  </h3>
                  <span className="text-[11px] text-[#8a8d87]">ホバーで予定を表示</span>
                </div>

                {event.responses.length === 0 ? (
                  <p className="text-[13px] text-[#8a8d87]">まだ回答がありません</p>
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
                                  自分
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
                                  title={`${resp.name}の回答を編集`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    startEditingResponse(resp);
                                  }}
                                  className="focus-ring rounded-full bg-[#fefffd] px-2 py-0.5 text-[11px] font-medium text-[#5e605c] ring-1 ring-[var(--hairline)] transition-colors hover:text-[#17161b]"
                                >
                                  編集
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

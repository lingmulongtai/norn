import {
  AlertTriangle,
  Bookmark,
  Briefcase,
  CalendarPlus,
  Check,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  ExternalLink,
  EyeOff,
  Globe,
  Grid2x2,
  KeyRound,
  Link2,
  Lock,
  MapPin,
  MessageCircle,
  MessageSquareText,
  Pencil,
  QrCode,
  RotateCcw,
  Send,
  Shield,
  SlidersHorizontal,
  Star,
  Table2,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ApiError,
  deleteCommentApi,
  deleteResponseApi,
  fetchEvent,
  postCommentApi,
  submitResponseApi,
  updateEventApi,
} from '../lib/api';
import {
  buildBusyMap,
  buildMergedBusyLayout,
  computeAutoFillFreeMarks,
  formatExternalEventTime,
} from '../lib/calendarSync';
import {
  buildGoogleCalendarUrl,
  buildOutlookCalendarUrl,
  COMMON_TIMEZONES,
  computeSlotAggregates,
  downloadIcsFile,
  downloadTentativeHoldsIcs,
  formatDateShortJa,
  formatDeadlineCountdown,
  formatDeadlineShortJa,
  formatSlotKeyJa,
  formatTimeZoneShort,
  getBrowserTimeZone,
  getTopCandidateBlocks,
  getTopDurationBlocks,
  isEventClosed,
  isWeekdayKey,
} from '../lib/dates';
import { useI18n } from '../lib/i18n';
import type { ExternalCalendarEvent } from '../lib/icsParser';
import {
  clearSavedIdentity,
  getLastDisplayName,
  getSavedIdentity,
  getTrackedEvent,
  setSavedIdentity,
} from '../lib/localHistory';
import {
  applyMyTemplateToEvent,
  loadMyTemplate,
  saveMarksAsMyTemplate,
} from '../lib/myTemplates';
import { computeShiftBoardStats, downloadPersonalShiftsIcs } from '../lib/shifts';
import type { Availability, CandidateBlock, PollEvent, PollResponse } from '../types';
import { CalendarImportPanel } from './CalendarImportPanel';
import { CustomSlotsGrid } from './CustomSlotsGrid';
import {
  GooeyMorphCard,
  GooeySwitch,
  GooeyTabItem,
  GooeyTabs,
  InkButton,
  type GooeyMorphItem,
} from './gooey';
import { LiquidCalendar, type HeatmapFilter } from './LiquidCalendar';
import { LiquidTimeGrid } from './LiquidTimeGrid';
import { QrShareDialog } from './QrShareDialog';
import { ResultsMatrixView } from './ResultsMatrixView';
import { ShiftBoardView } from './ShiftBoardView';
import { WeekdayPollGrid } from './WeekdayPollGrid';

interface PollViewProps {
  headerSlot?: React.ReactNode;
  event: PollEvent;
  viewMode: 'answer' | 'results';
  justCreated?: boolean;
  qrOpen: boolean;
  onCloseQr: () => void;
  onOpenQr: () => void;
  onDismissCreated?: () => void;
  onViewModeChange: (next: 'answer' | 'results') => void;
  onEditEvent: () => void;
  onEventUpdated: (ev: PollEvent) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onCopyUrl: (kind: 'answer' | 'results' | 'manage') => void;
  onToast: (message: string) => void;
}

function expandDecidedSlotKeys(event: PollEvent, decided: string | null): Set<string> {
  if (!decided) return new Set();
  if (event.granularity !== 'time' || !decided.includes('~')) {
    return new Set([decided]);
  }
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
  headerSlot,
  event,
  viewMode,
  justCreated = false,
  qrOpen,
  onCloseQr,
  onOpenQr,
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

  // Timezone display state (auto-defaults to viewer timezone when timed, or event timezone)
  const browserTz = useMemo(() => getBrowserTimeZone(), []);
  const eventTz = event.timeZone || 'Asia/Tokyo';
  const [displayTz, setDisplayTz] = useState<string>(() =>
    event.granularity === 'date' ? eventTz : browserTz,
  );
  const [showTzMenu, setShowTzMenu] = useState(false);

  // Draft answer / edit state
  const [myIdentityId, setMyIdentityId] = useState<string | null>(null);
  const [myEditToken, setMyEditToken] = useState<string | undefined>(undefined);
  const [editingResponseId, setEditingResponseId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [comment, setComment] = useState('');
  const [roleTag, setRoleTag] = useState('');
  const [maxShiftsInput, setMaxShiftsInput] = useState('');
  const [draftMarks, setDraftMarks] = useState<Record<string, Availability>>({});
  const [unavailableAll, setUnavailableAll] = useState(false);
  const [responsePasscodeInput, setResponsePasscodeInput] = useState('');
  const [newResponsePasscode, setNewResponsePasscode] = useState('');
  const [showRespPassField, setShowRespPassField] = useState(false);
  const [needRespPasscodePrompt, setNeedRespPasscodePrompt] = useState(false);
  const [duplicateConflict, setDuplicateConflict] = useState<{
    existingResponseId?: string;
  } | null>(null);
  const [clearedBackup, setClearedBackup] = useState<Record<string, Availability> | null>(null);
  const [saving, setSaving] = useState(false);
  const [savingShifts, setSavingShifts] = useState(false);

  const isShiftMode = event.pollKind === 'shift';

  // Results / Heatmap / Matrix / Shift Board state
  const [resultsDisplay, setResultsDisplay] = useState<'shift' | 'visual' | 'matrix'>(() =>
    event.pollKind === 'shift' ? 'shift' : 'visual',
  );
  const [heatmapFilter, setHeatmapFilter] = useState<HeatmapFilter>('all');
  const [durationFilterMin, setDurationFilterMin] = useState<number>(0);
  const [showLiveOverlap, setShowLiveOverlap] = useState<boolean>(false);
  const [requiredMemberIds, setRequiredMemberIds] = useState<Set<string>>(() => new Set());
  const [hoveredMemberId, setHoveredMemberId] = useState<string | null>(null);
  const [pinnedMemberId, setPinnedMemberId] = useState<string | null>(null);
  const [inspectedBlockId, setInspectedBlockId] = useState<string | null>(null);
  const [hoveredSlotKey, setHoveredSlotKey] = useState<string | null>(null);

  // Live deadline countdown clock (updates every 30s)
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());
  // Saved personal weekly availability template indicator
  const [hasSavedTemplate, setHasSavedTemplate] = useState<boolean>(() => Boolean(loadMyTemplate()));
  // Discussion thread state
  const [commentAuthor, setCommentAuthor] = useState<string>('');
  const [commentBody, setCommentBody] = useState<string>('');
  const [postingComment, setPostingComment] = useState<boolean>(false);

  // Passcode prompt for organizer actions / unlocking restricted results
  const [passcodeInput, setPasscodeInput] = useState('');
  const [unlockPasscode, setUnlockPasscode] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [pendingAction, setPendingAction] = useState<
    | null
    | { type: 'decide'; slotKey: string }
    | { type: 'toggleClose' }
    | {
        type: 'saveShifts';
        assignments: Record<string, string[]>;
        notify?: boolean;
        toastMsg?: string;
      }
  >(null);

  // Personal imported calendar state (strictly client-side, never uploaded)
  const [importedEvents, setImportedEvents] = useState<ExternalCalendarEvent[]>([]);
  const [importedSource, setImportedSource] = useState<string | null>(null);
  const [bufferMinutes, setBufferMinutes] = useState<number>(30);
  const [treatAllDayAsBusy, setTreatAllDayAsBusy] = useState<boolean>(true);
  const [hoveredBusyKey, setHoveredBusyKey] = useState<string | null>(null);

  const closed = isEventClosed(event);
  const creatorToken = getTrackedEvent(event.id)?.creatorToken;
  const isOrganizer = Boolean(event.isOrganizer || creatorToken);

  const tzOptions = useMemo(() => {
    const s = new Set<string>(COMMON_TIMEZONES);
    s.add(eventTz);
    s.add(browserTz);
    return Array.from(s);
  }, [eventTz, browserTz]);

  // Live deadline countdown ticker
  useEffect(() => {
    if (!event.deadline) return;
    setNowTickMs(Date.now());
    const id = window.setInterval(() => setNowTickMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, [event.deadline]);

  const deadlineCountdown = useMemo(
    () => formatDeadlineCountdown(event.deadline, eventTz, locale, nowTickMs),
    [event.deadline, eventTz, locale, nowTickMs],
  );

  // Initialize state when switching event ID
  useEffect(() => {
    setMonth(event.defaultMonth);
    setDisplayTz(event.granularity === 'date' ? event.timeZone || 'Asia/Tokyo' : browserTz);
    setHoveredMemberId(null);
    setPinnedMemberId(null);
    setHoveredSlotKey(null);
    setHoveredBusyKey(null);
    setClearedBackup(null);
    setPendingAction(null);
    setPasscodeInput('');
    setDuplicateConflict(null);
    setNeedRespPasscodePrompt(false);
    setResponsePasscodeInput('');
    setNewResponsePasscode('');
    setRequiredMemberIds(new Set());
    setDurationFilterMin(0);
    setShowLiveOverlap(false);
    setResultsDisplay(event.pollKind === 'shift' ? 'shift' : 'visual');
    if (!event.allowMaybe && !event.allowPreferred) setBrush('ok');
    else if (!event.allowMaybe) setBrush((b) => (b === 'maybe' ? 'ok' : b));
    else if (!event.allowPreferred) setBrush((b) => (b === 'preferred' ? 'ok' : b));

    const saved = getSavedIdentity(event.id);
    const existing = saved
      ? event.responses.find((r) => r.id === saved.responseId)
      : event.responses.find((r) => r.isMine);

    if (existing) {
      setMyIdentityId(existing.id);
      setMyEditToken(saved?.editToken);
      setEditingResponseId(existing.id);
      setName(existing.name);
      setComment(existing.comment);
      setRoleTag(existing.roleTag ?? '');
      setMaxShiftsInput(existing.maxShifts ? String(existing.maxShifts) : '');
      setDraftMarks({ ...existing.marks });
      setUnavailableAll(Object.keys(existing.marks).length === 0);
    } else {
      setMyIdentityId(saved?.responseId ?? null);
      setMyEditToken(saved?.editToken);
      setEditingResponseId(null);
      setName(getLastDisplayName());
      setComment('');
      setRoleTag('');
      setMaxShiftsInput('');
      setDraftMarks({});
      setUnavailableAll(false);
    }

    const top = getTopCandidateBlocks(event, 1, locale, displayTz)[0];
    setInspectedBlockId(event.decidedSlot ?? top?.id ?? null);
  }, [event.id]);

  // Re-sync if an edit-token link just populated event.responses for this user
  useEffect(() => {
    const saved = getSavedIdentity(event.id);
    if (!saved || editingResponseId) return;
    const match = event.responses.find((r) => r.id === saved.responseId);
    if (match && !myIdentityId) {
      setMyIdentityId(match.id);
      setMyEditToken(saved.editToken);
      setEditingResponseId(match.id);
      setName(match.name);
      setComment(match.comment);
      setRoleTag(match.roleTag ?? '');
      setMaxShiftsInput(match.maxShifts ? String(match.maxShifts) : '');
      setDraftMarks({ ...match.marks });
      setUnavailableAll(Object.keys(match.marks).length === 0);
    }
  }, [event.responses, event.id, editingResponseId, myIdentityId]);

  const allowedDates = useMemo(
    () => (event.candidateDates.length > 0 ? new Set(event.candidateDates) : null),
    [event.candidateDates],
  );

  const aggregates = useMemo(() => computeSlotAggregates(event), [event]);

  const shiftStats = useMemo(
    () => (isShiftMode ? computeShiftBoardStats(event, locale, displayTz) : null),
    [isShiftMode, event, locale, displayTz],
  );

  const durationOptions = useMemo(() => {
    if (event.granularity !== 'time') return [] as number[];
    const step = event.timeConfig.stepMinutes || 60;
    const totalRange = event.timeConfig.endMinute - event.timeConfig.startMinute;
    return [0, 30, 60, 90, 120, 180].filter(
      (d) => d === 0 || (d >= step && d <= totalRange),
    );
  }, [event.granularity, event.timeConfig]);

  const durationResult = useMemo(() => {
    if (durationFilterMin <= 0 || event.granularity !== 'time') return null;
    return getTopDurationBlocks(event, durationFilterMin, 12, locale, displayTz);
  }, [event, durationFilterMin, locale, displayTz]);

  // Top candidate blocks, optionally filtered by contiguous duration & required members
  const topBlocks = useMemo(() => {
    const allBlocks = durationResult
      ? durationResult.blocks
      : getTopCandidateBlocks(event, 12, locale, displayTz);
    if (requiredMemberIds.size === 0) return allBlocks.slice(0, 5);
    return allBlocks
      .filter((blk) => {
        const okSet = new Set(blk.ok.map((r) => r.id));
        for (const reqId of requiredMemberIds) {
          if (!okSet.has(reqId)) return false;
        }
        return true;
      })
      .slice(0, 5);
  }, [event, durationResult, locale, displayTz, requiredMemberIds]);

  // Filtered aggregates for heatmap when required members are selected
  const filteredAggregates = useMemo(() => {
    if (requiredMemberIds.size === 0) return aggregates;
    const next = new Map(aggregates);
    for (const [k, agg] of next) {
      const okSet = new Set(agg.ok.map((r) => r.id));
      let matches = true;
      for (const reqId of requiredMemberIds) {
        if (!okSet.has(reqId)) {
          matches = false;
          break;
        }
      }
      if (!matches) {
        next.set(k, {
          ...agg,
          preferredCount: 0,
          okCount: 0,
          maybeCount: 0,
          totalAvailable: 0,
          score: 0,
          ratio: 0,
        });
      }
    }
    return next;
  }, [aggregates, requiredMemberIds]);

  // Per-slot existing capacity counts excluding the currently edited response
  const slotVoteCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (!event.maxVotesPerSlot || event.maxVotesPerSlot <= 0) return counts;
    for (const r of event.responses) {
      if (editingResponseId && r.id === editingResponseId) continue;
      for (const [k, v] of Object.entries(r.marks)) {
        if (v === 'ok' || v === 'preferred') {
          counts.set(k, (counts.get(k) ?? 0) + 1);
        }
      }
    }
    return counts;
  }, [event.maxVotesPerSlot, event.responses, editingResponseId]);

  // Expected roster responded vs pending breakdown
  const expectedRosterStatus = useMemo(() => {
    const roster = event.expectedMembers ?? [];
    if (roster.length === 0) {
      return { items: [] as { name: string; response: PollResponse | null }[], pending: [] as string[] };
    }
    const byLower = new Map<string, PollResponse>();
    for (const r of event.responses) {
      byLower.set(r.name.trim().toLowerCase(), r);
    }
    const items = roster.map((member) => ({
      name: member,
      response: byLower.get(member.trim().toLowerCase()) ?? null,
    }));
    const pending = items.filter((it) => !it.response).map((it) => it.name);
    return { items, pending };
  }, [event.expectedMembers, event.responses]);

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
    () =>
      myIdentityId
        ? event.responses.find((r) => r.id === myIdentityId) ?? null
        : event.responses.find((r) => r.isMine) ?? null,
    [myIdentityId, event.responses],
  );

  const myAssignedSlotKeys = useMemo(() => {
    if (!isShiftMode || !mySavedResponse) return [] as string[];
    const keys: string[] = [];
    for (const [slotKey, ids] of Object.entries(event.shiftAssignments ?? {})) {
      if (ids.includes(mySavedResponse.id)) keys.push(slotKey);
    }
    return keys.sort();
  }, [isShiftMode, mySavedResponse, event.shiftAssignments]);

  const parsedMaxShifts = useMemo(() => {
    const n = Number(maxShiftsInput);
    if (!maxShiftsInput.trim() || !Number.isFinite(n) || n < 1) return null;
    return Math.min(100, Math.floor(n));
  }, [maxShiftsInput]);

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
      if (isShiftMode && roleTag !== (editingTarget.roleTag ?? '')) return true;
      if (isShiftMode && parsedMaxShifts !== (editingTarget.maxShifts ?? null)) return true;
      const draftKeys = Object.keys(draftMarks);
      const savedKeys = Object.keys(editingTarget.marks);
      if (draftKeys.length !== savedKeys.length) return true;
      for (const k of draftKeys) {
        if (draftMarks[k] !== editingTarget.marks[k]) return true;
      }
      return false;
    }
    return (
      comment.trim().length > 0 ||
      Object.keys(draftMarks).length > 0 ||
      unavailableAll
    );
  }, [
    closed,
    editingTarget,
    name,
    comment,
    isShiftMode,
    roleTag,
    parsedMaxShifts,
    draftMarks,
    unavailableAll,
  ]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  // Lightweight live sync while viewing results (skips when tab hidden or actively editing)
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (isDirty) return;
      const saved = getSavedIdentity(event.id);
      const tracked = getTrackedEvent(event.id);
      void fetchEvent(event.id, {
        creatorToken: tracked?.creatorToken,
        editToken: saved?.editToken,
        responseId: saved?.responseId,
      })
        .then((fresh) => {
          onEventUpdated(fresh);
        })
        .catch(() => {
          // ignore transient offline poll
        });
    }, 25000);
    return () => window.clearInterval(interval);
  }, [event.id, isDirty, onEventUpdated]);

  const { preferredCount, okCount, maybeCount, totalSelected } = useMemo(() => {
    let pref = 0;
    let ok = 0;
    let maybe = 0;
    for (const v of Object.values(draftMarks)) {
      if (v === 'preferred') {
        pref++;
        ok++;
      } else if (v === 'ok') {
        ok++;
      } else if (v === 'maybe') {
        maybe++;
      }
    }
    return { preferredCount: pref, okCount: ok, maybeCount: maybe, totalSelected: ok + maybe };
  }, [draftMarks]);

  const unitLabel =
    event.granularity === 'date' ? t('common.unit.day') : t('common.unit.slot');

  const activeMemberId = hoveredMemberId ?? pinnedMemberId;
  const activeMember = useMemo(
    () => (activeMemberId ? event.responses.find((r) => r.id === activeMemberId) ?? null : null),
    [activeMemberId, event.responses],
  );

  const activeDetail = useMemo<{
    slotKey: string;
    label: string;
    preferredIds: Set<string>;
    ok: PollResponse[];
    maybe: PollResponse[];
    unavailable: PollResponse[];
    highlightKeys: Set<string>;
  } | null>(() => {
    if (event.resultsRestricted) return null;

    if (hoveredSlotKey) {
      const agg = aggregates.get(hoveredSlotKey);
      if (agg) {
        return {
          slotKey: hoveredSlotKey,
          label: formatSlotKeyJa(event, hoveredSlotKey, locale, displayTz),
          preferredIds: new Set(agg.preferred.map((r) => r.id)),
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
        label: formatSlotKeyJa(event, matchedBlock.id, locale, displayTz),
        preferredIds: new Set((matchedBlock.preferred ?? []).map((r) => r.id)),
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
        label: formatSlotKeyJa(event, targetId, locale, displayTz),
        preferredIds: new Set(singleAgg.preferred.map((r) => r.id)),
        ok: singleAgg.ok,
        maybe: singleAgg.maybe,
        unavailable: singleAgg.unavailable,
        highlightKeys: new Set([targetId]),
      };
    }

    const keys = expandDecidedSlotKeys(event, targetId);
    const firstKey = Array.from(keys)[0];
    const firstAgg = firstKey ? aggregates.get(firstKey) : undefined;
    if (firstAgg) {
      return {
        slotKey: targetId,
        label: formatSlotKeyJa(event, targetId, locale, displayTz),
        preferredIds: new Set(firstAgg.preferred.map((r) => r.id)),
        ok: firstAgg.ok,
        maybe: firstAgg.maybe,
        unavailable: firstAgg.unavailable,
        highlightKeys: keys,
      };
    }
    return null;
  }, [hoveredSlotKey, inspectedBlockId, topBlocks, aggregates, event, locale, displayTz]);

  const handleDraftChange = (next: Record<string, Availability>) => {
    setClearedBackup(null);
    setDraftMarks(next);
    if (Object.keys(next).length > 0) setUnavailableAll(false);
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
    setUnavailableAll(false);
  };

  const handleToggleUnavailableAll = () => {
    if (unavailableAll) {
      setUnavailableAll(false);
    } else {
      if (totalSelected > 0) setClearedBackup({ ...draftMarks });
      setDraftMarks({});
      setUnavailableAll(true);
    }
  };

  const handleAutoFillFree = () => {
    const rawAuto = computeAutoFillFreeMarks(event, busyMap, month);
    const autoMarks: Record<string, Availability> = {};
    for (const [k, v] of Object.entries(rawAuto)) {
      if (event.maxVotesPerSlot && (slotVoteCounts.get(k) ?? 0) >= event.maxVotesPerSlot) {
        continue;
      }
      autoMarks[k] = v;
      if (event.singleChoice) break;
    }
    const count = Object.keys(autoMarks).length;
    setClearedBackup(totalSelected > 0 ? { ...draftMarks } : null);
    setDraftMarks(autoMarks);
    setUnavailableAll(count === 0);
    onToast(t('poll.toastAutoFilled', { count, unit: unitLabel }));
  };

  const handleSaveMyTemplate = () => {
    const ok = saveMarksAsMyTemplate(event, draftMarks);
    if (ok) {
      setHasSavedTemplate(true);
      onToast(t('poll.toastSavedTemplate'));
    }
  };

  const handleApplyMyTemplate = () => {
    const tpl = loadMyTemplate();
    if (!tpl) {
      onToast(t('poll.toastTemplateEmpty'));
      return;
    }
    const raw = applyMyTemplateToEvent(event, tpl);
    const filtered: Record<string, Availability> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (event.maxVotesPerSlot && (slotVoteCounts.get(k) ?? 0) >= event.maxVotesPerSlot) {
        continue;
      }
      filtered[k] = v;
      if (event.singleChoice) break;
    }
    const count = Object.keys(filtered).length;
    if (count === 0) {
      onToast(t('poll.toastTemplateEmpty'));
      return;
    }
    setClearedBackup(totalSelected > 0 ? { ...draftMarks } : null);
    setDraftMarks(filtered);
    setUnavailableAll(false);
    onToast(t('poll.toastAppliedTemplate', { count }));
  };

  const handleDownloadTentativeIcs = (marksToUse: Record<string, Availability>) => {
    const count = downloadTentativeHoldsIcs(event, marksToUse);
    if (count > 0) {
      onToast(t('poll.toastTentativeDownloaded', { count }));
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const author = (commentAuthor.trim() || name.trim()).slice(0, 32);
    const body = commentBody.trim();
    if (!author) {
      onToast(t('poll.toastNeedName'));
      return;
    }
    if (!body) return;
    setPostingComment(true);
    try {
      const res = await postCommentApi(event.id, {
        author,
        body,
        creatorToken,
      });
      setCommentBody('');
      if (!commentAuthor.trim()) setCommentAuthor(author);
      onEventUpdated(res.event);
      onToast(t('poll.toastCommentPosted'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('poll.toastSaveFailed'));
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      const res = await deleteCommentApi(event.id, commentId, { creatorToken });
      onEventUpdated(res.event);
      onToast(t('poll.toastCommentDeleted'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('poll.toastDeleteFailed'));
    }
  };

  const handlePruneBusy = () => {
    let removed = 0;
    const next: Record<string, Availability> = {};
    for (const [k, v] of Object.entries(draftMarks)) {
      if (busyMap.has(k)) removed++;
      else next[k] = v;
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
    setRoleTag(resp.roleTag ?? '');
    setMaxShiftsInput(resp.maxShifts ? String(resp.maxShifts) : '');
    setDraftMarks({ ...resp.marks });
    setUnavailableAll(Object.keys(resp.marks).length === 0);
    setClearedBackup(null);
    setDuplicateConflict(null);
    setResponsePasscodeInput('');
    setNeedRespPasscodePrompt(
      Boolean(resp.hasPasscode && !isOrganizer && resp.id !== myIdentityId),
    );
    onViewModeChange('answer');
  };

  const startFreshResponse = () => {
    setEditingResponseId(null);
    setName('');
    setComment('');
    setRoleTag('');
    setMaxShiftsInput('');
    setDraftMarks({});
    setUnavailableAll(false);
    setClearedBackup(null);
    setDuplicateConflict(null);
    setNeedRespPasscodePrompt(false);
    setResponsePasscodeInput('');
    setNewResponsePasscode('');
  };

  const toggleRequiredMember = useCallback((id: string) => {
    setRequiredMemberIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const performSubmit = async (allowDuplicateName = false) => {
    if (!name.trim()) {
      onToast(t('poll.toastNeedName'));
      return;
    }
    if (totalSelected === 0 && !unavailableAll) {
      onToast(t('poll.toastNeedSlot', { unit: unitLabel }));
      return;
    }
    setSaving(true);
    setDuplicateConflict(null);
    try {
      const saved = getSavedIdentity(event.id);
      const isEditingMine = Boolean(editingResponseId && saved?.responseId === editingResponseId);
      const result = await submitResponseApi(event.id, {
        responseId: editingResponseId ?? undefined,
        name: name.trim(),
        comment: comment.trim(),
        marks: unavailableAll ? {} : draftMarks,
        roleTag: isShiftMode ? roleTag.trim() || undefined : undefined,
        maxShifts: isShiftMode ? parsedMaxShifts : undefined,
        editToken: isEditingMine ? (myEditToken ?? saved?.editToken) : undefined,
        responsePasscode: responsePasscodeInput.trim() || undefined,
        newResponsePasscode: showRespPassField ? newResponsePasscode.trim() : undefined,
        allowDuplicateName,
        creatorToken,
      });

      const resolvedEditToken =
        result.editToken ?? (isEditingMine ? (myEditToken ?? saved?.editToken) : undefined);

      // Save as my local identity when creating new or updating my own response
      if (!editingResponseId || isEditingMine) {
        setSavedIdentity(event.id, {
          responseId: result.response.id,
          name: result.response.name,
          editToken: resolvedEditToken,
          updatedAt: result.response.updatedAt,
        });
        setMyIdentityId(result.response.id);
        setMyEditToken(resolvedEditToken);
      }
      setEditingResponseId(result.response.id);
      setNeedRespPasscodePrompt(false);
      setResponsePasscodeInput('');
      setShowRespPassField(false);
      onEventUpdated(result.event);
      onToast(
        editingResponseId
          ? t('poll.toastResponseUpdated')
          : t('poll.toastResponseSaved'),
      );
      if (!result.event.resultsRestricted) {
        onViewModeChange('results');
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DUPLICATE_NAME') {
        setDuplicateConflict({ existingResponseId: err.existingResponseId });
      } else if (err instanceof ApiError && err.code === 'RESPONSE_PASSCODE_REQUIRED') {
        setNeedRespPasscodePrompt(true);
        onToast(err.message);
      } else {
        onToast(err instanceof Error ? err.message : t('poll.toastSaveFailed'));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performSubmit(false);
  };

  const handleDeleteResponse = async (respId: string) => {
    setSaving(true);
    try {
      const saved = getSavedIdentity(event.id);
      const result = await deleteResponseApi(event.id, respId, {
        editToken: saved?.responseId === respId ? (myEditToken ?? saved?.editToken) : undefined,
        responsePasscode: responsePasscodeInput.trim() || undefined,
        creatorToken,
      });
      if (editingResponseId === respId) startFreshResponse();
      if (myIdentityId === respId) {
        clearSavedIdentity(event.id);
        setMyIdentityId(null);
        setMyEditToken(undefined);
      }
      if (pinnedMemberId === respId) setPinnedMemberId(null);
      onEventUpdated(result.event);
      onToast(t('poll.toastResponseDeleted'));
    } catch (err) {
      if (err instanceof ApiError && err.code === 'RESPONSE_PASSCODE_REQUIRED') {
        setNeedRespPasscodePrompt(true);
      }
      onToast(err instanceof Error ? err.message : t('poll.toastDeleteFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleUnlockOrganizerResults = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockPasscode.trim()) return;
    setUnlocking(true);
    try {
      const ev = await fetchEvent(event.id, {
        organizerPasscode: unlockPasscode.trim(),
      });
      if (ev.isOrganizer) {
        onEventUpdated(ev);
        setUnlockPasscode('');
        onToast(t('poll.toastUnlocked'));
      } else {
        onToast(t('poll.toastWrongPasscode'));
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('poll.toastWrongPasscode'));
    } finally {
      setUnlocking(false);
    }
  };

  const executeOrganizerAction = async (
    action:
      | { type: 'decide'; slotKey: string }
      | { type: 'toggleClose' }
      | {
          type: 'saveShifts';
          assignments: Record<string, string[]>;
          notify?: boolean;
          toastMsg?: string;
        },
    passcode?: string,
  ) => {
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
                slot: formatSlotKeyJa(event, nextDecided, locale, displayTz),
              })
            : t('poll.toastUndecided'),
        );
      } else if (action.type === 'saveShifts') {
        setSavingShifts(true);
        try {
          const result = await updateEventApi(event.id, {
            shiftAssignments: action.assignments,
            notifyShiftsPublished: Boolean(action.notify),
            passcode,
            creatorToken,
          });
          onEventUpdated(result.event);
          if (action.toastMsg) onToast(action.toastMsg);
        } finally {
          setSavingShifts(false);
        }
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
    action:
      | { type: 'decide'; slotKey: string }
      | { type: 'toggleClose' }
      | {
          type: 'saveShifts';
          assignments: Record<string, string[]>;
          notify?: boolean;
          toastMsg?: string;
        },
  ) => {
    if (!creatorToken && event.hasPasscode) {
      setPendingAction(action);
      return;
    }
    if (!isOrganizer) {
      onToast(t('poll.toastOrganizerOnly'));
      return;
    }
    void executeOrganizerAction(action);
  };

  const handleDownloadPersonalShifts = (staff: PollResponse, slotKeys: string[]) => {
    const count = downloadPersonalShiftsIcs(event, staff, slotKeys);
    if (count > 0) {
      onToast(t('shift.toastDownloadedIcs', { name: staff.name, count }));
    }
  };

  const shareOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const answerUrl = `${shareOrigin}/e/${event.id}`;
  const resultsUrl = `${shareOrigin}/e/${event.id}?view=results`;
  const manageUrl = creatorToken ? `${shareOrigin}/e/${event.id}#manage=${creatorToken}` : null;
  const personalEditUrl =
    myIdentityId && myEditToken
      ? `${shareOrigin}/e/${event.id}#edit=${myIdentityId}.${myEditToken}`
      : null;

  const inviteMessage = useMemo(() => {
    const lines = [
      `${isShiftMode ? '【シフト募集】' : '【日程調整】'}${event.title}`,
    ];
    if (event.candidateDates.length > 0) {
      const s = formatDateShortJa(event.candidateDates[0], locale);
      const e = formatDateShortJa(event.candidateDates[event.candidateDates.length - 1], locale);
      lines.push(`候補: ${s === e ? s : `${s} 〜 ${e}`}`);
    }
    if (event.location) {
      lines.push(`場所: ${event.location}`);
    }
    if (event.deadline) {
      lines.push(`締切: ${formatDeadlineShortJa(event.deadline, locale)}`);
    }
    if (event.description) lines.push(event.description);
    lines.push(answerUrl);
    return lines.join('\n');
  }, [event, isShiftMode, locale, answerUrl]);

  const lineShareUrl = useMemo(
    () => `https://line.me/R/share?text=${encodeURIComponent(inviteMessage)}`,
    [inviteMessage],
  );

  const reminderMessage = useMemo(() => {
    const mentions = expectedRosterStatus.pending.map((m) => `${m}さん`).join('・');
    const lines = [
      `${mentions}、お疲れさまです！`,
      isShiftMode
        ? `「${event.title}」の希望シフトのご提出をお願いします。`
        : `「${event.title}」の日程調整のご回答をお願いします。`,
      event.deadline ? `締切: ${formatDeadlineShortJa(event.deadline, locale)}` : null,
      answerUrl,
    ].filter(Boolean);
    return lines.join('\n');
  }, [expectedRosterStatus.pending, event.title, event.deadline, isShiftMode, locale, answerUrl]);

  const decisionAnnouncement = useMemo(() => {
    if (!event.decidedSlot) return '';
    const slotText = formatSlotKeyJa(event, event.decidedSlot, locale, displayTz);
    const lines = [`【日程確定】${event.title}`, `日時: ${slotText}`];
    if (event.location) {
      lines.push(`場所 / URL: ${event.location}`);
    }
    const agg = aggregates.get(event.decidedSlot);
    if (agg && agg.ok.length > 0) {
      lines.push(`参加(○): ${agg.ok.map((r) => r.name).join('・')}`);
    }
    lines.push(`Googleカレンダーに追加: ${buildGoogleCalendarUrl(event, event.decidedSlot)}`);
    lines.push(resultsUrl);
    return lines.join('\n');
  }, [event, locale, displayTz, aggregates, resultsUrl]);

  const locationIsUrl = Boolean(event.location && /^https?:\/\//i.test(event.location.trim()));

  const copyPlainText = async (text: string, toastMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(toastMsg);
    } catch {
      onToast(t('app.toast.copyFailed'));
    }
  };

  const cardStatusText = useMemo(() => {
    if (viewMode === 'answer') {
      if (unavailableAll) return t('poll.unavailableAllBadge');
      if (totalSelected === 0) return t('poll.statusUnselected');
      const parts: string[] = [];
      if (preferredCount > 0) parts.push(`◎ ${preferredCount}`);
      if (okCount - preferredCount > 0) parts.push(`○ ${okCount - preferredCount}`);
      if (maybeCount > 0) parts.push(`△ ${maybeCount}`);
      if (parts.length > 1) return parts.join(' · ');
      if (preferredCount > 0) return `◎ ${preferredCount}${unitLabel}`;
      if (maybeCount > 0) return `△ ${maybeCount}${unitLabel}`;
      return t('poll.statusSelected', { count: okCount, unit: unitLabel });
    }
    if (activeMember) {
      const mCount = Object.keys(activeMember.marks).length;
      return mCount === 0
        ? `${activeMember.name} · ${t('poll.unavailableShort')}`
        : `${activeMember.name} · ${mCount}${unitLabel}`;
    }
    return t('poll.statusResponses', { count: event.responseCount });
  }, [
    viewMode,
    unavailableAll,
    totalSelected,
    preferredCount,
    okCount,
    maybeCount,
    unitLabel,
    activeMember,
    event.responseCount,
    t,
  ]);

  const cardActionLabel =
    viewMode === 'answer'
      ? t('common.clear')
      : pinnedMemberId
        ? t('poll.actionResetFilter')
        : heatmapFilter !== 'all' || requiredMemberIds.size > 0
          ? t('poll.actionShowAll')
          : undefined;

  const handleCardAction = () => {
    if (viewMode === 'answer') {
      handleClear();
    } else if (pinnedMemberId) {
      setPinnedMemberId(null);
    } else {
      setHeatmapFilter('all');
      setRequiredMemberIds(new Set());
    }
  };

  const granularityText =
    event.granularity === 'date'
      ? t('common.granularity.date')
      : event.granularity === 'period'
        ? t('common.granularity.period')
        : event.granularity === 'custom'
          ? t('common.granularity.custom')
          : t('common.granularity.minutes', { minutes: event.timeConfig.stepMinutes });

  const showTopCandidatesMorph =
    viewMode === 'results' && !event.resultsRestricted && topBlocks.length > 0;

  const pollQuickMorphItems = useMemo<GooeyMorphItem[]>(() => {
    if (showTopCandidatesMorph) {
      return topBlocks.slice(0, 5).map((blk) => ({
        id: blk.id,
        label: blk.label,
        detail:
          blk.maybeCount > 0
            ? `○${blk.okCount} △${blk.maybeCount}`
            : `○${blk.okCount}`,
        active: inspectedBlockId === blk.id,
        onSelect: () => {
          setInspectedBlockId(blk.id);
          if (event.granularity === 'date' && blk.date && !isWeekdayKey(blk.date)) {
            setMonth(blk.date.slice(0, 7));
          }
        },
      }));
    }

    const actions: GooeyMorphItem[] = [
      {
        id: 'copy-answer',
        label: t('poll.quickCopyAnswer'),
        onSelect: () => onCopyUrl('answer'),
      },
      {
        id: 'copy-invite',
        label: t('poll.quickCopyInvite'),
        onSelect: () => void copyPlainText(inviteMessage, t('qr.toastCopiedInvite')),
      },
      {
        id: 'open-qr',
        label: t('poll.quickOpenQr'),
        onSelect: onOpenQr,
      },
      {
        id: 'switch-view',
        label:
          viewMode === 'answer'
            ? t('poll.quickViewResults')
            : t('poll.quickViewAnswer'),
        onSelect: () => onViewModeChange(viewMode === 'answer' ? 'results' : 'answer'),
      },
    ];

    if (isOrganizer || event.hasPasscode) {
      actions.push({
        id: 'edit-event',
        label: t('poll.quickEditEvent'),
        onSelect: onEditEvent,
      });
    }
    return actions;
  }, [
    showTopCandidatesMorph,
    topBlocks,
    inspectedBlockId,
    event.granularity,
    event.hasPasscode,
    isOrganizer,
    viewMode,
    inviteMessage,
    onCopyUrl,
    onOpenQr,
    onViewModeChange,
    onEditEvent,
    t,
  ]);

  return (
    <main className="mx-auto flex w-full max-w-[1160px] flex-1 flex-col px-4 pb-12 sm:px-8 lg:min-h-0 lg:overflow-hidden lg:pt-4 lg:pb-3">
      <div className="flex flex-1 flex-col gap-7 lg:min-h-0 lg:flex-row lg:items-stretch lg:gap-7">
        {/* Left primary stage: Embedded TopBar + Mode Switcher + Stationary Double-Bezel Liquid Surface */}
        <div className="flex min-w-0 flex-1 flex-col lg:min-h-0">
          {headerSlot}
          <section className="studio-scroll w-full flex-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
            {/* Mobile-only Event Identity Header (placed ABOVE tabs & calendar so guests immediately see what poll this is) */}
            <div className="cover-side-panel mb-3.5 px-4 py-3.5 lg:hidden">
              <div className="flex items-start justify-between gap-2.5">
                <h1 className="text-[19px] leading-snug font-semibold tracking-[-0.02em] text-[#17161b]">
                  {event.title}
                </h1>
                {(isOrganizer || event.hasPasscode) && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <InkButton
                      variant="secondary"
                      size="sm"
                      round
                      onClick={onEditEvent}
                      aria-label={t('poll.editEventAria')}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </InkButton>
                    <InkButton
                      variant="secondary"
                      size="sm"
                      round
                      onClick={() => triggerOrganizerAction({ type: 'toggleClose' })}
                      aria-label={closed ? t('poll.reopenTitle') : t('poll.closeTitle')}
                    >
                      {closed ? (
                        <Lock className="h-3.5 w-3.5" strokeWidth={1.75} />
                      ) : (
                        <Unlock className="h-3.5 w-3.5" strokeWidth={1.75} />
                      )}
                    </InkButton>
                  </div>
                )}
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#8a8d87] tabular-nums">
                {isShiftMode && (
                  <>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#17161b] px-2 py-0.5 text-[10.5px] font-medium text-[#fefffd]">
                      <Briefcase className="h-2.5 w-2.5" strokeWidth={2} />
                      <span>{t('poll.shiftBadge')}</span>
                    </span>
                    {event.requiredHeadcount && (
                      <span className="rounded-full bg-[#ebedea] px-2 py-0.5 text-[10.5px] font-medium text-[#5e605c]">
                        {t('poll.shiftRequiredBadge', { count: event.requiredHeadcount })}
                      </span>
                    )}
                  </>
                )}
                <span>{granularityText}</span>
                {event.scheduleKind === 'weekdays' && (
                  <>
                    <span>·</span>
                    <span>{t('create.scheduleWeekdays')}</span>
                  </>
                )}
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
                      {deadlineCountdown && !deadlineCountdown.expired && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10.5px] font-medium ${
                            deadlineCountdown.urgent
                              ? 'bg-[var(--danger-surface)] text-[var(--danger-ink)]'
                              : 'bg-[#ebedea] text-[#5e605c]'
                          }`}
                        >
                          {deadlineCountdown.text}
                        </span>
                      )}
                    </span>
                  </>
                )}
                {event.granularity !== 'date' && (
                  <>
                    <span>·</span>
                    <button
                      type="button"
                      onClick={() => setShowTzMenu((v) => !v)}
                      className="inline-flex cursor-pointer items-center gap-1 text-[#5e605c]"
                    >
                      <Globe className="h-3 w-3" strokeWidth={1.75} />
                      <span>{formatTimeZoneShort(displayTz)}</span>
                    </button>
                  </>
                )}
              </div>

              {showTzMenu && event.granularity !== 'date' && (
                <div className="mt-2">
                  <select
                    value={displayTz}
                    onChange={(e) => {
                      setDisplayTz(e.target.value);
                      setShowTzMenu(false);
                    }}
                    aria-label={t('create.timeZoneLabel')}
                    className="rounded-lg bg-[#f4f5f2] px-2.5 py-1 text-[12px] text-[#17161b] focus:outline-none"
                  >
                    {tzOptions.map((tz) => (
                      <option key={tz} value={tz}>
                        {formatTimeZoneShort(tz)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {event.location && (
                <div className="mt-2">
                  {locationIsUrl ? (
                    <a
                      href={event.location.trim()}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-[#f4f5f2] px-2.5 py-1 text-[12px] font-medium text-[#17161b] transition-colors hover:bg-[#ebedea]"
                    >
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#5e605c]" strokeWidth={1.75} />
                      <span className="truncate">{event.location.trim()}</span>
                      <ExternalLink className="h-3 w-3 shrink-0 text-[#8a8d87]" strokeWidth={1.75} />
                    </a>
                  ) : (
                    <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-[#f4f5f2] px-2.5 py-1 text-[12px] font-medium text-[#5e605c]">
                      <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                      <span className="truncate">{event.location}</span>
                    </span>
                  )}
                </div>
              )}

              {event.description && (
                <p className="mt-2 text-[13px] leading-relaxed text-[#5e605c]">
                  {event.description}
                </p>
              )}

              {event.decidedSlot && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#ebedea] px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="text-[10.5px] font-medium text-[#5e605c]">
                      {t('poll.decidedTitle')}
                    </div>
                    <div className="text-[13px] font-semibold text-[#17161b] tabular-nums">
                      {formatSlotKeyJa(event, event.decidedSlot, locale, displayTz)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <InkButton
                      variant="secondary"
                      size="xs"
                      href={buildGoogleCalendarUrl(event, event.decidedSlot)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Google</span>
                    </InkButton>
                    <InkButton
                      variant="secondary"
                      size="xs"
                      href={buildOutlookCalendarUrl(event, event.decidedSlot)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{t('poll.outlookCalendar')}</span>
                    </InkButton>
                    <InkButton
                      variant="secondary"
                      size="xs"
                      onClick={() => downloadIcsFile(event, event.decidedSlot!)}
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>.ics</span>
                    </InkButton>
                  </div>
                </div>
              )}
            </div>

            {/* Newly created share banner */}
            {justCreated && (
              <div className="animate-gentle-in mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[var(--hairline-strong)] bg-[var(--card-bg)] px-4 py-2.5 shadow-sm">
                <div className="text-[13px] text-[#17161b]">
                  <span className="font-semibold">{t('poll.createdBannerLead')}</span>
                  <span className="ml-1.5 text-[#5e605c]">{t('poll.createdBannerSub')}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <InkButton
                    variant="primary"
                    size="xs"
                    onClick={() => onCopyUrl('answer')}
                  >
                    <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>{t('poll.copyAnswerBtn')}</span>
                  </InkButton>
                  <InkButton
                    variant="secondary"
                    size="xs"
                    onClick={() => void copyPlainText(inviteMessage, t('qr.toastCopiedInvite'))}
                  >
                    <MessageSquareText className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>{t('qr.copyInviteText')}</span>
                  </InkButton>
                  <InkButton
                    variant="secondary"
                    size="xs"
                    href={lineShareUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>{t('poll.lineShareBtn')}</span>
                  </InkButton>
                  <InkButton variant="secondary" size="xs" onClick={onOpenQr}>
                    <QrCode className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>QR</span>
                  </InkButton>
                  {manageUrl && (
                    <InkButton
                      variant="secondary"
                      size="xs"
                      onClick={() => onCopyUrl('manage')}
                    >
                      <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{t('poll.copyManageBtn')}</span>
                    </InkButton>
                  )}
                  {onDismissCreated && (
                    <InkButton
                      variant="ghost"
                      size="xs"
                      round
                      aria-label={t('common.close')}
                      onClick={onDismissCreated}
                    >
                      <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </InkButton>
                  )}
                </div>
              </div>
            )}
          <div className="mb-3 flex flex-col gap-2 sm:mb-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2.5 sm:px-1">
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <GooeyTabs
                glass
                kind="tabs"
                size="lg"
                aria-label={t('poll.modeSwitchAria')}
                value={viewMode}
                onValueChange={(v) => onViewModeChange(v as 'answer' | 'results')}
                className="flex-1 sm:flex-none"
              >
                <GooeyTabItem value="answer">
                  {editingResponseId ? t('poll.tabEditAnswer') : t('poll.tabAnswer')}
                </GooeyTabItem>
                <GooeyTabItem value="results">
                  <span>{t('poll.tabResults')}</span>
                  <span className="ml-0.5 text-[12px] opacity-65 tabular-nums">
                    {event.responseCount}
                  </span>
                </GooeyTabItem>
              </GooeyTabs>

              <GooeyMorphCard
                title={showTopCandidatesMorph ? t('poll.quickTopTitle') : t('poll.quickTitle')}
                ariaLabel={t('poll.quickAria')}
                closeAriaLabel={t('common.close')}
                items={pollQuickMorphItems}
                emptyText={t('poll.quickEmptyTop')}
                align="end"
                triggerSize={38}
                cardWidth={280}
                className="sm:hidden"
              />
            </div>

            <div className="flex w-full items-center justify-between gap-2 sm:w-auto">
            {viewMode === 'answer' ? (
              event.allowMaybe || event.allowPreferred ? (
                <GooeyTabs
                  glass
                  size="lg"
                  aria-label={t('poll.brushAria')}
                  value={brush}
                  onValueChange={(v) => setBrush(v as Availability)}
                  className="w-full sm:w-auto"
                >
                  {event.allowPreferred && (
                    <GooeyTabItem value="preferred">
                      <span>{t('poll.brushPreferred')}</span>
                    </GooeyTabItem>
                  )}
                  <GooeyTabItem value="ok">
                    <span className="h-2.5 w-2.5 rounded-full bg-current" />
                    <span>{t('poll.brushOk')}</span>
                  </GooeyTabItem>
                  {event.allowMaybe && (
                    <GooeyTabItem value="maybe">
                      <span className="h-2.5 w-2.5 rounded-full border-[1.8px] border-current opacity-80" />
                      <span>{t('poll.brushMaybe')}</span>
                    </GooeyTabItem>
                  )}
                </GooeyTabs>
              ) : (
                <span className="cover-caption-pill hidden text-[12px] text-[#8a8d87] sm:inline">
                  {t('poll.okOnlyNotice')}
                </span>
              )
            ) : !event.resultsRestricted ? (
              <div className="flex w-full items-center justify-between gap-2 sm:w-auto">
                {resultsDisplay === 'visual' && (
                  <GooeyTabs
                    glass
                    size="md"
                    aria-label={t('poll.filterAria')}
                    value={pinnedMemberId ? 'all' : heatmapFilter}
                    onValueChange={(key) => {
                      setPinnedMemberId(null);
                      setHeatmapFilter(key as HeatmapFilter);
                    }}
                    className="flex-1 sm:flex-none"
                  >
                    <GooeyTabItem value="all">{t('poll.filterAll')}</GooeyTabItem>
                    <GooeyTabItem value="majority">
                      {t('poll.filterMajority')}
                    </GooeyTabItem>
                    <GooeyTabItem value="best">{t('poll.filterBest')}</GooeyTabItem>
                  </GooeyTabs>
                )}
                <GooeyTabs
                  glass
                  size="md"
                  aria-label={t('matrix.viewSwitchAria')}
                  value={resultsDisplay}
                  onValueChange={(v) => setResultsDisplay(v as 'shift' | 'visual' | 'matrix')}
                  className={resultsDisplay !== 'visual' ? 'w-full sm:w-auto' : 'shrink-0'}
                >
                  {isShiftMode && (
                    <GooeyTabItem value="shift">
                      <ClipboardCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{t('poll.viewShiftShort')}</span>
                    </GooeyTabItem>
                  )}
                  <GooeyTabItem value="visual">
                    <Grid2x2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {resultsDisplay !== 'visual' && (
                      <span className="sm:hidden">{t('poll.viewVisualShort')}</span>
                    )}
                  </GooeyTabItem>
                  <GooeyTabItem value="matrix">
                    <Table2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {resultsDisplay !== 'visual' && (
                      <span className="sm:hidden">{t('poll.viewMatrixShort')}</span>
                    )}
                  </GooeyTabItem>
                </GooeyTabs>
              </div>
            ) : null}

            <GooeyMorphCard
              title={showTopCandidatesMorph ? t('poll.quickTopTitle') : t('poll.quickTitle')}
              ariaLabel={t('poll.quickAria')}
              closeAriaLabel={t('common.close')}
              items={pollQuickMorphItems}
              emptyText={t('poll.quickEmptyTop')}
              align="end"
              triggerSize={38}
              cardWidth={284}
              className="hidden sm:inline-block"
            />
            </div>
          </div>

          {/* Secondary Contextual Bar: Live Group Overlap toggle (Answer) OR Contiguous Duration Filter (Results/Time) */}
          {viewMode === 'answer' && !event.resultsRestricted && event.responseCount > 0 && (
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 px-1">
              <label className="cover-caption-pill inline-flex cursor-pointer items-center gap-2 text-[12px] font-medium text-[#5e605c]">
                <GooeySwitch
                  checked={showLiveOverlap}
                  onCheckedChange={setShowLiveOverlap}
                  aria-label={t('poll.liveOverlapLabel')}
                />
                <span>{t('poll.liveOverlapLabel')}</span>
              </label>
              {(event.singleChoice || event.maxVotesPerSlot) && (
                <span className="cover-caption-pill text-[11.5px] font-medium text-[#5e605c] tabular-nums">
                  {event.singleChoice ? t('poll.singleChoiceHint') : ''}
                  {event.singleChoice && event.maxVotesPerSlot ? ' · ' : ''}
                  {event.maxVotesPerSlot
                    ? t('poll.capacityBadge', { max: event.maxVotesPerSlot })
                    : ''}
                </span>
              )}
            </div>
          )}

          {viewMode === 'results' &&
            !event.resultsRestricted &&
            resultsDisplay === 'visual' &&
            event.granularity === 'time' &&
            durationOptions.length > 1 && (
              <div className="mb-2.5 flex flex-wrap items-center gap-2 px-1">
                <span className="cover-caption-pill inline-flex items-center gap-1 text-[11.5px] font-medium text-[#5e605c]">
                  <Clock className="h-3 w-3" strokeWidth={1.75} />
                  <span>{t('poll.durationAria')}</span>
                </span>
                <GooeyTabs
                  size="sm"
                  aria-label={t('poll.durationAria')}
                  value={String(durationFilterMin)}
                  onValueChange={(v) => setDurationFilterMin(Number(v))}
                >
                  {durationOptions.map((mins) => (
                    <GooeyTabItem key={mins} value={String(mins)}>
                      {mins === 0
                        ? t('poll.durationAll')
                        : mins === 30
                          ? t('poll.duration30')
                          : mins === 60
                            ? t('poll.duration60')
                            : mins === 90
                              ? t('poll.duration90')
                              : mins === 120
                                ? t('poll.duration120')
                                : t('poll.duration180')}
                    </GooeyTabItem>
                  ))}
                </GooeyTabs>
              </div>
            )}

          {/* Centerpiece Surface */}
          {viewMode === 'results' && event.resultsRestricted ? (
            <div className="bezel-frame">
              <div className="bezel-card flex flex-col items-center px-6 py-14 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#ebedea] text-[#17161b]">
                  <EyeOff className="h-5 w-5" strokeWidth={1.75} />
                </div>
                <h2 className="mt-4 text-[17px] font-semibold tracking-[-0.02em] text-[#17161b]">
                  {t('poll.restrictedTitle')}
                </h2>
                <p className="mt-1.5 max-w-[380px] text-[13px] leading-relaxed text-[#5e605c]">
                  {t('poll.restrictedDesc', { count: event.responseCount })}
                </p>

                {event.hasPasscode && (
                  <form
                    onSubmit={handleUnlockOrganizerResults}
                    className="mt-5 flex w-full max-w-[300px] items-center gap-2"
                  >
                    <input
                      type="password"
                      value={unlockPasscode}
                      onChange={(e) => setUnlockPasscode(e.target.value)}
                      placeholder={t('poll.passcodePlaceholder')}
                      className="apple-input min-w-0 flex-1 px-3 py-2 text-[13px]"
                    />
                    <InkButton
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={unlocking || !unlockPasscode.trim()}
                    >
                      {t('poll.unlockBtn')}
                    </InkButton>
                  </form>
                )}
              </div>
            </div>
          ) : viewMode === 'results' && resultsDisplay === 'shift' && shiftStats ? (
            <ShiftBoardView
              event={event}
              stats={shiftStats}
              canEdit={isOrganizer || event.hasPasscode}
              saving={savingShifts}
              shareUrl={answerUrl}
              onUpdateAssignments={(next, opts) =>
                triggerOrganizerAction({
                  type: 'saveShifts',
                  assignments: next,
                  notify: opts?.notify,
                  toastMsg: opts?.toastMsg,
                })
              }
              onToast={onToast}
            />
          ) : viewMode === 'results' && resultsDisplay === 'matrix' ? (
            <ResultsMatrixView
              event={event}
              aggregates={aggregates}
              requiredMemberIds={requiredMemberIds}
              onToggleRequiredMember={toggleRequiredMember}
              inspectedSlot={activeDetail?.slotKey ?? null}
              onInspectSlot={setInspectedBlockId}
              displayTimeZone={displayTz}
              onToast={onToast}
            />
          ) : event.granularity === 'custom' ? (
            <CustomSlotsGrid
              mode={viewMode === 'answer' ? 'answer' : 'heatmap'}
              slots={event.timeConfig.customSlots ?? []}
              marks={draftMarks}
              brush={brush}
              allowMaybe={event.allowMaybe}
              allowPreferred={Boolean(event.allowPreferred)}
              onChangeMarks={handleDraftChange}
              statusText={cardStatusText}
              actionLabel={cardActionLabel}
              actionDisabled={viewMode === 'answer' && totalSelected === 0}
              onAction={handleCardAction}
              aggregates={filteredAggregates}
              totalRespondents={event.responses.length}
              heatmapFilter={heatmapFilter}
              showLiveOverlap={showLiveOverlap && !event.resultsRestricted}
              maxVotesPerSlot={event.maxVotesPerSlot ?? null}
              slotVoteCounts={slotVoteCounts}
              singleChoice={Boolean(event.singleChoice)}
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
              eventTimeZone={eventTz}
              displayTimeZone={displayTz}
            />
          ) : event.granularity === 'date' && event.scheduleKind === 'weekdays' ? (
            <WeekdayPollGrid
              mode={viewMode === 'answer' ? 'answer' : 'heatmap'}
              allowedKeys={allowedDates}
              marks={draftMarks}
              brush={brush}
              allowMaybe={event.allowMaybe}
              allowPreferred={Boolean(event.allowPreferred)}
              onChangeMarks={handleDraftChange}
              statusText={cardStatusText}
              actionLabel={cardActionLabel}
              actionDisabled={viewMode === 'answer' && totalSelected === 0}
              onAction={handleCardAction}
              aggregates={filteredAggregates}
              totalRespondents={event.responses.length}
              heatmapFilter={heatmapFilter}
              showLiveOverlap={showLiveOverlap && !event.resultsRestricted}
              maxVotesPerSlot={event.maxVotesPerSlot ?? null}
              slotVoteCounts={slotVoteCounts}
              singleChoice={Boolean(event.singleChoice)}
              focusedRespondentMarks={
                viewMode === 'results' ? activeMember?.marks ?? null : null
              }
              inspectedSlot={activeDetail?.slotKey ?? null}
              onInspectSlot={setInspectedBlockId}
              onHoverSlot={setHoveredSlotKey}
              decidedSlot={event.decidedSlot}
              readOnly={closed}
            />
          ) : event.granularity === 'date' ? (
            <LiquidCalendar
              mode={viewMode === 'answer' ? 'answer' : 'heatmap'}
              month={month}
              onMonthChange={setMonth}
              allowedDates={allowedDates}
              marks={draftMarks}
              brush={brush}
              allowMaybe={event.allowMaybe}
              allowPreferred={Boolean(event.allowPreferred)}
              onChangeMarks={handleDraftChange}
              statusText={cardStatusText}
              actionLabel={cardActionLabel}
              actionDisabled={viewMode === 'answer' && totalSelected === 0}
              onAction={handleCardAction}
              aggregates={filteredAggregates}
              totalRespondents={event.responses.length}
              heatmapFilter={heatmapFilter}
              showLiveOverlap={showLiveOverlap && !event.resultsRestricted}
              maxVotesPerSlot={event.maxVotesPerSlot ?? null}
              slotVoteCounts={slotVoteCounts}
              singleChoice={Boolean(event.singleChoice)}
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
              allowPreferred={Boolean(event.allowPreferred)}
              onChangeMarks={handleDraftChange}
              statusText={cardStatusText}
              actionLabel={cardActionLabel}
              actionDisabled={viewMode === 'answer' && totalSelected === 0}
              onAction={handleCardAction}
              aggregates={filteredAggregates}
              totalRespondents={event.responses.length}
              heatmapFilter={heatmapFilter}
              showLiveOverlap={showLiveOverlap && !event.resultsRestricted}
              durationScores={durationResult?.qualifyingSlotScores ?? null}
              maxVotesPerSlot={event.maxVotesPerSlot ?? null}
              slotVoteCounts={slotVoteCounts}
              singleChoice={Boolean(event.singleChoice)}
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
              eventTimeZone={eventTz}
              displayTimeZone={displayTz}
            />
          )}

          {/* Quiet caption / live personal busy event readout below card (trimmed on mobile to remove PC-only Shift hints & duplicate copy) */}
          {(() => {
            const hasMobileCaption =
              viewMode === 'answer'
                ? Boolean(
                    (hoveredBusyEvents && hoveredBusyKey) ||
                      closed ||
                      importedEvents.length > 0 ||
                      clearedBackup,
                  )
                : resultsDisplay === 'visual';

            if (!hasMobileCaption && resultsDisplay !== 'visual') return null;

            const mobileTightRight =
              viewMode === 'results' && !activeMember && resultsDisplay === 'visual';

            return (
              <div
                className={`mt-3 px-1 ${hasMobileCaption ? '' : 'hidden sm:block'} ${
                  mobileTightRight ? 'flex justify-end sm:block' : ''
                }`}
              >
                <div
                  className={`cover-caption-pill flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#8a8d87] ${
                    mobileTightRight ? 'w-fit sm:w-full' : ''
                  }`}
                >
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
                        <span className={closed ? '' : 'hidden sm:inline'}>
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
                              className="focus-ring inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 font-medium text-[#17161b] transition-colors hover:bg-[#ebedea]"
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
                      <span className="hidden sm:inline">{t('poll.heatmapHint')}</span>
                      <div className="ml-auto flex items-center gap-1.5">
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
              </div>
            );
          })()}
          </section>
        </div>

        {/* Right full-height contextual inspector panel (internally scrollable on desktop) */}
        <aside className="cover-side-panel flex w-full shrink-0 flex-col lg:h-full lg:w-[404px] lg:overflow-hidden">
          {/* Event meta header (desktop only — already shown cleanly at top on mobile) */}
          <div className="hidden shrink-0 border-b border-[var(--hairline)] px-4 pt-4 pb-4 lg:block lg:px-[22px] lg:pt-5 lg:pb-4">
            <div className="flex items-start justify-between gap-2.5">
              <h1 className="text-[20px] leading-snug font-semibold tracking-[-0.02em] text-[#17161b]">
                {event.title}
              </h1>
              {(isOrganizer || event.hasPasscode) && (
                <div className="flex shrink-0 items-center gap-1.5">
                  <InkButton
                    variant="secondary"
                    size="xs"
                    onClick={onEditEvent}
                    aria-label={t('poll.editEventAria')}
                    title={t('poll.editEventAria')}
                  >
                    <SlidersHorizontal className="h-3 w-3" strokeWidth={1.75} />
                    <span>{t('common.edit')}</span>
                  </InkButton>
                  <InkButton
                    variant="secondary"
                    size="xs"
                    onClick={() => triggerOrganizerAction({ type: 'toggleClose' })}
                    title={closed ? t('poll.reopenTitle') : t('poll.closeTitle')}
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
                  </InkButton>
                </div>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#8a8d87] tabular-nums">
              {isShiftMode && (
                <>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#17161b] px-2 py-0.5 text-[10.5px] font-medium text-[#fefffd]">
                    <Briefcase className="h-2.5 w-2.5" strokeWidth={2} />
                    <span>{t('poll.shiftBadge')}</span>
                  </span>
                  {event.requiredHeadcount && (
                    <span className="rounded-full bg-[#ebedea] px-2 py-0.5 text-[10.5px] font-medium text-[#5e605c]">
                      {t('poll.shiftRequiredBadge', { count: event.requiredHeadcount })}
                    </span>
                  )}
                </>
              )}
              <span>{granularityText}</span>
              {event.scheduleKind === 'weekdays' && (
                <>
                  <span>·</span>
                  <span>{t('create.scheduleWeekdays')}</span>
                </>
              )}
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
                    {deadlineCountdown && !deadlineCountdown.expired && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10.5px] font-medium ${
                          deadlineCountdown.urgent
                            ? 'bg-[#cf3e36]/12 text-[#b8322a]'
                            : 'bg-[#ebedea] text-[#5e605c]'
                        }`}
                      >
                        {deadlineCountdown.text}
                      </span>
                    )}
                  </span>
                </>
              )}
              {event.resultsVisibility === 'anonymous' && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-[#5e605c]">
                    <Shield className="h-3 w-3" strokeWidth={1.75} />
                    <span>{t('poll.badgeAnonymous')}</span>
                  </span>
                </>
              )}
              {event.resultsVisibility === 'organizer_only' && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-[#5e605c]">
                    <EyeOff className="h-3 w-3" strokeWidth={1.75} />
                    <span>
                      {isOrganizer ? t('poll.badgeOrganizerView') : t('poll.badgePrivate')}
                    </span>
                  </span>
                </>
              )}
            </div>

            {/* Timezone switcher for timed/period/custom polls */}
            {event.granularity !== 'date' && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px]">
                <button
                  type="button"
                  onClick={() => setShowTzMenu((v) => !v)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#f4f5f2] px-2.5 py-0.5 text-[#5e605c] transition-colors hover:text-[#17161b]"
                >
                  <Globe className="h-3 w-3" strokeWidth={1.75} />
                  <span>{formatTimeZoneShort(displayTz)}</span>
                  {displayTz !== eventTz && (
                    <span className="text-[10px] opacity-70">
                      ({t('poll.tzConverted')})
                    </span>
                  )}
                </button>
                {showTzMenu && (
                  <select
                    value={displayTz}
                    onChange={(e) => {
                      setDisplayTz(e.target.value);
                      setShowTzMenu(false);
                    }}
                    aria-label={t('create.timeZoneLabel')}
                    className="rounded-lg bg-[#f4f5f2] px-2 py-0.5 text-[11.5px] text-[#17161b] focus:outline-none"
                  >
                    {tzOptions.map((tz) => (
                      <option key={tz} value={tz}>
                        {formatTimeZoneShort(tz)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {event.location && (
              <div className="mt-2.5">
                {locationIsUrl ? (
                  <a
                    href={event.location.trim()}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-[#f4f5f2] px-2.5 py-1 text-[12px] font-medium text-[#17161b] transition-colors hover:bg-[#ebedea]"
                  >
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#5e605c]" strokeWidth={1.75} />
                    <span className="truncate">{event.location.trim()}</span>
                    <ExternalLink className="h-3 w-3 shrink-0 text-[#8a8d87]" strokeWidth={1.75} />
                  </a>
                ) : (
                  <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-[#f4f5f2] px-2.5 py-1 text-[12px] font-medium text-[#5e605c]">
                    <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                    <span className="truncate">{event.location}</span>
                  </span>
                )}
              </div>
            )}

            {event.description && (
              <p className="mt-2.5 text-[13.5px] leading-relaxed text-[#5e605c]">
                {event.description}
              </p>
            )}

            {/* Decided slot banner + Decision announcement copy */}
            {event.decidedSlot && (
              <div className="mt-4 space-y-2.5 rounded-2xl bg-[#ebedea] px-3.5 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-[#5e605c]">
                      {t('poll.decidedTitle')}
                    </div>
                    <div className="text-[13.5px] font-semibold text-[#17161b] tabular-nums">
                      {formatSlotKeyJa(event, event.decidedSlot, locale, displayTz)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <InkButton
                      variant="secondary"
                      size="xs"
                      href={buildGoogleCalendarUrl(event, event.decidedSlot)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Google</span>
                    </InkButton>
                    <InkButton
                      variant="secondary"
                      size="xs"
                      href={buildOutlookCalendarUrl(event, event.decidedSlot)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{t('poll.outlookCalendar')}</span>
                    </InkButton>
                    <InkButton
                      variant="secondary"
                      size="xs"
                      onClick={() => downloadIcsFile(event, event.decidedSlot!)}
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>.ics</span>
                    </InkButton>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void copyPlainText(decisionAnnouncement, t('poll.toastCopiedAnnouncement'))
                  }
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--card-bg)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink)] transition-colors hover:opacity-85"
                >
                  <Copy className="h-3 w-3" strokeWidth={1.75} />
                  <span>{t('poll.copyAnnouncementBtn')}</span>
                </button>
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

          {/* Inline organizer passcode prompt on mobile when triggered from top hero */}
          {pendingAction && (
            <div className="px-4 pt-4 lg:hidden">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void executeOrganizerAction(pendingAction, passcodeInput);
                }}
                className="flex items-center gap-2 rounded-2xl border border-[var(--hairline-strong)] bg-[#fefffd] p-2"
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
            </div>
          )}

          <div className="studio-scroll flex-1 px-4 pt-1 pb-5 lg:min-h-0 lg:overflow-y-auto lg:px-[22px] lg:pt-0 lg:pb-5">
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

              {/* Clear indicator when editing an existing response + personal cross-device edit link */}
              {editingResponseId && (
                <div className="mb-4 space-y-2 rounded-2xl bg-[#ebedea] px-3.5 py-2.5 text-[12.5px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#17161b]">
                      {t('poll.editingBanner', {
                        name: name || t('poll.editingFallbackName'),
                      })}
                    </span>
                    {event.allowMultipleResponses && (
                      <button
                        type="button"
                        onClick={startFreshResponse}
                        className="focus-ring inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#fefffd] px-2.5 py-1 text-[11.5px] font-medium text-[#5e605c] hover:text-[#17161b]"
                      >
                        <UserPlus className="h-3 w-3" strokeWidth={1.75} />
                        <span>{t('poll.newPersonBtn')}</span>
                      </button>
                    )}
                  </div>
                  {personalEditUrl && editingResponseId === myIdentityId && (
                    <button
                      type="button"
                      onClick={() =>
                        void copyPlainText(personalEditUrl, t('poll.toastCopiedPersonalEdit'))
                      }
                      className="inline-flex cursor-pointer items-center gap-1.5 text-[11.5px] font-medium text-[#5e605c] transition-colors hover:text-[#17161b]"
                    >
                      <KeyRound className="h-3 w-3" strokeWidth={1.75} />
                      <span>{t('poll.copyPersonalEditLink')}</span>
                    </button>
                  )}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {/* 1-tap Expected Members Chips */}
                {!closed && expectedRosterStatus.items.length > 0 && (
                  <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--surface-subtle)] p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-[11.5px] font-medium text-[#5e605c]">
                        {t('poll.expectedTapHint')}
                      </span>
                      <span className="text-[11px] text-[#8a8d87] tabular-nums">
                        {expectedRosterStatus.items.length - expectedRosterStatus.pending.length}/
                        {expectedRosterStatus.items.length}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {expectedRosterStatus.items.map(({ name: memberName, response }) => {
                        const isSelected = name.trim().toLowerCase() === memberName.toLowerCase();
                        return (
                          <button
                            key={memberName}
                            type="button"
                            onClick={() => {
                              if (
                                response &&
                                (event.resultsVisibility === 'public' ||
                                  isOrganizer ||
                                  response.isMine)
                              ) {
                                startEditingResponse(response);
                              } else {
                                setEditingResponseId(null);
                                setName(memberName);
                                setDuplicateConflict(null);
                              }
                            }}
                            className={`focus-ring inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors ${
                              isSelected
                                ? 'bg-[#17161b] text-[#fefffd]'
                                : response
                                  ? 'bg-[#ebedea] text-[#5e605c] hover:text-[#17161b]'
                                  : 'bg-[#fefffd] text-[#17161b] ring-1 ring-[var(--hairline-strong)] hover:bg-[#ebedea]'
                            }`}
                          >
                            {response && <Check className="h-3 w-3 shrink-0" strokeWidth={2.2} />}
                            <span>{memberName}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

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
                    onChange={(e) => {
                      setName(e.target.value);
                      setDuplicateConflict(null);
                    }}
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

                {/* Shift Mode Staff Metadata: Role/Position Tag & Max Desired Shifts */}
                {isShiftMode && !closed && (
                  <div className="space-y-3 rounded-2xl border border-[var(--hairline)] bg-[var(--surface-subtle)] p-3.5">
                    {event.shiftRoles && event.shiftRoles.length > 0 && (
                      <div>
                        <div className="mb-1.5 text-[12px] font-medium text-[#5e605c]">
                          {t('poll.roleTagLabel')}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => setRoleTag('')}
                            className={`cursor-pointer rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                              !roleTag
                                ? 'bg-[#17161b] text-[#fefffd]'
                                : 'bg-[#fefffd] text-[#5e605c] ring-1 ring-[var(--hairline-strong)] hover:text-[#17161b]'
                            }`}
                          >
                            {t('poll.roleTagNone')}
                          </button>
                          {event.shiftRoles.map((role) => (
                            <button
                              key={role}
                              type="button"
                              onClick={() => setRoleTag(roleTag === role ? '' : role)}
                              className={`cursor-pointer rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                                roleTag === role
                                  ? 'bg-[#17161b] text-[#fefffd]'
                                  : 'bg-[#fefffd] text-[#17161b] ring-1 ring-[var(--hairline-strong)] hover:bg-[#ebedea]'
                              }`}
                            >
                              {role}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="norn-max-shifts"
                        className="mb-1.5 block text-[12px] font-medium text-[#5e605c]"
                      >
                        {t('poll.maxShiftsLabel')}
                      </label>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {['', '2', '3', '5', '10'].map((val) => (
                          <button
                            key={val || 'none'}
                            type="button"
                            onClick={() => setMaxShiftsInput(val)}
                            className={`cursor-pointer rounded-full px-2.5 py-1 text-[11.5px] font-medium tabular-nums transition-colors ${
                              maxShiftsInput === val
                                ? 'bg-[#17161b] text-[#fefffd]'
                                : 'bg-[#fefffd] text-[#5e605c] ring-1 ring-[var(--hairline-strong)] hover:text-[#17161b]'
                            }`}
                          >
                            {val ? `${val}${t('poll.maxShiftsUnit')}` : t('poll.maxShiftsUnlimited')}
                          </button>
                        ))}
                        <input
                          id="norn-max-shifts"
                          type="number"
                          min={1}
                          max={100}
                          value={maxShiftsInput}
                          onChange={(e) => setMaxShiftsInput(e.target.value)}
                          placeholder={t('poll.maxShiftsPlaceholder')}
                          className="apple-input w-[68px] px-2 py-1 text-center text-[12px] tabular-nums"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Selected summary + My Weekly Template + Tentative .ics + "None work" toggle */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[13px] text-[#5e605c] tabular-nums">
                    <span>{t('poll.selectedSummary')}</span>
                    <span>
                      {unavailableAll
                        ? t('poll.unavailableAllBadge')
                        : `${preferredCount > 0 ? `◎ ${preferredCount} · ` : ''}○ ${okCount}${unitLabel}${maybeCount > 0 ? ` · △ ${maybeCount}${unitLabel}` : ''}`}
                    </span>
                  </div>

                  {!closed && (hasSavedTemplate || totalSelected > 0) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {hasSavedTemplate && (
                        <InkButton
                          variant="secondary"
                          size="xs"
                          onClick={handleApplyMyTemplate}
                        >
                          <Bookmark className="h-3 w-3" strokeWidth={1.8} />
                          <span>{t('poll.applyTemplateBtn')}</span>
                        </InkButton>
                      )}
                      {totalSelected > 0 && !unavailableAll && (
                        <InkButton
                          variant="secondary"
                          size="xs"
                          onClick={handleSaveMyTemplate}
                        >
                          <Bookmark className="h-3 w-3" strokeWidth={1.8} />
                          <span>{t('poll.saveTemplateBtn')}</span>
                        </InkButton>
                      )}
                      {okCount > 0 && !unavailableAll && (
                        <InkButton
                          variant="secondary"
                          size="xs"
                          onClick={() => handleDownloadTentativeIcs(draftMarks)}
                        >
                          <CalendarPlus className="h-3 w-3" strokeWidth={1.8} />
                          <span>{t('poll.tentativeHoldBtn')}</span>
                        </InkButton>
                      )}
                    </div>
                  )}

                  {!closed && (
                    <button
                      type="button"
                      onClick={handleToggleUnavailableAll}
                      aria-pressed={unavailableAll}
                      className={`focus-ring flex w-full cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-[12px] font-medium transition-colors ${
                        unavailableAll
                          ? 'border-[#17161b] bg-[#17161b] text-[#fefffd]'
                          : 'border-[var(--hairline)] bg-[#f4f5f2] text-[#5e605c] hover:text-[#17161b]'
                      }`}
                    >
                      <span>{t('poll.unavailableAllBtn')}</span>
                      {unavailableAll && <Check className="h-3.5 w-3.5" strokeWidth={2.2} />}
                    </button>
                  )}
                </div>

                {/* Optional response passcode for cross-device protection / unlocking */}
                {!closed && (needRespPasscodePrompt ? (
                  <div className="rounded-xl border border-[var(--hairline-strong)] bg-[#f4f5f2] p-3">
                    <label htmlFor="resp-unlock-pass" className="block text-[12px] font-medium text-[#17161b]">
                      {t('poll.respPassPromptLabel')}
                    </label>
                    <input
                      id="resp-unlock-pass"
                      type="password"
                      value={responsePasscodeInput}
                      onChange={(e) => setResponsePasscodeInput(e.target.value)}
                      placeholder={t('poll.respPassPlaceholder')}
                      className="apple-input mt-1.5 w-full px-3 py-1.5 text-[13px]"
                    />
                  </div>
                ) : (
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowRespPassField((v) => !v)}
                      className="inline-flex cursor-pointer items-center gap-1.5 text-[11.5px] text-[#8a8d87] transition-colors hover:text-[#17161b]"
                    >
                      <Lock className="h-3 w-3" strokeWidth={1.75} />
                      <span>{t('poll.respPassToggle')}</span>
                    </button>
                    {showRespPassField && (
                      <div className="mt-2 rounded-xl bg-[#f4f5f2] p-2.5">
                        <input
                          type="password"
                          maxLength={24}
                          value={newResponsePasscode}
                          onChange={(e) => setNewResponsePasscode(e.target.value)}
                          placeholder={t('poll.respPassSetPlaceholder')}
                          className="apple-input w-full px-3 py-1.5 text-[12.5px]"
                        />
                        <p className="mt-1 text-[11px] text-[#8a8d87]">
                          {t('poll.respPassHint')}
                        </p>
                      </div>
                    )}
                  </div>
                ))}

                {/* Duplicate Name Conflict Resolution Card (prevents silent overwrite) */}
                {duplicateConflict && (
                  <div className="rounded-2xl border border-[#cf3e36]/30 bg-[#cf3e36]/8 p-3 text-[12px]">
                    <div className="font-semibold text-[#17161b]">
                      {t('poll.dupNameTitle', { name })}
                    </div>
                    <p className="mt-1 text-[#5e605c]">{t('poll.dupNameDesc')}</p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <InkButton
                        variant="primary"
                        size="xs"
                        onClick={() => void performSubmit(true)}
                      >
                        {t('poll.dupCreateNew')}
                      </InkButton>
                      {duplicateConflict.existingResponseId && (
                        <InkButton
                          variant="secondary"
                          size="xs"
                          onClick={() => {
                            const existing = event.responses.find(
                              (r) => r.id === duplicateConflict.existingResponseId,
                            );
                            if (existing) startEditingResponse(existing);
                          }}
                        >
                          {t('poll.dupEditExisting')}
                        </InkButton>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <InkButton
                    type="submit"
                    variant="primary"
                    size="lg"
                    disabled={
                      saving ||
                      closed ||
                      !name.trim() ||
                      (totalSelected === 0 && !unavailableAll)
                    }
                    className="flex-1"
                  >
                    {saving
                      ? t('poll.saveSaving')
                      : editingResponseId
                        ? t('poll.saveUpdate')
                        : t('poll.saveNew')}
                  </InkButton>

                  {editingResponseId && !closed && (
                    <InkButton
                      variant="secondary"
                      size="lg"
                      round
                      disabled={saving}
                      onClick={() => void handleDeleteResponse(editingResponseId)}
                      aria-label={t('poll.deleteResponseAria')}
                      title={t('poll.deleteResponseTitle')}
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                    </InkButton>
                  )}
                </div>
              </form>

              {/* Edit existing responses from any device (public / organizer view only) */}
              {!event.resultsRestricted &&
                event.resultsVisibility === 'public' &&
                event.responses.length > 0 && (
                  <div className="mt-7 border-t border-[var(--hairline)] pt-5">
                    <div className="mb-2.5 flex items-center justify-between">
                      <span className="text-[12px] font-medium text-[#5e605c]">
                        {t('poll.existingHeading')}
                      </span>
                      <span className="text-[12px] text-[#8a8d87] tabular-nums">
                        {t('common.personCount', { count: event.responseCount })}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {event.responses.map((resp) => {
                        const active = editingResponseId === resp.id;
                        const isMine = myIdentityId === resp.id || resp.isMine;
                        return (
                          <button
                            key={resp.id}
                            type="button"
                            onClick={() =>
                              active ? startFreshResponse() : startEditingResponse(resp)
                            }
                            className={`focus-ring inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[13px] font-medium transition-colors ${
                              active
                                ? 'bg-[#17161b] text-[#fefffd]'
                                : 'bg-[#ebedea] text-[#17161b] hover:bg-[#e1e4df]'
                            }`}
                          >
                            {resp.hasPasscode && (
                              <Lock className="h-2.5 w-2.5 opacity-60" strokeWidth={2} />
                            )}
                            <span>{resp.name}</span>
                            {isMine && (
                              <span
                                className={`text-[10px] ${
                                  active ? 'text-[var(--ink-inverse)] opacity-70' : 'text-[var(--ink-muted)]'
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
          ) : event.resultsRestricted ? (
            <div className="space-y-4 pt-5">
              {isShiftMode && mySavedResponse && myAssignedSlotKeys.length > 0 && (
                <div className="rounded-2xl border border-[var(--hairline)] bg-[#ebedea] p-3.5">
                  <div className="text-[12.5px] font-semibold text-[#17161b]">
                    {t('shift.myAssignedTitle', { count: myAssignedSlotKeys.length })}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {myAssignedSlotKeys.slice(0, 6).map((k) => (
                      <span
                        key={k}
                        className="rounded-full bg-[#fefffd] px-2.5 py-0.5 text-[11px] font-medium text-[#17161b] tabular-nums"
                      >
                        {formatSlotKeyJa(event, k, locale, displayTz)}
                      </span>
                    ))}
                  </div>
                  <div className="mt-3">
                    <InkButton
                      variant="primary"
                      size="sm"
                      onClick={() =>
                        handleDownloadPersonalShifts(mySavedResponse, myAssignedSlotKeys)
                      }
                      className="w-full"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" strokeWidth={1.8} />
                      <span>{t('shift.downloadPersonalIcs')}</span>
                    </InkButton>
                  </div>
                </div>
              )}
              {!closed && (
                <InkButton
                  variant="primary"
                  size="md"
                  onClick={() => onViewModeChange('answer')}
                  className="w-full"
                >
                  <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>
                    {mySavedResponse ? t('poll.tabEditAnswer') : t('poll.answerNowBtn')}
                  </span>
                </InkButton>
              )}
              {personalEditUrl && (
                <InkButton
                  variant="secondary"
                  size="md"
                  onClick={() =>
                    void copyPlainText(personalEditUrl, t('poll.toastCopiedPersonalEdit'))
                  }
                  className="w-full"
                >
                  <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{t('poll.copyPersonalEditLink')}</span>
                </InkButton>
              )}
            </div>
          ) : (
            /* Results-Only View Panel */
            <div className="space-y-6 pt-5">
              {/* Quick self-edit / participate + personal edit link */}
              {!closed && (
                <div className="space-y-2 rounded-2xl border border-[var(--hairline)] bg-[var(--surface-subtle)] px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    {mySavedResponse ? (
                      <>
                        <span className="truncate text-[13px] text-[#5e605c]">
                          <strong className="font-medium text-[#17161b]">
                            {mySavedResponse.name}
                          </strong>{' '}
                          {t('poll.answeredAs')}
                        </span>
                        <InkButton
                          variant="primary"
                          size="xs"
                          onClick={() => startEditingResponse(mySavedResponse)}
                        >
                          <Pencil className="h-3 w-3" strokeWidth={1.75} />
                          <span>{t('poll.tabEditAnswer')}</span>
                        </InkButton>
                      </>
                    ) : (
                      <>
                        <span className="text-[13px] text-[#5e605c]">
                          {t('poll.notAnsweredYet')}
                        </span>
                        <InkButton
                          variant="primary"
                          size="xs"
                          onClick={() => onViewModeChange('answer')}
                        >
                          <Pencil className="h-3 w-3" strokeWidth={1.75} />
                          <span>{t('poll.answerNowBtn')}</span>
                        </InkButton>
                      </>
                    )}
                  </div>
                  {personalEditUrl && (
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          void copyPlainText(personalEditUrl, t('poll.toastCopiedPersonalEdit'))
                        }
                        className="inline-flex cursor-pointer items-center gap-1.5 text-[11.5px] font-medium text-[#8a8d87] transition-colors hover:text-[#17161b]"
                      >
                        <KeyRound className="h-3 w-3" strokeWidth={1.75} />
                        <span>{t('poll.copyPersonalEditLink')}</span>
                      </button>
                      {mySavedResponse && Object.keys(mySavedResponse.marks).length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleDownloadTentativeIcs(mySavedResponse.marks)}
                          className="inline-flex cursor-pointer items-center gap-1 text-[11.5px] font-medium text-[#8a8d87] transition-colors hover:text-[#17161b]"
                        >
                          <CalendarPlus className="h-3 w-3" strokeWidth={1.75} />
                          <span>{t('poll.tentativeHoldBtn')}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Personal Confirmed Shifts Card (1-tap personal .ics export for my own assigned shifts) */}
              {isShiftMode && mySavedResponse && myAssignedSlotKeys.length > 0 && (
                <div className="rounded-2xl border border-[var(--hairline)] bg-[#ebedea] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-semibold text-[#17161b] tabular-nums">
                      {t('shift.myAssignedTitle', { count: myAssignedSlotKeys.length })}
                    </span>
                    <InkButton
                      variant="primary"
                      size="xs"
                      onClick={() =>
                        handleDownloadPersonalShifts(mySavedResponse, myAssignedSlotKeys)
                      }
                    >
                      <CalendarPlus className="h-3 w-3" strokeWidth={1.85} />
                      <span>{t('shift.downloadPersonalIcs')}</span>
                    </InkButton>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {myAssignedSlotKeys.slice(0, 8).map((k) => (
                      <span
                        key={k}
                        className="rounded-full bg-[#fefffd] px-2.5 py-0.5 text-[11px] font-medium text-[#17161b] tabular-nums"
                      >
                        {formatSlotKeyJa(event, k, locale, displayTz)}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Staff Workload & Per-Staff Personal .ics Summary (Shift Mode) */}
              {isShiftMode && shiftStats && shiftStats.workloads.length > 0 && (
                <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--surface-subtle)] p-3.5">
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#17161b]">
                      <Briefcase className="h-3.5 w-3.5 text-[#5e605c]" strokeWidth={1.8} />
                      <span>{t('shift.staffSummaryTitle')}</span>
                    </h3>
                    <span className="text-[11px] text-[#8a8d87] tabular-nums">
                      {shiftStats.totalAssignedSeats}
                      {t('common.unit.slot')}
                    </span>
                  </div>
                  <div className="divide-y divide-[var(--hairline)]">
                    {shiftStats.workloads.map((w) => (
                      <div
                        key={w.response.id}
                        className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-[13px] font-medium text-[#17161b]">
                              {w.response.name}
                            </span>
                            {w.response.roleTag && (
                              <span className="rounded-full bg-[#ebedea] px-2 py-0.5 text-[10px] font-medium text-[#5e605c]">
                                {w.response.roleTag}
                              </span>
                            )}
                            {w.overLimit && w.maxShifts && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--danger-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--danger-ink)]">
                                <AlertTriangle className="h-2.5 w-2.5" strokeWidth={2.2} />
                                <span>{t('shift.staffOverLimit', { max: w.maxShifts })}</span>
                              </span>
                            )}
                            {!w.overLimit && w.maxShifts && (
                              <span className="text-[10.5px] text-[#8a8d87] tabular-nums">
                                {t('shift.staffLimitTag', { max: w.maxShifts })}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span className="text-[12px] font-semibold text-[#17161b] tabular-nums">
                            {w.assignedCount}
                            {t('common.unit.slot')}
                            {w.totalHours !== null && w.assignedCount > 0 && (
                              <span className="ml-1 font-normal text-[#5e605c]">
                                ({w.totalHours}h)
                              </span>
                            )}
                          </span>
                          {w.assignedCount > 0 && (
                            <InkButton
                              variant="secondary"
                              size="xs"
                              round
                              title={t('shift.downloadPersonalIcs')}
                              aria-label={`${w.response.name} ${t('shift.downloadPersonalIcs')}`}
                              onClick={() =>
                                handleDownloadPersonalShifts(w.response, w.assignedSlotKeys)
                              }
                            >
                              <Download className="h-3 w-3" strokeWidth={1.85} />
                            </InkButton>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Non-Responders Tracking Card (when expectedMembers roster is set) */}
              {expectedRosterStatus.pending.length > 0 && (
                <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--surface-subtle)] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-semibold text-[#17161b] tabular-nums">
                      {t('poll.nonRespondersTitle', {
                        count: expectedRosterStatus.pending.length,
                      })}
                    </span>
                    <InkButton
                      variant="secondary"
                      size="xs"
                      onClick={() =>
                        void copyPlainText(reminderMessage, t('poll.toastCopiedReminder'))
                      }
                    >
                      <Copy className="h-3 w-3" strokeWidth={1.75} />
                      <span>{t('poll.copyReminderBtn')}</span>
                    </InkButton>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {expectedRosterStatus.pending.map((member) => (
                      <span
                        key={member}
                        className="rounded-full bg-[#ebedea] px-2.5 py-0.5 text-[11.5px] font-medium text-[#5e605c]"
                      >
                        {member}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Active Required Member Filter pill bar */}
              {requiredMemberIds.size > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#ebedea] px-3 py-2 text-[12px]">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#17161b]">
                    <Star className="h-3.5 w-3.5 fill-current" strokeWidth={2} />
                    <span>
                      {t('poll.requiredActive', { count: requiredMemberIds.size })}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setRequiredMemberIds(new Set())}
                    className="cursor-pointer text-[11.5px] text-[#5e605c] hover:text-[#17161b]"
                  >
                    {t('common.clear')}
                  </button>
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
                    {t('poll.ofTotal', { count: event.responseCount })}
                  </span>
                </div>

                {topBlocks.length === 0 ? (
                  <p className="text-[13px] text-[#8a8d87]">
                    {requiredMemberIds.size > 0
                      ? t('poll.noRequiredMatches')
                      : t('poll.noResponses')}
                  </p>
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
                            if (event.granularity === 'date' && !isWeekdayKey(block.date)) {
                              const ym = block.date.slice(0, 7);
                              if (ym !== month) setMonth(ym);
                            }
                          }}
                          className={`focus-ring flex w-full cursor-pointer flex-col gap-1.5 rounded-2xl px-3.5 py-2.5 text-left transition-colors ${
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
                              {(block.preferredCount ?? 0) > 0 && (
                                <span className="mr-1.5 text-[12px]">
                                  ◎ {block.preferredCount}
                                </span>
                              )}
                              ○ {block.okCount}
                              {block.maybeCount > 0 && (
                                <span className="ml-1.5 font-normal text-[#5e605c]">
                                  △ {block.maybeCount}
                                </span>
                              )}
                            </span>
                          </div>
                          <div className="flex h-1 w-full overflow-hidden rounded-full bg-[var(--hairline-strong)]">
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
                      {(isOrganizer || event.hasPasscode) && (
                        <InkButton
                          variant={
                            event.decidedSlot === activeDetail.slotKey
                              ? 'primary'
                              : 'secondary'
                          }
                          size="xs"
                          onClick={() =>
                            triggerOrganizerAction({
                              type: 'decide',
                              slotKey: activeDetail.slotKey,
                            })
                          }
                        >
                          <Check className="h-3 w-3" strokeWidth={2} />
                          <span>
                            {event.decidedSlot === activeDetail.slotKey
                              ? t('poll.decidedBtnActive')
                              : t('poll.decideBtn')}
                          </span>
                        </InkButton>
                      )}
                      <InkButton
                        variant="secondary"
                        size="xs"
                        round
                        title={t('poll.icsDownloadTitle')}
                        aria-label={t('poll.icsDownloadAria')}
                        onClick={() => downloadIcsFile(event, activeDetail.slotKey)}
                      >
                        <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </InkButton>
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
                              {activeDetail.preferredIds.has(r.id) ? `◎ ${r.name}` : r.name}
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

              {/* Respondents list with hover-to-morph, required-member star, and edit */}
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
                      const isMine = myIdentityId === resp.id || resp.isMine;
                      const isRequired = requiredMemberIds.has(resp.id);
                      const respPref = Object.values(resp.marks).filter(
                        (m) => m === 'preferred',
                      ).length;
                      const respOk = Object.values(resp.marks).filter(
                        (m) => m === 'ok' || m === 'preferred',
                      ).length;
                      const respMaybe = Object.values(resp.marks).filter(
                        (m) => m === 'maybe',
                      ).length;
                      const canEditThis =
                        !closed &&
                        (isMine || isOrganizer || event.resultsVisibility === 'public');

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
                              <button
                                type="button"
                                title={t('matrix.toggleRequiredTitle', { name: resp.name })}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleRequiredMember(resp.id);
                                }}
                                className={`flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors ${
                                  isRequired
                                    ? 'text-[#17161b]'
                                    : 'text-[#8a8d87]/50 hover:text-[#17161b]'
                                }`}
                              >
                                <Star
                                  className={`h-3 w-3 ${isRequired ? 'fill-current' : ''}`}
                                  strokeWidth={2}
                                />
                              </button>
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
                                {respOk === 0 && respMaybe === 0
                                  ? t('poll.unavailableShort')
                                  : `${respPref > 0 ? `◎ ${respPref} · ` : ''}○ ${respOk}${respMaybe > 0 ? ` · △ ${respMaybe}` : ''}`}
                              </span>
                              {canEditThis && (
                                <button
                                  type="button"
                                  title={t('poll.editMemberTitle', { name: resp.name })}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    startEditingResponse(resp);
                                  }}
                                  className="focus-ring cursor-pointer rounded-full bg-[#fefffd] px-2 py-0.5 text-[11px] font-medium text-[#5e605c] ring-1 ring-[var(--hairline)] transition-colors hover:text-[#17161b]"
                                >
                                  {t('common.edit')}
                                </button>
                              )}
                            </div>
                          </div>
                          {resp.comment && (
                            <p className="mt-0.5 pl-6 text-[12px] leading-snug text-[#8a8d87]">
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

          {/* Event-level Discussion Thread */}
          {!event.resultsRestricted && (
            <div className="mt-7 border-t border-[var(--hairline)] pt-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-[13px] font-medium text-[#5e605c]">
                  <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{t('poll.discussionTitle')}</span>
                </h3>
                {(event.comments?.length ?? 0) > 0 && (
                  <span className="text-[11.5px] text-[#8a8d87] tabular-nums">
                    {event.comments?.length}
                  </span>
                )}
              </div>

              {(event.comments?.length ?? 0) === 0 ? (
                <p className="mb-3 text-[12px] leading-relaxed text-[#8a8d87]">
                  {t('poll.discussionEmpty')}
                </p>
              ) : (
                <div className="mb-3 space-y-2">
                  {event.comments?.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-2xl bg-[var(--surface-subtle)] px-3 py-2.5 text-[12.5px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate font-semibold text-[#17161b]">
                            {c.author}
                          </span>
                          {c.isOrganizer && (
                            <span className="rounded-full bg-[#17161b] px-1.5 py-0.5 text-[9.5px] font-medium text-[#fefffd]">
                              幹事
                            </span>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="text-[10.5px] text-[#8a8d87] tabular-nums">
                            {new Date(c.createdAt).toLocaleTimeString(
                              locale === 'ja' ? 'ja-JP' : 'en-US',
                              { hour: '2-digit', minute: '2-digit' },
                            )}
                          </span>
                          {isOrganizer && (
                            <button
                              type="button"
                              aria-label={t('common.delete')}
                              onClick={() => void handleDeleteComment(c.id)}
                              className="cursor-pointer text-[#8a8d87] hover:text-[#cf3e36]"
                            >
                              <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap break-words leading-relaxed text-[#5e605c]">
                        {c.body}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handlePostComment} className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    maxLength={32}
                    value={commentAuthor || name}
                    onChange={(e) => setCommentAuthor(e.target.value)}
                    placeholder={t('poll.discussionAuthorPlaceholder')}
                    className="apple-input w-[112px] shrink-0 px-2.5 py-1.5 text-[12px] text-[#17161b] placeholder:text-[#8a8d87]"
                  />
                  <input
                    type="text"
                    maxLength={400}
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    placeholder={t('poll.discussionPlaceholder')}
                    className="apple-input min-w-0 flex-1 px-2.5 py-1.5 text-[12px] text-[#17161b] placeholder:text-[#8a8d87]"
                  />
                  <InkButton
                    type="submit"
                    variant="primary"
                    size="xs"
                    disabled={postingComment || !commentBody.trim()}
                    aria-label={t('poll.discussionSend')}
                  >
                    <Send className="h-3 w-3" strokeWidth={1.85} />
                  </InkButton>
                </div>
              </form>
            </div>
          )}
          </div>
        </aside>
      </div>

      {/* QR Code & Share Dialog */}
      <QrShareDialog
        open={qrOpen}
        title={event.title}
        answerUrl={answerUrl}
        resultsUrl={resultsUrl}
        manageUrl={manageUrl}
        inviteMessage={inviteMessage}
        onClose={onCloseQr}
        onToast={onToast}
      />
    </main>
  );
}

import {
  Bell,
  Calendar as CalendarIcon,
  ChevronDown,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Lock,
  MapPin,
  Minus,
  Plus,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createEventApi, updateEventApi } from '../lib/api';
import {
  buildBusyMap,
  computeAutoFillFreeMarks,
  formatExternalEventTime,
} from '../lib/calendarSync';
import {
  buildTimeRows,
  COMMON_TIMEZONES,
  formatDateShortJa,
  formatDeadlineJa,
  formatDeadlineShortJa,
  formatTimeZoneShort,
  getBrowserTimeZone,
  getMonthDates,
  getMonthWeekends,
  isWeekdayKey,
  minutesToHHMM,
  parseIsoDate,
  toIsoDate,
} from '../lib/dates';
import { getDefaultPeriods, getPhotoPeriods, useI18n } from '../lib/i18n';
import type { ExternalCalendarEvent } from '../lib/icsParser';
import { parseTextToCustomSlots } from '../lib/textSlotParser';
import type {
  Availability,
  CoverCredit,
  CustomSlotOption,
  PeriodOption,
  PollEvent,
  PollKind,
  ResultsVisibility,
  ScheduleGranularity,
  ScheduleKind,
  TimeConfig,
} from '../types';
import { CalendarImportPanel } from './CalendarImportPanel';
import { CoverPicker } from './CoverPicker';
import { CustomSlotsGrid } from './CustomSlotsGrid';
import { GlassTimePicker } from './GlassTimePicker';
import {
  GooeyMorphCard,
  GooeySwitch,
  GooeyTabItem,
  GooeyTabs,
  InkButton,
  type GooeyMorphItem,
} from './gooey';
import { LiquidCalendar } from './LiquidCalendar';
import { LiquidTimeGrid } from './LiquidTimeGrid';
import { WeekdayPollGrid } from './WeekdayPollGrid';

export type CreatePresetId =
  | 'schedule'
  | 'shift-shop'
  | 'shift-event'
  | 'shift-weekly'
  | 'booking';

interface CreateEventViewProps {
  headerSlot?: React.ReactNode;
  editingEvent?: PollEvent | null;
  creatorToken?: string;
  initialTemplate?: PollEvent | null;
  initialPreset?: CreatePresetId | null;
  onClearTemplate?: () => void;
  onCoverPreviewChange?: (cover: string | null, credit?: CoverCredit | null) => void;
  onCreated?: (event: PollEvent, creatorToken: string) => void;
  onUpdated?: (event: PollEvent) => void;
  onCancelEdit?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onToast: (message: string) => void;
}

const SHOP_SHIFT_PERIODS_JA: PeriodOption[] = [
  { id: 'early', label: '早番', start: '09:00', end: '13:00' },
  { id: 'mid', label: '中番', start: '13:00', end: '17:00' },
  { id: 'late', label: '遅番', start: '17:00', end: '21:00' },
];
const SHOP_SHIFT_PERIODS_EN: PeriodOption[] = [
  { id: 'early', label: 'Morning', start: '09:00', end: '13:00' },
  { id: 'mid', label: 'Mid', start: '13:00', end: '17:00' },
  { id: 'late', label: 'Late', start: '17:00', end: '21:00' },
];
const EVENT_SHIFT_PERIODS_JA: PeriodOption[] = [
  { id: 'prep', label: '準備', start: '08:00', end: '11:00' },
  { id: 'live', label: '本番', start: '11:00', end: '17:00' },
  { id: 'close', label: '撤収', start: '17:00', end: '20:00' },
];
const EVENT_SHIFT_PERIODS_EN: PeriodOption[] = [
  { id: 'prep', label: 'Setup', start: '08:00', end: '11:00' },
  { id: 'live', label: 'Live', start: '11:00', end: '17:00' },
  { id: 'close', label: 'Close', start: '17:00', end: '20:00' },
];
const WEEKLY_SHIFT_PERIODS_JA: PeriodOption[] = [
  { id: 'early', label: '早番', start: '09:00', end: '15:00' },
  { id: 'late', label: '遅番', start: '15:00', end: '21:00' },
];
const WEEKLY_SHIFT_PERIODS_EN: PeriodOption[] = [
  { id: 'early', label: 'Day', start: '09:00', end: '15:00' },
  { id: 'late', label: 'Evening', start: '15:00', end: '21:00' },
];

function getNextMonthIso(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function parseShiftRolesText(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\n,、]+/)) {
    const clean = part.trim().slice(0, 24);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 12) break;
  }
  return out;
}

const HOUR_STRINGS = Array.from({ length: 25 }, (_, i) => minutesToHHMM(i * 60));
const HALF_HOUR_STRINGS = Array.from({ length: 49 }, (_, i) => minutesToHHMM(i * 30));
const DEADLINE_TIME_STRINGS = [...HALF_HOUR_STRINGS.slice(0, 48), '23:59'];

function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function getCurrentMonthIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function marksFromDates(dates: string[]): Record<string, Availability> {
  const m: Record<string, Availability> = {};
  for (const d of dates) m[d] = 'ok';
  return m;
}

function addDaysFromToday(days: number): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  return toIsoDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

function shiftIsoDate(iso: string, days: number): string {
  const { year, month, day } = parseIsoDate(iso);
  const d = new Date(year, month - 1, day + days);
  return toIsoDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

function splitDeadline(raw: string | null | undefined): { date: string; time: string } {
  if (!raw) return { date: '', time: '23:59' };
  const date = raw.slice(0, 10);
  const time = raw.length >= 16 && raw[10] === 'T' ? raw.slice(11, 16) : '23:59';
  return { date, time };
}

function makeCustomSlotId(): string {
  return `c-${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 5)}`;
}

function parseExpectedMembersText(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\n,、]+/)) {
    const clean = part.trim().slice(0, 32);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 40) break;
  }
  return out;
}

export function CreateEventView({
  headerSlot,
  editingEvent = null,
  creatorToken,
  initialTemplate = null,
  initialPreset = null,
  onClearTemplate,
  onCoverPreviewChange,
  onCreated,
  onUpdated,
  onCancelEdit,
  onDirtyChange,
  onToast,
}: CreateEventViewProps) {
  const { locale, t } = useI18n();
  const isJa = locale === 'ja';
  const isEditMode = Boolean(editingEvent);
  const seed = editingEvent ?? initialTemplate;
  const initialDeadline = splitDeadline(editingEvent?.deadline);
  const granularityLocked = Boolean(editingEvent && editingEvent.responseCount > 0);

  const presetDefaults = useMemo(() => {
    if (seed || !initialPreset || initialPreset === 'schedule') return null;
    if (initialPreset === 'shift-shop') {
      return {
        pollKind: 'shift' as PollKind,
        granularity: 'period' as ScheduleGranularity,
        scheduleKind: 'dates' as ScheduleKind,
        periods: (isJa ? SHOP_SHIFT_PERIODS_JA : SHOP_SHIFT_PERIODS_EN).map((p) => ({ ...p })),
        requiredHeadcount: 2,
        shiftRoles: isJa ? ['ホール', 'キッチン'] : ['Front', 'Kitchen'],
        allowPreferred: true,
        allowMaybe: true,
        singleChoice: false,
        maxVotesPerSlot: null as number | null,
        stepMinutes: 60 as 15 | 30 | 60 | 120,
        candidateDates: [] as string[],
      };
    }
    if (initialPreset === 'shift-event') {
      return {
        pollKind: 'shift' as PollKind,
        granularity: 'period' as ScheduleGranularity,
        scheduleKind: 'dates' as ScheduleKind,
        periods: (isJa ? EVENT_SHIFT_PERIODS_JA : EVENT_SHIFT_PERIODS_EN).map((p) => ({ ...p })),
        requiredHeadcount: 3,
        shiftRoles: isJa ? ['受付', '誘導', '撮影'] : ['Desk', 'Guide', 'Photo'],
        allowPreferred: true,
        allowMaybe: true,
        singleChoice: false,
        maxVotesPerSlot: null as number | null,
        stepMinutes: 60 as 15 | 30 | 60 | 120,
        candidateDates: [] as string[],
      };
    }
    if (initialPreset === 'shift-weekly') {
      return {
        pollKind: 'shift' as PollKind,
        granularity: 'period' as ScheduleGranularity,
        scheduleKind: 'weekdays' as ScheduleKind,
        periods: (isJa ? WEEKLY_SHIFT_PERIODS_JA : WEEKLY_SHIFT_PERIODS_EN).map((p) => ({ ...p })),
        requiredHeadcount: 2,
        shiftRoles: [] as string[],
        allowPreferred: true,
        allowMaybe: true,
        singleChoice: false,
        maxVotesPerSlot: null as number | null,
        stepMinutes: 60 as 15 | 30 | 60 | 120,
        candidateDates: ['dow:1', 'dow:2', 'dow:3', 'dow:4', 'dow:5', 'dow:6', 'dow:7'],
      };
    }
    // booking (1-on-1 / duty slot)
    return {
      pollKind: 'schedule' as PollKind,
      granularity: 'time' as ScheduleGranularity,
      scheduleKind: 'dates' as ScheduleKind,
      periods: getDefaultPeriods(locale),
      requiredHeadcount: 2,
      shiftRoles: [] as string[],
      allowPreferred: false,
      allowMaybe: false,
      singleChoice: true,
      maxVotesPerSlot: 1 as number | null,
      stepMinutes: 30 as 15 | 30 | 60 | 120,
      candidateDates: [] as string[],
    };
  }, [seed, initialPreset, isJa, locale]);

  const [initialSeedTitle, setInitialSeedTitle] = useState(() =>
    editingEvent
      ? editingEvent.title
      : initialTemplate
        ? `${initialTemplate.title}${t('create.copySuffix')}`
        : '',
  );
  const [initialSeedPeriods, setInitialSeedPeriods] = useState<PeriodOption[]>(() =>
    seed?.timeConfig.periods.length
      ? seed.timeConfig.periods.map((p) => ({ ...p }))
      : presetDefaults
        ? presetDefaults.periods.map((p) => ({ ...p }))
        : getDefaultPeriods(locale),
  );
  const [initialSeedCustomSlots, setInitialSeedCustomSlots] = useState<CustomSlotOption[]>(
    () => (seed?.timeConfig.customSlots ?? []).map((s) => ({ ...s })),
  );

  const [month, setMonth] = useState<string>(
    () => seed?.defaultMonth ?? getCurrentMonthIso(),
  );
  const [title, setTitle] = useState(() => initialSeedTitle);
  const [description, setDescription] = useState(() => seed?.description ?? '');
  const [pollKind, setPollKind] = useState<PollKind>(
    () => seed?.pollKind ?? presetDefaults?.pollKind ?? 'schedule',
  );
  const [requiredHeadcount, setRequiredHeadcount] = useState<number>(
    () => seed?.requiredHeadcount ?? presetDefaults?.requiredHeadcount ?? 2,
  );
  const [shiftRolesText, setShiftRolesText] = useState<string>(() =>
    (seed?.shiftRoles ?? presetDefaults?.shiftRoles ?? []).join(', '),
  );
  const [granularity, setGranularity] = useState<ScheduleGranularity>(
    () => seed?.granularity ?? presetDefaults?.granularity ?? 'date',
  );
  const [scheduleKind, setScheduleKind] = useState<ScheduleKind>(
    () => seed?.scheduleKind ?? presetDefaults?.scheduleKind ?? 'dates',
  );
  const [candidateMarks, setCandidateMarks] = useState<Record<string, Availability>>(() =>
    seed
      ? marksFromDates(seed.candidateDates)
      : presetDefaults?.candidateDates.length
        ? marksFromDates(presetDefaults.candidateDates)
        : {},
  );
  const [customSlots, setCustomSlots] = useState<CustomSlotOption[]>(() =>
    initialSeedCustomSlots.map((s) => ({ ...s })),
  );
  const [defaultCustomStart, setDefaultCustomStart] = useState('19:00');
  const [defaultCustomEnd, setDefaultCustomEnd] = useState('21:00');
  const [bulkTextOpen, setBulkTextOpen] = useState(false);
  const [bulkTextInput, setBulkTextInput] = useState('');

  // Preview tab when time/period/custom granularity is selected
  const [leftTab, setLeftTab] = useState<'dates' | 'preview'>('dates');
  const [previewMarks, setPreviewMarks] = useState<Record<string, Availability>>({});

  // Time configuration
  const [startMinute, setStartMinute] = useState<number>(
    () => seed?.timeConfig.startMinute ?? 10 * 60,
  );
  const [endMinute, setEndMinute] = useState<number>(
    () => seed?.timeConfig.endMinute ?? 21 * 60,
  );
  const [stepMinutes, setStepMinutes] = useState<15 | 30 | 60 | 120>(
    () => seed?.timeConfig.stepMinutes ?? presetDefaults?.stepMinutes ?? 60,
  );
  const [periods, setPeriods] = useState<PeriodOption[]>(() =>
    initialSeedPeriods.map((p) => ({ ...p })),
  );
  const [timeZone, setTimeZone] = useState<string>(
    () => seed?.timeZone || getBrowserTimeZone(),
  );

  // Background cover image & optional stock photo attribution
  const [coverImage, setCoverImage] = useState<string | null>(
    () => seed?.coverImage ?? null,
  );
  const [coverCredit, setCoverCredit] = useState<CoverCredit | null>(
    () => seed?.coverCredit ?? null,
  );

  // Privacy & Response options (linked: turning off showResults automatically hides anonymize)
  const [showResultsToParticipants, setShowResultsToParticipants] = useState<boolean>(
    () => (seed?.resultsVisibility ?? 'public') !== 'organizer_only',
  );
  const [anonymizeResponses, setAnonymizeResponses] = useState<boolean>(
    () => seed?.resultsVisibility === 'anonymous',
  );
  const [allowMultipleResponses, setAllowMultipleResponses] = useState<boolean>(
    () => seed?.allowMultipleResponses ?? true,
  );

  // Organizer calendar overlay while picking candidate dates
  const [importedEvents, setImportedEvents] = useState<ExternalCalendarEvent[]>([]);
  const [importedSource, setImportedSource] = useState<string | null>(null);
  const [bufferMinutes, setBufferMinutes] = useState<number>(0);
  const [treatAllDayAsBusy, setTreatAllDayAsBusy] = useState<boolean>(true);
  const [hoveredBusyKey, setHoveredBusyKey] = useState<string | null>(null);

  // Advanced options
  const calendarSectionRef = useRef<HTMLElement | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(() =>
    Boolean(
      editingEvent?.deadline ||
        editingEvent?.coverImage ||
        editingEvent?.location ||
        editingEvent?.expectedMembers?.length ||
        editingEvent?.allowPreferred ||
        editingEvent?.singleChoice ||
        editingEvent?.maxVotesPerSlot ||
        editingEvent?.hasWebhook ||
        (editingEvent?.resultsVisibility && editingEvent.resultsVisibility !== 'public'),
    ),
  );
  const [advancedSettledOpen, setAdvancedSettledOpen] = useState(() => advancedOpen);
  const [allowMaybe, setAllowMaybe] = useState(
    () => seed?.allowMaybe ?? presetDefaults?.allowMaybe ?? true,
  );
  const [allowPreferred, setAllowPreferred] = useState(
    () => Boolean(seed?.allowPreferred ?? presetDefaults?.allowPreferred),
  );
  const [location, setLocation] = useState(() => seed?.location ?? '');
  const [expectedMembersText, setExpectedMembersText] = useState(() =>
    (seed?.expectedMembers ?? []).join('\n'),
  );
  const [singleChoice, setSingleChoice] = useState(
    () => Boolean(seed?.singleChoice ?? presetDefaults?.singleChoice),
  );
  const [maxVotesPerSlot, setMaxVotesPerSlot] = useState<number | null>(
    () => seed?.maxVotesPerSlot ?? presetDefaults?.maxVotesPerSlot ?? null,
  );
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookCleared, setWebhookCleared] = useState(false);
  const [deadlineDate, setDeadlineDate] = useState(() => initialDeadline.date);
  const [deadlineTime, setDeadlineTime] = useState(() => initialDeadline.time);
  const [pickingDeadline, setPickingDeadline] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const expectedMembers = useMemo(
    () => parseExpectedMembersText(expectedMembersText),
    [expectedMembersText],
  );
  const shiftRoles = useMemo(() => parseShiftRolesText(shiftRolesText), [shiftRolesText]);
  const bulkParsedSlots = useMemo(
    () => (bulkTextInput.trim() ? parseTextToCustomSlots(bulkTextInput) : []),
    [bulkTextInput],
  );

  const deadlineValue = deadlineDate ? `${deadlineDate}T${deadlineTime}` : '';

  const resultsVisibility: ResultsVisibility = !showResultsToParticipants
    ? 'organizer_only'
    : anonymizeResponses
      ? 'anonymous'
      : 'public';

  // Live preview event cover image behind the entire studio
  useEffect(() => {
    onCoverPreviewChange?.(coverImage, coverCredit);
    return () => {
      onCoverPreviewChange?.(null, null);
    };
  }, [coverImage, coverCredit, onCoverPreviewChange]);

  useEffect(() => {
    if (!advancedOpen) {
      setAdvancedSettledOpen(false);
    }
  }, [advancedOpen]);

  useEffect(() => {
    if (!pickingDeadline) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickingDeadline(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pickingDeadline]);

  const advancedSummary = useMemo(() => {
    const parts: string[] = [
      allowMaybe ? t('create.summaryMaybeOn') : t('create.summaryMaybeOff'),
    ];
    if (allowPreferred) parts.push('◎');
    if (location.trim()) parts.push(location.trim().slice(0, 14));
    if (expectedMembers.length > 0) parts.push(`${expectedMembers.length}名`);
    if (singleChoice) parts.push('1枠');
    if (maxVotesPerSlot) parts.push(`定員${maxVotesPerSlot}`);
    if (webhookUrl.trim() || (editingEvent?.hasWebhook && !webhookCleared)) parts.push('Webhook');
    if (resultsVisibility === 'organizer_only') parts.push(t('create.summaryPrivate'));
    else if (resultsVisibility === 'anonymous') parts.push(t('create.summaryAnon'));
    if (coverImage) parts.push(t('create.summaryCover'));
    if (deadlineValue) {
      parts.push(
        t('create.summaryDeadline', {
          deadline: formatDeadlineShortJa(deadlineValue, locale),
        }),
      );
    }
    if (!isEditMode && passcode.trim()) parts.push(t('create.summaryPasscode'));
    return parts.join(' · ');
  }, [
    allowMaybe,
    allowPreferred,
    location,
    expectedMembers.length,
    singleChoice,
    maxVotesPerSlot,
    webhookUrl,
    editingEvent?.hasWebhook,
    webhookCleared,
    resultsVisibility,
    coverImage,
    deadlineValue,
    passcode,
    isEditMode,
    locale,
    t,
  ]);

  // Re-sync if editingEvent or copy template changes
  useEffect(() => {
    const nextSeed = editingEvent ?? initialTemplate;
    if (!nextSeed) return;
    const nextTitle = editingEvent
      ? editingEvent.title
      : `${nextSeed.title}${t('create.copySuffix')}`;
    const nextPeriods = nextSeed.timeConfig.periods.length
      ? nextSeed.timeConfig.periods.map((p) => ({ ...p }))
      : getDefaultPeriods(locale);
    const nextCustom = (nextSeed.timeConfig.customSlots ?? []).map((s) => ({ ...s }));
    setInitialSeedTitle(nextTitle);
    setInitialSeedPeriods(nextPeriods);
    setInitialSeedCustomSlots(nextCustom);
    setMonth(nextSeed.defaultMonth);
    setTitle(nextTitle);
    setDescription(nextSeed.description);
    setGranularity(nextSeed.granularity);
    setPollKind(nextSeed.pollKind ?? 'schedule');
    setRequiredHeadcount(nextSeed.requiredHeadcount ?? 2);
    setShiftRolesText((nextSeed.shiftRoles ?? []).join(', '));
    setScheduleKind(nextSeed.scheduleKind ?? 'dates');
    setCandidateMarks(marksFromDates(nextSeed.candidateDates));
    setCustomSlots(nextCustom.map((s) => ({ ...s })));
    setStartMinute(nextSeed.timeConfig.startMinute);
    setEndMinute(nextSeed.timeConfig.endMinute);
    setStepMinutes(nextSeed.timeConfig.stepMinutes);
    setPeriods(nextPeriods.map((p) => ({ ...p })));
    setTimeZone(nextSeed.timeZone || getBrowserTimeZone());
    setAllowMaybe(nextSeed.allowMaybe);
    setAllowPreferred(Boolean(nextSeed.allowPreferred));
    setLocation(nextSeed.location ?? '');
    setExpectedMembersText((nextSeed.expectedMembers ?? []).join('\n'));
    setSingleChoice(Boolean(nextSeed.singleChoice));
    setMaxVotesPerSlot(nextSeed.maxVotesPerSlot ?? null);
    setWebhookUrl('');
    setWebhookCleared(false);
    setCoverImage(nextSeed.coverImage ?? null);
    setCoverCredit(nextSeed.coverCredit ?? null);
    setShowResultsToParticipants((nextSeed.resultsVisibility ?? 'public') !== 'organizer_only');
    setAnonymizeResponses(nextSeed.resultsVisibility === 'anonymous');
    setAllowMultipleResponses(nextSeed.allowMultipleResponses ?? true);
    if (editingEvent) {
      const dl = splitDeadline(editingEvent.deadline);
      setDeadlineDate(dl.date);
      setDeadlineTime(dl.time);
    }
    setLeftTab('dates');
    setPreviewMarks({});
  }, [editingEvent, initialTemplate]);

  const selectedDates = useMemo(
    () =>
      granularity === 'custom'
        ? Array.from(new Set(customSlots.map((s) => s.date))).sort()
        : Object.keys(candidateMarks).sort(),
    [granularity, customSlots, candidateMarks],
  );

  // Sync candidateMarks changes into customSlots when in 'custom' mode
  const handleCalendarMarksChange = (nextMarks: Record<string, Availability>) => {
    setCandidateMarks(nextMarks);
    if (granularity === 'custom') {
      const nextDates = new Set(Object.keys(nextMarks));
      setCustomSlots((prev) => {
        const kept = prev.filter((s) => nextDates.has(s.date));
        const existingDates = new Set(kept.map((s) => s.date));
        const added: CustomSlotOption[] = [];
        for (const d of Array.from(nextDates).sort()) {
          if (!existingDates.has(d)) {
            added.push({
              id: makeCustomSlotId(),
              date: d,
              start: defaultCustomStart,
              end: defaultCustomEnd,
            });
          }
        }
        return [...kept, ...added].sort((a, b) =>
          a.date !== b.date
            ? a.date.localeCompare(b.date)
            : (a.start ?? '').localeCompare(b.start ?? ''),
        );
      });
    }
  };

  const addCustomSlotForDate = (dateIso: string) => {
    if (customSlots.length >= 40) return;
    setCustomSlots((prev) =>
      [
        ...prev,
        {
          id: makeCustomSlotId(),
          date: dateIso,
          start: defaultCustomStart,
          end: defaultCustomEnd,
        },
      ].sort((a, b) =>
        a.date !== b.date
          ? a.date.localeCompare(b.date)
          : (a.start ?? '').localeCompare(b.start ?? ''),
      ),
    );
    setCandidateMarks((prev) => ({ ...prev, [dateIso]: 'ok' }));
  };

  const updateCustomSlot = (id: string, patch: Partial<CustomSlotOption>) => {
    setCustomSlots((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const removeCustomSlot = (id: string) => {
    setCustomSlots((prev) => {
      const next = prev.filter((s) => s.id !== id);
      const remainingDates = new Set(next.map((s) => s.date));
      setCandidateMarks(marksFromDates(Array.from(remainingDates)));
      return next;
    });
  };

  const baselineSnapshot = useMemo(() => {
    const src = editingEvent ?? initialTemplate;
    const dl = splitDeadline(editingEvent?.deadline);
    return JSON.stringify({
      title: initialSeedTitle,
      description: src?.description ?? '',
      pollKind: src?.pollKind ?? presetDefaults?.pollKind ?? 'schedule',
      requiredHeadcount: src?.requiredHeadcount ?? presetDefaults?.requiredHeadcount ?? 2,
      shiftRoles: src?.shiftRoles ?? presetDefaults?.shiftRoles ?? [],
      granularity: src?.granularity ?? presetDefaults?.granularity ?? 'date',
      scheduleKind: src?.scheduleKind ?? presetDefaults?.scheduleKind ?? 'dates',
      dates: src
        ? [...src.candidateDates].sort()
        : presetDefaults?.candidateDates
          ? [...presetDefaults.candidateDates].sort()
          : [],
      startMinute: src?.timeConfig.startMinute ?? 10 * 60,
      endMinute: src?.timeConfig.endMinute ?? 21 * 60,
      stepMinutes: src?.timeConfig.stepMinutes ?? presetDefaults?.stepMinutes ?? 60,
      periods: initialSeedPeriods,
      customSlots: initialSeedCustomSlots,
      timeZone: src?.timeZone || getBrowserTimeZone(),
      allowMaybe: src?.allowMaybe ?? presetDefaults?.allowMaybe ?? true,
      allowPreferred: Boolean(src?.allowPreferred ?? presetDefaults?.allowPreferred),
      location: src?.location ?? '',
      expectedMembers: src?.expectedMembers ?? [],
      singleChoice: Boolean(src?.singleChoice ?? presetDefaults?.singleChoice),
      maxVotesPerSlot: src?.maxVotesPerSlot ?? presetDefaults?.maxVotesPerSlot ?? null,
      webhookUrl: '',
      webhookCleared: false,
      deadline: dl.date ? `${dl.date}T${dl.time}` : '',
      resultsVisibility: src?.resultsVisibility ?? 'public',
      allowMultipleResponses: src?.allowMultipleResponses ?? true,
      coverImage: src?.coverImage ?? null,
      coverCredit: src?.coverCredit ?? null,
      passcode: '',
    });
  }, [
    editingEvent,
    initialTemplate,
    presetDefaults,
    initialSeedTitle,
    initialSeedPeriods,
    initialSeedCustomSlots,
  ]);

  const currentSnapshot = useMemo(
    () =>
      JSON.stringify({
        title,
        description,
        pollKind,
        requiredHeadcount,
        shiftRoles,
        granularity,
        scheduleKind,
        dates: selectedDates,
        startMinute,
        endMinute,
        stepMinutes,
        periods,
        customSlots,
        timeZone,
        allowMaybe,
        allowPreferred,
        location,
        expectedMembers,
        singleChoice,
        maxVotesPerSlot,
        webhookUrl,
        webhookCleared,
        deadline: deadlineValue,
        resultsVisibility,
        allowMultipleResponses,
        coverImage,
        coverCredit,
        passcode: isEditMode ? '' : passcode,
      }),
    [
      title,
      description,
      pollKind,
      requiredHeadcount,
      shiftRoles,
      granularity,
      scheduleKind,
      selectedDates,
      startMinute,
      endMinute,
      stepMinutes,
      periods,
      customSlots,
      timeZone,
      allowMaybe,
      allowPreferred,
      location,
      expectedMembers,
      singleChoice,
      maxVotesPerSlot,
      webhookUrl,
      webhookCleared,
      deadlineValue,
      resultsVisibility,
      allowMultipleResponses,
      coverImage,
      coverCredit,
      isEditMode,
      passcode,
    ],
  );

  const isDirty = currentSnapshot !== baselineSnapshot;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  const deadlinePresets = useMemo(() => {
    const todayIso = addDaysFromToday(0);
    const list: { label: string; iso: string }[] = [
      { label: t('create.deadlinePreset3d'), iso: addDaysFromToday(3) },
      { label: t('create.deadlinePreset7d'), iso: addDaysFromToday(7) },
    ];
    if (selectedDates.length > 0 && !isWeekdayKey(selectedDates[0])) {
      const dayBefore = shiftIsoDate(selectedDates[0], -1);
      if (dayBefore >= todayIso && !list.some((p) => p.iso === dayBefore)) {
        list.push({ label: t('create.deadlinePresetBefore'), iso: dayBefore });
      }
    }
    return list;
  }, [selectedDates, t]);

  const togglePickingDeadline = () => {
    setPickingDeadline((prev) => {
      const next = !prev;
      if (next) {
        if (leftTab !== 'dates') setLeftTab('dates');
        if (deadlineDate) setMonth(deadlineDate.slice(0, 7));
        if (window.innerWidth < 1024) {
          calendarSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
      return next;
    });
  };

  const handleSelectDeadlineDate = (iso: string) => {
    setDeadlineDate(iso);
    if (iso) setMonth(iso.slice(0, 7));
  };

  const timeConfig: TimeConfig = useMemo(
    () => ({
      startMinute,
      endMinute: Math.max(startMinute + stepMinutes, endMinute),
      stepMinutes,
      periods,
      customSlots,
    }),
    [startMinute, endMinute, stepMinutes, periods, customSlots],
  );

  // Synthetic PollEvent used for organizer personal calendar overlay on Create page
  const syntheticDraftEvent = useMemo<PollEvent>(
    () => ({
      id: 'draft',
      title: title || 'draft',
      description,
      granularity: 'date',
      timeConfig,
      candidateDates: [],
      defaultMonth: month,
      timeZone,
      allowMaybe,
      deadline: null,
      closed: false,
      decidedSlot: null,
      resultsVisibility,
      allowMultipleResponses,
      coverImage,
      hasPasscode: false,
      createdAt: new Date().toISOString(),
      responses: [],
      responseCount: 0,
    }),
    [title, description, timeConfig, month, timeZone, allowMaybe, resultsVisibility, allowMultipleResponses, coverImage],
  );

  const organizerBusyMap = useMemo(
    () =>
      buildBusyMap(syntheticDraftEvent, importedEvents, {
        bufferMinutes: 0,
        treatAllDayAsBusy,
        extraMonth: month,
      }),
    [syntheticDraftEvent, importedEvents, treatAllDayAsBusy, month],
  );

  const hoveredBusyEvents = hoveredBusyKey ? organizerBusyMap.get(hoveredBusyKey) ?? null : null;

  const slotCountPerDay = useMemo(() => {
    if (granularity === 'date' || granularity === 'custom') return 1;
    return buildTimeRows(granularity, timeConfig, locale).length;
  }, [granularity, timeConfig, locale]);

  const startHourOptions = useMemo(() => HOUR_STRINGS.slice(0, 23), []);
  const endHourOptions = useMemo(
    () => HOUR_STRINGS.filter((s) => hhmmToMinutes(s) > startMinute),
    [startMinute],
  );

  const tzOptions = useMemo(() => {
    const list = new Set<string>(COMMON_TIMEZONES);
    if (timeZone) list.add(timeZone);
    return Array.from(list);
  }, [timeZone]);

  const applyPreset = (dates: string[]) => {
    const next = { ...candidateMarks };
    for (const d of dates) next[d] = 'ok';
    handleCalendarMarksChange(next);
  };

  const applyShiftQuickPreset = (kind: 'shop' | 'event' | 'weekly') => {
    setPollKind('shift');
    setAllowPreferred(true);
    if (!granularityLocked) setGranularity('period');
    if (kind === 'shop') {
      if (!granularityLocked) setScheduleKind('dates');
      setPeriods((isJa ? SHOP_SHIFT_PERIODS_JA : SHOP_SHIFT_PERIODS_EN).map((p) => ({ ...p })));
      setRequiredHeadcount(2);
      if (!shiftRolesText.trim()) setShiftRolesText(isJa ? 'ホール, キッチン' : 'Front, Kitchen');
    } else if (kind === 'event') {
      if (!granularityLocked) setScheduleKind('dates');
      setPeriods((isJa ? EVENT_SHIFT_PERIODS_JA : EVENT_SHIFT_PERIODS_EN).map((p) => ({ ...p })));
      setRequiredHeadcount(3);
      if (!shiftRolesText.trim()) setShiftRolesText(isJa ? '受付, 誘導, 撮影' : 'Desk, Guide, Photo');
    } else {
      if (!granularityLocked) {
        setScheduleKind('weekdays');
        setCandidateMarks(
          marksFromDates(['dow:1', 'dow:2', 'dow:3', 'dow:4', 'dow:5', 'dow:6', 'dow:7']),
        );
      }
      setPeriods(
        (isJa ? WEEKLY_SHIFT_PERIODS_JA : WEEKLY_SHIFT_PERIODS_EN).map((p) => ({ ...p })),
      );
      setRequiredHeadcount(2);
    }
  };

  const quickMorphItems = useMemo<GooeyMorphItem[]>(() => {
    const allMonth = getMonthDates(month);
    const firstHalf = allMonth.filter((d) => Number(d.slice(8, 10)) <= 15);
    const secondHalf = allMonth.filter((d) => Number(d.slice(8, 10)) >= 16);
    const nextMonthYm = getNextMonthIso(month);
    const nextMonthDates = getMonthDates(nextMonthYm);
    const weekendSet = new Set(getMonthWeekends(month));
    const weekdays = allMonth.filter((d) => !weekendSet.has(d));
    const next7 = Array.from({ length: 7 }, (_, i) => addDaysFromToday(i));

    const items: GooeyMorphItem[] = [
      ...(pollKind === 'shift'
        ? [
            {
              id: 'first-half',
              label: t('create.quickFirstHalf'),
              onSelect: () => applyPreset(firstHalf),
            },
            {
              id: 'second-half',
              label: t('create.quickSecondHalf'),
              onSelect: () => applyPreset(secondHalf),
            },
            {
              id: 'next-month',
              label: t('create.quickNextMonth'),
              onSelect: () => {
                setMonth(nextMonthYm);
                applyPreset(nextMonthDates);
              },
            },
          ]
        : []),
      {
        id: 'weekends',
        label: t('create.quickWeekends'),
        onSelect: () => applyPreset(getMonthWeekends(month)),
      },
      {
        id: 'weekdays',
        label: t('create.quickWeekdays'),
        onSelect: () => applyPreset(weekdays),
      },
      {
        id: 'next7',
        label: t('create.quickNext7'),
        onSelect: () => {
          setMonth(next7[0].slice(0, 7));
          applyPreset(next7);
        },
      },
      {
        id: 'all-month',
        label: t('create.quickAllMonth'),
        onSelect: () => applyPreset(allMonth),
      },
      {
        id: 'deadline',
        label: t('create.quickDeadline'),
        onSelect: () => togglePickingDeadline(),
      },
    ];
    if (selectedDates.length > 0 || customSlots.length > 0) {
      items.push({
        id: 'clear',
        label: t('create.quickClear'),
        onSelect: () => {
          setCandidateMarks({});
          setCustomSlots([]);
        },
      });
    }
    return items;
  }, [month, pollKind, selectedDates.length, customSlots.length, candidateMarks, t]);

  const removeCandidateDate = (iso: string) => {
    const next = { ...candidateMarks };
    delete next[iso];
    handleCalendarMarksChange(next);
  };

  const updatePeriod = (idx: number, patch: Partial<PeriodOption>) => {
    setPeriods((prev) => prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)));
  };

  const addPeriod = () => {
    if (periods.length >= 6) return;
    setPeriods((prev) => [
      ...prev,
      {
        id: `p-${Date.now().toString(36).slice(-4)}`,
        label: t('create.periodAddedLabel'),
        start: '19:00',
        end: '22:00',
      },
    ]);
  };

  const removePeriod = (idx: number) => {
    if (periods.length <= 2) return;
    setPeriods((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleGranularityChange = (nextG: ScheduleGranularity) => {
    setGranularity(nextG);
    setPreviewMarks({});
    if (nextG === 'date') setLeftTab('dates');
    if (nextG === 'custom') {
      if (scheduleKind === 'weekdays') {
        setScheduleKind('dates');
        setCandidateMarks({});
      } else if (customSlots.length === 0 && Object.keys(candidateMarks).length > 0) {
        setCustomSlots(
          Object.keys(candidateMarks)
            .filter((d) => !isWeekdayKey(d))
            .sort()
            .map((d) => ({
              id: makeCustomSlotId(),
              date: d,
              start: defaultCustomStart,
              end: defaultCustomEnd,
            })),
        );
      }
    }
  };

  const handleScheduleKindChange = (nextKind: ScheduleKind) => {
    if (granularityLocked || nextKind === scheduleKind) return;
    setScheduleKind(nextKind);
    setPreviewMarks({});
    if (nextKind === 'weekdays') {
      const existingDow = Object.keys(candidateMarks).filter(isWeekdayKey);
      setCandidateMarks(
        marksFromDates(
          existingDow.length > 0
            ? existingDow
            : ['dow:1', 'dow:2', 'dow:3', 'dow:4', 'dow:5'],
        ),
      );
    } else {
      const existingIso = Object.keys(candidateMarks).filter((k) => !isWeekdayKey(k));
      setCandidateMarks(marksFromDates(existingIso));
    }
  };

  const applyBulkParsedSlots = () => {
    if (bulkParsedSlots.length === 0) return;
    const merged = [...customSlots];
    for (const item of bulkParsedSlots) {
      if (merged.length >= 40) break;
      merged.push(item);
    }
    merged.sort((a, b) =>
      a.date !== b.date
        ? a.date.localeCompare(b.date)
        : (a.start ?? '').localeCompare(b.start ?? ''),
    );
    setCustomSlots(merged);
    const nextMarks: Record<string, Availability> = {};
    for (const s of merged) nextMarks[s.date] = 'ok';
    setCandidateMarks(nextMarks);
    if (merged[0]?.date && !isWeekdayKey(merged[0].date)) {
      setMonth(merged[0].date.slice(0, 7));
    }
    setBulkTextInput('');
    setBulkTextOpen(false);
  };

  const handleAutoPickFreeDays = () => {
    const freeMarks = computeAutoFillFreeMarks(syntheticDraftEvent, organizerBusyMap, month);
    handleCalendarMarksChange(freeMarks);
    onToast(
      t('poll.toastAutoFilled', {
        count: Object.keys(freeMarks).length,
        unit: t('common.unit.day'),
      }),
    );
  };

  const handlePruneBusyDays = () => {
    let removed = 0;
    const next: Record<string, Availability> = {};
    for (const [k, v] of Object.entries(candidateMarks)) {
      if (organizerBusyMap.has(k)) removed++;
      else next[k] = v;
    }
    if (removed === 0) {
      onToast(t('poll.toastNoOverlap'));
      return;
    }
    handleCalendarMarksChange(next);
    onToast(t('poll.toastPruned', { count: removed, unit: t('common.unit.day') }));
  };

  const canSubmit =
    Boolean(title.trim()) &&
    (granularity === 'date'
      ? scheduleKind === 'dates' || selectedDates.length > 0
      : granularity === 'custom'
        ? customSlots.length > 0
        : selectedDates.length > 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      onToast(t('create.toastNeedTitle'));
      return;
    }
    if (granularity === 'custom' && customSlots.length === 0) {
      onToast(t('create.toastNeedDates'));
      setLeftTab('dates');
      return;
    }
    if (
      (granularity !== 'date' || scheduleKind === 'weekdays') &&
      granularity !== 'custom' &&
      selectedDates.length === 0
    ) {
      onToast(t('create.toastNeedDates'));
      setLeftTab('dates');
      return;
    }
    const resolvedDefaultMonth =
      scheduleKind === 'dates' && selectedDates[0] && !isWeekdayKey(selectedDates[0])
        ? selectedDates[0].slice(0, 7)
        : month;
    const resolvedWebhook = webhookCleared
      ? null
      : webhookUrl.trim()
        ? webhookUrl.trim()
        : undefined;

    setSubmitting(true);
    try {
      if (editingEvent) {
        const result = await updateEventApi(editingEvent.id, {
          title: title.trim(),
          description: description.trim(),
          granularity: granularityLocked ? undefined : granularity,
          pollKind,
          scheduleKind: granularityLocked ? undefined : scheduleKind,
          timeConfig,
          candidateDates: selectedDates,
          defaultMonth: resolvedDefaultMonth,
          timeZone,
          allowMaybe,
          allowPreferred,
          location: location.trim(),
          expectedMembers,
          maxVotesPerSlot,
          singleChoice,
          requiredHeadcount: pollKind === 'shift' ? requiredHeadcount : null,
          shiftRoles: pollKind === 'shift' ? shiftRoles : [],
          webhookUrl: resolvedWebhook,
          deadline: deadlineValue || null,
          resultsVisibility,
          allowMultipleResponses,
          coverImage,
          coverCredit,
          passcode: passcode.trim() || undefined,
          creatorToken,
        });
        onToast(t('create.toastUpdated'));
        onUpdated?.(result.event);
      } else {
        const { event, creatorToken: newToken } = await createEventApi({
          title: title.trim(),
          description: description.trim(),
          granularity,
          pollKind,
          scheduleKind: granularity === 'custom' ? 'dates' : scheduleKind,
          timeConfig,
          candidateDates: selectedDates,
          defaultMonth: resolvedDefaultMonth,
          timeZone,
          allowMaybe,
          allowPreferred,
          location: location.trim(),
          expectedMembers,
          maxVotesPerSlot,
          singleChoice,
          requiredHeadcount: pollKind === 'shift' ? requiredHeadcount : null,
          shiftRoles: pollKind === 'shift' ? shiftRoles : [],
          webhookUrl: webhookUrl.trim() || null,
          deadline: deadlineValue || null,
          resultsVisibility,
          allowMultipleResponses,
          coverImage,
          coverCredit,
          passcode: passcode.trim() || undefined,
        });
        onClearTemplate?.();
        onToast(t('create.toastCreated'));
        onCreated?.(event, newToken);
      }
    } catch (err) {
      onToast(
        err instanceof Error
          ? err.message
          : editingEvent
            ? t('create.toastUpdateFailed')
            : t('create.toastCreateFailed'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-[1160px] flex-1 flex-col px-4 pb-12 sm:px-8 lg:min-h-0 lg:overflow-hidden lg:pt-4 lg:pb-3">
      <div className="flex flex-1 flex-col gap-7 lg:min-h-0 lg:flex-row lg:items-stretch lg:gap-7">
        {/* Left: Embedded TopBar + Stationary Double-Bezel Liquid Calendar (or Live Preview) */}
        <div className="flex min-w-0 flex-1 flex-col lg:min-h-0">
          {headerSlot}
          <section
            ref={calendarSectionRef}
            className="studio-scroll w-full flex-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1"
          >
            {/* Compact mobile title so user immediately knows screen purpose without redundant blurb */}
            <div className="mb-3 flex items-center justify-between gap-2 px-1 lg:hidden">
              <h1 className="text-[19px] font-semibold tracking-[-0.02em] text-[#17161b]">
                {isEditMode ? t('create.headingEdit') : t('create.headingCreate')}
              </h1>
            </div>

            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 sm:mb-3.5 sm:px-1">
              {pickingDeadline ? (
                <span className="cover-caption-pill inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#5e605c]">
                  <span className="h-2 w-2 rounded-full bg-[#cf3e36]" />
                  <span>{t('create.pickingDeadlineHint')}</span>
                </span>
              ) : granularity === 'date' ? (
                <span className="cover-caption-pill hidden text-[13px] font-medium text-[#5e605c] sm:inline">
                  {scheduleKind === 'weekdays'
                    ? t('create.weekdaysHint')
                    : t('create.dateModeHint')}
                </span>
              ) : (
                <GooeyTabs
                  glass
                  kind="tabs"
                  size="lg"
                  aria-label={t('create.stepAria')}
                  value={leftTab}
                  onValueChange={(v) => setLeftTab(v as 'dates' | 'preview')}
                  className="w-full sm:w-auto"
                >
                  <GooeyTabItem value="dates">{t('create.stepDates')}</GooeyTabItem>
                  <GooeyTabItem value="preview">{t('create.stepPreview')}</GooeyTabItem>
                </GooeyTabs>
              )}

              {leftTab === 'dates' && !pickingDeadline && scheduleKind === 'dates' && (
                <div className="ml-auto inline-flex items-center gap-2">
                  <div className="hidden items-center gap-1.5 sm:inline-flex">
                    {pollKind === 'shift' ? (
                      <>
                        <InkButton
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            applyPreset(
                              getMonthDates(month).filter((d) => Number(d.slice(8, 10)) <= 15),
                            )
                          }
                        >
                          {t('create.quickFirstHalf')}
                        </InkButton>
                        <InkButton
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            applyPreset(
                              getMonthDates(month).filter((d) => Number(d.slice(8, 10)) >= 16),
                            )
                          }
                        >
                          {t('create.quickSecondHalf')}
                        </InkButton>
                      </>
                    ) : (
                      <>
                        <InkButton
                          variant="secondary"
                          size="sm"
                          onClick={() => applyPreset(getMonthWeekends(month))}
                        >
                          {t('create.presetWeekends')}
                        </InkButton>
                        <InkButton
                          variant="secondary"
                          size="sm"
                          onClick={() => applyPreset(getMonthDates(month))}
                        >
                          {t('create.presetAllMonth')}
                        </InkButton>
                      </>
                    )}
                  </div>
                  <GooeyMorphCard
                    title={t('create.quickTitle')}
                    ariaLabel={t('create.quickAria')}
                    closeAriaLabel={t('common.close')}
                    items={quickMorphItems}
                    align="end"
                    triggerSize={36}
                    cardWidth={276}
                  />
                </div>
              )}
            </div>

          {(leftTab === 'dates' || granularity === 'date' || pickingDeadline) &&
          !(scheduleKind === 'weekdays' && !pickingDeadline) ? (
            <LiquidCalendar
              mode="create"
              month={month}
              onMonthChange={setMonth}
              marks={candidateMarks}
              onChangeMarks={handleCalendarMarksChange}
              deadline={deadlineValue || null}
              pickingDeadline={pickingDeadline}
              onSelectDeadline={handleSelectDeadlineDate}
              onFinishPickingDeadline={() => setPickingDeadline(false)}
              busyMap={organizerBusyMap}
              onHoverBusy={setHoveredBusyKey}
              statusText={
                granularity === 'custom'
                  ? customSlots.length === 0
                    ? t('create.statusUnselected')
                    : `${customSlots.length}${t('common.unit.slot')}`
                  : selectedDates.length === 0
                    ? granularity === 'date'
                      ? t('create.statusAllDays')
                      : t('create.statusUnselected')
                    : t('create.statusSelectedDays', { count: selectedDates.length })
              }
              actionLabel={t('common.clear')}
              actionDisabled={selectedDates.length === 0 && customSlots.length === 0}
              onAction={() => {
                setCandidateMarks({});
                setCustomSlots([]);
              }}
            />
          ) : (leftTab === 'dates' || granularity === 'date') && scheduleKind === 'weekdays' ? (
            <WeekdayPollGrid
              mode="create"
              marks={candidateMarks}
              onChangeMarks={setCandidateMarks}
              statusText={
                selectedDates.length === 0
                  ? t('create.statusUnselected')
                  : t('create.statusSelectedDays', { count: selectedDates.length })
              }
              actionLabel={t('common.clear')}
              actionDisabled={selectedDates.length === 0}
              onAction={() => setCandidateMarks({})}
            />
          ) : granularity === 'custom' ? (
            <CustomSlotsGrid
              mode="answer"
              slots={customSlots}
              marks={previewMarks}
              brush="ok"
              allowMaybe={allowMaybe}
              onChangeMarks={setPreviewMarks}
              statusText={t('create.previewStatus')}
              actionLabel={t('common.clear')}
              actionDisabled={Object.keys(previewMarks).length === 0}
              onAction={() => setPreviewMarks({})}
              eventTimeZone={timeZone}
            />
          ) : granularity === 'period' || granularity === 'time' ? (
            <LiquidTimeGrid
              mode="answer"
              granularity={granularity}
              candidateDates={selectedDates}
              timeConfig={timeConfig}
              marks={previewMarks}
              brush="ok"
              allowMaybe={allowMaybe}
              onChangeMarks={setPreviewMarks}
              statusText={t('create.previewStatus')}
              actionLabel={t('common.clear')}
              actionDisabled={Object.keys(previewMarks).length === 0}
              onAction={() => setPreviewMarks({})}
              eventTimeZone={timeZone}
            />
          ) : null}

          {/* Selected candidate date chips + organizer calendar hover readout */}
          <div className="mt-3 px-1">
            <div
              className={`cover-caption-pill flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#8a8d87] ${
                hoveredBusyEvents || pickingDeadline || (selectedDates.length > 0 && (granularity === 'time' || granularity === 'period'))
                  ? ''
                  : 'hidden sm:flex'
              }`}
            >
              {hoveredBusyEvents && hoveredBusyKey ? (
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
                <span>
                  {pickingDeadline
                    ? t('create.captionDeadline')
                    : leftTab === 'preview'
                      ? t('create.captionPreview')
                      : scheduleKind === 'weekdays'
                        ? t('create.weekdaysHint')
                        : t('create.captionDates')}
                </span>
              )}
              {selectedDates.length > 0 && (granularity === 'time' || granularity === 'period') && (
                <span className="tabular-nums text-[#5e605c]">
                  {t('create.slotSummary', {
                    days: selectedDates.length,
                    perDay: slotCountPerDay,
                    total: selectedDates.length * slotCountPerDay,
                  })}
                </span>
              )}
            </div>

            {granularity !== 'custom' && selectedDates.length > 0 && selectedDates.length <= 16 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {selectedDates.map((iso) => (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => removeCandidateDate(iso)}
                    className="focus-ring inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#ebedea] px-2.5 py-1 text-[12px] text-[#17161b] tabular-nums transition-colors hover:bg-[#e1e4df]"
                  >
                    <span>{formatDateShortJa(iso, locale)}</span>
                    <X className="h-3 w-3 text-[#8a8d87]" strokeWidth={1.75} />
                  </button>
                ))}
              </div>
            )}

            {/* Organizer personal calendar overlay panel right below left calendar */}
            <div className="mt-4">
              <CalendarImportPanel
                event={syntheticDraftEvent}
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
                onAutoFillFree={handleAutoPickFreeDays}
                onPruneBusy={handlePruneBusyDays}
                onToast={onToast}
              />
            </div>
          </div>
          </section>
        </div>

        {/* Right: Full-height Inspector Panel (internally scrollable on desktop so calendar stays fixed) */}
        <aside className="cover-side-panel flex w-full shrink-0 flex-col lg:h-full lg:w-[420px] lg:overflow-hidden">
          <div className="hidden shrink-0 border-b border-[var(--hairline)] px-4 pt-4 pb-3.5 lg:block lg:px-[22px] lg:pt-5 lg:pb-4">
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[#17161b]">
              {isEditMode ? t('create.headingEdit') : t('create.headingCreate')}
            </h1>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#5e605c]">
              {isEditMode ? t('create.descEdit') : t('create.descCreate')}
            </p>
            {isEditMode && editingEvent && (
              <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-[#ebedea] px-2.5 py-1 text-[11.5px] text-[#5e605c] tabular-nums">
                <span>
                  {t('create.editPreserveNotice', {
                    count: editingEvent.responseCount,
                  })}
                </span>
              </div>
            )}
            {!isEditMode && initialTemplate && (
              <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-[#ebedea] px-2.5 py-1 text-[11.5px] text-[#5e605c]">
                <span>{t('create.copyNotice', { title: initialTemplate.title })}</span>
              </div>
            )}
          </div>

          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
            <div className="studio-scroll flex-1 space-y-4 px-4 py-4 lg:min-h-0 lg:overflow-y-auto lg:px-[22px] lg:py-4">
            {/* Purpose Mode Switcher: Schedule vs Shift Scheduling */}
            <div>
              <GooeyTabs
                size="md"
                aria-label={t('create.pollKindAria')}
                value={pollKind}
                onValueChange={(v) => {
                  const nextKind = v as PollKind;
                  setPollKind(nextKind);
                  if (
                    nextKind === 'shift' &&
                    !isEditMode &&
                    granularity === 'date' &&
                    selectedDates.length === 0
                  ) {
                    setGranularity('period');
                    setPeriods(
                      (isJa ? SHOP_SHIFT_PERIODS_JA : SHOP_SHIFT_PERIODS_EN).map((p) => ({
                        ...p,
                      })),
                    );
                    setAllowPreferred(true);
                  }
                }}
                className="w-full"
              >
                <GooeyTabItem value="schedule">{t('create.pollKindSchedule')}</GooeyTabItem>
                <GooeyTabItem value="shift">{t('create.pollKindShift')}</GooeyTabItem>
              </GooeyTabs>
            </div>

            {/* Event Title */}
            <div>
              <label
                htmlFor="new-title"
                className="mb-1.5 block text-[13px] font-medium text-[#17161b]"
              >
                {t('create.titleLabel')}
              </label>
              <input
                id="new-title"
                type="text"
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  pollKind === 'shift'
                    ? isJa
                      ? '例：5月前半カフェシフト / 学園祭運営スタッフ'
                      : 'e.g. May Store Shifts / Event Crew'
                    : t('create.titlePlaceholder')
                }
                className="apple-input w-full px-3.5 py-2.5 text-[14px] text-[#17161b] placeholder:text-[#8a8d87]"
              />
            </div>

            {/* Dedicated Shift Mode Settings (cleanly shown only when pollKind === 'shift') */}
            {pollKind === 'shift' && (
              <div className="apple-group-card divide-y divide-black/[0.06]">
                {!isEditMode && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                    <span className="text-[12px] font-medium text-[#5e605c]">
                      {t('create.shiftPresetsLabel')}
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      <InkButton
                        variant="secondary"
                        size="xs"
                        onClick={() => applyShiftQuickPreset('shop')}
                      >
                        {t('create.shiftPresetShop')}
                      </InkButton>
                      <InkButton
                        variant="secondary"
                        size="xs"
                        onClick={() => applyShiftQuickPreset('event')}
                      >
                        {t('create.shiftPresetEvent')}
                      </InkButton>
                      <InkButton
                        variant="secondary"
                        size="xs"
                        onClick={() => applyShiftQuickPreset('weekly')}
                      >
                        {t('create.shiftPresetWeekly')}
                      </InkButton>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                  <span className="text-[13px] font-medium text-[#17161b]">
                    {t('create.requiredHeadcountLabel')}
                  </span>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setRequiredHeadcount(n)}
                        className={`cursor-pointer rounded-full px-2.5 py-1 text-[11.5px] font-medium tabular-nums transition-colors ${
                          requiredHeadcount === n
                            ? 'bg-[#17161b] text-[#fefffd]'
                            : 'bg-[#f4f5f2] text-[#5e605c] hover:text-[#17161b]'
                        }`}
                      >
                        {t('create.requiredHeadcountUnit', { count: n })}
                      </button>
                    ))}
                    <button
                      type="button"
                      aria-label="-1"
                      onClick={() => setRequiredHeadcount((c) => Math.max(1, c - 1))}
                      className="ml-0.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-[#f4f5f2] text-[#5e605c] hover:text-[#17161b]"
                    >
                      <Minus className="h-3 w-3" strokeWidth={2.2} />
                    </button>
                    <button
                      type="button"
                      aria-label="+1"
                      onClick={() => setRequiredHeadcount((c) => Math.min(50, c + 1))}
                      className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-[#f4f5f2] text-[#5e605c] hover:text-[#17161b]"
                    >
                      <Plus className="h-3 w-3" strokeWidth={2.2} />
                    </button>
                  </div>
                </div>

                <div className="px-4 py-2.5">
                  <label
                    htmlFor="shift-roles"
                    className="block text-[12.5px] font-medium text-[#17161b]"
                  >
                    {t('create.shiftRolesLabel')}
                  </label>
                  <input
                    id="shift-roles"
                    type="text"
                    value={shiftRolesText}
                    onChange={(e) => setShiftRolesText(e.target.value)}
                    placeholder={t('create.shiftRolesPlaceholder')}
                    className="mt-1.5 w-full rounded-[12px] bg-[#f4f5f2] px-3 py-1.5 text-[12.5px] text-[#17161b] placeholder:text-[#8a8d87] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* Granularity mode selector — 4 modes */}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-[#17161b]">
                  {t('create.granularityLabel')}
                </span>
                {granularityLocked && (
                  <span className="text-[11px] text-[#8a8d87]">
                    {t('create.granularityLocked')}
                  </span>
                )}
              </div>
              <div className={granularityLocked ? 'pointer-events-none opacity-55' : ''}>
                <GooeyTabs
                  size="md"
                  aria-label={t('create.granularityLabel')}
                  value={granularity}
                  onValueChange={(v) => {
                    if (!granularityLocked) handleGranularityChange(v as ScheduleGranularity);
                  }}
                  className="w-full"
                >
                  <GooeyTabItem value="date">
                    {t('common.granularity.date')}
                  </GooeyTabItem>
                  <GooeyTabItem value="period">
                    {t('common.granularity.period')}
                  </GooeyTabItem>
                  <GooeyTabItem value="time">
                    {t('common.granularity.time')}
                  </GooeyTabItem>
                  <GooeyTabItem value="custom">
                    {t('common.granularity.custom')}
                  </GooeyTabItem>
                </GooeyTabs>
              </div>
            </div>

            {/* Specific Dates vs Recurring Days of Week */}
            {granularity !== 'custom' && (
              <div className={granularityLocked ? 'pointer-events-none opacity-55' : ''}>
                <GooeyTabs
                  size="sm"
                  aria-label={t('create.scheduleKindAria')}
                  value={scheduleKind}
                  onValueChange={(v) => handleScheduleKindChange(v as ScheduleKind)}
                  className="w-full"
                >
                  <GooeyTabItem value="dates">{t('create.scheduleDates')}</GooeyTabItem>
                  <GooeyTabItem value="weekdays">{t('create.scheduleWeekdays')}</GooeyTabItem>
                </GooeyTabs>
              </div>
            )}

            {/* Time-slot settings */}
            {granularity === 'time' && (
              <div className="apple-group-card divide-y divide-black/[0.06]">
                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="text-[13px] font-medium text-[#17161b]">
                    {t('create.startTime')}
                  </span>
                  <GlassTimePicker
                    ariaLabel={t('create.startTime')}
                    value={minutesToHHMM(startMinute)}
                    options={startHourOptions}
                    onChange={(hhmm) => {
                      const nextStart = hhmmToMinutes(hhmm);
                      setStartMinute(nextStart);
                      if (endMinute <= nextStart) {
                        setEndMinute(Math.min(24 * 60, nextStart + 180));
                      }
                    }}
                  />
                </div>

                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="text-[13px] font-medium text-[#17161b]">
                    {t('create.endTime')}
                  </span>
                  <GlassTimePicker
                    ariaLabel={t('create.endTime')}
                    value={minutesToHHMM(endMinute)}
                    options={endHourOptions}
                    onChange={(hhmm) => setEndMinute(hhmmToMinutes(hhmm))}
                  />
                </div>

                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="text-[13px] font-medium text-[#17161b]">
                    {t('create.stepLabel')}
                  </span>
                  <GooeyTabs
                    size="sm"
                    aria-label={t('create.stepLabel')}
                    value={String(stepMinutes)}
                    onValueChange={(v) => setStepMinutes(Number(v) as 15 | 30 | 60 | 120)}
                  >
                    <GooeyTabItem value="15">{t('create.step15')}</GooeyTabItem>
                    <GooeyTabItem value="30">{t('create.step30')}</GooeyTabItem>
                    <GooeyTabItem value="60">{t('create.step60')}</GooeyTabItem>
                    <GooeyTabItem value="120">{t('create.step120')}</GooeyTabItem>
                  </GooeyTabs>
                </div>
              </div>
            )}

            {/* Period settings */}
            {granularity === 'period' && (
              <div className="apple-group-card">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] px-4 py-2.5">
                  <span className="text-[12.5px] font-medium text-[#5e605c]">
                    {t('create.periodsLabel')}
                  </span>
                  <div className="inline-flex flex-wrap items-center gap-1">
                    <InkButton
                      variant="secondary"
                      size="xs"
                      onClick={() => setPeriods(getDefaultPeriods(locale))}
                    >
                      {t('create.presetPeriodStandard')}
                    </InkButton>
                    <InkButton
                      variant="secondary"
                      size="xs"
                      onClick={() =>
                        setPeriods(
                          (isJa ? SHOP_SHIFT_PERIODS_JA : SHOP_SHIFT_PERIODS_EN).map((p) => ({
                            ...p,
                          })),
                        )
                      }
                    >
                      {t('create.presetPeriodShift')}
                    </InkButton>
                    <InkButton
                      variant="secondary"
                      size="xs"
                      onClick={() =>
                        setPeriods(
                          (isJa ? EVENT_SHIFT_PERIODS_JA : EVENT_SHIFT_PERIODS_EN).map((p) => ({
                            ...p,
                          })),
                        )
                      }
                    >
                      {t('create.presetPeriodEvent')}
                    </InkButton>
                    <InkButton
                      variant="secondary"
                      size="xs"
                      onClick={() => setPeriods(getPhotoPeriods(locale))}
                    >
                      {t('create.presetPeriodPhoto')}
                    </InkButton>
                  </div>
                </div>

                <div className="divide-y divide-black/[0.06]">
                  {periods.map((p, idx) => (
                    <div key={p.id} className="flex items-center gap-1.5 px-3 py-2">
                      <input
                        type="text"
                        value={p.label}
                        maxLength={16}
                        onChange={(e) => updatePeriod(idx, { label: e.target.value })}
                        placeholder={t('create.periodPlaceholder')}
                        aria-label={t('create.periodNameAria', { index: idx + 1 })}
                        className="min-w-0 flex-1 rounded-[10px] bg-transparent px-2 py-1 text-[13.5px] font-medium text-[#17161b] placeholder:text-[#8a8d87] transition-colors hover:bg-black/[0.03] focus:bg-black/[0.045] focus:outline-none"
                      />

                      <div className="flex shrink-0 items-center gap-1">
                        <GlassTimePicker
                          compact
                          align="end"
                          ariaLabel={t('create.periodStartAria', {
                            label: p.label || t('create.periodDefaultName'),
                          })}
                          value={p.start ?? '09:00'}
                          options={HALF_HOUR_STRINGS.slice(0, 48)}
                          onChange={(nextStart) => updatePeriod(idx, { start: nextStart })}
                        />
                        <span className="text-[11px] text-[#8a8d87]">–</span>
                        <GlassTimePicker
                          compact
                          align="end"
                          ariaLabel={t('create.periodEndAria', {
                            label: p.label || t('create.periodDefaultName'),
                          })}
                          value={p.end ?? '12:00'}
                          options={HALF_HOUR_STRINGS.slice(1)}
                          onChange={(nextEnd) => updatePeriod(idx, { end: nextEnd })}
                        />
                      </div>

                      {periods.length > 2 && (
                        <button
                          type="button"
                          aria-label={t('create.periodRemoveAria', {
                            label: p.label || t('create.periodDefaultName'),
                          })}
                          onClick={() => removePeriod(idx)}
                          className="ml-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-black/[0.045] text-[#8a8d87] transition-colors hover:bg-[#ff383c]/12 hover:text-[#ff383c]"
                        >
                          <Minus className="h-3.5 w-3.5" strokeWidth={2.2} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {periods.length < 6 && (
                  <div className="border-t border-black/[0.06] px-3.5 py-2.5">
                    <InkButton variant="secondary" size="xs" onClick={addPeriod}>
                      <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                      <span>{t('create.addPeriod')}</span>
                    </InkButton>
                  </div>
                )}
              </div>
            )}

            {/* Irregular custom date + time slots editor */}
            {granularity === 'custom' && (
              <div className="apple-group-card">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] px-3.5 py-2.5">
                  <span className="text-[12px] font-medium text-[#5e605c]">
                    {t('custom.defaultTimeLabel')}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <GlassTimePicker
                      compact
                      align="end"
                      ariaLabel={t('create.startTime')}
                      value={defaultCustomStart}
                      options={HALF_HOUR_STRINGS.slice(0, 48)}
                      onChange={setDefaultCustomStart}
                    />
                    <span className="text-[11px] text-[#8a8d87]">–</span>
                    <GlassTimePicker
                      compact
                      align="end"
                      ariaLabel={t('create.endTime')}
                      value={defaultCustomEnd}
                      options={HALF_HOUR_STRINGS.slice(1)}
                      onChange={setDefaultCustomEnd}
                    />
                    <InkButton
                      variant={bulkTextOpen ? 'primary' : 'secondary'}
                      size="xs"
                      onClick={() => setBulkTextOpen((v) => !v)}
                    >
                      <FileText className="h-3 w-3" strokeWidth={1.85} />
                      <span>{t('create.bulkTextBtn')}</span>
                    </InkButton>
                  </div>
                </div>

                {bulkTextOpen && (
                  <div className="border-b border-black/[0.06] bg-[#f7f8f5] px-3.5 py-3">
                    <textarea
                      rows={3}
                      value={bulkTextInput}
                      onChange={(e) => setBulkTextInput(e.target.value)}
                      placeholder={t('create.bulkTextPlaceholder')}
                      className="apple-input w-full resize-none px-3 py-2 text-[12.5px] leading-relaxed text-[#17161b] placeholder:text-[#8a8d87]"
                    />
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#5e605c] tabular-nums">
                        {bulkParsedSlots.length > 0
                          ? `${bulkParsedSlots
                              .slice(0, 2)
                              .map(
                                (s) =>
                                  `${formatDateShortJa(s.date, locale)}${s.start ? ` ${s.start}` : ''}`,
                              )
                              .join(' / ')}${bulkParsedSlots.length > 2 ? ` …` : ''}`
                          : t('create.bulkTextEmpty')}
                      </span>
                      <InkButton
                        variant="primary"
                        size="xs"
                        disabled={bulkParsedSlots.length === 0}
                        onClick={applyBulkParsedSlots}
                      >
                        {t('create.bulkTextApply', { count: bulkParsedSlots.length })}
                      </InkButton>
                    </div>
                  </div>
                )}

                {customSlots.length === 0 ? (
                  <p className="px-4 py-4 text-[12px] leading-relaxed text-[#8a8d87]">
                    {t('custom.editorEmptyHint')}
                  </p>
                ) : (
                  <div className="max-h-[260px] divide-y divide-black/[0.06] overflow-y-auto">
                    {customSlots.map((slot) => (
                      <div key={slot.id} className="space-y-1.5 px-3 py-2.5">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[12.5px] font-semibold text-[#17161b] tabular-nums">
                            {formatDateShortJa(slot.date, locale)}
                          </span>
                          <div className="flex items-center gap-1">
                            <GlassTimePicker
                              compact
                              align="end"
                              ariaLabel={t('create.startTime')}
                              value={slot.start ?? '19:00'}
                              options={HALF_HOUR_STRINGS.slice(0, 48)}
                              onChange={(v) => updateCustomSlot(slot.id, { start: v })}
                            />
                            <span className="text-[11px] text-[#8a8d87]">–</span>
                            <GlassTimePicker
                              compact
                              align="end"
                              ariaLabel={t('create.endTime')}
                              value={slot.end ?? '21:00'}
                              options={HALF_HOUR_STRINGS.slice(1)}
                              onChange={(v) => updateCustomSlot(slot.id, { end: v })}
                            />
                            <button
                              type="button"
                              title={t('custom.duplicateSameDay')}
                              onClick={() => addCustomSlotForDate(slot.date)}
                              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-[#f4f5f2] text-[#5e605c] hover:text-[#17161b]"
                            >
                              <Plus className="h-3 w-3" strokeWidth={2.2} />
                            </button>
                            <button
                              type="button"
                              aria-label={t('common.delete')}
                              onClick={() => removeCustomSlot(slot.id)}
                              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-[#f4f5f2] text-[#8a8d87] hover:text-[#cf3e36]"
                            >
                              <Minus className="h-3 w-3" strokeWidth={2.2} />
                            </button>
                          </div>
                        </div>
                        <input
                          type="text"
                          maxLength={32}
                          value={slot.label ?? ''}
                          onChange={(e) => updateCustomSlot(slot.id, { label: e.target.value })}
                          placeholder={t('custom.notePlaceholder')}
                          className="w-full rounded-lg bg-[#f4f5f2] px-2.5 py-1 text-[12px] text-[#17161b] placeholder:text-[#8a8d87] focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Memo */}
            <div>
              <label
                htmlFor="new-desc"
                className="mb-1.5 block text-[13px] font-medium text-[#17161b]"
              >
                {t('create.memoLabel')}
                <span className="ml-1.5 text-[12px] font-normal text-[#8a8d87]">
                  {t('common.optional')}
                </span>
              </label>
              <textarea
                id="new-desc"
                rows={2}
                maxLength={400}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('create.memoPlaceholder')}
                className="apple-input w-full resize-none px-3.5 py-2.5 text-[14px] text-[#17161b] placeholder:text-[#8a8d87]"
              />
            </div>

            {/* Unified Apple Inset Grouped Disclosure Card (Cover, Privacy, Deadline, TimeZone, Passcode) */}
            <div className="apple-group-card">
              <button
                type="button"
                onClick={() => setAdvancedOpen((v) => !v)}
                aria-expanded={advancedOpen}
                className={`focus-ring flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-black/[0.018] ${
                  advancedOpen ? 'rounded-t-[20px]' : 'rounded-[20px]'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <SlidersHorizontal
                    className="h-4 w-4 shrink-0 text-[#5e605c]"
                    strokeWidth={1.75}
                  />
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-medium text-[#17161b]">
                      {t('create.advancedTitle')}
                    </div>
                    <div className="mt-0.5 truncate text-[11.5px] text-[#8a8d87] tabular-nums">
                      {advancedSummary}
                    </div>
                  </div>
                </div>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[#8a8d87] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    advancedOpen ? 'rotate-180 text-[#17161b]' : ''
                  }`}
                  strokeWidth={1.75}
                />
              </button>

              <div
                className={`accordion-grid ${
                  advancedOpen ? 'accordion-open' : 'accordion-closed'
                }`}
                onTransitionEnd={(e) => {
                  if (e.propertyName === 'grid-template-rows') {
                    if (advancedOpen) setAdvancedSettledOpen(true);
                  }
                }}
              >
                <div className={advancedSettledOpen ? 'overflow-visible' : 'overflow-hidden'}>
                  <div className="divide-y divide-black/[0.06] border-t border-black/[0.06]">
                    {/* Cover Image & Background Theme */}
                    <div className="px-4 py-3.5">
                      <CoverPicker
                        value={coverImage}
                        credit={coverCredit}
                        onChange={(nextUrl, nextCredit) => {
                          setCoverImage(nextUrl);
                          setCoverCredit(nextCredit ?? null);
                        }}
                        onToast={onToast}
                      />
                    </div>

                    {/* Linked Privacy Options: Show Results -> Anonymize (auto-hidden when results hidden!) */}
                    <div className="px-4 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-[13.5px] font-medium text-[#17161b]">
                            {t('create.showResultsTitle')}
                          </div>
                          <div className="mt-0.5 text-[11.5px] text-[#8a8d87]">
                            {t('create.showResultsDesc')}
                          </div>
                        </div>
                        <GooeySwitch
                          checked={showResultsToParticipants}
                          onCheckedChange={setShowResultsToParticipants}
                          aria-label={t('create.showResultsTitle')}
                        />
                      </div>

                      <div
                        className={`accordion-grid ${
                          showResultsToParticipants ? 'accordion-open' : 'accordion-closed'
                        }`}
                      >
                        <div className="overflow-hidden">
                          <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-[#f4f5f2] px-3 py-2.5">
                            <div>
                              <div className="text-[12.5px] font-medium text-[#17161b]">
                                {t('create.anonymizeTitle')}
                              </div>
                              <div className="mt-0.5 text-[11px] text-[#8a8d87]">
                                {t('create.anonymizeDesc')}
                              </div>
                            </div>
                            <GooeySwitch
                              checked={anonymizeResponses}
                              onCheckedChange={setAnonymizeResponses}
                              aria-label={t('create.anonymizeTitle')}
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Allow Multiple Responses per device */}
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <div>
                        <div className="text-[13.5px] font-medium text-[#17161b]">
                          {t('create.allowMultiTitle')}
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-[#8a8d87]">
                          {t('create.allowMultiDesc')}
                        </div>
                      </div>
                      <GooeySwitch
                        checked={allowMultipleResponses}
                        onCheckedChange={setAllowMultipleResponses}
                        aria-label={t('create.allowMultiTitle')}
                      />
                    </div>

                    {/* Allow Maybe */}
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <div>
                        <div className="text-[13.5px] font-medium text-[#17161b]">
                          {t('create.allowMaybeTitle')}
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-[#8a8d87]">
                          {t('create.allowMaybeDesc')}
                        </div>
                      </div>
                      <GooeySwitch
                        checked={allowMaybe}
                        onCheckedChange={setAllowMaybe}
                        aria-label={t('create.allowMaybeAria')}
                      />
                    </div>

                    {/* Allow ◎ Preferred top-choice voting */}
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <div>
                        <div className="text-[13.5px] font-medium text-[#17161b]">
                          {t('create.allowPreferredTitle')}
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-[#8a8d87]">
                          {t('create.allowPreferredDesc')}
                        </div>
                      </div>
                      <GooeySwitch
                        checked={allowPreferred}
                        onCheckedChange={setAllowPreferred}
                        aria-label={t('create.allowPreferredTitle')}
                      />
                    </div>

                    {/* Location / Meeting URL */}
                    <div className="px-4 py-3">
                      <label htmlFor="new-location" className="block">
                        <div className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-[#8a8d87]" strokeWidth={1.75} />
                          <span className="text-[13.5px] font-medium text-[#17161b]">
                            {t('create.locationLabel')}
                          </span>
                        </div>
                      </label>
                      <input
                        id="new-location"
                        type="text"
                        maxLength={200}
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        placeholder={t('create.locationPlaceholder')}
                        className="mt-2 w-full rounded-[12px] bg-[#f4f5f2] px-3 py-2 text-[13px] text-[#17161b] placeholder:text-[#8a8d87] focus:outline-none"
                      />
                    </div>

                    {/* Expected Members Roster */}
                    <div className="px-4 py-3">
                      <label htmlFor="new-members" className="block">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5 text-[#8a8d87]" strokeWidth={1.75} />
                            <span className="text-[13.5px] font-medium text-[#17161b]">
                              {t('create.expectedMembersTitle')}
                            </span>
                          </div>
                          {expectedMembers.length > 0 && (
                            <span className="rounded-full bg-[#ebedea] px-2 py-0.5 text-[11px] font-medium text-[#5e605c] tabular-nums">
                              {expectedMembers.length}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-[#8a8d87]">
                          {t('create.expectedMembersDesc')}
                        </div>
                      </label>
                      <textarea
                        id="new-members"
                        rows={2}
                        value={expectedMembersText}
                        onChange={(e) => setExpectedMembersText(e.target.value)}
                        placeholder={t('create.expectedMembersPlaceholder')}
                        className="mt-2 w-full resize-none rounded-[12px] bg-[#f4f5f2] px-3 py-2 text-[13px] text-[#17161b] placeholder:text-[#8a8d87] focus:outline-none"
                      />
                    </div>

                    {/* Per-slot Capacity Cap & Single-choice Booking Mode */}
                    <div className="px-4 py-3">
                      <div className="text-[13.5px] font-medium text-[#17161b]">
                        {t('create.capacityTitle')}
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-[#8a8d87]">
                        {t('create.capacityDesc')}
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-3 rounded-xl bg-[#f4f5f2] px-3 py-2">
                        <span className="text-[12.5px] font-medium text-[#17161b]">
                          {t('create.singleChoiceLabel')}
                        </span>
                        <GooeySwitch
                          checked={singleChoice}
                          onCheckedChange={setSingleChoice}
                          aria-label={t('create.singleChoiceLabel')}
                        />
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#f4f5f2] px-3 py-2">
                        <span className="text-[12.5px] font-medium text-[#17161b]">
                          {t('create.maxVotesLabel')}
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          {[null, 1, 2, 3, 5].map((cap) => {
                            const active = maxVotesPerSlot === cap;
                            return (
                              <button
                                key={String(cap)}
                                type="button"
                                onClick={() => setMaxVotesPerSlot(cap)}
                                className={`cursor-pointer rounded-full px-2.5 py-1 text-[11.5px] font-medium tabular-nums transition-colors ${
                                  active
                                    ? 'bg-[#17161b] text-[#fefffd]'
                                    : 'bg-[#fefffd] text-[#5e605c] hover:text-[#17161b]'
                                }`}
                              >
                                {cap === null ? t('create.maxVotesUnlimited') : `${cap}`}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Discord / Slack / Teams Webhook Notification */}
                    <div className="px-4 py-3">
                      <label htmlFor="new-webhook" className="block">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Bell className="h-3.5 w-3.5 text-[#8a8d87]" strokeWidth={1.75} />
                            <span className="text-[13.5px] font-medium text-[#17161b]">
                              {t('create.webhookTitle')}
                            </span>
                          </div>
                          {isEditMode && editingEvent?.hasWebhook && !webhookCleared && (
                            <button
                              type="button"
                              onClick={() => {
                                setWebhookCleared(true);
                                setWebhookUrl('');
                              }}
                              className="cursor-pointer text-[11px] font-medium text-[#cf3e36] hover:underline"
                            >
                              {t('cover.reset')}
                            </button>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-[#8a8d87]">
                          {isEditMode && editingEvent?.hasWebhook && !webhookCleared
                            ? t('create.webhookActive')
                            : t('create.webhookDesc')}
                        </div>
                      </label>
                      <input
                        id="new-webhook"
                        type="url"
                        maxLength={512}
                        value={webhookUrl}
                        onChange={(e) => {
                          setWebhookUrl(e.target.value);
                          if (e.target.value.trim()) setWebhookCleared(false);
                        }}
                        placeholder={t('create.webhookPlaceholder')}
                        className="mt-2 w-full rounded-[12px] bg-[#f4f5f2] px-3 py-2 text-[12.5px] text-[#17161b] placeholder:text-[#8a8d87] focus:outline-none"
                      />
                    </div>

                    {/* Event Timezone */}
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <Globe className="h-3.5 w-3.5 shrink-0 text-[#8a8d87]" strokeWidth={1.75} />
                        <span className="text-[13px] font-medium text-[#17161b]">
                          {t('create.timeZoneLabel')}
                        </span>
                      </div>
                      <select
                        value={timeZone}
                        onChange={(e) => setTimeZone(e.target.value)}
                        aria-label={t('create.timeZoneLabel')}
                        className="max-w-[190px] cursor-pointer rounded-xl bg-[#f4f5f2] px-2.5 py-1.5 text-[12px] font-medium text-[#17161b] focus:outline-none"
                      >
                        {tzOptions.map((tz) => (
                          <option key={tz} value={tz}>
                            {formatTimeZoneShort(tz)}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Main-calendar Deadline Date + Liquid Glass Deadline Time */}
                    <div className="px-4 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-medium text-[#17161b]">
                            {t('create.deadlineTitle')}
                          </div>
                          <div
                            className={`mt-0.5 text-[11.5px] tabular-nums ${
                              pickingDeadline
                                ? 'font-medium text-[#17161b]'
                                : deadlineValue
                                  ? 'font-medium text-[#5e605c]'
                                  : 'text-[#8a8d87]'
                            }`}
                          >
                            {pickingDeadline
                              ? t('create.deadlinePicking')
                              : deadlineValue
                                ? t('create.deadlineUntil', {
                                    deadline: formatDeadlineJa(deadlineValue, locale),
                                  })
                                : t('create.deadlineUnset')}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {deadlineDate && (
                            <button
                              type="button"
                              aria-label={t('create.deadlineClearAria')}
                              onClick={() => setDeadlineDate('')}
                              className="flex h-7 w-7 items-center justify-center rounded-full bg-black/[0.045] text-[#8a8d87] transition-colors hover:bg-black/[0.09] hover:text-[#17161b]"
                            >
                              <X className="h-3.5 w-3.5" strokeWidth={2} />
                            </button>
                          )}
                          <InkButton
                            variant={pickingDeadline ? 'primary' : 'secondary'}
                            size="xs"
                            aria-pressed={pickingDeadline}
                            aria-label={t('create.deadlinePickAria')}
                            onClick={togglePickingDeadline}
                          >
                            {pickingDeadline ? (
                              <>
                                <span className="h-1.5 w-1.5 rounded-full bg-[#e0524a]" />
                                <span>{t('create.deadlineDoneBtn')}</span>
                              </>
                            ) : deadlineDate ? (
                              <>
                                <span className="h-2 w-2 rounded-full bg-[#cf3e36]" />
                                <span className="tabular-nums">
                                  {formatDateShortJa(deadlineDate, locale)}
                                </span>
                              </>
                            ) : (
                              <>
                                <CalendarIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
                                <span>{t('create.deadlinePickBtn')}</span>
                              </>
                            )}
                          </InkButton>
                        </div>
                      </div>

                      {deadlineDate && (
                        <div className="mt-2.5 flex items-center justify-between gap-3 rounded-[12px] bg-[#f4f5f2] px-3 py-1.5">
                          <span className="text-[12px] font-medium text-[#5e605c]">
                            {t('create.deadlineTimeLabel')}
                          </span>
                          <GlassTimePicker
                            compact
                            align="end"
                            ariaLabel={t('create.deadlineTimeAria')}
                            value={deadlineTime}
                            options={DEADLINE_TIME_STRINGS}
                            onChange={setDeadlineTime}
                          />
                        </div>
                      )}

                      <div
                        className={`accordion-grid ${
                          pickingDeadline ? 'accordion-open' : 'accordion-closed'
                        }`}
                      >
                        <div className="overflow-hidden">
                          <div className="flex flex-wrap items-center gap-1.5 pt-2.5">
                            {deadlinePresets.map((preset) => {
                              const active = deadlineDate === preset.iso;
                              return (
                                <button
                                  key={preset.label}
                                  type="button"
                                  onClick={() => handleSelectDeadlineDate(preset.iso)}
                                  className={`rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-all duration-150 ${
                                    active
                                      ? 'bg-[#cf3e36] text-white'
                                      : 'bg-[#f4f5f2] text-[#5e605c] hover:bg-[#ebedea] hover:text-[#17161b]'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Optional Organizer Passcode */}
                    {!isEditMode && (
                      <div className="px-4 py-3">
                        <label htmlFor="new-passcode" className="block">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[13.5px] font-medium text-[#17161b]">
                              {t('create.passcodeTitle')}
                            </span>
                            <span className="text-[11.5px] font-normal text-[#8a8d87]">
                              {t('common.optional')}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11.5px] text-[#8a8d87]">
                            {t('create.passcodeDesc')}
                          </div>
                        </label>
                        <div className="mt-2.5 flex items-center gap-2 rounded-[12px] bg-[#f4f5f2] px-3 py-2">
                          <Lock
                            className="h-3.5 w-3.5 shrink-0 text-[#8a8d87]"
                            strokeWidth={1.75}
                          />
                          <input
                            id="new-passcode"
                            type={showPasscode ? 'text' : 'password'}
                            maxLength={32}
                            value={passcode}
                            onChange={(e) => setPasscode(e.target.value)}
                            placeholder={t('create.passcodePlaceholder')}
                            className="min-w-0 flex-1 bg-transparent text-[13px] text-[#17161b] placeholder:text-[#8a8d87] focus:outline-none"
                          />
                          {passcode.length > 0 && (
                            <button
                              type="button"
                              aria-label={
                                showPasscode
                                  ? t('create.passcodeHideAria')
                                  : t('create.passcodeShowAria')
                              }
                              onClick={() => setShowPasscode((v) => !v)}
                              className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8a8d87] hover:text-[#17161b]"
                            >
                              {showPasscode ? (
                                <EyeOff className="h-3.5 w-3.5" strokeWidth={1.75} />
                              ) : (
                                <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {isEditMode && editingEvent?.hasPasscode && !creatorToken && (
              <div className="apple-group-card px-4 py-3">
                <label htmlFor="edit-passcode" className="block">
                  <div className="text-[13px] font-medium text-[#17161b]">
                    {t('create.editPasscodeTitle')}
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-[#8a8d87]">
                    {t('create.editPasscodeDesc')}
                  </div>
                </label>
                <div className="mt-2 flex items-center gap-2 rounded-[12px] bg-[#f4f5f2] px-3 py-2">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-[#8a8d87]" strokeWidth={1.75} />
                  <input
                    id="edit-passcode"
                    type={showPasscode ? 'text' : 'password'}
                    maxLength={32}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder={t('create.editPasscodePlaceholder')}
                    className="min-w-0 flex-1 bg-transparent text-[13px] text-[#17161b] placeholder:text-[#8a8d87] focus:outline-none"
                  />
                </div>
              </div>
            )}

            </div>

            <div className="shrink-0 border-t border-[var(--hairline)] px-4 pt-3 pb-4 lg:px-[22px] lg:pt-3.5 lg:pb-5">
              <div className="flex items-center gap-2">
                {isEditMode && onCancelEdit && (
                  <InkButton variant="secondary" size="lg" onClick={onCancelEdit}>
                    {t('common.cancel')}
                  </InkButton>
                )}
                <InkButton
                  type="submit"
                  variant="primary"
                  size="lg"
                  disabled={submitting || !canSubmit}
                  className="flex-1"
                >
                  {submitting
                    ? isEditMode
                      ? t('create.submitSaving')
                      : t('create.submitCreating')
                    : isEditMode
                      ? t('create.submitSave')
                      : t('create.submitCreate')}
                </InkButton>
              </div>
              {!canSubmit && title.trim() && (
                <p className="mt-1.5 text-center text-[12px] text-[#8a8d87]">
                  {t('create.needCandidateHint')}
                </p>
              )}
            </div>
          </form>
        </aside>
      </div>
    </main>
  );
}

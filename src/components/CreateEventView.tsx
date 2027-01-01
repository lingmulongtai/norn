import { refreshGlass } from '@glass-hq/liquid-glass';
import {
  GlassButton,
  GlassGroup,
  GlassSwitch,
} from '@glass-hq/liquid-glass/react';
import {
  Calendar as CalendarIcon,
  ChevronDown,
  Eye,
  EyeOff,
  Globe,
  Lock,
  Minus,
  Plus,
  SlidersHorizontal,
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
  minutesToHHMM,
  parseIsoDate,
  toIsoDate,
} from '../lib/dates';
import { getDefaultPeriods, getPhotoPeriods, useI18n } from '../lib/i18n';
import type { ExternalCalendarEvent } from '../lib/icsParser';
import { useTheme } from '../lib/theme';
import type {
  Availability,
  CoverCredit,
  CustomSlotOption,
  PeriodOption,
  PollEvent,
  ResultsVisibility,
  ScheduleGranularity,
  TimeConfig,
} from '../types';
import { CalendarImportPanel } from './CalendarImportPanel';
import { CoverPicker } from './CoverPicker';
import { CustomSlotsGrid } from './CustomSlotsGrid';
import { GlassTimePicker } from './GlassTimePicker';
import { GooeyMorphCard, GooeyTabItem, GooeyTabs, type GooeyMorphItem } from './gooey';
import { LiquidCalendar } from './LiquidCalendar';
import { LiquidTimeGrid } from './LiquidTimeGrid';

interface CreateEventViewProps {
  headerSlot?: React.ReactNode;
  editingEvent?: PollEvent | null;
  creatorToken?: string;
  initialTemplate?: PollEvent | null;
  onClearTemplate?: () => void;
  onCoverPreviewChange?: (cover: string | null, credit?: CoverCredit | null) => void;
  onCreated?: (event: PollEvent, creatorToken: string) => void;
  onUpdated?: (event: PollEvent) => void;
  onCancelEdit?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onToast: (message: string) => void;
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

export function CreateEventView({
  headerSlot,
  editingEvent = null,
  creatorToken,
  initialTemplate = null,
  onClearTemplate,
  onCoverPreviewChange,
  onCreated,
  onUpdated,
  onCancelEdit,
  onDirtyChange,
  onToast,
}: CreateEventViewProps) {
  const { locale, t } = useI18n();
  const { resolved: theme } = useTheme();
  const isEditMode = Boolean(editingEvent);
  const seed = editingEvent ?? initialTemplate;
  const initialDeadline = splitDeadline(editingEvent?.deadline);
  const granularityLocked = Boolean(editingEvent && editingEvent.responseCount > 0);

  const primaryTint = theme === 'dark' ? '#f4f6f3' : '#17161b';
  const primaryColor = theme === 'dark' ? '#14151a' : '#fefffd';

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
  const [granularity, setGranularity] = useState<ScheduleGranularity>(
    () => seed?.granularity ?? 'date',
  );
  const [candidateMarks, setCandidateMarks] = useState<Record<string, Availability>>(() =>
    seed ? marksFromDates(seed.candidateDates) : {},
  );
  const [customSlots, setCustomSlots] = useState<CustomSlotOption[]>(() =>
    initialSeedCustomSlots.map((s) => ({ ...s })),
  );
  const [defaultCustomStart, setDefaultCustomStart] = useState('19:00');
  const [defaultCustomEnd, setDefaultCustomEnd] = useState('21:00');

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
  const [stepMinutes, setStepMinutes] = useState<30 | 60 | 120>(
    () => seed?.timeConfig.stepMinutes ?? 60,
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
  const scrollRafRef = useRef<number | null>(null);
  const handlePanelScroll = () => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      refreshGlass();
    });
  };
  const [advancedOpen, setAdvancedOpen] = useState(() =>
    Boolean(
      editingEvent?.deadline ||
        editingEvent?.coverImage ||
        (editingEvent?.resultsVisibility && editingEvent.resultsVisibility !== 'public'),
    ),
  );
  const [advancedSettledOpen, setAdvancedSettledOpen] = useState(() => advancedOpen);
  const [allowMaybe, setAllowMaybe] = useState(() => seed?.allowMaybe ?? true);
  const [deadlineDate, setDeadlineDate] = useState(() => initialDeadline.date);
  const [deadlineTime, setDeadlineTime] = useState(() => initialDeadline.time);
  const [pickingDeadline, setPickingDeadline] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [submitting, setSubmitting] = useState(false);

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
  }, [allowMaybe, resultsVisibility, coverImage, deadlineValue, passcode, isEditMode, locale, t]);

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
    setCandidateMarks(marksFromDates(nextSeed.candidateDates));
    setCustomSlots(nextCustom.map((s) => ({ ...s })));
    setStartMinute(nextSeed.timeConfig.startMinute);
    setEndMinute(nextSeed.timeConfig.endMinute);
    setStepMinutes(nextSeed.timeConfig.stepMinutes);
    setPeriods(nextPeriods.map((p) => ({ ...p })));
    setTimeZone(nextSeed.timeZone || getBrowserTimeZone());
    setAllowMaybe(nextSeed.allowMaybe);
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
      granularity: src?.granularity ?? 'date',
      dates: src ? [...src.candidateDates].sort() : [],
      startMinute: src?.timeConfig.startMinute ?? 10 * 60,
      endMinute: src?.timeConfig.endMinute ?? 21 * 60,
      stepMinutes: src?.timeConfig.stepMinutes ?? 60,
      periods: initialSeedPeriods,
      customSlots: initialSeedCustomSlots,
      timeZone: src?.timeZone || getBrowserTimeZone(),
      allowMaybe: src?.allowMaybe ?? true,
      deadline: dl.date ? `${dl.date}T${dl.time}` : '',
      resultsVisibility: src?.resultsVisibility ?? 'public',
      allowMultipleResponses: src?.allowMultipleResponses ?? true,
      coverImage: src?.coverImage ?? null,
      coverCredit: src?.coverCredit ?? null,
      passcode: '',
    });
  }, [editingEvent, initialTemplate, initialSeedTitle, initialSeedPeriods, initialSeedCustomSlots]);

  const currentSnapshot = useMemo(
    () =>
      JSON.stringify({
        title,
        description,
        granularity,
        dates: selectedDates,
        startMinute,
        endMinute,
        stepMinutes,
        periods,
        customSlots,
        timeZone,
        allowMaybe,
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
      granularity,
      selectedDates,
      startMinute,
      endMinute,
      stepMinutes,
      periods,
      customSlots,
      timeZone,
      allowMaybe,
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
    if (selectedDates.length > 0) {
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

  const quickMorphItems = useMemo<GooeyMorphItem[]>(() => {
    const allMonth = getMonthDates(month);
    const weekendSet = new Set(getMonthWeekends(month));
    const weekdays = allMonth.filter((d) => !weekendSet.has(d));
    const next7 = Array.from({ length: 7 }, (_, i) => addDaysFromToday(i));

    const items: GooeyMorphItem[] = [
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
  }, [month, selectedDates.length, customSlots.length, candidateMarks, t]);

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
    if (nextG === 'custom' && customSlots.length === 0 && Object.keys(candidateMarks).length > 0) {
      setCustomSlots(
        Object.keys(candidateMarks)
          .sort()
          .map((d) => ({
            id: makeCustomSlotId(),
            date: d,
            start: defaultCustomStart,
            end: defaultCustomEnd,
          })),
      );
    }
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
    (granularity === 'date' ||
      (granularity === 'custom' ? customSlots.length > 0 : selectedDates.length > 0));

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
    if (granularity !== 'date' && granularity !== 'custom' && selectedDates.length === 0) {
      onToast(t('create.toastNeedDates'));
      setLeftTab('dates');
      return;
    }
    setSubmitting(true);
    try {
      if (editingEvent) {
        const result = await updateEventApi(editingEvent.id, {
          title: title.trim(),
          description: description.trim(),
          granularity: granularityLocked ? undefined : granularity,
          timeConfig,
          candidateDates: selectedDates,
          defaultMonth: selectedDates[0]?.slice(0, 7) ?? month,
          timeZone,
          allowMaybe,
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
          timeConfig,
          candidateDates: selectedDates,
          defaultMonth: selectedDates[0]?.slice(0, 7) ?? month,
          timeZone,
          allowMaybe,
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
            onScroll={handlePanelScroll}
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
                  {t('create.dateModeHint')}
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

              {leftTab === 'dates' && !pickingDeadline && (
                <div className="ml-auto inline-flex items-center gap-2">
                  <GlassGroup spacing={6} className="hidden items-center gap-2 sm:inline-flex">
                    <GlassButton
                      type="button"
                      onClick={() => applyPreset(getMonthWeekends(month))}
                      className="text-[12px] font-medium"
                    >
                      {t('create.presetWeekends')}
                    </GlassButton>
                    <GlassButton
                      type="button"
                      onClick={() => applyPreset(getMonthDates(month))}
                      className="text-[12px] font-medium"
                    >
                      {t('create.presetAllMonth')}
                    </GlassButton>
                  </GlassGroup>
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

          {leftTab === 'dates' || granularity === 'date' || pickingDeadline ? (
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
          ) : (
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
          )}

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
            <div
              onScroll={handlePanelScroll}
              className="studio-scroll flex-1 space-y-4 px-4 py-4 lg:min-h-0 lg:overflow-y-auto lg:px-[22px] lg:py-4"
            >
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
                placeholder={t('create.titlePlaceholder')}
                className="apple-input w-full px-3.5 py-2.5 text-[14px] text-[#17161b] placeholder:text-[#8a8d87]"
              />
            </div>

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
                    onValueChange={(v) => setStepMinutes(Number(v) as 30 | 60 | 120)}
                  >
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
                  <GlassGroup spacing={4} className="inline-flex items-center gap-1.5">
                    <GlassButton
                      type="button"
                      style={
                        {
                          '--lg-button-height': '26px',
                          '--lg-button-padding': '10px',
                        } as React.CSSProperties
                      }
                      onClick={() => setPeriods(getDefaultPeriods(locale))}
                      className="text-[11.5px] font-medium"
                    >
                      {t('create.presetPeriodStandard')}
                    </GlassButton>
                    <GlassButton
                      type="button"
                      style={
                        {
                          '--lg-button-height': '26px',
                          '--lg-button-padding': '10px',
                        } as React.CSSProperties
                      }
                      onClick={() => setPeriods(getPhotoPeriods(locale))}
                      className="text-[11.5px] font-medium"
                    >
                      {t('create.presetPeriodPhoto')}
                    </GlassButton>
                  </GlassGroup>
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
                    <GlassButton
                      type="button"
                      style={
                        {
                          '--lg-button-height': '28px',
                          '--lg-button-padding': '11px',
                        } as React.CSSProperties
                      }
                      onClick={addPeriod}
                      className="text-[12px] font-medium"
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                      <span>{t('create.addPeriod')}</span>
                    </GlassButton>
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
                  <div className="flex items-center gap-1">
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
                  </div>
                </div>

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
                    refreshGlass();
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
                        <GlassSwitch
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
                            <GlassSwitch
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
                      <GlassSwitch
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
                      <GlassSwitch
                        checked={allowMaybe}
                        onCheckedChange={setAllowMaybe}
                        aria-label={t('create.allowMaybeAria')}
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
                          <GlassButton
                            type="button"
                            aria-pressed={pickingDeadline}
                            aria-label={t('create.deadlinePickAria')}
                            tint={pickingDeadline ? primaryTint : undefined}
                            style={
                              {
                                ...(pickingDeadline ? { color: primaryColor } : {}),
                                '--lg-button-height': '30px',
                                '--lg-button-padding': '11px',
                              } as React.CSSProperties
                            }
                            onClick={togglePickingDeadline}
                            className="text-[12px] font-medium"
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
                          </GlassButton>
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
                  <GlassButton
                    type="button"
                    style={{ '--lg-button-height': '42px' } as React.CSSProperties}
                    onClick={onCancelEdit}
                    className="shrink-0 text-[13.5px] font-medium"
                  >
                    {t('common.cancel')}
                  </GlassButton>
                )}
                <GlassButton
                  type="submit"
                  tint={primaryTint}
                  style={
                    {
                      color: primaryColor,
                      width: '100%',
                      '--lg-button-height': '42px',
                    } as React.CSSProperties
                  }
                  disabled={submitting || !canSubmit}
                  className="flex-1 text-[14px] font-medium"
                >
                  {submitting
                    ? isEditMode
                      ? t('create.submitSaving')
                      : t('create.submitCreating')
                    : isEditMode
                      ? t('create.submitSave')
                      : t('create.submitCreate')}
                </GlassButton>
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

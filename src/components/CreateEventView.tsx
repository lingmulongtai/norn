import { refreshGlass } from '@glass-hq/liquid-glass';
import {
  GlassButton,
  GlassGroup,
  GlassSegmented,
  GlassSegmentedItem,
  GlassSwitch,
} from '@glass-hq/liquid-glass/react';
import {
  Calendar as CalendarIcon,
  ChevronDown,
  Eye,
  EyeOff,
  Lock,
  Minus,
  Plus,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createEventApi, updateEventApi } from '../lib/api';
import {
  buildTimeRows,
  formatDateShortJa,
  formatDeadlineJa,
  formatDeadlineShortJa,
  getMonthDates,
  getMonthWeekends,
  minutesToHHMM,
  parseIsoDate,
  toIsoDate,
} from '../lib/dates';
import { getDefaultPeriods, getPhotoPeriods, useI18n } from '../lib/i18n';
import type {
  Availability,
  PeriodOption,
  PollEvent,
  ScheduleGranularity,
  TimeConfig,
} from '../types';
import { GlassTimePicker } from './GlassTimePicker';
import { LiquidCalendar } from './LiquidCalendar';
import { LiquidTimeGrid } from './LiquidTimeGrid';

interface CreateEventViewProps {
  editingEvent?: PollEvent | null;
  creatorToken?: string;
  initialTemplate?: PollEvent | null;
  onClearTemplate?: () => void;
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

export function CreateEventView({
  editingEvent = null,
  creatorToken,
  initialTemplate = null,
  onClearTemplate,
  onCreated,
  onUpdated,
  onCancelEdit,
  onDirtyChange,
  onToast,
}: CreateEventViewProps) {
  const { locale, t } = useI18n();
  const isEditMode = Boolean(editingEvent);
  const seed = editingEvent ?? initialTemplate;
  const initialDeadline = splitDeadline(editingEvent?.deadline);
  const granularityLocked = Boolean(editingEvent && editingEvent.responses.length > 0);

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

  // Preview tab when time/period granularity is selected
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

  // Advanced options
  const calendarSectionRef = useRef<HTMLElement | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(() => Boolean(editingEvent?.deadline));
  const [advancedSettledOpen, setAdvancedSettledOpen] = useState(() =>
    Boolean(editingEvent?.deadline),
  );
  const [allowMaybe, setAllowMaybe] = useState(() => seed?.allowMaybe ?? true);
  const [deadlineDate, setDeadlineDate] = useState(() => initialDeadline.date);
  const [deadlineTime, setDeadlineTime] = useState(() => initialDeadline.time);
  const [pickingDeadline, setPickingDeadline] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const deadlineValue = deadlineDate ? `${deadlineDate}T${deadlineTime}` : '';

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
    if (deadlineValue) {
      parts.push(
        t('create.summaryDeadline', {
          deadline: formatDeadlineShortJa(deadlineValue, locale),
        }),
      );
    }
    if (!isEditMode && passcode.trim()) parts.push(t('create.summaryPasscode'));
    return parts.join(' · ');
  }, [allowMaybe, deadlineValue, passcode, isEditMode, locale, t]);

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
    setInitialSeedTitle(nextTitle);
    setInitialSeedPeriods(nextPeriods);
    setMonth(nextSeed.defaultMonth);
    setTitle(nextTitle);
    setDescription(nextSeed.description);
    setGranularity(nextSeed.granularity);
    setCandidateMarks(marksFromDates(nextSeed.candidateDates));
    setStartMinute(nextSeed.timeConfig.startMinute);
    setEndMinute(nextSeed.timeConfig.endMinute);
    setStepMinutes(nextSeed.timeConfig.stepMinutes);
    setPeriods(nextPeriods.map((p) => ({ ...p })));
    setAllowMaybe(nextSeed.allowMaybe);
    if (editingEvent) {
      const dl = splitDeadline(editingEvent.deadline);
      setDeadlineDate(dl.date);
      setDeadlineTime(dl.time);
    }
    setLeftTab('dates');
    setPreviewMarks({});
  }, [editingEvent, initialTemplate]);

  const selectedDates = useMemo(
    () => Object.keys(candidateMarks).sort(),
    [candidateMarks],
  );

  const baselineSnapshot = useMemo(() => {
    const src = editingEvent ?? initialTemplate;
    const dl = splitDeadline(editingEvent?.deadline);
    const basePeriods = initialSeedPeriods.map((p) => ({
      id: p.id,
      label: p.label,
      start: p.start ?? '',
      end: p.end ?? '',
    }));
    return JSON.stringify({
      title: initialSeedTitle,
      description: src?.description ?? '',
      granularity: src?.granularity ?? 'date',
      dates: src ? [...src.candidateDates].sort() : [],
      startMinute: src?.timeConfig.startMinute ?? 10 * 60,
      endMinute: src?.timeConfig.endMinute ?? 21 * 60,
      stepMinutes: src?.timeConfig.stepMinutes ?? 60,
      periods: basePeriods,
      allowMaybe: src?.allowMaybe ?? true,
      deadline: dl.date ? `${dl.date}T${dl.time}` : '',
      passcode: '',
    });
  }, [editingEvent, initialTemplate, initialSeedTitle, initialSeedPeriods]);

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
        periods: periods.map((p) => ({
          id: p.id,
          label: p.label,
          start: p.start ?? '',
          end: p.end ?? '',
        })),
        allowMaybe,
        deadline: deadlineValue,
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
      allowMaybe,
      deadlineValue,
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
        // On narrow screens where calendar sits above the form, scroll calendar gently into view
        if (window.innerWidth < 1024) {
          calendarSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
      return next;
    });
  };

  const handleSelectDeadlineDate = (iso: string) => {
    setDeadlineDate(iso);
    if (iso) {
      setMonth(iso.slice(0, 7));
    }
  };

  const timeConfig: TimeConfig = useMemo(
    () => ({
      startMinute,
      endMinute: Math.max(startMinute + stepMinutes, endMinute),
      stepMinutes,
      periods,
    }),
    [startMinute, endMinute, stepMinutes, periods],
  );

  const slotCountPerDay = useMemo(() => {
    if (granularity === 'date') return 1;
    return buildTimeRows(granularity, timeConfig, locale).length;
  }, [granularity, timeConfig, locale]);

  const startHourOptions = useMemo(() => HOUR_STRINGS.slice(0, 23), []);
  const endHourOptions = useMemo(
    () => HOUR_STRINGS.filter((s) => hhmmToMinutes(s) > startMinute),
    [startMinute],
  );

  const applyPreset = (dates: string[]) => {
    const next = { ...candidateMarks };
    for (const d of dates) next[d] = 'ok';
    setCandidateMarks(next);
  };

  const removeCandidateDate = (iso: string) => {
    const next = { ...candidateMarks };
    delete next[iso];
    setCandidateMarks(next);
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
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      onToast(t('create.toastNeedTitle'));
      return;
    }
    if (granularity !== 'date' && selectedDates.length === 0) {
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
          allowMaybe,
          deadline: deadlineValue || null,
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
          allowMaybe,
          deadline: deadlineValue || null,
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
    <main className="mx-auto w-full max-w-[1060px] px-4 pt-1 pb-16 sm:px-8">
      <div className="flex flex-col items-start gap-8 lg:flex-row lg:gap-10">
        {/* Left: Double-Bezel Liquid Calendar (or Live Time-Grid Preview) */}
        <section ref={calendarSectionRef} className="w-full flex-1 lg:max-w-[616px]">
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 px-1">
            {pickingDeadline ? (
              <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#5e605c]">
                <span className="h-2 w-2 rounded-full bg-[#cf3e36]" />
                <span>{t('create.pickingDeadlineHint')}</span>
              </span>
            ) : granularity === 'date' ? (
              <span className="text-[13px] font-medium text-[#5e605c]">
                {t('create.dateModeHint')}
              </span>
            ) : (
              <GlassSegmented
                glass
                kind="tabs"
                aria-label={t('create.stepAria')}
                value={leftTab}
                onValueChange={(v) => setLeftTab(v as 'dates' | 'preview')}
              >
                <GlassSegmentedItem value="dates">{t('create.stepDates')}</GlassSegmentedItem>
                <GlassSegmentedItem value="preview">{t('create.stepPreview')}</GlassSegmentedItem>
              </GlassSegmented>
            )}

            {leftTab === 'dates' && !pickingDeadline && (
              <GlassGroup spacing={6} className="inline-flex items-center gap-2">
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
            )}
          </div>

          {leftTab === 'dates' || granularity === 'date' || pickingDeadline ? (
            <LiquidCalendar
              mode="create"
              month={month}
              onMonthChange={setMonth}
              marks={candidateMarks}
              onChangeMarks={setCandidateMarks}
              deadline={deadlineValue || null}
              pickingDeadline={pickingDeadline}
              onSelectDeadline={handleSelectDeadlineDate}
              onFinishPickingDeadline={() => setPickingDeadline(false)}
              statusText={
                selectedDates.length === 0
                  ? granularity === 'date'
                    ? t('create.statusAllDays')
                    : t('create.statusUnselected')
                  : t('create.statusSelectedDays', { count: selectedDates.length })
              }
              actionLabel={t('common.clear')}
              actionDisabled={selectedDates.length === 0}
              onAction={() => setCandidateMarks({})}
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
            />
          )}

          {/* Selected candidate date chips + summary */}
          <div className="mt-3.5 px-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#8a8d87]">
              <span>
                {pickingDeadline
                  ? t('create.captionDeadline')
                  : leftTab === 'preview'
                    ? t('create.captionPreview')
                    : t('create.captionDates')}
              </span>
              {selectedDates.length > 0 && granularity !== 'date' && (
                <span className="tabular-nums text-[#5e605c]">
                  {t('create.slotSummary', {
                    days: selectedDates.length,
                    perDay: slotCountPerDay,
                    total: selectedDates.length * slotCountPerDay,
                  })}
                </span>
              )}
            </div>

            {selectedDates.length > 0 && selectedDates.length <= 16 && (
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
          </div>
        </section>

        {/* Right: Apple-inspired Poll Creation / Edit Studio Form */}
        <aside className="w-full shrink-0 lg:w-[376px] lg:pt-0.5">
          <div className="border-b border-[var(--hairline)] pb-4">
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
                    count: editingEvent.responses.length,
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

          <form onSubmit={handleSubmit} className="space-y-4 pt-5">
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

            {/* Granularity mode selector — native @glass-hq/liquid-glass */}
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
                <GlassSegmented
                  aria-label={t('create.granularityLabel')}
                  value={granularity}
                  onValueChange={(v) => {
                    if (!granularityLocked) handleGranularityChange(v as ScheduleGranularity);
                  }}
                  className="w-full"
                >
                  <GlassSegmentedItem value="date">
                    {t('common.granularity.date')}
                  </GlassSegmentedItem>
                  <GlassSegmentedItem value="period">
                    {t('common.granularity.period')}
                  </GlassSegmentedItem>
                  <GlassSegmentedItem value="time">
                    {t('common.granularity.time')}
                  </GlassSegmentedItem>
                </GlassSegmented>
              </div>
            </div>

            {/* Time-slot settings: Apple Inset Grouped + OS-independent Liquid Glass Time Pickers */}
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
                  <GlassSegmented
                    aria-label={t('create.stepLabel')}
                    value={String(stepMinutes)}
                    onValueChange={(v) => setStepMinutes(Number(v) as 30 | 60 | 120)}
                  >
                    <GlassSegmentedItem value="30">{t('create.step30')}</GlassSegmentedItem>
                    <GlassSegmentedItem value="60">{t('create.step60')}</GlassSegmentedItem>
                    <GlassSegmentedItem value="120">{t('create.step120')}</GlassSegmentedItem>
                  </GlassSegmented>
                </div>
              </div>
            )}

            {/* Period settings: Apple Inset Grouped List + Liquid Glass Time Pickers */}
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
                    <div
                      key={p.id}
                      className="flex items-center gap-1.5 px-3 py-2"
                    >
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

            {/* Unified Apple Inset Grouped Disclosure Card with Spring Accordion */}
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
                    {/* Row 1: Allow Maybe */}
                    <div
                      className={`flex items-center justify-between gap-3 px-4 py-3 transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        advancedOpen
                          ? 'translate-y-0 opacity-100 delay-[20ms]'
                          : '-translate-y-1.5 opacity-0 delay-0'
                      }`}
                    >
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

                    {/* Row 2: Main-calendar Deadline Date + Liquid Glass Deadline Time */}
                    <div
                      className={`px-4 py-3 transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        advancedOpen
                          ? 'translate-y-0 opacity-100 delay-[60ms]'
                          : '-translate-y-1.5 opacity-0 delay-0'
                      }`}
                    >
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
                            tint={pickingDeadline ? '#17161b' : undefined}
                            style={
                              {
                                ...(pickingDeadline ? { color: '#fefffd' } : {}),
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

                      {/* Deadline Time row (OS-independent Liquid Glass picker) once a date is chosen */}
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

                      {/* Subtle 1-tap shortcuts smoothly revealed while picking deadline */}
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
                                      ? 'bg-[#cf3e36] text-[#fefffd]'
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

                    {/* Row 3: Inline Apple Passcode Row (creation only; edit prompts below only if needed) */}
                    {!isEditMode && (
                      <div
                        className={`px-4 py-3 transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          advancedOpen
                            ? 'translate-y-0 opacity-100 delay-[100ms]'
                            : '-translate-y-1.5 opacity-0 delay-0'
                        }`}
                      >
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
                        <div className="mt-2.5 flex items-center gap-2 rounded-[12px] bg-[#f4f5f2] px-3 py-2 transition-all focus-within:bg-[#fefffd] focus-within:shadow-[0_0_0_2px_rgba(23,22,27,0.12),inset_0_0_0_1px_rgba(23,22,27,0.22)]">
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
                              className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8a8d87] transition-colors hover:bg-black/[0.06] hover:text-[#17161b]"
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
                <div className="mt-2 flex items-center gap-2 rounded-[12px] bg-[#f4f5f2] px-3 py-2 focus-within:bg-[#fefffd] focus-within:shadow-[0_0_0_2px_rgba(23,22,27,0.12),inset_0_0_0_1px_rgba(23,22,27,0.22)]">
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

            <div className="flex items-center gap-2 pt-1">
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
                tint="#17161b"
                style={
                  {
                    color: '#fefffd',
                    width: '100%',
                    '--lg-button-height': '42px',
                  } as React.CSSProperties
                }
                disabled={
                  submitting ||
                  !title.trim() ||
                  (granularity !== 'date' && selectedDates.length === 0)
                }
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
            {granularity !== 'date' && selectedDates.length === 0 && (
              <p className="mt-1.5 text-center text-[12px] text-[#8a8d87]">
                {t('create.needCandidateHint')}
              </p>
            )}
          </form>
        </aside>
      </div>
    </main>
  );
}

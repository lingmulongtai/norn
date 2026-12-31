import {
  GlassButton,
  GlassGroup,
  GlassSegmented,
  GlassSegmentedItem,
  GlassSwitch,
} from '@glass-hq/liquid-glass/react';
import { ChevronDown, Eye, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { createEventApi } from '../lib/api';
import {
  buildTimeRows,
  formatDateShortJa,
  getMonthDates,
  getMonthWeekends,
  minutesToHHMM,
} from '../lib/dates';
import { getSavedIdentity } from '../lib/localHistory';
import {
  DEFAULT_PERIODS,
  PHOTO_PERIODS,
  type Availability,
  type PeriodOption,
  type PollEvent,
  type PollSummary,
  type ScheduleGranularity,
  type TimeConfig,
} from '../types';
import { LiquidCalendar } from './LiquidCalendar';
import { LiquidTimeGrid } from './LiquidTimeGrid';

interface CreateEventViewProps {
  events: PollSummary[];
  onCreated: (event: PollEvent) => void;
  onSelectEvent: (id: string, view?: 'answer' | 'results') => void;
  onToast: (message: string) => void;
}

const HOUR_OPTIONS = Array.from({ length: 25 }, (_, i) => i * 60);

function granularityLabel(g: ScheduleGranularity): string {
  if (g === 'time') return '時間刻み';
  if (g === 'period') return '時間帯';
  return '日単位';
}

export function CreateEventView({
  events,
  onCreated,
  onSelectEvent,
  onToast,
}: CreateEventViewProps) {
  const [month, setMonth] = useState<string>('2027-03');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [granularity, setGranularity] = useState<ScheduleGranularity>('date');

  // Candidate dates selected on the liquid calendar (seeded with 3 classic days so liquid feel is immediate!)
  const [candidateMarks, setCandidateMarks] = useState<Record<string, Availability>>({
    '2027-03-09': 'ok',
    '2027-03-10': 'ok',
    '2027-03-17': 'ok',
  });

  // Preview tab when time/period granularity is selected
  const [leftTab, setLeftTab] = useState<'dates' | 'preview'>('dates');
  const [previewMarks, setPreviewMarks] = useState<Record<string, Availability>>({});

  // Time configuration
  const [startMinute, setStartMinute] = useState<number>(10 * 60);
  const [endMinute, setEndMinute] = useState<number>(21 * 60);
  const [stepMinutes, setStepMinutes] = useState<30 | 60 | 120>(60);
  const [periods, setPeriods] = useState<PeriodOption[]>(DEFAULT_PERIODS);

  // Advanced options
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [allowMaybe, setAllowMaybe] = useState(true);
  const [deadline, setDeadline] = useState('');
  const [passcode, setPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectedDates = useMemo(
    () => Object.keys(candidateMarks).sort(),
    [candidateMarks],
  );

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
    return buildTimeRows(granularity, timeConfig).length;
  }, [granularity, timeConfig]);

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
      { id: `p-${Date.now().toString(36).slice(-4)}`, label: '追加枠', start: '19:00', end: '22:00' },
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
      onToast('イベント名を入力してください');
      return;
    }
    if (granularity !== 'date' && selectedDates.length === 0) {
      onToast('時間指定モードでは候補日を1日以上選んでください');
      setLeftTab('dates');
      return;
    }
    setSubmitting(true);
    try {
      const ev = await createEventApi({
        title: title.trim(),
        description: description.trim(),
        granularity,
        timeConfig,
        candidateDates: selectedDates,
        defaultMonth: selectedDates[0]?.slice(0, 7) ?? month,
        allowMaybe,
        deadline: deadline || null,
        passcode: passcode.trim() || undefined,
      });
      onToast('アンケートを作成しました');
      onCreated(ev);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '作成に失敗しました');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-[1060px] px-4 pb-14 sm:px-8">
      <div className="flex flex-col items-start gap-8 lg:flex-row lg:gap-10">
        {/* Left: Double-Bezel Liquid Calendar (or Live Time-Grid Preview) */}
        <section className="w-full flex-1 lg:max-w-[616px]">
          {/* Control strip above bezel card */}
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 px-1">
            {granularity === 'date' ? (
              <span className="text-[13px] font-medium text-[#5e605c]">
                候補日をなぞって選択（未選択なら全日自由）
              </span>
            ) : (
              <GlassSegmented
                glass
                kind="tabs"
                aria-label="作成ステップ"
                value={leftTab}
                onValueChange={(v) => setLeftTab(v as 'dates' | 'preview')}
              >
                <GlassSegmentedItem value="dates">1. 候補日を選ぶ</GlassSegmentedItem>
                <GlassSegmentedItem value="preview">2. 時間枠プレビュー</GlassSegmentedItem>
              </GlassSegmented>
            )}

            {leftTab === 'dates' && (
              <GlassGroup spacing={6} className="inline-flex items-center gap-2">
                <GlassButton
                  type="button"
                  onClick={() => applyPreset(getMonthWeekends(month))}
                  className="text-[12px] font-medium"
                >
                  この月の土日
                </GlassButton>
                <GlassButton
                  type="button"
                  onClick={() => applyPreset(getMonthDates(month))}
                  className="text-[12px] font-medium"
                >
                  この月すべて
                </GlassButton>
              </GlassGroup>
            )}
          </div>

          {leftTab === 'dates' || granularity === 'date' ? (
            <LiquidCalendar
              mode="create"
              month={month}
              onMonthChange={setMonth}
              marks={candidateMarks}
              onChangeMarks={setCandidateMarks}
              statusText={
                selectedDates.length === 0
                  ? granularity === 'date'
                    ? '全日対象'
                    : '未選択'
                  : `${selectedDates.length}日を候補`
              }
              actionLabel="クリア"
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
              statusText="試し塗りプレビュー"
              actionLabel="クリア"
              actionDisabled={Object.keys(previewMarks).length === 0}
              onAction={() => setPreviewMarks({})}
            />
          )}

          {/* Selected candidate date chips + summary */}
          <div className="mt-3.5 px-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#8a8d87]">
              <span>
                {leftTab === 'preview'
                  ? '回答者に見せる時間枠をそのままなぞって試せます'
                  : 'ドラッグで連続選択 · 月を切り替えて複数月の候補日も追加可能'}
              </span>
              {selectedDates.length > 0 && granularity !== 'date' && (
                <span className="tabular-nums text-[#5e605c]">
                  {selectedDates.length}日 × {slotCountPerDay}枠 ={' '}
                  {selectedDates.length * slotCountPerDay}枠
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
                    className="focus-ring inline-flex items-center gap-1 rounded-full bg-[#ebedea] px-2.5 py-1 text-[12px] text-[#17161b] tabular-nums transition-colors hover:bg-[#e1e4df]"
                  >
                    <span>{formatDateShortJa(iso)}</span>
                    <X className="h-3 w-3 text-[#8a8d87]" strokeWidth={1.75} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right: Poll Creation Studio Form */}
        <aside className="w-full shrink-0 lg:w-[364px] lg:pt-1">
          <div className="border-b border-[var(--hairline)] pb-4">
            <div className="mb-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] text-[#8a8d87]">
              <span className="font-semibold tracking-[-0.015em] text-[#17161b]">
                norn
              </span>
              <span aria-hidden="true">·</span>
              <span>スケジューリング・日程調整アプリ</span>
              <span aria-hidden="true">·</span>
              <a
                href="https://github.com/lingmulongtai"
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-[#17161b]"
              >
                by lingmulongtai
              </a>
            </div>
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[#17161b]">
              新しい日程調整を作る
            </h1>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#5e605c]">
              なぞって選ぶ、登録不要の日程調整。日単位でも時間帯・時間刻みでもすぐ発行できます。
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 pt-5">
            <div>
              <label
                htmlFor="new-title"
                className="mb-1.5 block text-[13px] font-medium text-[#17161b]"
              >
                イベント名
              </label>
              <input
                id="new-title"
                type="text"
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例：春の撮影会 / 展示打ち合わせ"
                className="focus-ring w-full rounded-xl border border-[var(--hairline-strong)] bg-[#fefffd] px-3.5 py-2.5 text-[14px] text-[#17161b] placeholder:text-[#8a8d87]"
              />
            </div>

            {/* Granularity mode selector — authentic @glass-hq/liquid-glass */}
            <div>
              <div className="mb-1.5 text-[13px] font-medium text-[#17161b]">
                回答の粒度
              </div>
              <GlassSegmented
                aria-label="回答の粒度"
                value={granularity}
                onValueChange={(v) => handleGranularityChange(v as ScheduleGranularity)}
                className="w-full"
              >
                <GlassSegmentedItem value="date">日単位</GlassSegmentedItem>
                <GlassSegmentedItem value="period">時間帯</GlassSegmentedItem>
                <GlassSegmentedItem value="time">時間刻み</GlassSegmentedItem>
              </GlassSegmented>
            </div>

            {/* Time-slot settings when 'time' */}
            {granularity === 'time' && (
              <div className="space-y-3 rounded-2xl border border-[var(--hairline)] bg-[#fefffd] p-3.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="time-start"
                      className="mb-1 block text-[12px] font-medium text-[#5e605c]"
                    >
                      開始時刻
                    </label>
                    <select
                      id="time-start"
                      value={startMinute}
                      onChange={(e) => {
                        const nextStart = Number(e.target.value);
                        setStartMinute(nextStart);
                        if (endMinute <= nextStart) {
                          setEndMinute(Math.min(24 * 60, nextStart + 180));
                        }
                      }}
                      className="focus-ring w-full rounded-xl border border-[var(--hairline-strong)] bg-[#f9fbf8] px-3 py-2 text-[13px] text-[#17161b] tabular-nums"
                    >
                      {HOUR_OPTIONS.slice(0, 23).map((m) => (
                        <option key={m} value={m}>
                          {minutesToHHMM(m)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="time-end"
                      className="mb-1 block text-[12px] font-medium text-[#5e605c]"
                    >
                      終了時刻
                    </label>
                    <select
                      id="time-end"
                      value={endMinute}
                      onChange={(e) => setEndMinute(Number(e.target.value))}
                      className="focus-ring w-full rounded-xl border border-[var(--hairline-strong)] bg-[#f9fbf8] px-3 py-2 text-[13px] text-[#17161b] tabular-nums"
                    >
                      {HOUR_OPTIONS.filter((m) => m > startMinute).map((m) => (
                        <option key={m} value={m}>
                          {minutesToHHMM(m)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-[12px] font-medium text-[#5e605c]">
                    時間の刻み
                  </div>
                  <GlassSegmented
                    aria-label="時間の刻み"
                    value={String(stepMinutes)}
                    onValueChange={(v) => setStepMinutes(Number(v) as 30 | 60 | 120)}
                    className="w-full"
                  >
                    <GlassSegmentedItem value="30">30分</GlassSegmentedItem>
                    <GlassSegmentedItem value="60">1時間</GlassSegmentedItem>
                    <GlassSegmentedItem value="120">2時間</GlassSegmentedItem>
                  </GlassSegmented>
                </div>
              </div>
            )}

            {/* Period settings when 'period' */}
            {granularity === 'period' && (
              <div className="space-y-3 rounded-2xl border border-[var(--hairline)] bg-[#fefffd] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-[12px] font-medium text-[#5e605c]">時間帯の枠</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPeriods(DEFAULT_PERIODS)}
                      className="rounded-full bg-[#ebedea] px-2.5 py-0.5 text-[11px] font-medium text-[#17161b] hover:bg-[#e1e4df]"
                    >
                      午前/午後/夜
                    </button>
                    <button
                      type="button"
                      onClick={() => setPeriods(PHOTO_PERIODS)}
                      className="rounded-full bg-[#ebedea] px-2.5 py-0.5 text-[11px] font-medium text-[#17161b] hover:bg-[#e1e4df]"
                    >
                      早朝/日中/夕景
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {periods.map((p, idx) => (
                    <div key={p.id} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={p.label}
                        maxLength={16}
                        onChange={(e) => updatePeriod(idx, { label: e.target.value })}
                        placeholder="枠名"
                        className="focus-ring min-w-0 flex-1 rounded-lg border border-[var(--hairline-strong)] bg-[#f9fbf8] px-2.5 py-1.5 text-[12.5px] text-[#17161b]"
                      />
                      <input
                        type="text"
                        value={p.start ?? ''}
                        maxLength={5}
                        onChange={(e) => updatePeriod(idx, { start: e.target.value })}
                        placeholder="09:00"
                        className="focus-ring w-[58px] rounded-lg border border-[var(--hairline-strong)] bg-[#f9fbf8] px-2 py-1.5 text-center text-[12px] text-[#5e605c] tabular-nums"
                      />
                      <span className="text-[11px] text-[#8a8d87]">–</span>
                      <input
                        type="text"
                        value={p.end ?? ''}
                        maxLength={5}
                        onChange={(e) => updatePeriod(idx, { end: e.target.value })}
                        placeholder="12:00"
                        className="focus-ring w-[58px] rounded-lg border border-[var(--hairline-strong)] bg-[#f9fbf8] px-2 py-1.5 text-center text-[12px] text-[#5e605c] tabular-nums"
                      />
                      {periods.length > 2 && (
                        <button
                          type="button"
                          aria-label="枠を削除"
                          onClick={() => removePeriod(idx)}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#8a8d87] hover:bg-[#ebedea] hover:text-[#17161b]"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {periods.length < 6 && (
                  <button
                    type="button"
                    onClick={addPeriod}
                    className="focus-ring inline-flex items-center gap-1 text-[12px] font-medium text-[#5e605c] hover:text-[#17161b]"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>時間帯を追加</span>
                  </button>
                )}
              </div>
            )}

            <div>
              <label
                htmlFor="new-desc"
                className="mb-1.5 block text-[13px] font-medium text-[#17161b]"
              >
                メモ・集合目安
                <span className="ml-1.5 text-[12px] font-normal text-[#8a8d87]">任意</span>
              </label>
              <textarea
                id="new-desc"
                rows={2}
                maxLength={400}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="場所や持ち物、所要時間など"
                className="focus-ring w-full resize-none rounded-xl border border-[var(--hairline-strong)] bg-[#fefffd] px-3.5 py-2 text-[14px] text-[#17161b] placeholder:text-[#8a8d87]"
              />
            </div>

            {/* Collapsible advanced options */}
            <div className="border-t border-[var(--hairline)] pt-3">
              <button
                type="button"
                onClick={() => setAdvancedOpen((v) => !v)}
                aria-expanded={advancedOpen}
                className="focus-ring flex w-full items-center justify-between py-1 text-[13px] font-medium text-[#5e605c] hover:text-[#17161b]"
              >
                <span>詳細オプション（△許可・締切・パスコード）</span>
                <ChevronDown
                  className={`h-4 w-4 transition-transform duration-150 ${
                    advancedOpen ? 'rotate-180' : ''
                  }`}
                  strokeWidth={1.75}
                />
              </button>

              {advancedOpen && (
                <div className="mt-3 space-y-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[13px] text-[#17161b]">
                      「△ 調整可」の回答を許可する
                    </span>
                    <GlassSwitch
                      checked={allowMaybe}
                      onCheckedChange={setAllowMaybe}
                      aria-label="調整可の回答を許可する"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="new-deadline"
                      className="mb-1 block text-[12px] font-medium text-[#5e605c]"
                    >
                      回答締切日（任意）
                    </label>
                    <input
                      id="new-deadline"
                      type="date"
                      value={deadline}
                      onChange={(e) => setDeadline(e.target.value)}
                      className="focus-ring w-full rounded-xl border border-[var(--hairline-strong)] bg-[#fefffd] px-3 py-2 text-[13px] text-[#17161b] tabular-nums"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="new-passcode"
                      className="mb-1 block text-[12px] font-medium text-[#5e605c]"
                    >
                      幹事パスコード（任意・締切や決定の保護）
                    </label>
                    <input
                      id="new-passcode"
                      type="password"
                      maxLength={32}
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      placeholder="未設定なら誰でも決定・締切可能"
                      className="focus-ring w-full rounded-xl border border-[var(--hairline-strong)] bg-[#fefffd] px-3 py-2 text-[13px] text-[#17161b] placeholder:text-[#8a8d87]"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="pt-1">
              <GlassButton
                type="submit"
                tint="#17161b"
                style={
                  {
                    color: '#fefffd',
                    width: '100%',
                    '--lg-button-height': '40px',
                  } as React.CSSProperties
                }
                disabled={
                  submitting ||
                  !title.trim() ||
                  (granularity !== 'date' && selectedDates.length === 0)
                }
                className="text-[14px] font-medium"
              >
                {submitting ? '作成中...' : 'アンケートを作成する'}
              </GlassButton>
              {granularity !== 'date' && selectedDates.length === 0 && (
                <p className="mt-1.5 text-center text-[12px] text-[#8a8d87]">
                  左のカレンダーで候補日を1日以上選んでください
                </p>
              )}
            </div>
          </form>
        </aside>
      </div>

      {/* Existing & Sample Polls strip — direct access to Answer, Results-only, or Self-Edit */}
      {events.length > 0 && (
        <section className="mt-14 border-t border-[var(--hairline)] pt-8">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[#17161b]">
              作成済みの日程調整
            </h2>
            <span className="text-[12px] text-[#8a8d87] tabular-nums">
              {events.length}件
            </span>
          </div>

          <div className="divide-y divide-[var(--hairline)] border-t border-b border-[var(--hairline)]">
            {events.map((ev) => {
              const mine = getSavedIdentity(ev.id);
              return (
                <div
                  key={ev.id}
                  className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectEvent(ev.id, 'answer')}
                        className="focus-ring truncate text-left text-[15px] font-medium text-[#17161b] hover:underline"
                      >
                        {ev.title}
                      </button>
                      <span className="rounded-full bg-[#ebedea] px-2.5 py-0.5 text-[11px] font-medium text-[#5e605c]">
                        {granularityLabel(ev.granularity)}
                      </span>
                      {mine && (
                        <span className="rounded-full border border-[var(--hairline-strong)] px-2.5 py-0.5 text-[11px] text-[#5e605c]">
                          {mine.name} で回答済
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[12px] text-[#8a8d87] tabular-nums">
                      <span>{ev.responseCount}人が回答</span>
                      {ev.candidateCount > 0 && (
                        <>
                          <span>·</span>
                          <span>候補{ev.candidateCount}日</span>
                        </>
                      )}
                      {ev.closed && (
                        <>
                          <span>·</span>
                          <span>締切済</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <GlassButton
                      type="button"
                      onClick={() => onSelectEvent(ev.id, 'results')}
                      className="text-[12.5px] font-medium"
                    >
                      <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>結果を見る</span>
                    </GlassButton>
                    <GlassButton
                      type="button"
                      tint="#17161b"
                      style={{ color: '#fefffd' }}
                      onClick={() => onSelectEvent(ev.id, 'answer')}
                      className="text-[12.5px] font-medium"
                    >
                      <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{mine ? '回答を編集' : '回答する'}</span>
                    </GlassButton>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </main>
  );
}

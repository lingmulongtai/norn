import { refreshGlass } from '@glass-hq/liquid-glass';
import {
  GlassButton,
  GlassSegmented,
  GlassSegmentedItem,
  GlassSwitch,
} from '@glass-hq/liquid-glass/react';
import {
  Calendar,
  Check,
  ChevronDown,
  FileUp,
  HelpCircle,
  Link2,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  buildSampleCalendarEvents,
  fetchGoogleCalendarEvents,
  fetchIcalFromUrl,
  getEventCalendarWindow,
  getGoogleClientId,
  getSavedIcalUrl,
  setCustomGoogleClientId,
  setSavedIcalUrl,
} from '../lib/calendarSync';
import { parseIcsText, type ExternalCalendarEvent } from '../lib/icsParser';
import type { PollEvent } from '../types';

interface CalendarImportPanelProps {
  event: PollEvent;
  importedEvents: ExternalCalendarEvent[];
  sourceLabel: string | null;
  bufferMinutes: number;
  treatAllDayAsBusy: boolean;
  onChangeBuffer: (mins: number) => void;
  onChangeTreatAllDay: (v: boolean) => void;
  onEventsLoaded: (events: ExternalCalendarEvent[], sourceLabel: string) => void;
  onClearImported: () => void;
  onAutoFillFree: () => void;
  onPruneBusy: () => void;
  onToast: (message: string) => void;
}

type SourceTab = 'ical' | 'file' | 'sample';

export function CalendarImportPanel({
  event,
  importedEvents,
  sourceLabel,
  bufferMinutes,
  treatAllDayAsBusy,
  onChangeBuffer,
  onChangeTreatAllDay,
  onEventsLoaded,
  onClearImported,
  onAutoFillFree,
  onPruneBusy,
  onToast,
}: CalendarImportPanelProps) {
  const [open, setOpen] = useState(false);
  const [settledOpen, setSettledOpen] = useState(false);
  const [tab, setTab] = useState<SourceTab>('ical');

  useEffect(() => {
    if (!open) {
      setSettledOpen(false);
    }
  }, [open]);
  const [icalUrl, setIcalUrl] = useState<string>(() => getSavedIcalUrl());
  const [googleClientId, setGoogleClientId] = useState<string>(() => getGoogleClientId());
  const [showOauthConfig, setShowOauthConfig] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [busyLoading, setBusyLoading] = useState(false);
  const [draggingFile, setDraggingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const hasImported = importedEvents.length > 0;

  const handleLoadIcalUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!icalUrl.trim()) {
      onToast('iCal URLを入力してください');
      return;
    }
    setBusyLoading(true);
    try {
      const { startMs, endMs } = getEventCalendarWindow(event);
      const parsed = await fetchIcalFromUrl(icalUrl, startMs, endMs);
      setSavedIcalUrl(icalUrl);
      onEventsLoaded(parsed, 'iCal URL');
      onToast(`${parsed.length}件の予定を読み込みました`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '読み込みに失敗しました');
    } finally {
      setBusyLoading(false);
    }
  };

  const handleGoogleOauth = async () => {
    const cid = googleClientId.trim();
    if (!cid) {
      setShowOauthConfig(true);
      onToast('Google OAuthクライアントIDを設定するか、下のiCal URLを使ってください');
      return;
    }
    setBusyLoading(true);
    try {
      setCustomGoogleClientId(cid);
      const { startMs, endMs } = getEventCalendarWindow(event);
      const parsed = await fetchGoogleCalendarEvents(cid, startMs, endMs);
      onEventsLoaded(parsed, 'Googleカレンダー');
      onToast(`Googleカレンダーから${parsed.length}件読み込みました`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Google連携に失敗しました');
    } finally {
      setBusyLoading(false);
    }
  };

  const handleIcsFile = async (file: File) => {
    if (!file) return;
    setBusyLoading(true);
    try {
      const text = await file.text();
      if (!text.includes('BEGIN:VCALENDAR')) {
        onToast('有効な .ics ファイルではありません');
        return;
      }
      const { startMs, endMs } = getEventCalendarWindow(event);
      const parsed = parseIcsText(text, startMs, endMs, file.name);
      onEventsLoaded(parsed, file.name);
      onToast(`${file.name} から${parsed.length}件読み込みました`);
    } catch {
      onToast('ファイルの読み込みに失敗しました');
    } finally {
      setBusyLoading(false);
    }
  };

  const handleLoadSample = () => {
    const sample = buildSampleCalendarEvents(event);
    onEventsLoaded(sample, 'サンプル予定');
    onToast(`サンプル予定（${sample.length}件）を読み込みました`);
  };

  return (
    <div className="apple-group-card mb-5">
      {/* Compact Header Toggle */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`focus-ring flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-black/[0.018] ${
          open ? 'rounded-t-[20px]' : 'rounded-[20px]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Calendar className="h-4 w-4 shrink-0 text-[#5e605c]" strokeWidth={1.75} />
          <div className="min-w-0">
            <div className="truncate text-[13px] font-medium text-[#17161b]">
              カレンダーから予定を読み込む
            </div>
            <div className="truncate text-[11px] text-[#8a8d87]">
              {hasImported
                ? `${sourceLabel ?? '連携中'} · ${importedEvents.length}件を表示中`
                : 'Google / Apple / Outlook の空き枠を自動反映'}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {hasImported && (
            <span className="h-2 w-2 rounded-full bg-[#b85d3b]" aria-hidden="true" />
          )}
          <ChevronDown
            className={`h-4 w-4 text-[#8a8d87] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              open ? 'rotate-180 text-[#17161b]' : ''
            }`}
            strokeWidth={1.75}
          />
        </div>
      </button>

      <div
        className={`accordion-grid ${open ? 'accordion-open' : 'accordion-closed'}`}
        onTransitionEnd={(e) => {
          if (e.propertyName === 'grid-template-rows') {
            if (open) setSettledOpen(true);
            refreshGlass();
          }
        }}
      >
        <div className={settledOpen ? 'overflow-visible' : 'overflow-hidden'}>
          <div
            className={`border-t border-[var(--hairline)] px-3.5 pt-3 pb-3.5 transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              open ? 'translate-y-0 opacity-100' : '-translate-y-1.5 opacity-0'
            }`}
          >
          {/* Native @glass-hq/liquid-glass Segmented Tabs */}
          <div className="mb-3">
            <GlassSegmented
              kind="tabs"
              aria-label="カレンダー読込元"
              value={tab}
              onValueChange={(v) => setTab(v as SourceTab)}
              className="w-full"
            >
              <GlassSegmentedItem value="ical">Google / iCal</GlassSegmentedItem>
              <GlassSegmentedItem value="file">.ics ファイル</GlassSegmentedItem>
              <GlassSegmentedItem value="sample">サンプル試用</GlassSegmentedItem>
            </GlassSegmented>
          </div>

          {tab === 'ical' && (
            <div className="space-y-3">
              {/* Primary 1-click Google OAuth sync */}
              <div>
                <div className="flex items-center gap-2">
                  <GlassButton
                    type="button"
                    tint="#17161b"
                    style={
                      {
                        color: '#fefffd',
                        width: '100%',
                        '--lg-button-height': '36px',
                      } as React.CSSProperties
                    }
                    disabled={busyLoading}
                    onClick={() => void handleGoogleOauth()}
                    className="flex-1 text-[12.5px] font-medium"
                  >
                    <Link2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                    <span>
                      {busyLoading ? 'Googleから取得中...' : 'Googleカレンダーと直接連携'}
                    </span>
                  </GlassButton>
                  {!import.meta.env.VITE_GOOGLE_CLIENT_ID && (
                    <button
                      type="button"
                      onClick={() => setShowOauthConfig((v) => !v)}
                      className="shrink-0 cursor-pointer text-[11px] text-[#8a8d87] hover:text-[#17161b]"
                    >
                      {googleClientId ? 'ID設定済' : 'ID設定'}
                    </button>
                  )}
                </div>

                {showOauthConfig && !import.meta.env.VITE_GOOGLE_CLIENT_ID && (
                  <div className="mt-2 space-y-1.5 rounded-xl bg-[#f4f5f2] p-2.5">
                    <label
                      htmlFor="google-cid-input"
                      className="block text-[11px] text-[#5e605c]"
                    >
                      Google OAuth 2.0 クライアントID（または VITE_GOOGLE_CLIENT_ID）
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        id="google-cid-input"
                        type="text"
                        value={googleClientId}
                        onChange={(e) => setGoogleClientId(e.target.value)}
                        placeholder="xxxx.apps.googleusercontent.com"
                        className="focus-ring min-w-0 flex-1 rounded-lg border border-[var(--hairline-strong)] bg-[#fefffd] px-2.5 py-1.5 text-[11.5px] text-[#17161b]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setCustomGoogleClientId(googleClientId);
                          setShowOauthConfig(false);
                          onToast('Google Client IDを保存しました');
                        }}
                        className="cursor-pointer rounded-lg bg-[#17161b] px-2.5 py-1.5 text-[11.5px] font-medium text-[#fefffd]"
                      >
                        保存
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Alternative: iCal URL for Google / Apple iCloud / Outlook */}
              <form
                onSubmit={handleLoadIcalUrl}
                className="space-y-2 border-t border-[var(--hairline)] pt-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="ical-url-input"
                    className="text-[12px] font-medium text-[#5e605c]"
                  >
                    または iCal URL（Apple / Outlook / Google）
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowGuide((v) => !v)}
                    className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#8a8d87] hover:text-[#17161b]"
                  >
                    <HelpCircle className="h-3 w-3" strokeWidth={1.75} />
                    <span>取得手順</span>
                  </button>
                </div>

                {showGuide && (
                  <ol className="space-y-1 rounded-xl bg-[#f4f5f2] px-3 py-2 text-[11.5px] leading-relaxed text-[#5e605c]">
                    <li>1. Googleカレンダー設定 → 対象カレンダーを選択</li>
                    <li>2.「カレンダーの統合」→「iCal形式の非公開アドレス」をコピー</li>
                    <li>3. 下の欄に貼って「読込」（Apple iCloudの webcal:// も対応）</li>
                  </ol>
                )}

                <div className="flex items-center gap-2">
                  <input
                    id="ical-url-input"
                    type="url"
                    value={icalUrl}
                    onChange={(e) => setIcalUrl(e.target.value)}
                    placeholder="https://calendar.google.com/.../basic.ics"
                    className="apple-input min-w-0 flex-1 px-3 py-2 text-[12.5px] text-[#17161b] placeholder:text-[#8a8d87]"
                  />
                  <GlassButton
                    type="submit"
                    disabled={busyLoading || !icalUrl.trim()}
                    className="shrink-0 text-[12px] font-medium"
                  >
                    {busyLoading ? '取得中' : '読込'}
                  </GlassButton>
                </div>
              </form>
            </div>
          )}

          {tab === 'file' && (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".ics,text/calendar"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleIcsFile(f);
                  e.target.value = '';
                }}
              />
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDraggingFile(true);
                }}
                onDragLeave={() => setDraggingFile(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDraggingFile(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleIcsFile(f);
                }}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`focus-ring flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
                  draggingFile
                    ? 'border-[#17161b] bg-[#ebedea]'
                    : 'border-[var(--hairline-strong)] bg-[#f9fbf8] hover:bg-[#f2f4f0]'
                }`}
              >
                <FileUp className="h-4 w-4 text-[#5e605c]" strokeWidth={1.75} />
                <div className="text-[12.5px] font-medium text-[#17161b]">
                  .ics ファイルをドロップまたは選択
                </div>
                <div className="text-[11px] text-[#8a8d87]">
                  Google / Apple / Outlook / 大学時間割に対応（繰り返し予定も解析）
                </div>
              </div>
            </div>
          )}

          {tab === 'sample' && (
            <div className="space-y-2.5">
              <p className="text-[12px] leading-relaxed text-[#5e605c]">
                実カレンダーを繋ぐ前に、授業・バイト・終日予定などのサンプル予定を重ね表示して自動入力の動きを試せます。
              </p>
              <GlassButton
                type="button"
                onClick={handleLoadSample}
                className="w-full text-[12.5px] font-medium"
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>サンプル予定を読み込んで試す</span>
              </GlassButton>
            </div>
          )}

          {/* Loaded Calendar Controls + One-Click Auto-Fill */}
          {hasImported && (
            <div className="mt-3.5 space-y-3 border-t border-[var(--hairline)] pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#17161b]">
                  <Check className="h-3.5 w-3.5 text-[#b85d3b]" strokeWidth={2} />
                  <span>
                    {sourceLabel} · {importedEvents.length}件取得
                  </span>
                </span>
                <button
                  type="button"
                  onClick={onClearImported}
                  className="inline-flex items-center gap-1 text-[11.5px] text-[#8a8d87] hover:text-[#17161b]"
                >
                  <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                  <span>解除</span>
                </button>
              </div>

              {/* Buffer & All-day options using native Liquid Glass controls */}
              <div className="space-y-2.5 rounded-xl bg-[#f4f5f2] px-3 py-2.5">
                {event.granularity !== 'date' && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] text-[#5e605c]">移動バッファ</span>
                    <GlassSegmented
                      aria-label="移動バッファ"
                      value={String(bufferMinutes)}
                      onValueChange={(v) => onChangeBuffer(Number(v))}
                    >
                      <GlassSegmentedItem value="0">なし</GlassSegmentedItem>
                      <GlassSegmentedItem value="30">30分</GlassSegmentedItem>
                      <GlassSegmentedItem value="60">60分</GlassSegmentedItem>
                    </GlassSegmented>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] text-[#5e605c]">終日予定も「予定あり」扱い</span>
                  <GlassSwitch
                    checked={treatAllDayAsBusy}
                    onCheckedChange={onChangeTreatAllDay}
                    aria-label="終日予定も予定あり扱い"
                  />
                </div>
              </div>

              {/* Auto-Fill Actions */}
              <div className="flex flex-wrap items-center gap-2">
                <GlassButton
                  type="button"
                  tint="#17161b"
                  style={{ color: '#fefffd' }}
                  onClick={onAutoFillFree}
                  className="flex-1 text-[12px] font-medium"
                >
                  <Wand2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>空き枠を自動で ○ にする</span>
                </GlassButton>
                <GlassButton
                  type="button"
                  onClick={onPruneBusy}
                  className="text-[12px] font-medium"
                >
                  予定ありを外す
                </GlassButton>
              </div>
            </div>
          )}

          <p className="mt-2.5 text-[11px] leading-snug text-[#8a8d87]">
            読み込んだ予定はこのブラウザ内だけで重ね表示され、他のメンバーには送信されません。
          </p>
          </div>
        </div>
      </div>
    </div>
  );
}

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
import { useI18n } from '../lib/i18n';
import { parseIcsText, type ExternalCalendarEvent } from '../lib/icsParser';
import { useTheme } from '../lib/theme';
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
  const { locale, t } = useI18n();
  const { resolved: theme } = useTheme();
  const primaryTint = theme === 'dark' ? '#f4f6f3' : '#17161b';
  const primaryColor = theme === 'dark' ? '#14151a' : '#fefffd';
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
      onToast(t('cal.toastNeedIcalUrl'));
      return;
    }
    setBusyLoading(true);
    try {
      const { startMs, endMs } = getEventCalendarWindow(event);
      const parsed = await fetchIcalFromUrl(icalUrl, startMs, endMs, locale);
      setSavedIcalUrl(icalUrl);
      onEventsLoaded(parsed, 'iCal URL');
      onToast(t('cal.toastLoadedEvents', { count: parsed.length }));
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('cal.toastLoadFailed'));
    } finally {
      setBusyLoading(false);
    }
  };

  const handleGoogleOauth = async () => {
    const cid = googleClientId.trim();
    if (!cid) {
      setShowOauthConfig(true);
      onToast(t('cal.toastNeedClientId'));
      return;
    }
    setBusyLoading(true);
    try {
      setCustomGoogleClientId(cid);
      const { startMs, endMs } = getEventCalendarWindow(event);
      const parsed = await fetchGoogleCalendarEvents(cid, startMs, endMs, locale);
      onEventsLoaded(parsed, t('cal.googleCalendarLabel'));
      onToast(t('cal.toastGoogleLoaded', { count: parsed.length }));
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('cal.toastGoogleFailed'));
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
        onToast(t('cal.toastInvalidIcs'));
        return;
      }
      const { startMs, endMs } = getEventCalendarWindow(event);
      const parsed = parseIcsText(
        text,
        startMs,
        endMs,
        file.name,
        t('cal.busyFallbackTitle'),
      );
      onEventsLoaded(parsed, file.name);
      onToast(t('cal.toastFileLoaded', { file: file.name, count: parsed.length }));
    } catch {
      onToast(t('cal.toastFileFailed'));
    } finally {
      setBusyLoading(false);
    }
  };

  const handleLoadSample = () => {
    const sample = buildSampleCalendarEvents(event, locale);
    onEventsLoaded(sample, t('cal.sampleSourceLabel'));
    onToast(t('cal.toastSampleLoaded', { count: sample.length }));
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
              {t('cal.title')}
            </div>
            <div className="truncate text-[11px] text-[#8a8d87]">
              {hasImported
                ? t('cal.subtitleLoaded', {
                    source: sourceLabel ?? t('cal.sourceFallback'),
                    count: importedEvents.length,
                  })
                : t('cal.subtitleEmpty')}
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
                aria-label={t('cal.sourceAria')}
                value={tab}
                onValueChange={(v) => setTab(v as SourceTab)}
                className="w-full"
              >
                <GlassSegmentedItem value="ical">{t('cal.tabIcal')}</GlassSegmentedItem>
                <GlassSegmentedItem value="file">{t('cal.tabFile')}</GlassSegmentedItem>
                <GlassSegmentedItem value="sample">{t('cal.tabSample')}</GlassSegmentedItem>
              </GlassSegmented>
            </div>

            {tab === 'ical' && (
              <div className="space-y-3">
                {/* Primary 1-click Google OAuth sync */}
                <div>
                  <div className="flex items-center gap-2">
                    <GlassButton
                      type="button"
                      tint={primaryTint}
                      style={
                        {
                          color: primaryColor,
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
                        {busyLoading ? t('cal.googleLoading') : t('cal.googleConnect')}
                      </span>
                    </GlassButton>
                    {!import.meta.env.VITE_GOOGLE_CLIENT_ID && (
                      <button
                        type="button"
                        onClick={() => setShowOauthConfig((v) => !v)}
                        className="shrink-0 cursor-pointer text-[11px] text-[#8a8d87] hover:text-[#17161b]"
                      >
                        {googleClientId ? t('cal.googleIdSet') : t('cal.googleIdBtn')}
                      </button>
                    )}
                  </div>

                  {showOauthConfig && !import.meta.env.VITE_GOOGLE_CLIENT_ID && (
                    <div className="mt-2 space-y-1.5 rounded-xl bg-[#f4f5f2] p-2.5">
                      <label
                        htmlFor="google-cid-input"
                        className="block text-[11px] text-[#5e605c]"
                      >
                        {t('cal.googleCidLabel')}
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
                            onToast(t('cal.toastSavedCid'));
                          }}
                          className="cursor-pointer rounded-lg bg-[#17161b] px-2.5 py-1.5 text-[11.5px] font-medium text-[#fefffd]"
                        >
                          {t('common.save')}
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
                      {t('cal.icalOrLabel')}
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowGuide((v) => !v)}
                      className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#8a8d87] hover:text-[#17161b]"
                    >
                      <HelpCircle className="h-3 w-3" strokeWidth={1.75} />
                      <span>{t('cal.guideBtn')}</span>
                    </button>
                  </div>

                  {showGuide && (
                    <ol className="space-y-1 rounded-xl bg-[#f4f5f2] px-3 py-2 text-[11.5px] leading-relaxed text-[#5e605c]">
                      <li>{t('cal.guide1')}</li>
                      <li>{t('cal.guide2')}</li>
                      <li>{t('cal.guide3')}</li>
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
                      {busyLoading ? t('cal.loadingBtn') : t('cal.loadBtn')}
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
                    {t('cal.dropTitle')}
                  </div>
                  <div className="text-[11px] text-[#8a8d87]">{t('cal.dropDesc')}</div>
                </div>
              </div>
            )}

            {tab === 'sample' && (
              <div className="space-y-2.5">
                <p className="text-[12px] leading-relaxed text-[#5e605c]">
                  {t('cal.sampleDesc')}
                </p>
                <GlassButton
                  type="button"
                  onClick={handleLoadSample}
                  className="w-full text-[12.5px] font-medium"
                >
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{t('cal.sampleBtn')}</span>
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
                      {t('cal.loadedCount', {
                        source: sourceLabel ?? t('cal.sourceFallback'),
                        count: importedEvents.length,
                      })}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={onClearImported}
                    className="inline-flex cursor-pointer items-center gap-1 text-[11.5px] text-[#8a8d87] hover:text-[#17161b]"
                  >
                    <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                    <span>{t('cal.clearLink')}</span>
                  </button>
                </div>

                {/* Buffer & All-day options using native Liquid Glass controls */}
                <div className="space-y-2.5 rounded-xl bg-[#f4f5f2] px-3 py-2.5">
                  {event.granularity !== 'date' && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11.5px] text-[#5e605c]">
                        {t('cal.bufferLabel')}
                      </span>
                      <GlassSegmented
                        aria-label={t('cal.bufferLabel')}
                        value={String(bufferMinutes)}
                        onValueChange={(v) => onChangeBuffer(Number(v))}
                      >
                        <GlassSegmentedItem value="0">{t('cal.bufferNone')}</GlassSegmentedItem>
                        <GlassSegmentedItem value="30">{t('cal.buffer30')}</GlassSegmentedItem>
                        <GlassSegmentedItem value="60">{t('cal.buffer60')}</GlassSegmentedItem>
                      </GlassSegmented>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] text-[#5e605c]">{t('cal.allDayLabel')}</span>
                    <GlassSwitch
                      checked={treatAllDayAsBusy}
                      onCheckedChange={onChangeTreatAllDay}
                      aria-label={t('cal.allDayAria')}
                    />
                  </div>
                </div>

                {/* Auto-Fill Actions */}
                <div className="flex flex-wrap items-center gap-2">
                  <GlassButton
                    type="button"
                    tint={primaryTint}
                    style={{ color: primaryColor }}
                    onClick={onAutoFillFree}
                    className="flex-1 text-[12px] font-medium"
                  >
                    <Wand2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>{t('cal.autoFillBtn')}</span>
                  </GlassButton>
                  <GlassButton
                    type="button"
                    onClick={onPruneBusy}
                    className="text-[12px] font-medium"
                  >
                    {t('cal.pruneBusyBtn')}
                  </GlassButton>
                </div>
              </div>
            )}

            <p className="mt-2.5 text-[11px] leading-snug text-[#8a8d87]">
              {t('cal.privacyNote')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

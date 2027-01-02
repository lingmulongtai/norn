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
  X,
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
import type { PollEvent } from '../types';
import { GooeySwitch, GooeyTabItem, GooeyTabs, InkButton } from './gooey';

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

interface CalendarSourceEntry {
  id: string;
  label: string;
  events: ExternalCalendarEvent[];
}

function mergeCalendarSources(sources: CalendarSourceEntry[]): ExternalCalendarEvent[] {
  const seen = new Set<string>();
  const merged: ExternalCalendarEvent[] = [];
  for (const src of sources) {
    for (const ev of src.events) {
      const sig = `${ev.startMs}:${ev.endMs}:${ev.title}`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      merged.push(ev);
    }
  }
  return merged.sort((a, b) => a.startMs - b.startMs);
}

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
  const [sources, setSources] = useState<CalendarSourceEntry[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync internal multi-source list if parent cleared importedEvents externally
  useEffect(() => {
    if (importedEvents.length === 0 && sources.length > 0) {
      setSources([]);
    }
  }, [importedEvents.length, sources.length]);

  const commitSource = (id: string, label: string, parsed: ExternalCalendarEvent[]) => {
    const nextSources = [
      ...sources.filter((s) => s.id !== id),
      { id, label, events: parsed },
    ];
    setSources(nextSources);
    const merged = mergeCalendarSources(nextSources);
    const summaryLabel =
      nextSources.length === 1
        ? label
        : t('cal.sourcesCount', { count: nextSources.length });
    onEventsLoaded(merged, summaryLabel);
  };

  const removeSource = (id: string) => {
    const nextSources = sources.filter((s) => s.id !== id);
    setSources(nextSources);
    if (nextSources.length === 0) {
      onClearImported();
      return;
    }
    const merged = mergeCalendarSources(nextSources);
    const summaryLabel =
      nextSources.length === 1
        ? nextSources[0].label
        : t('cal.sourcesCount', { count: nextSources.length });
    onEventsLoaded(merged, summaryLabel);
  };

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
      let hostLabel = 'iCal URL';
      try {
        hostLabel = `iCal (${new URL(icalUrl.trim().replace(/^webcal:\/\//i, 'https://')).hostname.replace(/^www\./, '')})`;
      } catch {
        // keep default label
      }
      commitSource(`ical:${icalUrl.trim()}`, hostLabel, parsed);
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
      commitSource('google', t('cal.googleCalendarLabel'), parsed);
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
      commitSource(`file:${file.name}`, file.name, parsed);
      onToast(t('cal.toastFileLoaded', { file: file.name, count: parsed.length }));
    } catch {
      onToast(t('cal.toastFileFailed'));
    } finally {
      setBusyLoading(false);
    }
  };

  const handleLoadSample = () => {
    const sample = buildSampleCalendarEvents(event, locale);
    commitSource('sample', t('cal.sampleSourceLabel'), sample);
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
          }
        }}
      >
        <div className={settledOpen ? 'overflow-visible' : 'overflow-hidden'}>
          <div
            className={`border-t border-[var(--hairline)] px-3.5 pt-3 pb-3.5 transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              open ? 'translate-y-0 opacity-100' : '-translate-y-1.5 opacity-0'
            }`}
          >
            {/* Gooey Liquid Segmented Tabs */}
            <div className="mb-3">
              <GooeyTabs
                kind="tabs"
                size="sm"
                aria-label={t('cal.sourceAria')}
                value={tab}
                onValueChange={(v) => setTab(v as SourceTab)}
                className="w-full"
              >
                <GooeyTabItem value="ical">{t('cal.tabIcal')}</GooeyTabItem>
                <GooeyTabItem value="file">{t('cal.tabFile')}</GooeyTabItem>
                <GooeyTabItem value="sample">{t('cal.tabSample')}</GooeyTabItem>
              </GooeyTabs>
            </div>

            {tab === 'ical' && (
              <div className="space-y-3">
                {/* Primary 1-click Google OAuth sync */}
                <div>
                  <div className="flex items-center gap-2">
                    <InkButton
                      variant="primary"
                      size="md"
                      disabled={busyLoading}
                      onClick={() => void handleGoogleOauth()}
                      className="flex-1"
                    >
                      <Link2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                      <span>
                        {busyLoading ? t('cal.googleLoading') : t('cal.googleConnect')}
                      </span>
                    </InkButton>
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
                    <InkButton
                      type="submit"
                      variant="secondary"
                      size="sm"
                      disabled={busyLoading || !icalUrl.trim()}
                    >
                      {busyLoading ? t('cal.loadingBtn') : t('cal.loadBtn')}
                    </InkButton>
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
                <InkButton
                  variant="secondary"
                  size="sm"
                  onClick={handleLoadSample}
                  className="w-full"
                >
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{t('cal.sampleBtn')}</span>
                </InkButton>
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
                    onClick={() => {
                      setSources([]);
                      onClearImported();
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 text-[11.5px] text-[#8a8d87] hover:text-[#17161b]"
                  >
                    <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                    <span>{t('cal.clearLink')}</span>
                  </button>
                </div>

                {/* Multi-calendar active sources chips */}
                {sources.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {sources.map((src) => (
                      <span
                        key={src.id}
                        className="inline-flex items-center gap-1 rounded-full bg-[#ebedea] px-2.5 py-0.5 text-[11px] font-medium text-[#17161b]"
                      >
                        <span className="max-w-[140px] truncate">{src.label}</span>
                        <span className="text-[10px] text-[#8a8d87] tabular-nums">
                          ({src.events.length})
                        </span>
                        <button
                          type="button"
                          aria-label={t('common.delete')}
                          onClick={() => removeSource(src.id)}
                          className="cursor-pointer text-[#8a8d87] hover:text-[#17161b]"
                        >
                          <X className="h-3 w-3" strokeWidth={2} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {/* Buffer & All-day options using native Liquid Glass controls */}
                <div className="space-y-2.5 rounded-xl bg-[#f4f5f2] px-3 py-2.5">
                  {event.granularity !== 'date' && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11.5px] text-[#5e605c]">
                        {t('cal.bufferLabel')}
                      </span>
                      <GooeyTabs
                        size="sm"
                        aria-label={t('cal.bufferLabel')}
                        value={String(bufferMinutes)}
                        onValueChange={(v) => onChangeBuffer(Number(v))}
                      >
                        <GooeyTabItem value="0">{t('cal.bufferNone')}</GooeyTabItem>
                        <GooeyTabItem value="30">{t('cal.buffer30')}</GooeyTabItem>
                        <GooeyTabItem value="60">{t('cal.buffer60')}</GooeyTabItem>
                      </GooeyTabs>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] text-[#5e605c]">{t('cal.allDayLabel')}</span>
                    <GooeySwitch
                      checked={treatAllDayAsBusy}
                      onCheckedChange={onChangeTreatAllDay}
                      aria-label={t('cal.allDayAria')}
                    />
                  </div>
                </div>

                {/* Auto-Fill Actions */}
                <div className="flex flex-wrap items-center gap-2">
                  <InkButton
                    variant="primary"
                    size="sm"
                    onClick={onAutoFillFree}
                    className="flex-1"
                  >
                    <Wand2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>{t('cal.autoFillBtn')}</span>
                  </InkButton>
                  <InkButton variant="secondary" size="sm" onClick={onPruneBusy}>
                    {t('cal.pruneBusyBtn')}
                  </InkButton>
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

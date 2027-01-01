import {
  GlassButton,
  GlassSegmented,
  GlassSegmentedItem,
} from '@glass-hq/liquid-glass/react';
import {
  Check,
  Image as ImageIcon,
  Loader2,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  searchCoverPhotosApi,
  trackCoverSelectionApi,
  uploadCoverImageApi,
} from '../lib/api';
import {
  COVER_PRESETS,
  isExternalStockCover,
  isUploadedCover,
  resolveRenderableCoverUrl,
  type StockPhotoResult,
} from '../lib/covers';
import { useI18n } from '../lib/i18n';
import type { CoverCredit } from '../types';

type PickerTab = 'preset' | 'search' | 'upload';

interface CoverPickerProps {
  value: string | null;
  credit?: CoverCredit | null;
  onChange: (nextUrl: string | null, nextCredit?: CoverCredit | null) => void;
  onToast: (msg: string) => void;
}

const QUICK_TAGS_JA = ['桜', 'カフェ', '海', 'キャンプ', '夜景', '京都', '会議', '料理'];
const QUICK_TAGS_EN = ['Sakura', 'Cafe', 'Ocean', 'Camping', 'Night', 'Kyoto', 'Office', 'Food'];

function providerDisplayName(provider: 'unsplash' | 'pexels' | 'openverse' | 'wikimedia'): string {
  if (provider === 'unsplash') return 'Unsplash';
  if (provider === 'pexels') return 'Pexels';
  if (provider === 'openverse') return 'Openverse / StockSnap';
  return 'Wikimedia Commons';
}

async function compressImageToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const maxDim = 1920;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(bitmap, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.84);
  } finally {
    bitmap.close();
  }
}

export function CoverPicker({ value, credit, onChange, onToast }: CoverPickerProps) {
  const { locale, t } = useI18n();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [tab, setTab] = useState<PickerTab>(() =>
    isUploadedCover(value)
      ? 'upload'
      : isExternalStockCover(value)
        ? 'search'
        : 'preset',
  );
  const [uploading, setUploading] = useState(false);

  // Stock photo search state
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [provider, setProvider] = useState<
    'unsplash' | 'pexels' | 'openverse' | 'wikimedia' | null
  >(null);
  const [results, setResults] = useState<StockPhotoResult[]>([]);
  const searchSeqRef = useRef(0);

  const uploaded = isUploadedCover(value);
  const stockActive = isExternalStockCover(value);
  const quickTags = locale === 'ja' ? QUICK_TAGS_JA : QUICK_TAGS_EN;

  const runSearch = useCallback(
    async (rawQuery: string) => {
      const q = rawQuery.trim();
      const seq = ++searchSeqRef.current;
      setSearching(true);
      setSearchError(null);
      try {
        const res = await searchCoverPhotosApi(q || (locale === 'ja' ? '桜' : 'nature landscape'));
        if (seq !== searchSeqRef.current) return;
        setProvider(res.provider);
        setResults(res.results);
        setHasSearched(true);
      } catch (err) {
        if (seq !== searchSeqRef.current) return;
        setSearchError(err instanceof Error ? err.message : t('cover.searchError'));
        setHasSearched(true);
      } finally {
        if (seq === searchSeqRef.current) setSearching(false);
      }
    },
    [locale, t],
  );

  // Load curated starter photos automatically the first time user opens Search tab
  useEffect(() => {
    if (tab === 'search' && !hasSearched && !searching) {
      void runSearch(locale === 'ja' ? '桜' : 'cherry blossom');
    }
  }, [tab, hasSearched, searching, runSearch, locale]);

  const handleSelectPhoto = (photo: StockPhotoResult) => {
    if (value === photo.fullUrl) {
      onChange(null, null);
      return;
    }
    const nextCredit: CoverCredit = {
      author: photo.author,
      authorUrl: photo.authorUrl,
      source: photo.source,
      sourceLabel: photo.sourceLabel,
      sourceUrl: photo.sourceUrl,
    };
    onChange(photo.fullUrl, nextCredit);
    if (photo.downloadLocation) {
      void trackCoverSelectionApi(photo.downloadLocation);
    }
    onToast(t('cover.toastStockSelected'));
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast(t('cover.toastInvalid'));
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      const res = await uploadCoverImageApi(dataUrl);
      onChange(res.url, null);
      onToast(t('cover.toastUploaded'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('cover.toastFailed'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex min-h-[24px] items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <ImageIcon className="h-3.5 w-3.5 text-[#5e605c]" strokeWidth={1.75} />
          <span className="text-[13.5px] font-medium text-[#17161b]">
            {t('cover.title')}
          </span>
        </div>
        {value && (
          <button
            type="button"
            onClick={() => onChange(null, null)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#f4f5f2] px-2 py-0.5 text-[11px] font-medium text-[#5e605c] transition-colors hover:text-[#17161b]"
          >
            <X className="h-3 w-3" strokeWidth={2} />
            <span>{t('cover.reset')}</span>
          </button>
        )}
      </div>

      <p className="hidden text-[11.5px] leading-snug text-[#8a8d87] sm:block">
        {t('cover.desc')}
      </p>

      {/* Source Tabs: Presets | Search Photos | Upload */}
      <GlassSegmented
        aria-label={t('cover.tabAria')}
        value={tab}
        onValueChange={(v) => setTab(v as PickerTab)}
        className="w-full"
      >
        <GlassSegmentedItem value="preset">{t('cover.tabPreset')}</GlassSegmentedItem>
        <GlassSegmentedItem value="search">{t('cover.tabSearch')}</GlassSegmentedItem>
        <GlassSegmentedItem value="upload">{t('cover.tabUpload')}</GlassSegmentedItem>
      </GlassSegmented>

      {/* Tab 1: Curated Preset Swatches */}
      {tab === 'preset' && (
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
          <button
            type="button"
            onClick={() => onChange(null, null)}
            title={t('cover.none')}
            aria-pressed={!value}
            className={`focus-ring relative flex aspect-[4/3] cursor-pointer items-center justify-center rounded-xl border text-[10.5px] font-medium transition-all ${
              !value
                ? 'border-[var(--ink)] bg-[var(--surface-subtle)] text-[var(--ink)] ring-2 ring-[var(--hairline-strong)]'
                : 'border-[var(--hairline-strong)] bg-[var(--surface-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            <span>{t('cover.none')}</span>
          </button>

          {COVER_PRESETS.map((preset) => {
            const active = value === preset.value;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChange(preset.value, null)}
                title={t(preset.labelKey as never)}
                aria-label={t(preset.labelKey as never)}
                aria-pressed={active}
                style={{ background: preset.cssBackground }}
                className={`focus-ring relative aspect-[4/3] cursor-pointer overflow-hidden rounded-xl border transition-all ${
                  active
                    ? 'border-[var(--ink)] ring-2 ring-[var(--hairline-strong)]'
                    : 'border-[var(--hairline)] hover:scale-[1.03]'
                }`}
              >
                {active && (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/20">
                    <Check className="h-3.5 w-3.5 text-white" strokeWidth={2.5} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Tab 2: Inline Stock Photo Search (Unsplash / Pexels / Openverse / Wikimedia) */}
      {tab === 'search' && (
        <div className="space-y-2.5">
          {/* Note: intentionally a <div> (never nested <form>) because CoverPicker renders inside CreateEventView's <form> */}
          <div className="flex items-center gap-1.5">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-xl border border-[var(--hairline-strong)] bg-[var(--surface-subtle)] px-2.5 py-1.5 transition-colors focus-within:border-[var(--ink-muted)]">
              <Search className="h-3.5 w-3.5 shrink-0 text-[#8a8d87]" strokeWidth={1.8} />
              <input
                type="text"
                value={query}
                maxLength={64}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    void runSearch(query);
                  }
                }}
                placeholder={t('cover.searchPlaceholder')}
                aria-label={t('cover.tabSearch')}
                className="min-w-0 flex-1 bg-transparent text-[12.5px] text-[#17161b] placeholder:text-[#8a8d87] focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  aria-label={t('common.clear')}
                  onClick={() => setQuery('')}
                  className="flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8a8d87] hover:text-[#17161b]"
                >
                  <X className="h-3 w-3" strokeWidth={2} />
                </button>
              )}
            </div>
            <GlassButton
              type="button"
              disabled={searching}
              onClick={() => void runSearch(query)}
              style={
                {
                  '--lg-button-height': '32px',
                  '--lg-button-padding': '11px',
                } as React.CSSProperties
              }
              className="shrink-0 text-[12px] font-medium"
            >
              {searching ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
              ) : (
                <span>{t('cover.searchBtn')}</span>
              )}
            </GlassButton>
          </div>

          {/* 1-tap quick theme chips */}
          <div className="flex flex-wrap gap-1.5">
            {quickTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => {
                  setQuery(tag);
                  void runSearch(tag);
                }}
                className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                  query.trim().toLowerCase() === tag.toLowerCase()
                    ? 'bg-[#17161b] text-[#fefffd]'
                    : 'bg-[#f4f5f2] text-[#5e605c] hover:bg-[#ebedea] hover:text-[#17161b]'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>

          {/* Currently selected stock photo banner (helpful when editing an event) */}
          {stockActive && value && !results.some((r) => r.fullUrl === value) && (
            <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--hairline)] bg-[#f4f5f2] p-2">
              <img
                src={resolveRenderableCoverUrl(value)}
                alt=""
                crossOrigin="anonymous"
                className="h-10 w-16 shrink-0 rounded-lg object-cover"
              />
              <div className="min-w-0 flex-1">
                <div className="text-[11.5px] font-medium text-[#17161b]">
                  {t('cover.stockActive')}
                </div>
                {credit && (
                  <div className="truncate text-[10.5px] text-[#8a8d87]">
                    {t('cover.creditBy', { author: credit.author })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Photo Thumbnail Grid */}
          {searching ? (
            <div className="grid grid-cols-3 gap-1.5" aria-busy="true">
              {Array.from({ length: 9 }).map((_, idx) => (
                <div
                  key={idx}
                  className="aspect-[16/10] animate-pulse rounded-xl bg-[#ebedea]"
                />
              ))}
            </div>
          ) : searchError ? (
            <div className="rounded-xl bg-[#f4f5f2] px-3 py-3 text-center text-[11.5px] text-[#8a8d87]">
              {t('cover.searchError')}
            </div>
          ) : results.length === 0 && hasSearched ? (
            <div className="rounded-xl bg-[#f4f5f2] px-3 py-3 text-center text-[11.5px] text-[#8a8d87]">
              {t('cover.searchEmpty')}
            </div>
          ) : (
            <div className="grid max-h-[216px] grid-cols-3 gap-1.5 overflow-y-auto pr-0.5">
              {results.map((photo) => {
                const active = value === photo.fullUrl;
                return (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => handleSelectPhoto(photo)}
                    title={`${photo.alt} — ${photo.author}`}
                    aria-pressed={active}
                    className={`focus-ring group relative aspect-[16/10] cursor-pointer overflow-hidden rounded-xl border bg-[#ebedea] transition-all ${
                      active
                        ? 'border-[var(--ink)] ring-2 ring-[var(--hairline-strong)]'
                        : 'border-[var(--hairline)] hover:opacity-95'
                    }`}
                  >
                    <img
                      src={resolveRenderableCoverUrl(photo.thumbUrl)}
                      alt={photo.alt}
                      crossOrigin="anonymous"
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/65 via-black/25 to-transparent px-1.5 pt-3 pb-1 text-left text-[9.5px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                      {photo.author}
                    </span>
                    {active && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/28">
                        <span
                          style={{
                            backgroundColor: 'rgba(255, 255, 255, 0.94)',
                            color: '#17161b',
                          }}
                          className="flex h-6 w-6 items-center justify-center rounded-full shadow-sm"
                        >
                          <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                        </span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Provider / Attribution note (Unsplash-guideline compliant links) */}
          {provider && results.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[10.5px] text-[#8a8d87]">
              {stockActive && credit ? (
                <span>
                  Photo by{' '}
                  {credit.authorUrl ? (
                    <a
                      href={credit.authorUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline decoration-current/40 underline-offset-2 hover:text-[#17161b]"
                    >
                      {credit.author}
                    </a>
                  ) : (
                    credit.author
                  )}{' '}
                  on{' '}
                  <a
                    href={credit.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-current/40 underline-offset-2 hover:text-[#17161b]"
                  >
                    {credit.sourceLabel || providerDisplayName(provider)}
                  </a>
                </span>
              ) : (
                <span>
                  Photos on{' '}
                  <a
                    href={
                      provider === 'unsplash'
                        ? 'https://unsplash.com/?utm_source=norn&utm_medium=referral'
                        : provider === 'pexels'
                          ? 'https://www.pexels.com/'
                          : provider === 'openverse'
                            ? 'https://openverse.org/'
                            : 'https://commons.wikimedia.org/'
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-current/40 underline-offset-2 hover:text-[#17161b]"
                  >
                    {providerDisplayName(provider)}
                  </a>
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Custom Photo Upload */}
      {tab === 'upload' && (
        <div>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            className="hidden"
            onChange={(e) => {
              void handleFileChange(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          {uploaded && value ? (
            <div className="flex items-center gap-3 rounded-2xl border border-[var(--hairline)] bg-[#f4f5f2] p-2">
              <img
                src={value}
                alt=""
                className="h-12 w-20 shrink-0 rounded-xl object-cover"
              />
              <div className="min-w-0 flex-1">
                <div className="text-[12px] font-medium text-[#17161b]">
                  {t('cover.customActive')}
                </div>
                <div className="text-[11px] text-[#8a8d87]">
                  {t('cover.ogSyncHint')}
                </div>
              </div>
              <GlassButton
                type="button"
                disabled={uploading}
                onClick={() => inputRef.current?.click()}
                style={
                  {
                    '--lg-button-height': '30px',
                    '--lg-button-padding': '10px',
                  } as React.CSSProperties
                }
                className="shrink-0 text-[11.5px] font-medium"
              >
                {uploading ? t('cover.uploading') : t('cover.changeBtn')}
              </GlassButton>
            </div>
          ) : (
            <GlassButton
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              style={{ width: '100%', '--lg-button-height': '36px' } as React.CSSProperties}
              className="text-[12px] font-medium"
            >
              <Upload className="h-3.5 w-3.5" strokeWidth={1.8} />
              <span>{uploading ? t('cover.uploading') : t('cover.uploadBtn')}</span>
            </GlassButton>
          )}
        </div>
      )}
    </div>
  );
}

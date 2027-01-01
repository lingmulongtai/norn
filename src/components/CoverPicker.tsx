import { GlassButton } from '@glass-hq/liquid-glass/react';
import { Check, Image as ImageIcon, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { uploadCoverImageApi } from '../lib/api';
import { COVER_PRESETS, isUploadedCover } from '../lib/covers';
import { useI18n } from '../lib/i18n';

interface CoverPickerProps {
  value: string | null;
  onChange: (next: string | null) => void;
  onToast: (msg: string) => void;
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

export function CoverPicker({ value, onChange, onToast }: CoverPickerProps) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);

  const uploaded = isUploadedCover(value);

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
      onChange(res.url);
      onToast(t('cover.toastUploaded'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('cover.toastFailed'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <ImageIcon className="h-3.5 w-3.5 text-[#5e605c]" strokeWidth={1.75} />
          <span className="text-[13.5px] font-medium text-[#17161b]">
            {t('cover.title')}
          </span>
        </div>
        {value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#f4f5f2] px-2 py-0.5 text-[11px] font-medium text-[#5e605c] transition-colors hover:text-[#17161b]"
          >
            <X className="h-3 w-3" strokeWidth={2} />
            <span>{t('cover.reset')}</span>
          </button>
        )}
      </div>

      <p className="text-[11.5px] leading-snug text-[#8a8d87]">
        {t('cover.desc')}
      </p>

      {/* Preset swatches + None */}
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
        <button
          type="button"
          onClick={() => onChange(null)}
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
              onClick={() => onChange(preset.value)}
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

      {/* Custom photo upload */}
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
          style={{ width: '100%', '--lg-button-height': '34px' } as React.CSSProperties}
          className="text-[12px] font-medium"
        >
          <Upload className="h-3.5 w-3.5" strokeWidth={1.8} />
          <span>{uploading ? t('cover.uploading') : t('cover.uploadBtn')}</span>
        </GlassButton>
      )}
    </div>
  );
}

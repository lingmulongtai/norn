import { refreshGlass } from '@glass-hq/liquid-glass';
import { GlassButton } from '@glass-hq/liquid-glass/react';
import { useEffect, useRef } from 'react';
import { useI18n } from '../lib/i18n';

export type UnsavedContext = 'create' | 'edit' | 'answer';

interface UnsavedChangesDialogProps {
  open: boolean;
  context: UnsavedContext;
  onStay: () => void;
  onDiscard: () => void;
}

export function UnsavedChangesDialog({
  open,
  context,
  onStay,
  onDiscard,
}: UnsavedChangesDialogProps) {
  const { t } = useI18n();
  const stayRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      refreshGlass();
      stayRef.current?.focus();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onStay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onStay]);

  if (!open) return null;

  const title =
    context === 'create'
      ? t('unsaved.create.title')
      : context === 'edit'
        ? t('unsaved.edit.title')
        : t('unsaved.answer.title');
  const body =
    context === 'create'
      ? t('unsaved.create.body')
      : context === 'edit'
        ? t('unsaved.edit.body')
        : t('unsaved.answer.body');
  const stayLabel =
    context === 'create'
      ? t('unsaved.create.stay')
      : context === 'edit'
        ? t('unsaved.edit.stay')
        : t('unsaved.answer.stay');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="unsaved-dialog-title"
      aria-describedby="unsaved-dialog-desc"
      onClick={(e) => {
        if (e.target === e.currentTarget) onStay();
      }}
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/38 px-4 backdrop-blur-[8px]"
    >
      <div className="animate-dialog-in w-full max-w-[368px] rounded-[24px] border border-[var(--hairline-strong)] bg-[var(--card-bg)] p-6 shadow-[0_24px_60px_rgba(0,0,0,0.28)]">
        <h2
          id="unsaved-dialog-title"
          className="text-[17px] font-semibold tracking-[-0.02em] text-[var(--ink)]"
        >
          {title}
        </h2>
        <p
          id="unsaved-dialog-desc"
          className="mt-2 text-[13.5px] leading-relaxed text-[var(--ink-secondary)]"
        >
          {body}
        </p>

        <div className="mt-6 flex items-center justify-end gap-2">
          <GlassButton
            ref={stayRef}
            type="button"
            style={
              {
                '--lg-button-height': '38px',
                '--lg-button-padding': '15px',
              } as React.CSSProperties
            }
            onClick={onStay}
            className="text-[13px] font-medium"
          >
            {stayLabel}
          </GlassButton>
          <GlassButton
            type="button"
            tint="#cf3e36"
            style={
              {
                color: '#ffffff',
                '--lg-button-height': '38px',
                '--lg-button-padding': '15px',
              } as React.CSSProperties
            }
            onClick={onDiscard}
            className="text-[13px] font-medium"
          >
            {t('unsaved.discard')}
          </GlassButton>
        </div>
      </div>
    </div>
  );
}

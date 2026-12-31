import { refreshGlass } from '@glass-hq/liquid-glass';
import { GlassButton } from '@glass-hq/liquid-glass/react';
import { useEffect, useRef } from 'react';

export type UnsavedContext = 'create' | 'edit' | 'answer';

interface UnsavedChangesDialogProps {
  open: boolean;
  context: UnsavedContext;
  onStay: () => void;
  onDiscard: () => void;
}

const COPY: Record<
  UnsavedContext,
  { title: string; body: string; stayLabel: string; discardLabel: string }
> = {
  create: {
    title: '作成中の内容を破棄しますか？',
    body: '入力したイベント名や候補日はまだ保存されていません。このまま移動すると入力内容は消えます。',
    stayLabel: '入力を続ける',
    discardLabel: '破棄して移動',
  },
  edit: {
    title: '編集中の変更を破棄しますか？',
    body: '変更内容がまだ保存されていません。このまま移動すると編集内容は元に戻ります。',
    stayLabel: '編集を続ける',
    discardLabel: '破棄して移動',
  },
  answer: {
    title: '未保存の回答を破棄しますか？',
    body: '入力した出欠やメモがまだ保存されていません。このまま移動すると入力内容は消えます。',
    stayLabel: '入力を続ける',
    discardLabel: '破棄して移動',
  },
};

export function UnsavedChangesDialog({
  open,
  context,
  onStay,
  onDiscard,
}: UnsavedChangesDialogProps) {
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

  const copy = COPY[context];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="unsaved-dialog-title"
      aria-describedby="unsaved-dialog-desc"
      onClick={(e) => {
        if (e.target === e.currentTarget) onStay();
      }}
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#17161b]/24 px-4 backdrop-blur-[6px]"
    >
      <div className="animate-dialog-in w-full max-w-[368px] rounded-[24px] border border-black/[0.08] bg-[#fefffd]/96 p-6 shadow-[0_24px_60px_rgba(23,22,27,0.18)]">
        <h2
          id="unsaved-dialog-title"
          className="text-[17px] font-semibold tracking-[-0.02em] text-[#17161b]"
        >
          {copy.title}
        </h2>
        <p
          id="unsaved-dialog-desc"
          className="mt-2 text-[13.5px] leading-relaxed text-[#5e605c]"
        >
          {copy.body}
        </p>

        <div className="mt-6 flex items-center justify-end gap-2">
          <GlassButton
            ref={stayRef}
            type="button"
            style={{ '--lg-button-height': '38px', '--lg-button-padding': '15px' } as React.CSSProperties}
            onClick={onStay}
            className="text-[13px] font-medium"
          >
            {copy.stayLabel}
          </GlassButton>
          <GlassButton
            type="button"
            tint="#cf3e36"
            style={
              {
                color: '#fefffd',
                '--lg-button-height': '38px',
                '--lg-button-padding': '15px',
              } as React.CSSProperties
            }
            onClick={onDiscard}
            className="text-[13px] font-medium"
          >
            {copy.discardLabel}
          </GlassButton>
        </div>
      </div>
    </div>
  );
}

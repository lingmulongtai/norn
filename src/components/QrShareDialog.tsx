import { refreshGlass } from '@glass-hq/liquid-glass';
import {
  GlassButton,
  GlassSegmented,
  GlassSegmentedItem,
} from '@glass-hq/liquid-glass/react';
import { Check, Copy, Share2, X } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { useI18n } from '../lib/i18n';
import { useTheme } from '../lib/theme';

interface QrShareDialogProps {
  open: boolean;
  title: string;
  answerUrl: string;
  resultsUrl: string;
  manageUrl?: string | null;
  inviteMessage: string;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export function QrShareDialog({
  open,
  title,
  answerUrl,
  resultsUrl,
  manageUrl,
  inviteMessage,
  onClose,
  onToast,
}: QrShareDialogProps) {
  const { t } = useI18n();
  const { resolved } = useTheme();
  const [kind, setKind] = useState<'answer' | 'results' | 'manage'>('answer');
  const [qrSvg, setQrSvg] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const activeUrl =
    kind === 'manage' && manageUrl
      ? manageUrl
      : kind === 'results'
        ? resultsUrl
        : answerUrl;

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => refreshGlass());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void QRCode.toString(activeUrl, {
      type: 'svg',
      margin: 2,
      width: 220,
      color: {
        dark: '#17161b',
        light: '#fefffd',
      },
    }).then((svg) => {
      if (!cancelled) setQrSvg(svg);
    });
    return () => {
      cancelled = true;
    };
  }, [open, activeUrl]);

  if (!open) return null;

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const copyText = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onToast(msg);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      onToast(t('app.toast.copyFailed'));
    }
  };

  const handleNativeShare = async () => {
    try {
      await navigator.share({
        title: `${title} — norn`,
        text: inviteMessage,
        url: activeUrl,
      });
    } catch {
      // user cancelled share sheet
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('qr.dialogAria')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/35 px-4 backdrop-blur-[8px]"
    >
      <div className="animate-dialog-in w-full max-w-[392px] rounded-[26px] border border-[var(--hairline-strong)] bg-[#fefffd] p-5 shadow-[0_24px_60px_rgba(0,0,0,0.24)] sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="truncate text-[16px] font-semibold tracking-[-0.02em] text-[#17161b]">
            {t('qr.heading')}
          </h2>
          <GlassButton
            type="button"
            aria-label={t('common.close')}
            onClick={onClose}
            className="lg-round"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.85} />
          </GlassButton>
        </div>

        <div className="mt-3">
          <GlassSegmented
            aria-label={t('qr.kindAria')}
            value={kind}
            onValueChange={(v) => setKind(v as 'answer' | 'results' | 'manage')}
            className="w-full"
          >
            <GlassSegmentedItem value="answer">{t('qr.tabAnswer')}</GlassSegmentedItem>
            <GlassSegmentedItem value="results">{t('qr.tabResults')}</GlassSegmentedItem>
            {manageUrl && (
              <GlassSegmentedItem value="manage">{t('qr.tabManage')}</GlassSegmentedItem>
            )}
          </GlassSegmented>
        </div>

        {/* Crisp QR card (always white card so scanners read reliably in dark mode too) */}
        <div className="mt-4 flex flex-col items-center rounded-2xl border border-[var(--hairline)] bg-[#f4f5f2] p-5">
          <div
            className="overflow-hidden rounded-2xl bg-[#fefffd] p-3 shadow-sm"
            dangerouslySetInnerHTML={{ __html: qrSvg }}
          />
          <p className="mt-3 max-w-full truncate text-[11.5px] text-[#5e605c] tabular-nums">
            {activeUrl}
          </p>
          {kind === 'manage' && (
            <p className="mt-1 text-center text-[11px] text-[#cf3e36]">
              {t('qr.manageWarning')}
            </p>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <GlassButton
            type="button"
            tint={resolved === 'dark' ? '#f4f6f3' : '#17161b'}
            style={{ color: resolved === 'dark' ? '#14151a' : '#fefffd' }}
            onClick={() => void copyText(activeUrl, t('qr.toastCopiedUrl'))}
            className="flex-1 text-[12.5px] font-medium"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5" strokeWidth={2} />
            ) : (
              <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
            <span>{t('qr.copyUrl')}</span>
          </GlassButton>

          {kind === 'answer' && (
            <GlassButton
              type="button"
              onClick={() => void copyText(inviteMessage, t('qr.toastCopiedInvite'))}
              className="text-[12.5px] font-medium"
            >
              <span>{t('qr.copyInviteText')}</span>
            </GlassButton>
          )}

          {canNativeShare && (
            <GlassButton
              type="button"
              aria-label={t('qr.nativeShare')}
              onClick={() => void handleNativeShare()}
              className="lg-round"
            >
              <Share2 className="h-3.5 w-3.5" strokeWidth={1.8} />
            </GlassButton>
          )}
        </div>
      </div>
    </div>
  );
}

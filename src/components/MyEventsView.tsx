import { GlassButton } from '@glass-hq/liquid-glass/react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import {
  formatCreatedDateLocalized,
  formatDateShortJa,
  formatRangeSeparator,
} from '../lib/dates';
import { useI18n } from '../lib/i18n';
import { getSavedIdentity, type TrackedRole } from '../lib/localHistory';
import type { PollSummary, ScheduleGranularity } from '../types';
import { NornMark } from './NornMark';

export interface MyEventItem {
  summary: PollSummary;
  role: TrackedRole;
  creatorToken?: string;
}

interface MyEventsViewProps {
  items: MyEventItem[];
  loading: boolean;
  onCreateNew: () => void;
  onSelectEvent: (id: string, view?: 'answer' | 'results') => void;
  onEditEvent: (id: string) => void;
  onCopyTemplate: (id: string) => void;
  onHideEvent: (id: string) => void;
  onDeleteEvent: (id: string, creatorToken?: string) => Promise<void>;
  onCopyUrl: (id: string) => void;
}

export function MyEventsView({
  items,
  loading,
  onCreateNew,
  onSelectEvent,
  onEditEvent,
  onCopyTemplate,
  onHideEvent,
  onDeleteEvent,
  onCopyUrl,
}: MyEventsViewProps) {
  const { locale, t } = useI18n();
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const granularityLabel = (g: ScheduleGranularity): string => {
    if (g === 'time') return t('common.granularity.time');
    if (g === 'period') return t('common.granularity.period');
    return t('common.granularity.date');
  };

  const formatDateRange = (summary: PollSummary): string => {
    if (!summary.dateRangeStart) return t('home.allDays');
    const start = formatDateShortJa(summary.dateRangeStart, locale);
    if (!summary.dateRangeEnd || summary.dateRangeEnd === summary.dateRangeStart) {
      return start;
    }
    const sep = formatRangeSeparator(locale);
    return `${start} ${sep} ${formatDateShortJa(summary.dateRangeEnd, locale)}`;
  };

  const handleCopyClick = (id: string) => {
    onCopyUrl(id);
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((cur) => (cur === id ? null : cur));
    }, 1600);
  };

  const handleDeleteConfirm = async (id: string, creatorToken?: string) => {
    setDeletingId(id);
    try {
      await onDeleteEvent(id, creatorToken);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <main className="mx-auto w-full max-w-[760px] px-4 pt-2 pb-16 sm:px-8 sm:pt-4">
      {/* Top row matching Yotei-kun layout: My Events + New Poll */}
      <div className="mb-5 flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <h1 className="text-[16px] font-semibold tracking-[-0.015em] text-[#17161b]">
            {t('home.heading')}
          </h1>
          {items.length > 0 && (
            <span className="text-[12.5px] text-[#8a8d87] tabular-nums">
              {t('home.count', { count: items.length })}
            </span>
          )}
        </div>

        <GlassButton
          tint="#17161b"
          style={
            {
              color: '#fefffd',
              '--lg-button-height': '36px',
              '--lg-button-padding': '15px',
            } as React.CSSProperties
          }
          onClick={onCreateNew}
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
          <span className="text-[13px] font-medium">{t('home.createBtn')}</span>
        </GlassButton>
      </div>

      {loading && items.length === 0 ? (
        <div className="rounded-[22px] border border-black/[0.06] bg-[#fefffd] px-6 py-14 text-center text-[13.5px] text-[#8a8d87]">
          {t('common.loading')}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-[24px] border border-black/[0.06] bg-[#fefffd] px-6 py-14 text-center shadow-[0_1px_3px_rgba(23,22,27,0.03)]">
          <NornMark className="mx-auto h-[28px] w-[42px] text-[#17161b]" />
          <h2 className="mt-4 text-[17px] font-semibold tracking-[-0.02em] text-[#17161b]">
            {t('home.emptyTitle')}
          </h2>
          <p className="mx-auto mt-1.5 max-w-[380px] text-[13.5px] leading-relaxed text-[#5e605c]">
            {t('home.emptyBody')}
          </p>
          <p className="mt-2 text-[12px] text-[#8a8d87]">{t('home.emptyNote')}</p>
          <div className="mt-6 flex justify-center">
            <GlassButton
              tint="#17161b"
              style={
                {
                  color: '#fefffd',
                  '--lg-button-height': '40px',
                  '--lg-button-padding': '20px',
                } as React.CSSProperties
              }
              onClick={onCreateNew}
            >
              <Plus className="h-4 w-4" strokeWidth={2.2} />
              <span className="text-[14px] font-medium">{t('home.emptyCta')}</span>
            </GlassButton>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map(({ summary, role, creatorToken }) => {
            const mine = getSavedIdentity(summary.id);
            const isConfirming = confirmDeleteId === summary.id;
            const isDeleting = deletingId === summary.id;
            const isCopied = copiedId === summary.id;

            return (
              <article
                key={summary.id}
                className="rounded-[22px] border border-black/[0.07] bg-[#fefffd] p-5 shadow-[0_1px_3px_rgba(23,22,27,0.03)] transition-colors hover:border-black/[0.11] sm:p-6"
              >
                {/* Title + Role badge */}
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onSelectEvent(summary.id, 'answer')}
                    className="focus-ring cursor-pointer text-left text-[17px] font-semibold tracking-[-0.02em] text-[#17161b] hover:underline"
                  >
                    {summary.title}
                  </button>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${
                      role === 'creator'
                        ? 'bg-[#e6f4ec] text-[#1b6b3f]'
                        : 'bg-[#ebedea] text-[#5e605c]'
                    }`}
                  >
                    {role === 'creator'
                      ? t('common.role.creator')
                      : t('common.role.participant')}
                  </span>
                </div>

                {/* Date range & Created date */}
                <div className="mt-1.5 space-y-0.5 text-[13px] tabular-nums">
                  <div className="flex flex-wrap items-center gap-x-2 text-[#5e605c]">
                    <span>{formatDateRange(summary)}</span>
                    <span className="text-[#c6c8c4]">·</span>
                    <span className="text-[12px] text-[#8a8d87]">
                      {granularityLabel(summary.granularity)}
                    </span>
                  </div>
                  <div className="text-[12.5px] text-[#8a8d87]">
                    {t('home.createdAt', {
                      date: formatCreatedDateLocalized(summary.createdAt, locale),
                    })}
                  </div>
                </div>

                {/* Status pills */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-[#ebedea] px-2.5 py-0.5 text-[12px] font-medium text-[#17161b] tabular-nums">
                    {summary.responseCount > 0
                      ? t('home.respondedCount', { count: summary.responseCount })
                      : t('home.noResponses')}
                  </span>
                  {mine && (
                    <span className="rounded-full border border-black/[0.09] px-2.5 py-0.5 text-[11.5px] text-[#5e605c]">
                      {t('home.answeredAs', { name: mine.name })}
                    </span>
                  )}
                  {summary.decidedSlot && (
                    <span className="rounded-full bg-[#17161b] px-2.5 py-0.5 text-[11.5px] font-medium text-[#fefffd]">
                      {t('home.decided')}
                    </span>
                  )}
                  {summary.closed && (
                    <span className="rounded-full bg-[#ebedea] px-2.5 py-0.5 text-[11.5px] text-[#8a8d87]">
                      {t('home.closed')}
                    </span>
                  )}
                </div>

                {/* Action strip */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hairline)] pt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <GlassButton
                      type="button"
                      onClick={() => onSelectEvent(summary.id, 'results')}
                      className="text-[12.5px] font-medium"
                    >
                      <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{t('home.viewResults')}</span>
                    </GlassButton>

                    <GlassButton
                      type="button"
                      onClick={() => onSelectEvent(summary.id, 'answer')}
                      className="text-[12.5px] font-medium"
                    >
                      <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{mine ? t('home.editAnswer') : t('home.answer')}</span>
                    </GlassButton>

                    {role === 'creator' && (
                      <GlassButton
                        type="button"
                        onClick={() => onEditEvent(summary.id)}
                        className="text-[12.5px] font-medium"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>{t('home.editEvent')}</span>
                      </GlassButton>
                    )}

                    <GlassButton
                      type="button"
                      onClick={() => onCopyTemplate(summary.id)}
                      className="text-[12.5px] font-medium"
                    >
                      <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{t('home.duplicate')}</span>
                    </GlassButton>

                    {role === 'creator' ? (
                      isConfirming ? (
                        <div className="inline-flex items-center gap-1.5">
                          <GlassButton
                            type="button"
                            disabled={isDeleting}
                            style={{ color: '#d93025' }}
                            onClick={() => void handleDeleteConfirm(summary.id, creatorToken)}
                            className="text-[12.5px] font-medium"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                            <span>
                              {isDeleting ? t('home.deleting') : t('home.confirmDelete')}
                            </span>
                          </GlassButton>
                          <GlassButton
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-[12px]"
                          >
                            {t('common.cancel')}
                          </GlassButton>
                        </div>
                      ) : (
                        <GlassButton
                          type="button"
                          style={{ color: '#d93025' }}
                          onClick={() => setConfirmDeleteId(summary.id)}
                          className="text-[12.5px] font-medium"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          <span>{t('common.delete')}</span>
                        </GlassButton>
                      )
                    ) : (
                      <GlassButton
                        type="button"
                        onClick={() => onHideEvent(summary.id)}
                        className="text-[12.5px] text-[#5e605c]"
                      >
                        <EyeOff className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>{t('home.hide')}</span>
                      </GlassButton>
                    )}
                  </div>

                  <GlassButton
                    type="button"
                    aria-label={t('home.copyInviteAria')}
                    onClick={() => handleCopyClick(summary.id)}
                    className="lg-round"
                  >
                    {isCopied ? (
                      <Check className="h-3.5 w-3.5" strokeWidth={2} />
                    ) : (
                      <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                    )}
                  </GlassButton>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}

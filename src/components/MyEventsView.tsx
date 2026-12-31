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
import { formatDateShortJa } from '../lib/dates';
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

function granularityLabel(g: ScheduleGranularity): string {
  if (g === 'time') return '時間刻み';
  if (g === 'period') return '時間帯';
  return '日単位';
}

function formatCreatedDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10).replace(/-/g, '/');
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}/${m}/${day}`;
}

function formatDateRange(summary: PollSummary): string {
  if (!summary.dateRangeStart) return '全日対象';
  const start = formatDateShortJa(summary.dateRangeStart);
  if (!summary.dateRangeEnd || summary.dateRangeEnd === summary.dateRangeStart) {
    return start;
  }
  return `${start} 〜 ${formatDateShortJa(summary.dateRangeEnd)}`;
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
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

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
      {/* Top row matching Yotei-kun layout: マイイベント + 新規作成 */}
      <div className="mb-5 flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <h1 className="text-[16px] font-semibold tracking-[-0.015em] text-[#17161b]">
            マイイベント
          </h1>
          {items.length > 0 && (
            <span className="text-[12.5px] text-[#8a8d87] tabular-nums">
              {items.length}件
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
          <span className="text-[13px] font-medium">新規作成</span>
        </GlassButton>
      </div>

      {loading && items.length === 0 ? (
        <div className="rounded-[22px] border border-black/[0.06] bg-[#fefffd] px-6 py-14 text-center text-[13.5px] text-[#8a8d87]">
          読み込み中...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-[24px] border border-black/[0.06] bg-[#fefffd] px-6 py-14 text-center shadow-[0_1px_3px_rgba(23,22,27,0.03)]">
          <NornMark className="mx-auto h-[28px] w-[42px] text-[#17161b]" />
          <h2 className="mt-4 text-[17px] font-semibold tracking-[-0.02em] text-[#17161b]">
            まだイベントがありません
          </h2>
          <p className="mx-auto mt-1.5 max-w-[380px] text-[13.5px] leading-relaxed text-[#5e605c]">
            新しく日程調整を作成するか、共有された招待URLを開くとここに表示されます。
          </p>
          <p className="mt-2 text-[12px] text-[#8a8d87]">
            自分が作成・参加したイベントのみこのブラウザに表示されます
          </p>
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
              <span className="text-[14px] font-medium">新しい日程調整を作る</span>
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
                    {role === 'creator' ? '作成者' : '参加者'}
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
                    作成日：{formatCreatedDate(summary.createdAt)}
                  </div>
                </div>

                {/* Status pills */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-[#ebedea] px-2.5 py-0.5 text-[12px] font-medium text-[#17161b] tabular-nums">
                    {summary.responseCount > 0
                      ? `${summary.responseCount}人が回答済み`
                      : 'まだ回答なし'}
                  </span>
                  {mine && (
                    <span className="rounded-full border border-black/[0.09] px-2.5 py-0.5 text-[11.5px] text-[#5e605c]">
                      {mine.name} で回答済
                    </span>
                  )}
                  {summary.decidedSlot && (
                    <span className="rounded-full bg-[#17161b] px-2.5 py-0.5 text-[11.5px] font-medium text-[#fefffd]">
                      日程決定済
                    </span>
                  )}
                  {summary.closed && (
                    <span className="rounded-full bg-[#ebedea] px-2.5 py-0.5 text-[11.5px] text-[#8a8d87]">
                      締切済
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
                      <span>結果を見る</span>
                    </GlassButton>

                    <GlassButton
                      type="button"
                      onClick={() => onSelectEvent(summary.id, 'answer')}
                      className="text-[12.5px] font-medium"
                    >
                      <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{mine ? '回答を編集' : '回答する'}</span>
                    </GlassButton>

                    {role === 'creator' && (
                      <GlassButton
                        type="button"
                        onClick={() => onEditEvent(summary.id)}
                        className="text-[12.5px] font-medium"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>内容を編集</span>
                      </GlassButton>
                    )}

                    <GlassButton
                      type="button"
                      onClick={() => onCopyTemplate(summary.id)}
                      className="text-[12.5px] font-medium"
                    >
                      <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>同じ設定でコピーを作成</span>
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
                            <span>{isDeleting ? '削除中...' : '本当に削除'}</span>
                          </GlassButton>
                          <GlassButton
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-[12px]"
                          >
                            キャンセル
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
                          <span>削除</span>
                        </GlassButton>
                      )
                    ) : (
                      <GlassButton
                        type="button"
                        onClick={() => onHideEvent(summary.id)}
                        className="text-[12.5px] text-[#5e605c]"
                      >
                        <EyeOff className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>非表示</span>
                      </GlassButton>
                    )}
                  </div>

                  <GlassButton
                    type="button"
                    aria-label="招待URLをコピー"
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

import { Check, ChevronDown, Eye, Link2, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { PollSummary, ScheduleGranularity } from '../types';

interface TopBarProps {
  route: 'home' | 'poll';
  currentEventId?: string;
  events: PollSummary[];
  onGoHome: () => void;
  onSelectEvent: (id: string, view?: 'answer' | 'results') => void;
  onCopyUrl: (kind: 'answer' | 'results') => void;
  copiedKind: 'answer' | 'results' | null;
}

function granularityBadge(g: ScheduleGranularity): string {
  if (g === 'time') return '時間';
  if (g === 'period') return '時間帯';
  return '日単位';
}

export function TopBar({
  route,
  currentEventId,
  events,
  onGoHome,
  onSelectEvent,
  onCopyUrl,
  copiedKind,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const shareRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen && !shareOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (shareRef.current && !shareRef.current.contains(e.target as Node)) {
        setShareOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [menuOpen, shareOpen]);

  return (
    <header className="mx-auto flex w-full max-w-[1060px] items-center justify-between gap-2 px-4 pt-5 pb-4 sm:gap-4 sm:px-8 sm:pt-7">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onGoHome}
          className="focus-ring flex shrink-0 items-center gap-1.5 rounded-full py-1 pr-1 text-[#17161b] transition-opacity hover:opacity-75 sm:gap-2 sm:pr-2"
        >
          <svg
            width="24"
            height="16"
            viewBox="0 0 24 16"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <path
              d="M7 1.5C3.962 1.5 1.5 3.962 1.5 7V9C1.5 12.038 3.962 14.5 7 14.5C9.1 14.5 10.6 13.1 12 13.1C13.4 13.1 14.9 14.5 17 14.5C20.038 14.5 22.5 12.038 22.5 9V7C22.5 3.962 20.038 1.5 17 1.5C14.9 1.5 13.4 2.9 12 2.9C10.6 2.9 9.1 1.5 7 1.5Z"
              fill="#17161b"
            />
          </svg>
          <span className="text-[16px] font-semibold tracking-[-0.02em]">norn</span>
        </button>

        {events.length > 0 && (
          <div ref={menuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              className="focus-ring flex whitespace-nowrap items-center gap-1 rounded-full border border-[var(--hairline)] bg-[#fefffd] px-2.5 py-1.5 text-[12px] font-medium text-[#5e605c] transition-colors hover:border-[var(--hairline-strong)] hover:text-[#17161b] sm:gap-1.5 sm:px-3 sm:text-[13px]"
            >
              <span>一覧</span>
              <span className="text-[11px] text-[#8a8d87] tabular-nums sm:text-[12px]">
                {events.length}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-[#8a8d87]" strokeWidth={1.75} />
            </button>

            {menuOpen && (
              <div className="animate-gentle-in absolute left-0 z-40 mt-2 w-80 rounded-2xl border border-[var(--hairline-strong)] bg-[#fefffd] p-1.5 shadow-[0_12px_32px_rgba(23,22,27,0.08)]">
                <div className="px-2.5 py-1.5 text-[11px] font-medium text-[#8a8d87]">
                  作成済みの日程調整
                </div>
                <div className="max-h-72 overflow-y-auto">
                  {events.map((ev) => {
                    const active = route === 'poll' && ev.id === currentEventId;
                    return (
                      <div
                        key={ev.id}
                        className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 transition-colors ${
                          active ? 'bg-[#ebedea]' : 'hover:bg-[#f4f5f2]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            onSelectEvent(ev.id, 'answer');
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="truncate text-[13px] font-medium text-[#17161b]">
                            {ev.title}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#8a8d87] tabular-nums">
                            <span>{granularityBadge(ev.granularity)}</span>
                            <span>·</span>
                            <span>{ev.responseCount}人回答</span>
                          </div>
                        </button>
                        <button
                          type="button"
                          title="結果だけ見る"
                          onClick={() => {
                            setMenuOpen(false);
                            onSelectEvent(ev.id, 'results');
                          }}
                          className="focus-ring shrink-0 rounded-full bg-[#fefffd] px-2.5 py-1 text-[11px] font-medium text-[#5e605c] ring-1 ring-[var(--hairline)] transition-colors hover:text-[#17161b]"
                        >
                          結果
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {route === 'poll' && (
          <div ref={shareRef} className="relative">
            <button
              type="button"
              onClick={() => setShareOpen((v) => !v)}
              aria-expanded={shareOpen}
              className="focus-ring flex whitespace-nowrap items-center gap-1.5 rounded-full bg-[#ebedea] px-3 py-1.5 text-[12px] font-medium text-[#17161b] transition-[background-color,transform] duration-150 hover:bg-[#e1e4df] active:scale-[0.98] sm:px-3.5 sm:text-[13px]"
            >
              {copiedKind ? (
                <>
                  <Check className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>コピー済</span>
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>URL共有</span>
                </>
              )}
            </button>

            {shareOpen && (
              <div className="animate-gentle-in absolute right-0 z-40 mt-2 w-60 rounded-2xl border border-[var(--hairline-strong)] bg-[#fefffd] p-1.5 shadow-[0_12px_32px_rgba(23,22,27,0.08)]">
                <button
                  type="button"
                  onClick={() => {
                    onCopyUrl('answer');
                    setShareOpen(false);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[13px] text-[#17161b] transition-colors hover:bg-[#f4f5f2]"
                >
                  <span className="flex items-center gap-2 font-medium">
                    <Link2 className="h-3.5 w-3.5 text-[#5e605c]" strokeWidth={1.75} />
                    回答用URLをコピー
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onCopyUrl('results');
                    setShareOpen(false);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[13px] text-[#17161b] transition-colors hover:bg-[#f4f5f2]"
                >
                  <span className="flex items-center gap-2 font-medium">
                    <Eye className="h-3.5 w-3.5 text-[#5e605c]" strokeWidth={1.75} />
                    結果だけ見るURLをコピー
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        {route === 'poll' ? (
          <button
            type="button"
            onClick={onGoHome}
            className="focus-ring flex whitespace-nowrap items-center gap-1.5 rounded-full bg-[#17161b] px-3.5 py-1.5 text-[12px] font-medium text-[#fefffd] transition-[background-color,transform] duration-150 hover:bg-[#2a2931] active:scale-[0.98] sm:px-4 sm:text-[13px]"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} />
            <span>新しく作る</span>
          </button>
        ) : (
          events[0] && (
            <button
              type="button"
              onClick={() => onSelectEvent(events[0].id, 'results')}
              className="focus-ring flex whitespace-nowrap items-center gap-1.5 rounded-full bg-[#ebedea] px-3.5 py-1.5 text-[12px] font-medium text-[#17161b] transition-colors hover:bg-[#e1e4df] sm:text-[13px]"
            >
              <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>サンプル結果を見る</span>
            </button>
          )
        )}
      </div>
    </header>
  );
}

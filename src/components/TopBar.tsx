import {
  GlassButton,
  GlassGroup,
  GlassMenu,
  GlassMenuHeading,
  GlassMenuItem,
  GlassMenuPopup,
  GlassMenuSeparator,
  GlassMenuSubmenu,
  GlassMenuSubmenuPopup,
  GlassMenuSubmenuTrigger,
  GlassMenuTrigger,
} from '@glass-hq/liquid-glass/react';
import { Check, ChevronDown, Eye, Link2, Pencil, Plus } from 'lucide-react';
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
  if (g === 'time') return '時間刻み';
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
  return (
    <header className="sticky top-0 z-40 mx-auto flex w-full max-w-[1060px] items-center justify-between gap-2 px-4 pt-4 pb-4 sm:gap-4 sm:px-8 sm:pt-5">
      {/* Left Liquid Glass Group: Brand + Morphing Event Menu */}
      <GlassGroup spacing={6} className="flex items-center gap-2">
        <GlassButton onClick={onGoHome} aria-label="norn ホーム">
          <svg
            width="22"
            height="14"
            viewBox="0 0 24 16"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <path
              d="M7 1.5C3.962 1.5 1.5 3.962 1.5 7V9C1.5 12.038 3.962 14.5 7 14.5C9.1 14.5 10.6 13.1 12 13.1C13.4 13.1 14.9 14.5 17 14.5C20.038 14.5 22.5 12.038 22.5 9V7C22.5 3.962 20.038 1.5 17 1.5C14.9 1.5 13.4 2.9 12 2.9C10.6 2.9 9.1 1.5 7 1.5Z"
              fill="currentColor"
            />
          </svg>
          <span className="text-[14px] font-semibold tracking-[-0.02em]">norn</span>
        </GlassButton>

        {events.length > 0 && (
          <GlassMenu>
            <GlassMenuTrigger aria-label="作成済みの日程調整一覧">
              <span className="text-[13px] font-medium">一覧</span>
              <span className="text-[12px] opacity-55 tabular-nums">{events.length}</span>
              <ChevronDown className="h-3.5 w-3.5 opacity-60" strokeWidth={1.75} />
            </GlassMenuTrigger>
            <GlassMenuPopup
              aria-label="作成済みの日程調整"
              align="start"
              style={{ '--lg-menu-width': '236px' } as React.CSSProperties}
            >
              <GlassMenuHeading>作成済みの日程調整</GlassMenuHeading>
              {events.map((ev) => {
                const active = route === 'poll' && ev.id === currentEventId;
                return (
                  <GlassMenuSubmenu key={ev.id}>
                    <GlassMenuSubmenuTrigger
                      current={active}
                      detail={`${granularityBadge(ev.granularity)} · ${ev.responseCount}人回答`}
                    >
                      {ev.title}
                    </GlassMenuSubmenuTrigger>
                    <GlassMenuSubmenuPopup>
                      <GlassMenuItem
                        icon={<Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />}
                        checked={active}
                        onSelect={() => onSelectEvent(ev.id, 'answer')}
                      >
                        回答・編集する
                      </GlassMenuItem>
                      <GlassMenuItem
                        icon={<Eye className="h-3.5 w-3.5" strokeWidth={1.75} />}
                        onSelect={() => onSelectEvent(ev.id, 'results')}
                      >
                        結果だけ見る
                      </GlassMenuItem>
                    </GlassMenuSubmenuPopup>
                  </GlassMenuSubmenu>
                );
              })}
              <GlassMenuSeparator />
              <GlassMenuItem
                icon={<Plus className="h-3.5 w-3.5" strokeWidth={1.75} />}
                onSelect={onGoHome}
              >
                新しい日程調整を作る
              </GlassMenuItem>
            </GlassMenuPopup>
          </GlassMenu>
        )}
      </GlassGroup>

      {/* Right controls: untinted GlassMenu + standalone dark-tinted primary GlassButton */}
      <div className="flex shrink-0 items-center gap-2">
        {route === 'poll' && (
          <GlassMenu>
            <GlassMenuTrigger aria-label="URLを共有">
              {copiedKind ? (
                <>
                  <Check className="h-3.5 w-3.5" strokeWidth={2} />
                  <span className="text-[13px] font-medium">コピー済</span>
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span className="hidden text-[13px] font-medium sm:inline">URL共有</span>
                  <span className="text-[13px] font-medium sm:hidden">共有</span>
                </>
              )}
            </GlassMenuTrigger>
            <GlassMenuPopup
              aria-label="URL共有"
              align="end"
              style={{ '--lg-menu-width': '228px' } as React.CSSProperties}
            >
              <GlassMenuItem
                icon={<Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />}
                detail="回答・編集ページのURL"
                onSelect={() => onCopyUrl('answer')}
              >
                回答用URLをコピー
              </GlassMenuItem>
              <GlassMenuItem
                icon={<Eye className="h-3.5 w-3.5" strokeWidth={1.75} />}
                detail="集計ヒートマップ専用URL"
                onSelect={() => onCopyUrl('results')}
              >
                結果だけ見るURLをコピー
              </GlassMenuItem>
            </GlassMenuPopup>
          </GlassMenu>
        )}

        {route === 'poll' ? (
          <GlassButton
            tint="#17161b"
            style={{ color: '#fefffd' }}
            onClick={onGoHome}
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} />
            <span className="hidden text-[13px] font-medium sm:inline">新しく作る</span>
            <span className="text-[13px] font-medium sm:hidden">新規</span>
          </GlassButton>
        ) : (
          events[0] && (
            <GlassButton onClick={() => onSelectEvent(events[0].id, 'results')}>
              <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span className="text-[13px] font-medium">サンプル結果</span>
            </GlassButton>
          )
        )}
      </div>
    </header>
  );
}

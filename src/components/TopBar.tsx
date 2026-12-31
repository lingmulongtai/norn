import {
  GlassButton,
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
import {
  Check,
  ChevronDown,
  ChevronLeft,
  Eye,
  Link2,
  Pencil,
  Plus,
} from 'lucide-react';
import type { ScheduleGranularity } from '../types';
import type { MyEventItem } from './MyEventsView';
import { NornMark } from './NornMark';

interface TopBarProps {
  route: 'home' | 'new' | 'poll' | 'edit' | 'legal';
  currentEventId?: string;
  items: MyEventItem[];
  onGoHome: () => void;
  onCreateNew: () => void;
  onBackToPoll?: () => void;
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
  items,
  onGoHome,
  onCreateNew,
  onBackToPoll,
  onSelectEvent,
  onCopyUrl,
  copiedKind,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-40 w-full bg-gradient-to-b from-[#f9fbf8]/92 via-[#f9fbf8]/72 to-transparent">
      <div className="mx-auto flex w-full max-w-[1060px] items-center justify-between gap-2 px-4 pt-4 pb-4 sm:gap-4 sm:px-8 sm:pt-5 sm:pb-5">
        {/* Left: Unboxed, bold norn brand title & subtitle (pointer-cursor link to Home) */}
        <a
          href="/"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            onGoHome();
          }}
          aria-label="norn — スケジューリング・日程調整アプリ マイイベントへ"
          className="focus-ring group flex min-w-0 cursor-pointer items-center gap-2.5 rounded-xl text-left no-underline transition-opacity hover:opacity-75 sm:gap-3.5"
        >
          <NornMark
            className={
              route === 'poll'
                ? 'h-[22px] w-[34px] text-[#17161b] sm:h-[30px] sm:w-[46px]'
                : 'h-[26px] w-[40px] text-[#17161b] sm:h-[30px] sm:w-[46px]'
            }
          />
          <span className="flex flex-col leading-none">
            <span
              className={
                route === 'poll'
                  ? 'text-[22px] font-bold tracking-[-0.045em] text-[#17161b] sm:text-[29px]'
                  : 'text-[25px] font-bold tracking-[-0.045em] text-[#17161b] sm:text-[29px]'
              }
            >
              norn
            </span>
            <span className="mt-1 text-[10.5px] font-medium tracking-[-0.01em] text-[#8a8d87] sm:text-[11.5px]">
              <span className={route === 'poll' ? 'hidden sm:inline' : ''}>
                スケジューリングアプリ
              </span>
              {route === 'poll' && <span className="sm:hidden">日程調整</span>}
              <span className="hidden sm:inline"> · by lingmulongtai</span>
            </span>
          </span>
        </a>

        {/* Right: Route-aware native Liquid Glass controls */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {route === 'new' && (
            <GlassButton onClick={onGoHome}>
              <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.9} />
              <span className="text-[13px] font-medium">マイイベント</span>
            </GlassButton>
          )}

          {route === 'edit' && onBackToPoll && (
            <GlassButton onClick={onBackToPoll}>
              <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.9} />
              <span className="text-[13px] font-medium">イベントへ戻る</span>
            </GlassButton>
          )}

          {route !== 'home' && route !== 'legal' && items.length > 0 && (
            <GlassMenu>
              <GlassMenuTrigger aria-label="マイイベント一覧">
                <span className="text-[13px] font-medium">一覧</span>
                <span className="text-[12px] opacity-55 tabular-nums">{items.length}</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-60" strokeWidth={1.75} />
              </GlassMenuTrigger>
              <GlassMenuPopup
                aria-label="マイイベント一覧"
                align="end"
                style={{ '--lg-menu-width': '252px' } as React.CSSProperties}
              >
                <GlassMenuHeading>マイイベント（作成・招待済）</GlassMenuHeading>
                {items.map(({ summary: ev, role }) => {
                  const active = route === 'poll' && ev.id === currentEventId;
                  const roleText = role === 'creator' ? '作成者' : '参加者';
                  return (
                    <GlassMenuSubmenu key={ev.id}>
                      <GlassMenuSubmenuTrigger
                        current={active}
                        detail={`${roleText} · ${granularityBadge(ev.granularity)} · ${ev.responseCount}人`}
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
                  onSelect={onCreateNew}
                >
                  新しい日程調整を作る
                </GlassMenuItem>
              </GlassMenuPopup>
            </GlassMenu>
          )}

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

          {route === 'poll' && (
            <GlassButton
              tint="#17161b"
              style={{ color: '#fefffd' }}
              onClick={onCreateNew}
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              <span className="hidden text-[13px] font-medium sm:inline">新しく作る</span>
              <span className="text-[13px] font-medium sm:hidden">新規</span>
            </GlassButton>
          )}
        </div>
      </div>
    </header>
  );
}

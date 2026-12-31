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
import { Check, ChevronDown, Eye, Link2, Pencil, Plus } from 'lucide-react';
import type { PollSummary, ScheduleGranularity } from '../types';
import { NornMark } from './NornMark';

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
      {/* Left: Prominent Liquid Glass Brand Capsule + Morphing Event Menu */}
      <div className="flex items-center gap-1.5 sm:gap-2.5">
        <GlassButton
          onClick={onGoHome}
          aria-label="norn — スケジューリング・日程調整アプリ ホーム"
          className="brand-glass-pill"
        >
          <NornMark className="h-[18px] w-[28px] sm:h-[22px] sm:w-[34px]" />
          <span className="text-[18px] font-bold tracking-[-0.04em] sm:text-[22px]">
            norn
          </span>
          <span
            aria-hidden="true"
            className="mx-0.5 hidden h-5 w-px bg-[#17161b]/14 md:block"
          />
          <span className="hidden flex-col items-start text-left leading-[1.2] md:flex">
            <span className="text-[11px] font-medium tracking-[-0.01em] text-[#5e605c]">
              スケジューリングアプリ
            </span>
            <span className="text-[10px] font-normal tracking-[0.01em] text-[#8a8d87]">
              by lingmulongtai
            </span>
          </span>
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
              style={{ '--lg-menu-width': '244px' } as React.CSSProperties}
            >
              <GlassMenuHeading>norn · 作成済みの日程調整</GlassMenuHeading>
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
      </div>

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

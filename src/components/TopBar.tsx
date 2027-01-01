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
  Globe,
  KeyRound,
  Link2,
  Moon,
  Pencil,
  Plus,
  QrCode,
  Sun,
  SunMoon,
} from 'lucide-react';
import { LOCALES, useI18n } from '../lib/i18n';
import { useTheme, type ThemeMode } from '../lib/theme';
import type { ScheduleGranularity } from '../types';
import type { MyEventItem } from './MyEventsView';
import { NornMark } from './NornMark';

interface TopBarProps {
  route: 'home' | 'new' | 'poll' | 'edit' | 'legal';
  currentEventId?: string;
  hasCover?: boolean;
  /** Embedded inside the left studio column so the right inspector panel can extend full-height */
  embedded?: boolean;
  isOrganizer?: boolean;
  items: MyEventItem[];
  onGoHome: () => void;
  onCreateNew: () => void;
  onBackToPoll?: () => void;
  onSelectEvent: (id: string, view?: 'answer' | 'results') => void;
  onCopyUrl: (kind: 'answer' | 'results' | 'manage') => void;
  onOpenQr?: () => void;
  copiedKind: 'answer' | 'results' | 'manage' | null;
}

const PRIMARY_LOCALES = LOCALES.filter((l) => l.primary);
const OTHER_LOCALES = LOCALES.filter((l) => !l.primary);

export function TopBar({
  route,
  currentEventId,
  hasCover = false,
  embedded = false,
  isOrganizer = false,
  items,
  onGoHome,
  onCreateNew,
  onBackToPoll,
  onSelectEvent,
  onCopyUrl,
  onOpenQr,
  copiedKind,
}: TopBarProps) {
  const { locale, localeMeta, setLocale, t } = useI18n();
  const { mode: themeMode, resolved: resolvedTheme, setMode: setThemeMode } = useTheme();

  const granularityBadge = (g: ScheduleGranularity): string => {
    if (g === 'time') return t('common.granularity.time');
    if (g === 'period') return t('common.granularity.period');
    if (g === 'custom') return t('common.granularity.custom');
    return t('common.granularity.date');
  };

  const compactHeader = route === 'poll' || route === 'new' || route === 'edit';
  const tightPollDesktop = embedded && route === 'poll';
  const primaryBtnTint = resolvedTheme === 'dark' ? '#f4f6f3' : '#17161b';
  const primaryBtnColor = resolvedTheme === 'dark' ? '#14151a' : '#fefffd';

  const ThemeIcon =
    themeMode === 'system' ? SunMoon : resolvedTheme === 'dark' ? Moon : Sun;

  return (
    <header
      className={
        embedded
          ? 'sticky top-0 z-40 w-full shrink-0 transition-colors duration-200 lg:static lg:z-20'
          : `sticky top-0 z-40 w-full transition-colors duration-200 ${
              hasCover
                ? 'bg-transparent'
                : resolvedTheme === 'dark'
                  ? 'bg-gradient-to-b from-[#0f1014]/92 via-[#0f1014]/72 to-transparent'
                  : 'bg-gradient-to-b from-[#f9fbf8]/92 via-[#f9fbf8]/72 to-transparent'
            }`
      }
    >
      <div
        className={
          embedded
            ? 'flex w-full items-center justify-between gap-2 pt-3.5 pb-4 sm:gap-3 lg:pt-1 lg:pb-5'
            : 'mx-auto flex w-full max-w-[1160px] items-center justify-between gap-2 px-4 pt-4 pb-4 sm:gap-4 sm:px-8 sm:pt-5 sm:pb-5'
        }
      >
        {/* Left: Unboxed, bold norn brand title & subtitle (pointer-cursor link to Home) */}
        <a
          href="/"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            onGoHome();
          }}
          aria-label={t('brand.ariaHome')}
          className="focus-ring group flex min-w-0 cursor-pointer items-center gap-2.5 rounded-xl text-left no-underline transition-opacity hover:opacity-75 sm:gap-3"
        >
          <NornMark
            className={
              route === 'poll'
                ? 'h-[20px] w-[30px] shrink-0 text-[#17161b] sm:h-[30px] sm:w-[46px]'
                : 'h-[26px] w-[40px] shrink-0 text-[#17161b] sm:h-[30px] sm:w-[46px]'
            }
          />
          <span className="flex min-w-0 flex-col leading-none">
            <span
              className={
                route === 'poll'
                  ? 'text-[19px] font-bold tracking-[-0.045em] text-[#17161b] sm:text-[29px]'
                  : 'text-[25px] font-bold tracking-[-0.045em] text-[#17161b] sm:text-[29px]'
              }
            >
              norn
            </span>
            <span
              className={
                route === 'poll'
                  ? 'mt-1 hidden truncate text-[10.5px] font-medium tracking-[-0.01em] text-[#5e605c] sm:block sm:text-[11.5px]'
                  : 'mt-1 truncate text-[10.5px] font-medium tracking-[-0.01em] text-[#5e605c] sm:text-[11.5px]'
              }
            >
              <span>{t('brand.subtitle')}</span>
              {!tightPollDesktop && (
                <span className="hidden sm:inline"> · by lingmulongtai</span>
              )}
            </span>
          </span>
        </a>

        {/* Right: Route-aware native Liquid Glass controls + Theme + Language Switcher */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {route === 'new' && (
            <GlassButton onClick={onGoHome}>
              <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.9} />
              <span className="text-[13px] font-medium">{t('topbar.myEvents')}</span>
            </GlassButton>
          )}

          {route === 'edit' && onBackToPoll && (
            <GlassButton onClick={onBackToPoll}>
              <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.9} />
              <span className="text-[13px] font-medium">{t('topbar.backToPoll')}</span>
            </GlassButton>
          )}

          {route !== 'home' && route !== 'legal' && items.length > 0 && (
            <GlassMenu>
              <GlassMenuTrigger
                aria-label={t('topbar.listAria')}
                className={compactHeader ? 'lg-compact-mobile' : undefined}
              >
                <span
                  className={
                    tightPollDesktop
                      ? 'hidden text-[13px] font-medium xl:inline'
                      : compactHeader
                        ? 'hidden text-[13px] font-medium sm:inline'
                        : 'text-[13px] font-medium'
                  }
                >
                  {t('topbar.list')}
                </span>
                <span className="text-[12px] font-medium opacity-70 tabular-nums sm:opacity-55">
                  {items.length}
                </span>
                <ChevronDown className="h-3.5 w-3.5 opacity-60" strokeWidth={1.75} />
              </GlassMenuTrigger>
              <GlassMenuPopup
                aria-label={t('topbar.listAria')}
                align="end"
                style={{ '--lg-menu-width': '258px' } as React.CSSProperties}
              >
                <GlassMenuHeading>{t('topbar.listHeading')}</GlassMenuHeading>
                {items.map(({ summary: ev, role }) => {
                  const active = route === 'poll' && ev.id === currentEventId;
                  const roleText =
                    role === 'creator'
                      ? t('common.role.creator')
                      : t('common.role.participant');
                  return (
                    <GlassMenuSubmenu key={ev.id}>
                      <GlassMenuSubmenuTrigger
                        current={active}
                        detail={`${roleText} · ${granularityBadge(ev.granularity)} · ${t('common.personCount', { count: ev.responseCount })}`}
                      >
                        {ev.title}
                      </GlassMenuSubmenuTrigger>
                      <GlassMenuSubmenuPopup>
                        <GlassMenuItem
                          icon={<Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />}
                          checked={active}
                          onSelect={() => onSelectEvent(ev.id, 'answer')}
                        >
                          {t('topbar.answerEdit')}
                        </GlassMenuItem>
                        <GlassMenuItem
                          icon={<Eye className="h-3.5 w-3.5" strokeWidth={1.75} />}
                          onSelect={() => onSelectEvent(ev.id, 'results')}
                        >
                          {t('topbar.viewResultsOnly')}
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
                  {t('topbar.createNewPoll')}
                </GlassMenuItem>
              </GlassMenuPopup>
            </GlassMenu>
          )}

          {route === 'poll' && (
            <GlassMenu>
              <GlassMenuTrigger
                aria-label={t('topbar.shareUrlAria')}
                className="lg-compact-mobile"
              >
                {copiedKind ? (
                  <>
                    <Check className="h-3.5 w-3.5" strokeWidth={2} />
                    <span
                      className={
                        tightPollDesktop
                          ? 'hidden text-[13px] font-medium xl:inline'
                          : 'hidden text-[13px] font-medium sm:inline'
                      }
                    >
                      {t('topbar.copied')}
                    </span>
                  </>
                ) : (
                  <>
                    <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span
                      className={
                        tightPollDesktop
                          ? 'hidden text-[13px] font-medium xl:inline'
                          : 'hidden text-[13px] font-medium sm:inline'
                      }
                    >
                      {t('topbar.shareUrl')}
                    </span>
                  </>
                )}
              </GlassMenuTrigger>
              <GlassMenuPopup
                aria-label={t('topbar.shareUrlAria')}
                align="end"
                style={{ '--lg-menu-width': '262px' } as React.CSSProperties}
              >
                <GlassMenuItem
                  icon={<Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />}
                  detail={t('topbar.copyAnswerUrlDetail')}
                  onSelect={() => onCopyUrl('answer')}
                >
                  {t('topbar.copyAnswerUrl')}
                </GlassMenuItem>
                <GlassMenuItem
                  icon={<Eye className="h-3.5 w-3.5" strokeWidth={1.75} />}
                  detail={t('topbar.copyResultsUrlDetail')}
                  onSelect={() => onCopyUrl('results')}
                >
                  {t('topbar.copyResultsUrl')}
                </GlassMenuItem>
                {onOpenQr && (
                  <GlassMenuItem
                    icon={<QrCode className="h-3.5 w-3.5" strokeWidth={1.75} />}
                    detail={t('topbar.qrDetail')}
                    onSelect={onOpenQr}
                  >
                    {t('topbar.qrTitle')}
                  </GlassMenuItem>
                )}
                {isOrganizer && (
                  <>
                    <GlassMenuSeparator />
                    <GlassMenuItem
                      icon={<KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} />}
                      detail={t('topbar.copyManageUrlDetail')}
                      onSelect={() => onCopyUrl('manage')}
                    >
                      {t('topbar.copyManageUrl')}
                    </GlassMenuItem>
                  </>
                )}
              </GlassMenuPopup>
            </GlassMenu>
          )}

          {route === 'poll' && (
            <GlassButton
              tint={primaryBtnTint}
              style={{ color: primaryBtnColor }}
              aria-label={t('topbar.new')}
              onClick={onCreateNew}
              className="lg-compact-mobile"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              <span
                className={
                  tightPollDesktop
                    ? 'hidden text-[13px] font-medium xl:inline'
                    : 'hidden text-[13px] font-medium sm:inline'
                }
              >
                {t('topbar.new')}
              </span>
            </GlassButton>
          )}

          {/* Theme Switcher (Light / Dark / System) */}
          <GlassMenu>
            <GlassMenuTrigger
              aria-label={t('theme.switchAria')}
              data-testid="theme-switcher"
              className="lg-round"
            >
              <ThemeIcon className="h-3.5 w-3.5 shrink-0 opacity-85" strokeWidth={1.75} />
            </GlassMenuTrigger>
            <GlassMenuPopup
              aria-label={t('theme.switchAria')}
              align="end"
              style={{ '--lg-menu-width': '176px' } as React.CSSProperties}
            >
              <GlassMenuHeading>{t('theme.heading')}</GlassMenuHeading>
              {(
                [
                  { id: 'light', label: t('theme.light'), Icon: Sun },
                  { id: 'dark', label: t('theme.dark'), Icon: Moon },
                  { id: 'system', label: t('theme.system'), Icon: SunMoon },
                ] as { id: ThemeMode; label: string; Icon: typeof Sun }[]
              ).map(({ id, label, Icon }) => (
                <GlassMenuItem
                  key={id}
                  checked={themeMode === id}
                  icon={<Icon className="h-3.5 w-3.5" strokeWidth={1.75} />}
                  onSelect={() => setThemeMode(id)}
                >
                  {label}
                </GlassMenuItem>
              ))}
            </GlassMenuPopup>
          </GlassMenu>

          {/* Native Liquid Glass Language Switcher */}
          <GlassMenu>
            <GlassMenuTrigger
              aria-label={t('lang.switch')}
              data-testid="lang-switcher"
              className={compactHeader ? 'lg-compact-mobile' : undefined}
            >
              <Globe className="h-3.5 w-3.5 shrink-0 opacity-80" strokeWidth={1.75} />
              <span
                className={
                  compactHeader
                    ? 'hidden text-[12.5px] font-medium sm:inline'
                    : 'text-[12.5px] font-medium'
                }
              >
                {compactHeader ? localeMeta.shortLabel : localeMeta.nativeLabel}
              </span>
              <ChevronDown
                className={
                  compactHeader
                    ? 'hidden h-3 w-3 opacity-55 sm:inline'
                    : 'h-3 w-3 opacity-55'
                }
                strokeWidth={1.75}
              />
            </GlassMenuTrigger>
            <GlassMenuPopup
              aria-label={t('lang.switch')}
              align="end"
              style={{ '--lg-menu-width': '196px' } as React.CSSProperties}
            >
              <GlassMenuHeading>{t('lang.primary')}</GlassMenuHeading>
              {PRIMARY_LOCALES.map((item) => (
                <GlassMenuItem
                  key={item.code}
                  checked={locale === item.code}
                  detail={item.code.toUpperCase()}
                  onSelect={() => setLocale(item.code)}
                >
                  {item.nativeLabel}
                </GlassMenuItem>
              ))}
              <GlassMenuSeparator />
              <GlassMenuHeading>{t('lang.other')}</GlassMenuHeading>
              {OTHER_LOCALES.map((item) => (
                <GlassMenuItem
                  key={item.code}
                  checked={locale === item.code}
                  detail={item.code.toUpperCase()}
                  onSelect={() => setLocale(item.code)}
                >
                  {item.nativeLabel}
                </GlassMenuItem>
              ))}
            </GlassMenuPopup>
          </GlassMenu>
        </div>
      </div>
    </header>
  );
}

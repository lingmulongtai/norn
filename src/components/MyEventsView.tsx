import {
  Briefcase,
  CalendarCheck2,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Eye,
  EyeOff,
  HelpCircle,
  Link2,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  Repeat,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { getCoverPreset, isPhotoCover, resolveRenderableCoverUrl } from '../lib/covers';
import {
  formatCreatedDateLocalized,
  formatDateShortJa,
  formatRangeSeparator,
} from '../lib/dates';
import { useI18n } from '../lib/i18n';
import { getSavedIdentity, type TrackedRole } from '../lib/localHistory';
import { useTheme } from '../lib/theme';
import type { PollSummary, ScheduleGranularity } from '../types';
import {
  GooeyMorphCard,
  GooeySearchBar,
  InkButton,
  InkMenu,
  type GooeyMorphItem,
  type GooeySearchItem,
  type InkMenuEntry,
} from './gooey';
import type { CreatePresetId } from './CreateEventView';
import { NornMark } from './NornMark';

export interface MyEventItem {
  summary: PollSummary;
  role: TrackedRole;
  creatorToken?: string;
}

interface MyEventsViewProps {
  items: MyEventItem[];
  loading: boolean;
  onCreateNew: (preset?: CreatePresetId) => void;
  onSelectEvent: (id: string, view?: 'answer' | 'results') => void;
  onEditEvent: (id: string) => void;
  onCopyTemplate: (id: string) => void;
  onHideEvent: (id: string) => void;
  onDeleteEvent: (id: string, creatorToken?: string) => Promise<void>;
  onCopyUrl: (id: string) => void;
}

function LandingGuideAndFaq({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  const [openFaq, setOpenFaq] = useState<number | null>(compact ? null : 0);
  const [guideOpen, setGuideOpen] = useState(!compact);

  const steps = [
    { num: '01', title: t('lp.step1Title'), body: t('lp.step1Body') },
    { num: '02', title: t('lp.step2Title'), body: t('lp.step2Body') },
    { num: '03', title: t('lp.step3Title'), body: t('lp.step3Body') },
  ];

  const features = [
    { icon: Sparkles, title: t('lp.feat1Title'), body: t('lp.feat1Body') },
    { icon: CalendarCheck2, title: t('lp.feat2Title'), body: t('lp.feat2Body') },
    { icon: Shield, title: t('lp.feat3Title'), body: t('lp.feat3Body') },
    { icon: Lock, title: t('lp.feat4Title'), body: t('lp.feat4Body') },
  ];

  const faqs = [
    { q: t('lp.faq1Q'), a: t('lp.faq1A') },
    { q: t('lp.faq2Q'), a: t('lp.faq2A') },
    { q: t('lp.faq3Q'), a: t('lp.faq3A') },
    { q: t('lp.faq4Q'), a: t('lp.faq4A') },
    { q: t('lp.faq5Q'), a: t('lp.faq5A') },
  ];

  const content = (
    <div className="space-y-8">
      {/* 3-Step Usage */}
      <section>
        <h2 className="mb-3.5 text-[14px] font-semibold tracking-[-0.015em] text-[#17161b]">
          {t('lp.howTitle')}
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {steps.map((s) => (
            <div
              key={s.num}
              className="rounded-[20px] border border-[var(--hairline)] bg-[#fefffd] p-4"
            >
              <div className="text-[11px] font-semibold tracking-[0.04em] text-[#8a8d87] tabular-nums">
                {s.num}
              </div>
              <div className="mt-1.5 text-[14px] font-semibold tracking-[-0.015em] text-[#17161b]">
                {s.title}
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[#5e605c]">
                {s.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Feature Highlights */}
      <section>
        <h2 className="mb-3.5 text-[14px] font-semibold tracking-[-0.015em] text-[#17161b]">
          {t('lp.featuresTitle')}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {features.map(({ icon: Icon, title, body }) => (
            <div
              key={title}
              className="flex items-start gap-3 rounded-[20px] border border-[var(--hairline)] bg-[#fefffd] p-4"
            >
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#f4f5f2] text-[#17161b]">
                <Icon className="h-4 w-4" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <div className="text-[13.5px] font-semibold text-[#17161b]">{title}</div>
                <p className="mt-0.5 text-[12px] leading-relaxed text-[#5e605c]">
                  {body}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ Accordion */}
      <section>
        <h2 className="mb-3 text-[14px] font-semibold tracking-[-0.015em] text-[#17161b]">
          {t('lp.faqTitle')}
        </h2>
        <div className="apple-group-card divide-y divide-black/[0.06]">
          {faqs.map((item, idx) => {
            const open = openFaq === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenFaq(open ? null : idx)}
                  className="focus-ring flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-black/[0.018]"
                >
                  <span className="text-[13px] font-medium text-[#17161b]">{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[#8a8d87] transition-transform duration-200 ${
                      open ? 'rotate-180 text-[#17161b]' : ''
                    }`}
                    strokeWidth={1.75}
                  />
                </button>
                <div className={`accordion-grid ${open ? 'accordion-open' : 'accordion-closed'}`}>
                  <div className="overflow-hidden">
                    <p className="px-4 pb-3.5 text-[12.5px] leading-relaxed text-[#5e605c]">
                      {item.a}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );

  if (!compact) {
    return <div className="mt-10">{content}</div>;
  }

  return (
    <div className="mt-10 border-t border-[var(--hairline)] pt-6">
      <button
        type="button"
        onClick={() => setGuideOpen((v) => !v)}
        aria-expanded={guideOpen}
        className="focus-ring flex w-full cursor-pointer items-center justify-between gap-2 rounded-2xl px-2 py-1.5 text-left text-[13px] font-medium text-[#5e605c] transition-colors hover:text-[#17161b]"
      >
        <span className="inline-flex items-center gap-1.5">
          <HelpCircle className="h-4 w-4" strokeWidth={1.75} />
          <span>{t('lp.compactToggle')}</span>
        </span>
        <ChevronDown
          className={`h-4 w-4 transition-transform duration-200 ${guideOpen ? 'rotate-180' : ''}`}
          strokeWidth={1.75}
        />
      </button>
      <div className={`accordion-grid ${guideOpen ? 'accordion-open' : 'accordion-closed'}`}>
        <div className="overflow-hidden">
          <div className="pt-5">{content}</div>
        </div>
      </div>
    </div>
  );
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
  const { resolved: theme } = useTheme();

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(({ summary, role }) => {
      const roleLabel =
        role === 'creator'
          ? t('common.role.creator').toLowerCase()
          : t('common.role.participant').toLowerCase();
      return (
        summary.title.toLowerCase().includes(q) ||
        roleLabel.includes(q) ||
        (summary.dateRangeStart ?? '').toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, t]);

  const searchSuggestions = useMemo<GooeySearchItem[]>(
    () =>
      filteredItems.slice(0, 6).map(({ summary }) => ({
        id: summary.id,
        label: summary.title,
        meta:
          summary.responseCount > 0
            ? t('home.respondedCount', { count: summary.responseCount })
            : t('home.noResponses'),
      })),
    [filteredItems, t],
  );

  const quickMorphItems = useMemo<GooeyMorphItem[]>(() => {
    const list: GooeyMorphItem[] = [
      {
        id: 'create-new',
        label: t('home.quickNew'),
        onSelect: () => onCreateNew('schedule'),
      },
      {
        id: 'create-shift-shop',
        label: t('home.tplShiftShop'),
        detail: t('home.shiftBadge'),
        onSelect: () => onCreateNew('shift-shop'),
      },
      {
        id: 'create-shift-event',
        label: t('home.tplShiftEvent'),
        detail: t('home.shiftBadge'),
        onSelect: () => onCreateNew('shift-event'),
      },
    ];
    for (const { summary } of items.slice(0, 3)) {
      list.push({
        id: `ev-${summary.id}`,
        label: summary.title,
        detail:
          summary.responseCount > 0
            ? t('home.respondedCount', { count: summary.responseCount })
            : t('home.noResponses'),
        onSelect: () => onSelectEvent(summary.id, 'answer'),
      });
    }
    return list;
  }, [items, onCreateNew, onSelectEvent, t]);

  const templateCards: {
    id: CreatePresetId;
    title: string;
    desc: string;
    icon: typeof Briefcase;
  }[] = [
    {
      id: 'shift-shop',
      title: t('home.tplShiftShop'),
      desc: t('home.tplShiftShopDesc'),
      icon: Briefcase,
    },
    {
      id: 'shift-event',
      title: t('home.tplShiftEvent'),
      desc: t('home.tplShiftEventDesc'),
      icon: Users,
    },
    {
      id: 'shift-weekly',
      title: t('home.tplShiftWeekly'),
      desc: t('home.tplShiftWeeklyDesc'),
      icon: Repeat,
    },
    {
      id: 'booking',
      title: t('home.tplBooking'),
      desc: t('home.tplBookingDesc'),
      icon: Clock,
    },
  ];

  const granularityLabel = (g: ScheduleGranularity): string => {
    if (g === 'time') return t('common.granularity.time');
    if (g === 'period') return t('common.granularity.period');
    if (g === 'custom') return t('common.granularity.custom');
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

        <div className="flex items-center gap-2">
          <GooeyMorphCard
            title={t('home.quickTitle')}
            ariaLabel={t('home.quickAria')}
            closeAriaLabel={t('common.close')}
            items={quickMorphItems}
            align="end"
            triggerSize={36}
            cardWidth={276}
          />
          <InkButton variant="primary" size="md" onClick={() => onCreateNew()}>
            <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
            <span>{t('home.createBtn')}</span>
          </InkButton>
        </div>
      </div>

      {loading && items.length === 0 ? (
        <div className="rounded-[22px] border border-black/[0.06] bg-[#fefffd] px-6 py-14 text-center text-[13.5px] text-[#8a8d87]">
          {t('common.loading')}
        </div>
      ) : items.length === 0 ? (
        <>
          <div className="rounded-[26px] border border-[var(--hairline)] bg-[#fefffd] px-6 py-12 text-center shadow-[0_1px_3px_rgba(0,0,0,0.03)] sm:px-10 sm:py-14">
            <NornMark className="mx-auto h-[30px] w-[46px] text-[#17161b]" />
            <h2 className="mt-4 text-[21px] font-bold tracking-[-0.025em] text-[#17161b] sm:text-[24px]">
              {t('lp.heroTitle')}
            </h2>
            <p className="mx-auto mt-2 max-w-[460px] text-[13.5px] leading-relaxed text-[#5e605c]">
              {t('home.emptyBody')}
            </p>
            <p className="mt-2 text-[12px] text-[#8a8d87]">{t('home.emptyNote')}</p>
            <div className="mt-6 flex justify-center">
              <InkButton variant="primary" size="lg" onClick={() => onCreateNew('schedule')}>
                <Plus className="h-4 w-4" strokeWidth={2.2} />
                <span>{t('home.emptyCta')}</span>
              </InkButton>
            </div>
          </div>

          {/* Shift & Use-Case Quick Templates */}
          <section className="mt-6">
            <h2 className="mb-3 text-[13px] font-semibold tracking-[-0.015em] text-[#5e605c]">
              {t('home.templatesTitle')}
            </h2>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {templateCards.map(({ id, title, desc, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onCreateNew(id)}
                  className="focus-ring flex cursor-pointer flex-col items-start rounded-[20px] border border-[var(--hairline)] bg-[#fefffd] p-3.5 text-left transition-all hover:border-[var(--hairline-strong)] hover:bg-[var(--surface-subtle)]"
                >
                  <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#f4f5f2] text-[#17161b]">
                    <Icon className="h-3.5 w-3.5" strokeWidth={1.85} />
                  </div>
                  <div className="mt-2.5 text-[12.5px] font-semibold leading-snug text-[#17161b]">
                    {title}
                  </div>
                  <div className="mt-0.5 text-[11px] leading-snug text-[#8a8d87]">{desc}</div>
                </button>
              ))}
            </div>
          </section>

          <LandingGuideAndFaq compact={false} />
        </>
      ) : (
        <>
          <div className="mb-3">
            <GooeySearchBar
              value={searchQuery}
              onChange={setSearchQuery}
              onSubmit={() => {
                if (filteredItems.length > 0) {
                  onSelectEvent(filteredItems[0].summary.id, 'answer');
                }
              }}
              items={searchSuggestions}
              onSelectItem={(item) => onSelectEvent(item.id, 'answer')}
              placeholder={t('home.searchPlaceholder')}
              ariaLabel={t('home.searchAria')}
              submitAriaLabel={t('cover.searchBtn')}
              clearAriaLabel={t('common.clear')}
              emptyText={t('home.searchEmpty')}
              pillHeight={44}
            />
          </div>

          {/* Subtle 1-row quick shift/booking templates strip */}
          <div className="mb-4 flex flex-wrap items-center gap-1.5">
            {templateCards.map(({ id, title, icon: Icon }) => (
              <InkButton
                key={id}
                variant="secondary"
                size="xs"
                onClick={() => onCreateNew(id)}
              >
                <Icon className="h-3 w-3" strokeWidth={1.85} />
                <span>{title}</span>
              </InkButton>
            ))}
          </div>

          {filteredItems.length === 0 ? (
            <div className="rounded-[22px] border border-[var(--hairline)] bg-[#fefffd] px-6 py-10 text-center text-[13px] text-[#8a8d87]">
              {t('home.searchEmpty')}
            </div>
          ) : (
          <div className="space-y-4">
            {filteredItems.map(({ summary, role, creatorToken }) => {
              const mine = getSavedIdentity(summary.id);
              const isConfirming = confirmDeleteId === summary.id;
              const isDeleting = deletingId === summary.id;
              const isCopied = copiedId === summary.id;
              const coverPreset = getCoverPreset(summary.coverImage);
              const coverPhoto = isPhotoCover(summary.coverImage);
              const hasCardCover = Boolean(coverPreset || coverPhoto);

              return (
                <article
                  key={summary.id}
                  onClick={() => {
                    if (!isConfirming) onSelectEvent(summary.id, 'answer');
                  }}
                  className="group relative cursor-pointer overflow-hidden rounded-[22px] border border-[var(--hairline)] bg-[#fefffd] p-4 shadow-[0_1px_3px_rgba(0,0,0,0.03)] transition-all hover:border-[var(--hairline-strong)] sm:p-5"
                >
                  {/* Event cover image / preset background layer with crisp right-side fade */}
                  {hasCardCover && (
                    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0">
                      {coverPhoto && summary.coverImage ? (
                        <img
                          src={resolveRenderableCoverUrl(summary.coverImage)}
                          alt=""
                          crossOrigin="anonymous"
                          className="h-full w-full object-cover object-right"
                        />
                      ) : coverPreset ? (
                        <div
                          className="h-full w-full"
                          style={{ background: coverPreset.cssBackground }}
                        />
                      ) : null}
                      <div
                        className="absolute inset-0"
                        style={{
                          background:
                            theme === 'dark'
                              ? 'linear-gradient(95deg, rgba(21, 23, 29, 0.94) 42%, rgba(21, 23, 29, 0.72) 74%, rgba(21, 23, 29, 0.34) 100%)'
                              : 'linear-gradient(95deg, rgba(254, 255, 253, 0.95) 42%, rgba(254, 255, 253, 0.68) 74%, rgba(254, 255, 253, 0.24) 100%)',
                        }}
                      />
                    </div>
                  )}

                  <div className="relative z-10">
                    {/* Title + Minimal Top-Right Actions (Share Link + Overflow Menu) */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectEvent(summary.id, 'answer');
                            }}
                            className="focus-ring cursor-pointer text-left text-[16.5px] font-semibold tracking-[-0.02em] text-[#17161b] group-hover:underline sm:text-[17px]"
                          >
                            {summary.title}
                          </button>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
                              role === 'creator'
                                ? 'bg-[#e6f4ec] text-[#1b6b3f]'
                                : 'bg-[#ebedea] text-[#5e605c]'
                            }`}
                          >
                            {role === 'creator'
                              ? t('common.role.creator')
                              : t('common.role.participant')}
                          </span>
                          {summary.pollKind === 'shift' && (
                            <span className="shrink-0 rounded-full bg-[#17161b] px-2 py-0.5 text-[10px] font-medium text-[#fefffd]">
                              {t('home.shiftBadge')}
                            </span>
                          )}
                        </div>

                        {/* Date range & granularity */}
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-[#5e605c] tabular-nums">
                          <span>{formatDateRange(summary)}</span>
                          <span className="text-[#c6c8c4]">·</span>
                          <span className="text-[#8a8d87]">
                            {granularityLabel(summary.granularity)}
                          </span>
                          <span className="hidden text-[#c6c8c4] sm:inline">·</span>
                          <span className="hidden text-[#8a8d87] sm:inline">
                            {t('home.createdAt', {
                              date: formatCreatedDateLocalized(summary.createdAt, locale),
                            })}
                          </span>
                        </div>
                      </div>

                      {/* Quiet 2-icon control cluster: Copy Invite URL + Paper & Ink Overflow Menu */}
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="flex shrink-0 items-center gap-1.5"
                      >
                        <InkButton
                          variant="secondary"
                          size="sm"
                          round
                          aria-label={t('home.copyInviteAria')}
                          title={t('home.copyInviteAria')}
                          onClick={() => handleCopyClick(summary.id)}
                        >
                          {isCopied ? (
                            <Check className="h-3.5 w-3.5" strokeWidth={2} />
                          ) : (
                            <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          )}
                        </InkButton>

                        <InkMenu
                          ariaLabel={t('home.moreActionsAria')}
                          triggerIcon={<MoreHorizontal className="h-3.5 w-3.5" strokeWidth={1.9} />}
                          items={[
                            {
                              id: 'answer',
                              label: mine ? t('home.editAnswer') : t('home.answer'),
                              icon: <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />,
                              onSelect: () => onSelectEvent(summary.id, 'answer'),
                            },
                            {
                              id: 'results',
                              label: t('home.viewResults'),
                              icon: <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />,
                              onSelect: () => onSelectEvent(summary.id, 'results'),
                            },
                            ...(role === 'creator'
                              ? [
                                  {
                                    id: 'edit',
                                    label: t('home.editEvent'),
                                    icon: (
                                      <SlidersHorizontal
                                        className="h-3.5 w-3.5"
                                        strokeWidth={1.75}
                                      />
                                    ),
                                    onSelect: () => onEditEvent(summary.id),
                                  } satisfies InkMenuEntry,
                                ]
                              : []),
                            {
                              id: 'duplicate',
                              label: t('home.duplicate'),
                              icon: <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />,
                              onSelect: () => onCopyTemplate(summary.id),
                            },
                            role === 'creator'
                              ? {
                                  id: 'delete',
                                  label: t('common.delete'),
                                  icon: <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />,
                                  destructive: true,
                                  separatorBefore: true,
                                  onSelect: () => setConfirmDeleteId(summary.id),
                                }
                              : {
                                  id: 'hide',
                                  label: t('home.hide'),
                                  icon: <EyeOff className="h-3.5 w-3.5" strokeWidth={1.75} />,
                                  separatorBefore: true,
                                  onSelect: () => onHideEvent(summary.id),
                                },
                          ]}
                        />
                      </div>
                    </div>

                    {/* Status pills */}
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-[#ebedea] px-2.5 py-0.5 text-[11.5px] font-medium text-[#17161b] tabular-nums">
                        {summary.responseCount > 0
                          ? t('home.respondedCount', { count: summary.responseCount })
                          : t('home.noResponses')}
                      </span>
                      {mine?.name && (
                        <span className="rounded-full border border-[var(--hairline-strong)] bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[11px] text-[var(--ink-secondary)]">
                          {t('home.answeredAs', { name: mine.name })}
                        </span>
                      )}
                      {summary.resultsVisibility === 'organizer_only' && (
                        <span className="rounded-full bg-[#ebedea] px-2.5 py-0.5 text-[11px] text-[#5e605c]">
                          {t('poll.badgePrivate')}
                        </span>
                      )}
                      {summary.resultsVisibility === 'anonymous' && (
                        <span className="rounded-full bg-[#ebedea] px-2.5 py-0.5 text-[11px] text-[#5e605c]">
                          {t('poll.badgeAnonymous')}
                        </span>
                      )}
                      {summary.decidedSlot && (
                        <span className="rounded-full bg-[#17161b] px-2.5 py-0.5 text-[11px] font-medium text-[#fefffd]">
                          {t('home.decided')}
                        </span>
                      )}
                      {summary.closed && (
                        <span className="rounded-full bg-[#ebedea] px-2.5 py-0.5 text-[11px] text-[#8a8d87]">
                          {t('home.closed')}
                        </span>
                      )}
                    </div>

                    {/* Inline Delete Confirmation (only appears when creator picks Delete from menu) */}
                    {isConfirming && role === 'creator' && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hairline)] pt-3"
                      >
                        <span className="text-[12px] font-medium text-[#d93025]">
                          {t('home.deleteConfirmMsg')}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <InkButton
                            variant="secondary"
                            size="xs"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            {t('common.cancel')}
                          </InkButton>
                          <InkButton
                            variant="danger"
                            size="xs"
                            disabled={isDeleting}
                            onClick={() => void handleDeleteConfirm(summary.id, creatorToken)}
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                            <span>
                              {isDeleting ? t('home.deleting') : t('home.confirmDelete')}
                            </span>
                          </InkButton>
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          )}

          <LandingGuideAndFaq compact={true} />
        </>
      )}
    </main>
  );
}

import { glassDrawn } from '@glass-hq/liquid-glass';
import {
  GlassProgressiveBlur,
  GlassProvider,
  GlassSurface,
} from '@glass-hq/liquid-glass/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CreateEventView, type CreatePresetId } from './components/CreateEventView';
import { EventBackgroundLayer } from './components/EventBackgroundLayer';
import { InkButton } from './components/gooey';
import { PrivacyPolicyView, TermsView } from './components/LegalPages';
import { MyEventsView, type MyEventItem } from './components/MyEventsView';
import { NornMark } from './components/NornMark';
import { PollView } from './components/PollView';
import { TopBar } from './components/TopBar';
import {
  UnsavedChangesDialog,
  type UnsavedContext,
} from './components/UnsavedChangesDialog';
import { deleteEventApi, fetchEvent, fetchEventsByIds } from './lib/api';
import { useI18n } from './lib/i18n';
import {
  claimCreatorAccess,
  getSavedIdentity,
  getTrackedEvent,
  getVisibleTrackedEvents,
  hideTrackedEvent,
  pruneMissingTrackedEvents,
  removeTrackedEvent,
  setSavedIdentity,
  trackCreatedEvent,
  trackVisitedEvent,
} from './lib/localHistory';
import { useTheme } from './lib/theme';
import type { CoverCredit, PollEvent } from './types';

type RouteState =
  | { kind: 'home' }
  | { kind: 'new' }
  | { kind: 'edit'; id: string }
  | { kind: 'privacy' }
  | { kind: 'terms' }
  | { kind: 'poll'; id: string; view: 'answer' | 'results'; created?: boolean };

function parseLocation(): RouteState {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);
  const view: 'answer' | 'results' = params.get('view') === 'results' ? 'results' : 'answer';

  if (path === '/new' || path === '/new/') {
    return { kind: 'new' };
  }
  if (path === '/privacy' || path === '/privacy/') {
    return { kind: 'privacy' };
  }
  if (path === '/terms' || path === '/terms/') {
    return { kind: 'terms' };
  }
  const editMatch = path.match(/^\/e\/([a-zA-Z0-9_-]+)\/edit\/?$/);
  if (editMatch) {
    return { kind: 'edit', id: editMatch[1] };
  }
  const match = path.match(/^\/e\/([a-zA-Z0-9_-]+)/);
  if (match) {
    return {
      kind: 'poll',
      id: match[1],
      view,
      created: params.get('created') === '1',
    };
  }
  return { kind: 'home' };
}

function routeToUrl(next: RouteState): string {
  if (next.kind === 'new') return '/new';
  if (next.kind === 'privacy') return '/privacy';
  if (next.kind === 'terms') return '/terms';
  if (next.kind === 'edit') return `/e/${next.id}/edit`;
  if (next.kind === 'poll') {
    const qs = new URLSearchParams();
    if (next.view === 'results') qs.set('view', 'results');
    if (next.created) qs.set('created', '1');
    const queryStr = qs.toString();
    return `/e/${next.id}${queryStr ? `?${queryStr}` : ''}`;
  }
  return '/';
}

export function App() {
  const { t } = useI18n();
  const { resolved: theme } = useTheme();
  const [route, setRoute] = useState<RouteState>(() => parseLocation());
  const [myItems, setMyItems] = useState<MyEventItem[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [copyTemplate, setCopyTemplate] = useState<PollEvent | null>(null);
  const [createPreset, setCreatePreset] = useState<CreatePresetId | null>(null);
  const [currentEvent, setCurrentEvent] = useState<PollEvent | null>(null);
  const [draftCoverPreview, setDraftCoverPreview] = useState<string | null>(null);
  const [draftCoverCredit, setDraftCoverCredit] = useState<CoverCredit | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKind, setCopiedKind] = useState<'answer' | 'results' | 'manage' | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Unsaved-changes guard state
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [unsavedContext, setUnsavedContext] = useState<UnsavedContext>('create');
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const dirtyRef = useRef(false);
  const currentUrlRef = useRef<string>(
    `${window.location.pathname}${window.location.search}`,
  );

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const handleCoverPreviewChange = useCallback(
    (cover: string | null, credit?: CoverCredit | null) => {
      setDraftCoverPreview(cover);
      setDraftCoverCredit(credit ?? null);
    },
    [],
  );

  const clearDirty = useCallback(() => {
    dirtyRef.current = false;
    setHasUnsavedChanges(false);
    setPendingAction(null);
  }, []);

  const handleCreateDirty = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
    setHasUnsavedChanges(dirty);
    if (dirty) setUnsavedContext('create');
  }, []);

  const handleEditDirty = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
    setHasUnsavedChanges(dirty);
    if (dirty) setUnsavedContext('edit');
  }, []);

  const handleAnswerDirty = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
    setHasUnsavedChanges(dirty);
    if (dirty) setUnsavedContext('answer');
  }, []);

  const navigate = useCallback((next: RouteState, replace = false) => {
    const url = routeToUrl(next);
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (currentUrl !== url) {
      if (replace) window.history.replaceState(null, '', url);
      else window.history.pushState(null, '', url);
    }
    currentUrlRef.current = url;
    setRoute(next);
  }, []);

  const guardedRun = useCallback((action: () => void) => {
    if (dirtyRef.current) {
      setPendingAction(() => action);
      return;
    }
    action();
  }, []);

  const guardedNavigate = useCallback(
    (next: RouteState) => {
      const targetUrl = routeToUrl(next);
      if (targetUrl === currentUrlRef.current) return;
      guardedRun(() => {
        clearDirty();
        navigate(next);
      });
    },
    [guardedRun, clearDirty, navigate],
  );

  useEffect(() => {
    const onPop = () => {
      const next = parseLocation();
      const nextUrl = `${window.location.pathname}${window.location.search}`;
      if (dirtyRef.current && nextUrl !== currentUrlRef.current) {
        window.history.pushState(null, '', currentUrlRef.current);
        setPendingAction(() => () => {
          clearDirty();
          navigate(next);
        });
        return;
      }
      currentUrlRef.current = nextUrl;
      setRoute(next);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [clearDirty, navigate]);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    let active = true;
    void glassDrawn().then(() => {
      if (active) document.documentElement.dataset.lgReady = '1';
    });
    return () => {
      active = false;
    };
  }, []);

  const refreshMyEvents = useCallback(async () => {
    const tracked = getVisibleTrackedEvents();
    if (tracked.length === 0) {
      setMyItems([]);
      setListLoading(false);
      return [];
    }
    try {
      const ids = tracked.map((entry) => entry.id);
      const summaries = await fetchEventsByIds(ids);
      const summaryMap = new Map(summaries.map((s) => [s.id, s]));
      pruneMissingTrackedEvents(ids, new Set(summaryMap.keys()));

      const ordered: MyEventItem[] = [];
      for (const entry of tracked) {
        const summary = summaryMap.get(entry.id);
        if (summary) {
          ordered.push({
            summary,
            role: entry.role,
            creatorToken: entry.creatorToken,
          });
        }
      }
      setMyItems(ordered);
      return ordered;
    } catch {
      return [];
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (route.kind === 'home' || route.kind === 'new') {
        setLoading(false);
        setError(null);
        await refreshMyEvents();
        return;
      }

      if (route.kind === 'privacy' || route.kind === 'terms') {
        setLoading(false);
        setError(null);
        return;
      }

      // Parse URL hash credentials (#manage=<creatorToken> or #edit=<respId>.<editToken>)
      let claimedManageToast = false;
      let claimedEditToast = false;
      const hash = window.location.hash.replace(/^#/, '');
      if (hash) {
        const hashParams = new URLSearchParams(hash);
        const manageTok = hashParams.get('manage');
        const editPair = hashParams.get('edit');
        if (manageTok) {
          claimCreatorAccess(route.id, manageTok);
          claimedManageToast = true;
          window.history.replaceState(
            null,
            '',
            `${window.location.pathname}${window.location.search}`,
          );
        } else if (editPair && editPair.includes('.')) {
          const [respId, editTok] = editPair.split('.');
          if (respId && editTok) {
            setSavedIdentity(route.id, {
              responseId: respId,
              name: '',
              editToken: editTok,
              updatedAt: new Date().toISOString(),
            });
            claimedEditToast = true;
            window.history.replaceState(
              null,
              '',
              `${window.location.pathname}${window.location.search}`,
            );
          }
        }
      }

      setLoading(true);
      setError(null);
      try {
        const tracked = getTrackedEvent(route.id);
        const saved = getSavedIdentity(route.id);
        const ev = await fetchEvent(route.id, {
          creatorToken: tracked?.creatorToken,
          editToken: saved?.editToken,
          responseId: saved?.responseId,
        });
        if (!cancelled) {
          trackVisitedEvent(ev.id);
          setCurrentEvent(ev);
          void refreshMyEvents();
          if (claimedManageToast) showToast(t('app.toast.claimedOrganizer'));
          else if (claimedEditToast) showToast(t('app.toast.claimedPersonalEdit'));
        }
      } catch (err) {
        if (!cancelled) {
          setCurrentEvent(null);
          setError(err instanceof Error ? err.message : t('app.loadError'));
          void refreshMyEvents();
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [
    route.kind,
    route.kind === 'poll' || route.kind === 'edit' ? route.id : '',
    refreshMyEvents,
    showToast,
    t,
  ]);

  useEffect(() => {
    if (route.kind === 'home') {
      document.title = t('title.home');
    } else if (route.kind === 'new') {
      document.title = t('title.new');
    } else if (route.kind === 'privacy') {
      document.title = t('title.privacy');
    } else if (route.kind === 'terms') {
      document.title = t('title.terms');
    } else if (route.kind === 'edit' && currentEvent) {
      document.title = t('title.pollEdit', { title: currentEvent.title });
    } else if (route.kind === 'poll' && currentEvent) {
      document.title =
        route.view === 'results'
          ? t('title.pollResults', { title: currentEvent.title })
          : t('title.poll', { title: currentEvent.title });
    }
  }, [route, currentEvent, t]);

  const handleCopyUrl = async (kind: 'answer' | 'results' | 'manage') => {
    if (route.kind !== 'poll') return;
    let shareUrl = `${window.location.origin}/e/${route.id}`;
    if (kind === 'results') {
      shareUrl = `${window.location.origin}/e/${route.id}?view=results`;
    } else if (kind === 'manage') {
      const token = getTrackedEvent(route.id)?.creatorToken;
      if (!token) {
        showToast(t('poll.toastOrganizerOnly'));
        return;
      }
      shareUrl = `${window.location.origin}/e/${route.id}#manage=${token}`;
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedKind(kind);
      showToast(
        kind === 'manage'
          ? t('app.toast.copiedManageUrl')
          : kind === 'results'
            ? t('app.toast.copiedResultsUrl')
            : t('app.toast.copiedAnswerUrl'),
      );
      window.setTimeout(() => setCopiedKind(null), 1800);
    } catch {
      showToast(t('app.toast.copyFailed'));
    }
  };

  const handleCopyEventUrl = async (id: string) => {
    const shareUrl = `${window.location.origin}/e/${id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast(t('app.toast.copiedInviteUrl'));
    } catch {
      showToast(t('app.toast.copyFailed'));
    }
  };

  const handleCopyTemplate = async (id: string) => {
    try {
      const tracked = getTrackedEvent(id);
      const ev = await fetchEvent(id, { creatorToken: tracked?.creatorToken });
      setCopyTemplate(ev);
      navigate({ kind: 'new' });
      showToast(t('app.toast.copiedTemplate', { title: ev.title }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('app.toast.copyTemplateFailed'));
    }
  };

  const handleHideEvent = (id: string) => {
    hideTrackedEvent(id);
    setMyItems((prev) => prev.filter((item) => item.summary.id !== id));
    showToast(t('app.toast.hidden'));
  };

  const handleDeleteEvent = async (id: string, creatorToken?: string) => {
    try {
      await deleteEventApi(id, { creatorToken });
      removeTrackedEvent(id);
      setMyItems((prev) => prev.filter((item) => item.summary.id !== id));
      showToast(t('app.toast.deleted'));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('app.toast.deleteFailed'));
    }
  };

  const activeCover =
    route.kind === 'new' || route.kind === 'edit'
      ? draftCoverPreview
      : route.kind === 'poll'
        ? (currentEvent?.coverImage ?? null)
        : null;

  const activeCoverCredit =
    route.kind === 'new' || route.kind === 'edit'
      ? draftCoverCredit
      : route.kind === 'poll'
        ? (currentEvent?.coverCredit ?? null)
        : null;

  const isCurrentOrganizer =
    route.kind === 'poll' &&
    Boolean(currentEvent?.isOrganizer || getTrackedEvent(route.id)?.creatorToken);

  const isStudioShell =
    route.kind === 'new' ||
    (route.kind === 'edit' && Boolean(currentEvent)) ||
    (route.kind === 'poll' && Boolean(currentEvent));

  const renderTopBar = (embedded: boolean, extraClass = '') => (
    <TopBar
      route={
        route.kind === 'privacy' || route.kind === 'terms' ? 'legal' : route.kind
      }
      currentEventId={
        route.kind === 'poll' || route.kind === 'edit' ? route.id : undefined
      }
      hasCover={Boolean(activeCover)}
      embedded={embedded}
      className={extraClass}
      isOrganizer={isCurrentOrganizer}
      items={myItems}
      onGoHome={() =>
        guardedRun(() => {
          clearDirty();
          setCopyTemplate(null);
          setCreatePreset(null);
          navigate({ kind: 'home' });
        })
      }
      onCreateNew={() =>
        guardedRun(() => {
          clearDirty();
          setCopyTemplate(null);
          setCreatePreset(null);
          navigate({ kind: 'new' });
        })
      }
      onBackToPoll={
        route.kind === 'edit'
          ? () => guardedNavigate({ kind: 'poll', id: route.id, view: 'answer' })
          : undefined
      }
      onSelectEvent={(id, view = 'answer') =>
        guardedNavigate({ kind: 'poll', id, view })
      }
      onCopyUrl={(kind) => void handleCopyUrl(kind)}
      onOpenQr={route.kind === 'poll' ? () => setQrOpen(true) : undefined}
      copiedKind={copiedKind}
    />
  );

  return (
    <GlassProvider
      appearance={theme}
      backdrop={theme === 'dark' ? '#0f1014' : '#f9fbf8'}
    >
      <div
        className={`relative flex flex-col text-[#17161b] ${
          isStudioShell ? 'min-h-screen lg:h-dvh lg:overflow-hidden' : 'min-h-screen'
        } ${activeCover ? 'bg-transparent' : 'bg-[#f9fbf8]'}`}
      >
        {/* Full-bleed crisp event background image / preset with smooth top header gradient */}
        <EventBackgroundLayer coverImage={activeCover} />

        {/* Progressive edge blur beneath floating sticky TopBar (all viewports on normal pages, mobile-only on desktop-locked studio routes) */}
        <div className={isStudioShell ? 'lg:hidden' : undefined}>
          <GlassProgressiveBlur page top={88} max={16} />
        </div>

        {/* Full-width sticky TopBar: always shown on non-studio routes, and on mobile (< lg) for studio routes so it stays pinned across the entire page */}
        {renderTopBar(false, isStudioShell ? 'lg:hidden' : '')}

        <div
          className={`relative z-10 flex flex-1 flex-col ${
            isStudioShell ? 'lg:min-h-0' : ''
          }`}
        >
          {route.kind === 'home' ? (
            <MyEventsView
              items={myItems}
              loading={listLoading}
              onCreateNew={(preset) => {
                setCopyTemplate(null);
                setCreatePreset(preset ?? null);
                navigate({ kind: 'new' });
              }}
              onSelectEvent={(id, view = 'answer') => navigate({ kind: 'poll', id, view })}
              onEditEvent={(id) => navigate({ kind: 'edit', id })}
              onCopyTemplate={(id) => {
                setCreatePreset(null);
                void handleCopyTemplate(id);
              }}
              onHideEvent={handleHideEvent}
              onDeleteEvent={handleDeleteEvent}
              onCopyUrl={(id) => void handleCopyEventUrl(id)}
            />
          ) : route.kind === 'privacy' ? (
            <PrivacyPolicyView onBack={() => navigate({ kind: 'home' })} />
          ) : route.kind === 'terms' ? (
            <TermsView onBack={() => navigate({ kind: 'home' })} />
          ) : route.kind === 'new' ? (
            <CreateEventView
              headerSlot={renderTopBar(true, 'hidden lg:block')}
              initialTemplate={copyTemplate}
              initialPreset={createPreset}
              onClearTemplate={() => {
                setCopyTemplate(null);
                setCreatePreset(null);
              }}
              onCoverPreviewChange={handleCoverPreviewChange}
              onDirtyChange={handleCreateDirty}
              onCreated={(ev, creatorToken) => {
                clearDirty();
                trackCreatedEvent(ev.id, creatorToken);
                setCurrentEvent(ev);
                void refreshMyEvents();
                navigate({ kind: 'poll', id: ev.id, view: 'answer', created: true });
              }}
              onToast={showToast}
            />
          ) : loading && !currentEvent ? (
            <div className="mx-auto flex max-w-[1060px] items-center justify-center px-5 py-24 text-[14px] text-[#8a8d87]">
              {t('common.loading')}
            </div>
          ) : error || !currentEvent ? (
            <div className="mx-auto flex max-w-[520px] flex-col items-center gap-4 px-5 py-24 text-center">
              <p className="text-[15px] text-[#5e605c]">
                {error ?? t('app.notFound')}
              </p>
              <InkButton
                variant="primary"
                size="md"
                onClick={() => navigate({ kind: 'new' })}
              >
                {t('app.createNewBtn')}
              </InkButton>
            </div>
          ) : route.kind === 'edit' ? (
            <CreateEventView
              headerSlot={renderTopBar(true, 'hidden lg:block')}
              editingEvent={currentEvent}
              creatorToken={getTrackedEvent(currentEvent.id)?.creatorToken}
              onCoverPreviewChange={handleCoverPreviewChange}
              onDirtyChange={handleEditDirty}
              onUpdated={(updated) => {
                clearDirty();
                setCurrentEvent(updated);
                void refreshMyEvents();
                navigate({ kind: 'poll', id: updated.id, view: 'answer' });
              }}
              onCancelEdit={() =>
                guardedNavigate({ kind: 'poll', id: currentEvent.id, view: 'answer' })
              }
              onToast={showToast}
            />
          ) : (
            <PollView
              headerSlot={renderTopBar(true, 'hidden lg:block')}
              event={currentEvent}
              viewMode={route.view}
              justCreated={Boolean(route.created)}
              qrOpen={qrOpen}
              onCloseQr={() => setQrOpen(false)}
              onOpenQr={() => setQrOpen(true)}
              onDismissCreated={() =>
                navigate({ kind: 'poll', id: route.id, view: route.view, created: false }, true)
              }
              onViewModeChange={(nextView) =>
                navigate({ kind: 'poll', id: route.id, view: nextView }, true)
              }
              onEditEvent={() => guardedNavigate({ kind: 'edit', id: route.id })}
              onDirtyChange={handleAnswerDirty}
              onEventUpdated={(updated) => {
                setCurrentEvent(updated);
                void refreshMyEvents();
              }}
              onCopyUrl={(kind) => void handleCopyUrl(kind)}
              onToast={showToast}
            />
          )}
        </div>

        <footer
          className={`relative z-10 mx-auto flex w-full max-w-[1160px] shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-[var(--hairline)] px-4 text-[12px] text-[#8a8d87] sm:px-8 ${
            isStudioShell ? 'py-5 lg:py-3' : 'py-6'
          }`}
        >
          <div className="cover-caption-pill flex items-center gap-2">
            <NornMark className="h-[13px] w-[20px] text-[#17161b]" />
            <span className="font-semibold tracking-[-0.02em] text-[#17161b]">
              norn
            </span>
            <span aria-hidden="true">·</span>
            <span>{t('brand.subtitleFull')}</span>
          </div>
          <div className="cover-caption-pill flex flex-wrap items-center gap-3">
            <a
              href="/privacy"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                guardedNavigate({ kind: 'privacy' });
              }}
              className="cursor-pointer transition-colors hover:text-[#17161b]"
            >
              {t('footer.privacy')}
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="/terms"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                guardedNavigate({ kind: 'terms' });
              }}
              className="cursor-pointer transition-colors hover:text-[#17161b]"
            >
              {t('footer.terms')}
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="https://github.com/lingmulongtai"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-[#17161b]"
            >
              by lingmulongtai
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="https://github.com/lingmulongtai/norn"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-[#17161b]"
            >
              GitHub
            </a>
            {activeCoverCredit && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[11.5px]">
                  Photo by{' '}
                  {activeCoverCredit.authorUrl ? (
                    <a
                      href={activeCoverCredit.authorUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline decoration-current/40 underline-offset-2 transition-colors hover:text-[#17161b]"
                    >
                      {activeCoverCredit.author}
                    </a>
                  ) : (
                    activeCoverCredit.author
                  )}{' '}
                  on{' '}
                  <a
                    href={activeCoverCredit.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-current/40 underline-offset-2 transition-colors hover:text-[#17161b]"
                  >
                    {activeCoverCredit.sourceLabel ||
                      (activeCoverCredit.source === 'unsplash'
                        ? 'Unsplash'
                        : activeCoverCredit.source === 'pexels'
                          ? 'Pexels'
                          : activeCoverCredit.source === 'openverse'
                            ? 'Openverse'
                            : 'Wikimedia Commons')}
                  </a>
                </span>
              </>
            )}
          </div>
        </footer>

        {/* Authentic Liquid Glass floating status toast */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="animate-gentle-in fixed bottom-6 left-1/2 z-50 -translate-x-1/2"
          >
            <GlassSurface
              radius="capsule"
              tint={
                theme === 'dark'
                  ? 'rgba(244, 246, 243, 0.92)'
                  : 'rgba(23, 22, 27, 0.86)'
              }
              style={{ color: theme === 'dark' ? '#14151a' : '#fefffd' }}
              className="px-4 py-2 text-[13px] font-medium whitespace-nowrap"
            >
              {toast}
            </GlassSurface>
          </div>
        )}

        <UnsavedChangesDialog
          open={Boolean(pendingAction)}
          context={unsavedContext}
          onStay={() => setPendingAction(null)}
          onDiscard={() => {
            const run = pendingAction;
            setPendingAction(null);
            run?.();
          }}
        />
      </div>
    </GlassProvider>
  );
}

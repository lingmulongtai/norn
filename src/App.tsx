import { glassDrawn } from '@glass-hq/liquid-glass';
import {
  GlassButton,
  GlassProgressiveBlur,
  GlassProvider,
  GlassSurface,
} from '@glass-hq/liquid-glass/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CreateEventView } from './components/CreateEventView';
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
  getTrackedEvent,
  getVisibleTrackedEvents,
  hideTrackedEvent,
  pruneMissingTrackedEvents,
  removeTrackedEvent,
  trackCreatedEvent,
  trackVisitedEvent,
} from './lib/localHistory';
import type { PollEvent } from './types';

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
  const [route, setRoute] = useState<RouteState>(() => parseLocation());
  const [myItems, setMyItems] = useState<MyEventItem[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [copyTemplate, setCopyTemplate] = useState<PollEvent | null>(null);
  const [currentEvent, setCurrentEvent] = useState<PollEvent | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKind, setCopiedKind] = useState<'answer' | 'results' | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Unsaved-changes guard state (both in-app confirmation modal and browser beforeunload)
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

  const navigate = useCallback(
    (next: RouteState, replace = false) => {
      const url = routeToUrl(next);
      const currentUrl = `${window.location.pathname}${window.location.search}`;
      if (currentUrl !== url) {
        if (replace) window.history.replaceState(null, '', url);
        else window.history.pushState(null, '', url);
      }
      currentUrlRef.current = url;
      setRoute(next);
    },
    [],
  );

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
        // Restore URL while asking the user whether to discard unsaved edits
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
      const ids = tracked.map((t) => t.id);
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

      setLoading(true);
      setError(null);
      try {
        const ev = await fetchEvent(route.id);
        if (!cancelled) {
          // Record this invited/visited event in this browser's private My Events list
          trackVisitedEvent(ev.id);
          setCurrentEvent(ev);
          void refreshMyEvents();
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

  const handleCopyUrl = async (kind: 'answer' | 'results') => {
    if (route.kind !== 'poll') return;
    const shareUrl =
      kind === 'results'
        ? `${window.location.origin}/e/${route.id}?view=results`
        : `${window.location.origin}/e/${route.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedKind(kind);
      showToast(
        kind === 'results'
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
      const ev = await fetchEvent(id);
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

  return (
    <GlassProvider appearance="light" backdrop="#f9fbf8">
      <div className="flex min-h-screen flex-col bg-[#f9fbf8] text-[#17161b]">
        {/* Progressive edge blur beneath floating TopBar */}
        <GlassProgressiveBlur page top={92} max={18} />

        <TopBar
          route={
            route.kind === 'privacy' || route.kind === 'terms' ? 'legal' : route.kind
          }
          currentEventId={
            route.kind === 'poll' || route.kind === 'edit' ? route.id : undefined
          }
          items={myItems}
          onGoHome={() =>
            guardedRun(() => {
              clearDirty();
              setCopyTemplate(null);
              navigate({ kind: 'home' });
            })
          }
          onCreateNew={() =>
            guardedRun(() => {
              clearDirty();
              setCopyTemplate(null);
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
          copiedKind={copiedKind}
        />

        <div className="flex-1">
          {route.kind === 'home' ? (
            <MyEventsView
              items={myItems}
              loading={listLoading}
              onCreateNew={() => {
                setCopyTemplate(null);
                navigate({ kind: 'new' });
              }}
              onSelectEvent={(id, view = 'answer') => navigate({ kind: 'poll', id, view })}
              onEditEvent={(id) => navigate({ kind: 'edit', id })}
              onCopyTemplate={(id) => void handleCopyTemplate(id)}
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
              initialTemplate={copyTemplate}
              onClearTemplate={() => setCopyTemplate(null)}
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
              <GlassButton
                tint="#17161b"
                style={{ color: '#fefffd' }}
                onClick={() => navigate({ kind: 'new' })}
              >
                {t('app.createNewBtn')}
              </GlassButton>
            </div>
          ) : route.kind === 'edit' ? (
            <CreateEventView
              editingEvent={currentEvent}
              creatorToken={getTrackedEvent(currentEvent.id)?.creatorToken}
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
              event={currentEvent}
              viewMode={route.view}
              justCreated={Boolean(route.created)}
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

        <footer className="mx-auto flex w-full max-w-[1060px] flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-[var(--hairline)] px-4 py-6 text-[12px] text-[#8a8d87] sm:px-8">
          <div className="flex items-center gap-2">
            <NornMark className="h-[13px] w-[20px] text-[#17161b]" />
            <span className="font-semibold tracking-[-0.02em] text-[#17161b]">
              norn
            </span>
            <span aria-hidden="true">·</span>
            <span>{t('brand.subtitleFull')}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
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
              tint="rgba(23, 22, 27, 0.82)"
              style={{ color: '#fefffd' }}
              className="px-4 py-2 text-[13px] font-medium whitespace-nowrap"
            >
              {toast}
            </GlassSurface>
          </div>
        )}

        {/* In-app unsaved changes confirmation dialog */}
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

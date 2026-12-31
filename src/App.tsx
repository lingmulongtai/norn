import {
  GlassButton,
  GlassProgressiveBlur,
  GlassProvider,
  GlassSurface,
} from '@glass-hq/liquid-glass/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CreateEventView } from './components/CreateEventView';
import { NornMark } from './components/NornMark';
import { PollView } from './components/PollView';
import { TopBar } from './components/TopBar';
import { fetchEvent, fetchEvents } from './lib/api';
import type { PollEvent, PollSummary } from './types';

type RouteState =
  | { kind: 'home' }
  | { kind: 'poll'; id: string; view: 'answer' | 'results'; created?: boolean };

function parseLocation(): RouteState {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);
  const view: 'answer' | 'results' = params.get('view') === 'results' ? 'results' : 'answer';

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

export function App() {
  const [route, setRoute] = useState<RouteState>(() => parseLocation());
  const [events, setEvents] = useState<PollSummary[]>([]);
  const [currentEvent, setCurrentEvent] = useState<PollEvent | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKind, setCopiedKind] = useState<'answer' | 'results' | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const navigate = useCallback((next: RouteState, replace = false) => {
    let url = '/';
    if (next.kind === 'poll') {
      const qs = new URLSearchParams();
      if (next.view === 'results') qs.set('view', 'results');
      if (next.created) qs.set('created', '1');
      const queryStr = qs.toString();
      url = `/e/${next.id}${queryStr ? `?${queryStr}` : ''}`;
    }
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (currentUrl !== url) {
      if (replace) window.history.replaceState(null, '', url);
      else window.history.pushState(null, '', url);
    }
    setRoute(next);
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(parseLocation());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const refreshList = useCallback(async () => {
    try {
      const list = await fetchEvents();
      setEvents(list);
      return list;
    } catch {
      return [];
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      await refreshList();
      if (cancelled) return;

      if (route.kind === 'home') {
        document.title = 'norn — スケジューリング・日程調整アプリ';
        setLoading(false);
        setError(null);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const ev = await fetchEvent(route.id);
        if (!cancelled) {
          setCurrentEvent(ev);
          document.title =
            route.view === 'results'
              ? `${ev.title}（結果） — norn 日程調整`
              : `${ev.title} — norn 日程調整`;
        }
      } catch (err) {
        if (!cancelled) {
          setCurrentEvent(null);
          setError(err instanceof Error ? err.message : 'イベントを読み込めませんでした');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [route.kind, route.kind === 'poll' ? route.id : '', refreshList]);

  useEffect(() => {
    if (route.kind === 'poll' && currentEvent) {
      document.title =
        route.view === 'results'
          ? `${currentEvent.title}（結果） — norn 日程調整`
          : `${currentEvent.title} — norn 日程調整`;
    }
  }, [route, currentEvent]);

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
          ? '結果閲覧用URLをコピーしました'
          : '回答用URLをコピーしました',
      );
      window.setTimeout(() => setCopiedKind(null), 1800);
    } catch {
      showToast('URLのコピーに失敗しました');
    }
  };

  return (
    <GlassProvider appearance="light" backdrop="#f9fbf8">
      <div className="flex min-h-screen flex-col bg-[#f9fbf8] text-[#17161b]">
        {/* Progressive edge blur beneath floating Liquid Glass TopBar */}
        <GlassProgressiveBlur page top={88} max={18} />

        <TopBar
          route={route.kind}
          currentEventId={route.kind === 'poll' ? route.id : undefined}
          events={events}
          onGoHome={() => navigate({ kind: 'home' })}
          onSelectEvent={(id, view = 'answer') => navigate({ kind: 'poll', id, view })}
          onCopyUrl={(kind) => void handleCopyUrl(kind)}
          copiedKind={copiedKind}
        />

        <div className="flex-1">
          {route.kind === 'home' ? (
            <CreateEventView
              events={events}
              onCreated={(ev) => {
                setCurrentEvent(ev);
                void refreshList();
                navigate({ kind: 'poll', id: ev.id, view: 'answer', created: true });
              }}
              onSelectEvent={(id, view = 'answer') => navigate({ kind: 'poll', id, view })}
              onToast={showToast}
            />
          ) : loading && !currentEvent ? (
            <div className="mx-auto flex max-w-[1060px] items-center justify-center px-5 py-24 text-[14px] text-[#8a8d87]">
              読み込み中...
            </div>
          ) : error || !currentEvent ? (
            <div className="mx-auto flex max-w-[520px] flex-col items-center gap-4 px-5 py-24 text-center">
              <p className="text-[15px] text-[#5e605c]">
                {error ?? '指定された日程調整が見つかりませんでした'}
              </p>
              <GlassButton
                tint="#17161b"
                style={{ color: '#fefffd' }}
                onClick={() => navigate({ kind: 'home' })}
              >
                新しく日程調整を作る
              </GlassButton>
            </div>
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
              onEventUpdated={(updated) => {
                setCurrentEvent(updated);
                void refreshList();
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
            <span>スケジューリング・日程調整アプリ</span>
          </div>
          <div className="flex items-center gap-3">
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
      </div>
    </GlassProvider>
  );
}

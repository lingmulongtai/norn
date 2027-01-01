import { ArrowRight, Loader2, Search, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';

export interface GooeySearchItem {
  id: string;
  label: string;
  meta?: string;
}

interface GooeySearchBarProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: (query: string) => void;
  items: GooeySearchItem[];
  onSelectItem: (item: GooeySearchItem) => void;
  placeholder: string;
  ariaLabel: string;
  submitAriaLabel?: string;
  clearAriaLabel?: string;
  emptyText?: string;
  loading?: boolean;
  pillHeight?: number;
  maxDropdownHeight?: number;
  className?: string;
}

const GAP = 12;

export function GooeySearchBar({
  value,
  onChange,
  onSubmit,
  items,
  onSelectItem,
  placeholder,
  ariaLabel,
  submitAriaLabel = 'Search',
  clearAriaLabel = 'Clear',
  emptyText,
  loading = false,
  pillHeight = 44,
  maxDropdownHeight = 228,
  className = '',
}: GooeySearchBarProps) {
  const rawId = useId();
  const filterId = `norn-goo-search-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listContentRef = useRef<HTMLDivElement | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const pillRectRef = useRef<SVGRectElement | null>(null);
  const sheetRectRef = useRef<SVGRectElement | null>(null);
  const btnCircleRef = useRef<SVGCircleElement | null>(null);
  const barInnerRef = useRef<HTMLDivElement | null>(null);
  const actionBtnRef = useRef<HTMLButtonElement | null>(null);
  const dropdownOverlayRef = useRef<HTMLDivElement | null>(null);

  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState<number>(-1);
  const [containerW, setContainerW] = useState(0);
  const [measuredListH, setMeasuredListH] = useState(0);

  const reducedMotionRef = useRef(false);
  const rafRef = useRef(0);
  const lastTimeRef = useRef(0);
  const openTimerRef = useRef<number | null>(null);

  const animRef = useRef({
    // Sheet drop progress (0..1)
    sheetP: 0,
    sheetV: 0,
    targetSheet: 0,
    // Rightward budding button progress (0..1)
    btnP: 0,
    btnV: 0,
    targetBtn: 0,
    // Smooth height of dropdown items
    listH: 0,
    listHV: 0,
    targetListH: 0,
    // Current container width
    w: 0,
  });

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = mq.matches;
    const onChangeMq = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
    };
    mq.addEventListener('change', onChangeMq);
    return () => mq.removeEventListener('change', onChangeMq);
  }, []);

  // Measure container width
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const updateW = () => {
      const w = root.clientWidth;
      setContainerW(w);
      animRef.current.w = w;
    };
    updateW();
    const ro = new ResizeObserver(updateW);
    ro.observe(root);
    return () => ro.disconnect();
  }, []);

  // Measure dropdown inner content height
  useLayoutEffect(() => {
    const el = listContentRef.current;
    if (!el) return;
    const updateH = () => {
      const h = el.scrollHeight;
      setMeasuredListH(h);
    };
    updateH();
    const ro = new ResizeObserver(updateH);
    ro.observe(el);
    return () => ro.disconnect();
  }, [items.length, emptyText, open]);

  const applyFrame = useCallback(() => {
    const a = animRef.current;
    const W = a.w;
    if (W <= 0) return;

    const pillRect = pillRectRef.current;
    const sheetRect = sheetRectRef.current;
    const btnCircle = btnCircleRef.current;
    const svg = svgRef.current;
    const barInner = barInnerRef.current;
    const actionBtn = actionBtnRef.current;
    const dropdownOverlay = dropdownOverlayRef.current;
    if (!pillRect || !sheetRect || !btnCircle || !svg) return;

    const pSheet = Math.max(0, Math.min(1.06, a.sheetP));
    const pBtn = Math.max(0, Math.min(1.06, a.btnP));
    const clampedBtn = Math.max(0, Math.min(1, pBtn));
    const clampedSheet = Math.max(0, Math.min(1, pSheet));

    // When open, search bar subtly yields room so the budding circle stays strictly inside container width W
    const maxShift = pillHeight + GAP;
    const barW = Math.max(120, W - maxShift * clampedBtn);
    const r = pillHeight / 2;

    const activeListH = Math.max(0, a.listH);
    const totalSheetExtra = activeListH * clampedSheet;
    const svgH = Math.ceil(pillHeight + Math.max(activeListH, 16) + 28);

    svg.setAttribute('width', String(W));
    svg.setAttribute('height', String(svgH));
    svg.setAttribute('viewBox', `0 0 ${W} ${svgH}`);

    // 1. Top Search Pill
    pillRect.setAttribute('x', '0');
    pillRect.setAttribute('y', '0');
    pillRect.setAttribute('width', String(barW));
    pillRect.setAttribute('height', String(pillHeight));
    pillRect.setAttribute('rx', String(r));
    pillRect.setAttribute('ry', String(r));

    // 2. Downward Dripping Dropdown Sheet (narrower mid-drip for concave liquid shoulders!)
    if (totalSheetExtra > 0.5) {
      const easeW = 1 - Math.pow(1 - clampedSheet, 2.4);
      const sheetW = barW * (0.74 + 0.26 * easeW);
      const sheetX = (barW - sheetW) * 0.5;
      const sheetTop = pillHeight * 0.34;
      const sheetH = pillHeight * 0.66 + totalSheetExtra;
      const sheetR = Math.min(22, sheetW * 0.25, sheetH * 0.45);
      sheetRect.setAttribute('x', String(sheetX));
      sheetRect.setAttribute('y', String(sheetTop));
      sheetRect.setAttribute('width', String(sheetW));
      sheetRect.setAttribute('height', String(sheetH));
      sheetRect.setAttribute('rx', String(sheetR));
      sheetRect.setAttribute('ry', String(sheetR));
      sheetRect.setAttribute('opacity', '1');
    } else {
      sheetRect.setAttribute('opacity', '0');
    }

    // 3. Rightward Budding Circle (detaches from inside right cap of pill with real liquid bridge!)
    const startCx = barW - r;
    const endCx = W - r;
    // Slight arc-like pull: during detachment, circle sits between pill right edge and target
    const cx = startCx + (endCx - startCx) * pBtn;
    const cy = r;
    const cr = r * (0.86 + 0.14 * clampedBtn);
    btnCircle.setAttribute('cx', String(cx));
    btnCircle.setAttribute('cy', String(cy));
    btnCircle.setAttribute('r', String(Math.max(1, cr)));
    btnCircle.setAttribute('opacity', pBtn > 0.01 ? '1' : '0');

    // Sync interactive HTML overlays
    if (barInner) {
      barInner.style.width = `${barW}px`;
    }
    if (actionBtn) {
      actionBtn.style.left = `${cx - r}px`;
      actionBtn.style.opacity = String(Math.max(0, Math.min(1, (pBtn - 0.18) / 0.55)));
      actionBtn.style.transform = `scale(${0.72 + 0.28 * clampedBtn})`;
      actionBtn.style.pointerEvents = open && pBtn > 0.45 ? 'auto' : 'none';
    }
    if (dropdownOverlay) {
      dropdownOverlay.style.width = `${barW}px`;
      dropdownOverlay.style.maxHeight = `${Math.max(0, totalSheetExtra)}px`;
      const contentOpacity = Math.max(0, Math.min(1, (clampedSheet - 0.28) / 0.55));
      dropdownOverlay.style.opacity = String(contentOpacity);
      dropdownOverlay.style.pointerEvents = open && clampedSheet > 0.5 ? 'auto' : 'none';
    }
  }, [open, pillHeight]);

  const stopLoop = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    lastTimeRef.current = 0;
  }, []);

  const wake = useCallback(() => {
    if (rafRef.current) return;
    lastTimeRef.current = 0;

    const tick = (now: number) => {
      const dt = lastTimeRef.current
        ? Math.min((now - lastTimeRef.current) / 1000, 0.036)
        : 1 / 60;
      lastTimeRef.current = now;

      const a = animRef.current;

      // Sheet spring
      const sk = a.targetSheet > a.sheetP ? 225 : 260;
      const sd = a.targetSheet > a.sheetP ? 23 : 26;
      a.sheetV += ((a.targetSheet - a.sheetP) * sk - a.sheetV * sd) * dt;
      a.sheetP += a.sheetV * dt;

      // Budding button spring (slightly bouncier liquid snap!)
      const bk = a.targetBtn > a.btnP ? 240 : 275;
      const bd = a.targetBtn > a.btnP ? 21 : 25;
      a.btnV += ((a.targetBtn - a.btnP) * bk - a.btnV * bd) * dt;
      a.btnP += a.btnV * dt;

      // Dynamic filtered list height spring
      const hk = 270;
      const hd = 26;
      a.listHV += ((a.targetListH - a.listH) * hk - a.listHV * hd) * dt;
      a.listH = Math.max(0, a.listH + a.listHV * dt);

      const settled =
        Math.abs(a.targetSheet - a.sheetP) < 0.002 &&
        Math.abs(a.sheetV) < 0.005 &&
        Math.abs(a.targetBtn - a.btnP) < 0.002 &&
        Math.abs(a.btnV) < 0.005 &&
        Math.abs(a.targetListH - a.listH) < 0.4 &&
        Math.abs(a.listHV) < 1;

      if (settled) {
        a.sheetP = a.targetSheet;
        a.sheetV = 0;
        a.btnP = a.targetBtn;
        a.btnV = 0;
        a.listH = a.targetListH;
        a.listHV = 0;
        applyFrame();
        rafRef.current = 0;
        lastTimeRef.current = 0;
        return;
      }

      applyFrame();
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [applyFrame]);

  // Sync open/close targets
  useEffect(() => {
    if (openTimerRef.current) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    const a = animRef.current;
    const hasDropdownContent = items.length > 0 || Boolean(emptyText);
    const desiredListH = hasDropdownContent ? Math.max(measuredListH, 48) : 0;
    a.targetListH = desiredListH;
    if (a.listH === 0 && desiredListH > 0 && open) {
      a.listH = desiredListH;
    }

    if (reducedMotionRef.current) {
      a.targetSheet = open && hasDropdownContent ? 1 : 0;
      a.sheetP = a.targetSheet;
      a.sheetV = 0;
      a.targetBtn = open ? 1 : 0;
      a.btnP = a.targetBtn;
      a.btnV = 0;
      a.listH = desiredListH;
      a.listHV = 0;
      applyFrame();
      return;
    }

    if (open) {
      a.targetSheet = hasDropdownContent ? 1 : 0;
      // Bud the circular arrow out ~45ms after the dropdown begins dripping (exact Video 2 choreography!)
      openTimerRef.current = window.setTimeout(() => {
        animRef.current.targetBtn = 1;
        wake();
      }, 45);
      wake();
    } else {
      a.targetSheet = 0;
      a.targetBtn = 0;
      wake();
    }
  }, [open, items.length, emptyText, measuredListH, applyFrame, wake]);

  // Re-apply on container width resize
  useEffect(() => {
    if (containerW > 0) {
      animRef.current.w = containerW;
      applyFrame();
    }
  }, [containerW, applyFrame]);

  useEffect(() => () => {
    if (openTimerRef.current) window.clearTimeout(openTimerRef.current);
    stopLoop();
  }, [stopLoop]);

  // Outside click closes smoothly
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
        setHighlightIdx(-1);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const handleCommitSearch = () => {
    if (highlightIdx >= 0 && items[highlightIdx]) {
      onSelectItem(items[highlightIdx]);
    } else {
      onSubmit(value);
    }
    setOpen(false);
    setHighlightIdx(-1);
    inputRef.current?.blur();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      setHighlightIdx((i) => (items.length === 0 ? -1 : (i + 1) % items.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((i) =>
        items.length === 0 ? -1 : i <= 0 ? items.length - 1 : i - 1,
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      handleCommitSearch();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      setHighlightIdx(-1);
      inputRef.current?.blur();
    }
  };

  return (
    <div
      ref={rootRef}
      className={`relative w-full ${open ? 'z-30' : 'z-10'} ${className}`}
      style={{ height: `${pillHeight}px` }}
    >
      {/* Unified SVG Gooey Silhouette: Search Pill + Dripping Dropdown + Budding Arrow Circle */}
      <svg
        ref={svgRef}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 overflow-visible"
        style={{
          filter: 'drop-shadow(0 6px 18px var(--goo-shadow))',
        }}
      >
        <defs>
          <filter
            id={filterId}
            x="-15%"
            y="-15%"
            width="130%"
            height="140%"
            colorInterpolationFilters="sRGB"
          >
            <feGaussianBlur in="SourceGraphic" stdDeviation="6" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -11"
              result="goo"
            />
          </filter>
        </defs>
        <g filter={`url(#${filterId})`} fill="var(--goo-surface)">
          <rect ref={sheetRectRef} opacity="0" />
          <rect ref={pillRectRef} />
          <circle ref={btnCircleRef} opacity="0" />
        </g>
      </svg>

      {/* Top Search Pill Interactive Bar */}
      <div
        ref={barInnerRef}
        className="relative z-10 flex items-center gap-2 pr-2 pl-3.5"
        style={{ height: `${pillHeight}px`, width: containerW ? `${containerW}px` : '100%' }}
      >
        <Search
          className="h-3.5 w-3.5 shrink-0"
          style={{ color: 'var(--goo-fg-muted)' }}
          strokeWidth={1.9}
        />
        <input
          ref={inputRef}
          type="text"
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setHighlightIdx(-1);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label={ariaLabel}
          aria-expanded={open}
          role="combobox"
          aria-autocomplete="list"
          className="min-w-0 flex-1 bg-transparent text-[13px] font-normal placeholder:text-[var(--goo-fg-muted)] focus:outline-none"
          style={{ color: 'var(--goo-fg)' }}
        />

        {/* Subtle circular Clear button inside right end of pill */}
        <button
          type="button"
          aria-label={clearAriaLabel}
          tabIndex={value ? 0 : -1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onChange('');
            setHighlightIdx(-1);
            inputRef.current?.focus();
          }}
          className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full transition-all duration-150"
          style={{
            backgroundColor: 'var(--goo-btn-subtle)',
            color: 'var(--goo-fg)',
            opacity: value ? 1 : 0,
            transform: value ? 'scale(1)' : 'scale(0.65)',
            pointerEvents: value ? 'auto' : 'none',
          }}
        >
          <X className="h-3 w-3" strokeWidth={2.2} />
        </button>
      </div>

      {/* Budding Rightward Circular Submit/Arrow Button */}
      <button
        ref={actionBtnRef}
        type="button"
        aria-label={submitAriaLabel}
        tabIndex={open ? 0 : -1}
        disabled={loading}
        onMouseDown={(e) => e.preventDefault()}
        onClick={handleCommitSearch}
        className="focus-ring absolute top-0 z-10 flex cursor-pointer items-center justify-center rounded-full"
        style={{
          width: `${pillHeight}px`,
          height: `${pillHeight}px`,
          color: 'var(--goo-fg)',
          opacity: 0,
          pointerEvents: 'none',
        }}
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
        ) : (
          <ArrowRight className="h-4 w-4" strokeWidth={2} />
        )}
      </button>

      {/* Dropdown Suggestions Overlay (positioned cleanly inside the gooey sheet) */}
      <div
        ref={dropdownOverlayRef}
        className="absolute left-0 z-10 overflow-hidden"
        style={{
          top: `${pillHeight}px`,
          opacity: 0,
          maxHeight: 0,
          pointerEvents: 'none',
        }}
      >
        <div ref={listContentRef} className="px-2 pt-1 pb-2.5">
          {items.length > 0 ? (
            <ul
              role="listbox"
              className="space-y-0.5 overflow-y-auto"
              style={{ maxHeight: `${maxDropdownHeight}px` }}
            >
              {items.map((item, idx) => {
                const active = idx === highlightIdx;
                return (
                  <li key={item.id} role="option" aria-selected={active}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setHighlightIdx(idx)}
                      onClick={() => {
                        onSelectItem(item);
                        setOpen(false);
                        setHighlightIdx(-1);
                        inputRef.current?.blur();
                      }}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[13px] transition-colors"
                      style={{
                        color: 'var(--goo-fg)',
                        backgroundColor: active ? 'var(--goo-hover)' : 'transparent',
                      }}
                    >
                      <span className="truncate">{item.label}</span>
                      {item.meta && (
                        <span
                          className="shrink-0 text-[11px] tabular-nums"
                          style={{ color: 'var(--goo-fg-muted)' }}
                        >
                          {item.meta}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : emptyText ? (
            <div
              className="px-3 py-2.5 text-[12.5px]"
              style={{ color: 'var(--goo-fg-muted)' }}
            >
              {emptyText}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

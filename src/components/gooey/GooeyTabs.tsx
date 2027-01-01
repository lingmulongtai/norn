import {
  Children,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';

export interface GooeyTabItemProps {
  value: string;
  children: ReactNode;
  disabled?: boolean;
  className?: string;
}

export function GooeyTabItem(_props: GooeyTabItemProps) {
  return null;
}

interface GooeyTabsProps {
  value: string;
  onValueChange: (value: string) => void;
  children: ReactNode;
  'aria-label'?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  /** Keep glass-friendly translucency when an event cover image is behind the track */
  glass?: boolean;
  /** Semantic hint compatible with prior segmented tabs */
  kind?: 'tabs' | 'segmented';
}

interface TabRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ParsedItem {
  value: string;
  children: ReactNode;
  disabled?: boolean;
  className?: string;
}

function collectItems(children: ReactNode): ParsedItem[] {
  const out: ParsedItem[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    if (child.type === GooeyTabItem) {
      const props = child.props as GooeyTabItemProps;
      out.push({
        value: props.value,
        children: props.children,
        disabled: props.disabled,
        className: props.className,
      });
    } else if (
      typeof child.props === 'object' &&
      child.props !== null &&
      'children' in (child.props as Record<string, unknown>)
    ) {
      out.push(...collectItems((child as ReactElement<{ children?: ReactNode }>).props.children));
    }
  });
  return out;
}

export function GooeyTabs({
  value,
  onValueChange,
  children,
  'aria-label': ariaLabel,
  size = 'md',
  className = '',
  glass = false,
}: GooeyTabsProps) {
  const rawId = useId();
  const filterId = `norn-goo-tabs-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const items = collectItems(children);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const leadRectRef = useRef<SVGRectElement | null>(null);
  const trailRectRef = useRef<SVGRectElement | null>(null);
  const bridgeRectRef = useRef<SVGRectElement | null>(null);
  const crispRectRef = useRef<SVGRectElement | null>(null);
  const gooGroupRef = useRef<SVGGElement | null>(null);

  const [trackSize, setTrackSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [hasMeasured, setHasMeasured] = useState(false);

  const reducedMotionRef = useRef(false);
  const rafRef = useRef<number>(0);
  const lastTimeRef = useRef<number>(0);
  const initializedRef = useRef(false);

  const springRef = useRef({
    // target
    tx: 0,
    ty: 0,
    tw: 0,
    th: 0,
    // leading blob (snappy)
    lx: 0,
    lw: 0,
    lvx: 0,
    lvw: 0,
    // trailing blob (viscous — forms the signature peanut pinch!)
    rx: 0,
    rw: 0,
    rvx: 0,
    rvw: 0,
    // vertical track reference
    y: 0,
    h: 0,
  });

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = mq.matches;
    const onChange = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const applySvgGeometry = useCallback((settled: boolean) => {
    const s = springRef.current;
    const leadEl = leadRectRef.current;
    const trailEl = trailRectRef.current;
    const bridgeEl = bridgeRectRef.current;
    const crispEl = crispRectRef.current;
    const gooGroup = gooGroupRef.current;
    if (!leadEl || !trailEl || !bridgeEl || !crispEl || !gooGroup) return;

    if (s.tw <= 0 || s.th <= 0) {
      crispEl.setAttribute('opacity', '0');
      gooGroup.setAttribute('opacity', '0');
      return;
    }

    if (settled) {
      const r = s.th / 2;
      crispEl.setAttribute('x', String(s.tx));
      crispEl.setAttribute('y', String(s.ty));
      crispEl.setAttribute('width', String(s.tw));
      crispEl.setAttribute('height', String(s.th));
      crispEl.setAttribute('rx', String(r));
      crispEl.setAttribute('ry', String(r));
      crispEl.setAttribute('opacity', '1');
      gooGroup.setAttribute('opacity', '0');
      return;
    }

    crispEl.setAttribute('opacity', '0');
    gooGroup.setAttribute('opacity', '1');

    const leadCenter = s.lx + s.lw * 0.5;
    const trailCenter = s.rx + s.rw * 0.5;
    const dist = Math.abs(leadCenter - trailCenter);
    const avgW = Math.max(24, (s.lw + s.rw) * 0.5);
    const sep = Math.min(1, dist / Math.max(avgW * 0.42, 24));

    // Slightly tighten height & roundness mid-flight to sculpt the crisp peanut waist
    const h = s.h;
    const y = s.y;
    const movingRight = leadCenter >= trailCenter;

    const leadH = h * (1 - 0.04 * sep);
    const trailH = h * (1 - 0.12 * sep);

    // Contract inner edges toward circular droplets at peak velocity so even wide 2-tab pills pinch into Video 1's peanut shape
    const leadMinW = Math.min(s.lw, h * 1.12);
    const trailMinW = Math.min(s.rw, h * 1.0);
    const leadW = s.lw - (s.lw - leadMinW) * sep * 0.82;
    const trailW = s.rw - (s.rw - trailMinW) * sep * 0.88;

    const leadX = movingRight ? s.lx + (s.lw - leadW) : s.lx;
    const trailX = movingRight ? s.rx : s.rx + (s.rw - trailW);

    const leadY = y + (h - leadH) * 0.5;
    const trailY = y + (h - trailH) * 0.5;

    leadEl.setAttribute('x', String(leadX));
    leadEl.setAttribute('y', String(leadY));
    leadEl.setAttribute('width', String(Math.max(4, leadW)));
    leadEl.setAttribute('height', String(Math.max(4, leadH)));
    leadEl.setAttribute('rx', String(leadH * 0.5));
    leadEl.setAttribute('ry', String(leadH * 0.5));

    trailEl.setAttribute('x', String(trailX));
    trailEl.setAttribute('y', String(trailY));
    trailEl.setAttribute('width', String(Math.max(4, trailW)));
    trailEl.setAttribute('height', String(Math.max(4, trailH)));
    trailEl.setAttribute('rx', String(trailH * 0.5));
    trailEl.setAttribute('ry', String(trailH * 0.5));

    // Viscous bridge neck keeps multi-tab jumps connected with a pinched concave waist
    const cL = leadX + leadW * 0.5;
    const cT = trailX + trailW * 0.5;
    const bridgeLeft = Math.min(cL, cT);
    const bridgeRight = Math.max(cL, cT);
    const bridgeW = bridgeRight - bridgeLeft;
    if (bridgeW > 2) {
      const bridgeH = h * (0.42 + 0.28 * (1 - sep));
      const bridgeY = y + (h - bridgeH) * 0.5;
      bridgeEl.setAttribute('x', String(bridgeLeft));
      bridgeEl.setAttribute('y', String(bridgeY));
      bridgeEl.setAttribute('width', String(bridgeW));
      bridgeEl.setAttribute('height', String(bridgeH));
      bridgeEl.setAttribute('rx', String(bridgeH * 0.5));
      bridgeEl.setAttribute('ry', String(bridgeH * 0.5));
      bridgeEl.setAttribute('opacity', '1');
    } else {
      bridgeEl.setAttribute('opacity', '0');
    }
  }, []);

  const stopLoop = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    lastTimeRef.current = 0;
  }, []);

  const startLoop = useCallback(() => {
    if (rafRef.current) return;
    lastTimeRef.current = 0;

    const tick = (now: number) => {
      const dt = lastTimeRef.current
        ? Math.min((now - lastTimeRef.current) / 1000, 0.036)
        : 1 / 60;
      lastTimeRef.current = now;

      const s = springRef.current;

      // Fast leading spring
      const lk = 430;
      const ld = 31;
      const lAx = (s.tx - s.lx) * lk - s.lvx * ld;
      const lAw = (s.tw - s.lw) * lk - s.lvw * ld;
      s.lvx += lAx * dt;
      s.lvw += lAw * dt;
      s.lx += s.lvx * dt;
      s.lw = Math.max(8, s.lw + s.lvw * dt);

      // Viscous trailing spring (creates the authentic Yash Anand liquid stretch & pinch)
      const rk = 152;
      const rd = 20;
      const rAx = (s.tx - s.rx) * rk - s.rvx * rd;
      const rAw = (s.tw - s.rw) * rk - s.rvw * rd;
      s.rvx += rAx * dt;
      s.rvw += rAw * dt;
      s.rx += s.rvx * dt;
      s.rw = Math.max(8, s.rw + s.rvw * dt);

      s.y = s.ty;
      s.h = s.th;

      const settled =
        Math.abs(s.tx - s.lx) < 0.25 &&
        Math.abs(s.tw - s.lw) < 0.25 &&
        Math.abs(s.tx - s.rx) < 0.35 &&
        Math.abs(s.tw - s.rw) < 0.35 &&
        Math.abs(s.lvx) < 1.2 &&
        Math.abs(s.rvx) < 1.2;

      if (settled) {
        s.lx = s.tx;
        s.lw = s.tw;
        s.rx = s.tx;
        s.rw = s.tw;
        s.lvx = 0;
        s.lvw = 0;
        s.rvx = 0;
        s.rvw = 0;
        applySvgGeometry(true);
        rafRef.current = 0;
        lastTimeRef.current = 0;
        return;
      }

      applySvgGeometry(false);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [applySvgGeometry]);

  const measureActive = useCallback(
    (snap: boolean) => {
      const track = trackRef.current;
      const activeBtn = btnRefs.current.get(value);
      if (!track || !activeBtn) return;

      const tw = track.clientWidth;
      const th = track.clientHeight;
      setTrackSize((prev) => (prev.w === tw && prev.h === th ? prev : { w: tw, h: th }));

      const next: TabRect = {
        x: activeBtn.offsetLeft,
        y: activeBtn.offsetTop,
        w: activeBtn.offsetWidth,
        h: activeBtn.offsetHeight,
      };

      const s = springRef.current;
      s.tx = next.x;
      s.ty = next.y;
      s.tw = next.w;
      s.th = next.h;

      const shouldSnap = snap || !initializedRef.current || reducedMotionRef.current;
      if (shouldSnap) {
        stopLoop();
        s.lx = next.x;
        s.lw = next.w;
        s.rx = next.x;
        s.rw = next.w;
        s.y = next.y;
        s.h = next.h;
        s.lvx = 0;
        s.lvw = 0;
        s.rvx = 0;
        s.rvw = 0;
        initializedRef.current = true;
        setHasMeasured(true);
        applySvgGeometry(true);
      } else {
        setHasMeasured(true);
        startLoop();
      }
    },
    [value, applySvgGeometry, startLoop, stopLoop],
  );

  const measureRef = useRef(measureActive);
  measureRef.current = measureActive;
  const lastTrackSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });

  useLayoutEffect(() => {
    measureActive(false);
  }, [measureActive, items.length]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    lastTrackSizeRef.current = { w: track.clientWidth, h: track.clientHeight };
    const ro = new ResizeObserver(() => {
      const w = track.clientWidth;
      const h = track.clientHeight;
      if (w === lastTrackSizeRef.current.w && h === lastTrackSizeRef.current.h) {
        return;
      }
      lastTrackSizeRef.current = { w, h };
      measureRef.current(true);
    });
    ro.observe(track);
    return () => {
      ro.disconnect();
    };
  }, [items.length]);

  useEffect(() => () => stopLoop(), [stopLoop]);

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const enabled = items.filter((it) => !it.disabled);
    if (enabled.length < 2) return;
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % items.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + items.length) % items.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = items.length - 1;
    if (nextIdx === -1) return;
    e.preventDefault();
    const target = items[nextIdx];
    if (target && !target.disabled) {
      onValueChange(target.value);
      btnRefs.current.get(target.value)?.focus();
    }
  };

  const sizeClasses =
    size === 'sm'
      ? 'h-[28px] px-2.5 text-[11.5px]'
      : size === 'lg'
        ? 'h-[36px] px-4 text-[13.5px]'
        : 'h-[32px] px-3.5 text-[12.5px]';

  const blurStd = size === 'sm' ? 4.8 : size === 'lg' ? 6.5 : 5.8;

  const isFullWidth = className.includes('w-full') || className.includes('flex-1');

  return (
    <div
      ref={trackRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`gooey-tabs-track relative inline-flex select-none items-center rounded-full p-[3.5px] ${
        glass ? 'gooey-tabs-glass' : ''
      } ${className}`}
      style={{ isolation: 'isolate' }}
    >
      {/* Gooey Liquid Ink Pill SVG Layer */}
      <svg
        aria-hidden="true"
        width={trackSize.w || undefined}
        height={trackSize.h || undefined}
        viewBox={trackSize.w > 0 && trackSize.h > 0 ? `0 0 ${trackSize.w} ${trackSize.h}` : undefined}
        className="pointer-events-none absolute inset-0 z-0 h-full w-full overflow-visible"
      >
        <defs>
          <filter
            id={filterId}
            x="-20%"
            y="-45%"
            width="140%"
            height="190%"
            colorInterpolationFilters="sRGB"
          >
            <feGaussianBlur in="SourceGraphic" stdDeviation={blurStd} result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -10.5"
              result="goo"
            />
          </filter>
        </defs>

        {/* Filtered moving liquid peanut pair */}
        <g
          ref={gooGroupRef}
          filter={`url(#${filterId})`}
          fill="var(--goo-tab-ink)"
          opacity="0"
        >
          <rect ref={trailRectRef} />
          <rect ref={bridgeRectRef} />
          <rect ref={leadRectRef} />
        </g>

        {/* Razor-sharp resting pill when spring has settled */}
        <rect
          ref={crispRectRef}
          fill="var(--goo-tab-ink)"
          opacity={hasMeasured ? '1' : '0'}
        />
      </svg>

      {/* Tab buttons with per-character mix-blend-mode: difference inversion (exact Video 1 wave!) */}
      {items.map((item, idx) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            ref={(el) => {
              if (el) btnRefs.current.set(item.value, el);
              else btnRefs.current.delete(item.value);
            }}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={item.disabled}
            tabIndex={active ? 0 : -1}
            onClick={() => {
              if (!item.disabled && item.value !== value) {
                onValueChange(item.value);
              }
            }}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`focus-ring relative z-10 inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full font-medium whitespace-nowrap transition-opacity disabled:cursor-not-allowed disabled:opacity-45 ${sizeClasses} ${
              isFullWidth ? 'flex-1' : ''
            } ${item.className ?? ''}`}
            style={{
              color: '#ffffff',
              mixBlendMode: 'difference',
            }}
          >
            {item.children}
          </button>
        );
      })}
    </div>
  );
}

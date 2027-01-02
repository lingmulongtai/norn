import { X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export interface GooeyMorphItem {
  id: string;
  index?: string;
  label: string;
  detail?: string;
  active?: boolean;
  onSelect: () => void;
}

interface GooeyMorphCardProps {
  title: string;
  items: GooeyMorphItem[];
  ariaLabel: string;
  closeAriaLabel?: string;
  icon?: ReactNode;
  align?: 'center' | 'end' | 'start';
  triggerSize?: number;
  cardWidth?: number;
  emptyText?: string;
  className?: string;
}

/** Crisp 4-point sparkle icon matching Yash Anand's Video 3 circular trigger */
function FourPointSparkle({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 2.2C12.75 7.45 16.55 11.25 21.8 12C16.55 12.75 12.75 16.55 12 21.8C11.25 16.55 7.45 12.75 2.2 12C7.45 11.25 11.25 7.45 12 2.2Z" />
    </svg>
  );
}

export function GooeyMorphCard({
  title,
  items,
  ariaLabel,
  closeAriaLabel = 'Close',
  icon,
  align = 'end',
  triggerSize = 38,
  cardWidth = 272,
  emptyText,
  className = '',
}: GooeyMorphCardProps) {
  const rawId = useId();
  const filterId = `norn-goo-morph-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const contentMeasureRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const gooGroupRef = useRef<SVGGElement | null>(null);
  const crispRectRef = useRef<SVGRectElement | null>(null);
  const anchorCircleRef = useRef<SVGCircleElement | null>(null);
  const bodyRectRef = useRef<SVGRectElement | null>(null);
  const dropCircleRef = useRef<SVGCircleElement | null>(null);

  const [open, setOpen] = useState(false);
  const [contentVisible, setContentVisible] = useState(false);
  const [iconVisible, setIconVisible] = useState(true);
  const [measuredH, setMeasuredH] = useState(210);

  const reducedMotionRef = useRef(false);
  const rafRef = useRef(0);
  const lastTimeRef = useRef(0);
  const phaseTimersRef = useRef<number[]>([]);

  const animRef = useRef({
    // Falling droplet vertical progress (leads on open -> teardrop!)
    dropP: 0,
    dropV: 0,
    targetDrop: 0,
    // Card height growth (follows droplet closely)
    heightP: 0,
    heightV: 0,
    targetHeight: 0,
    // Card width bloom (delayed on open -> teardrop then bloom; leads on close -> inverted teardrop!)
    widthP: 0,
    widthV: 0,
    targetWidth: 0,
    cardH: 210,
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

  useLayoutEffect(() => {
    const el = contentMeasureRef.current;
    if (!el) return;
    const update = () => {
      const h = Math.max(120, el.scrollHeight);
      setMeasuredH(h);
      animRef.current.cardH = h;
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [items.length, title, emptyText]);

  const clearTimers = useCallback(() => {
    for (const id of phaseTimersRef.current) {
      window.clearTimeout(id);
    }
    phaseTimersRef.current = [];
  }, []);

  const originX =
    align === 'center'
      ? cardWidth / 2
      : align === 'start'
        ? triggerSize / 2
        : cardWidth - triggerSize / 2;

  const panelLeft =
    align === 'center'
      ? -(cardWidth - triggerSize) / 2
      : align === 'start'
        ? 0
        : -(cardWidth - triggerSize);

  const applyFrame = useCallback(
    (settled: boolean, isOpen: boolean) => {
      const a = animRef.current;
      const svg = svgRef.current;
      const gooGroup = gooGroupRef.current;
      const crispRect = crispRectRef.current;
      const anchorCircle = anchorCircleRef.current;
      const bodyRect = bodyRectRef.current;
      const dropCircle = dropCircleRef.current;
      if (
        !svg ||
        !gooGroup ||
        !crispRect ||
        !anchorCircle ||
        !bodyRect ||
        !dropCircle
      ) {
        return;
      }

      const cardH = a.cardH;
      const D = triggerSize;
      const R = D / 2;
      const svgH = cardH + 24;

      svg.setAttribute('width', String(cardWidth));
      svg.setAttribute('height', String(svgH));
      svg.setAttribute('viewBox', `0 0 ${cardWidth} ${svgH}`);

      if (settled) {
        gooGroup.setAttribute('opacity', '0');
        crispRect.setAttribute('opacity', '1');
        if (isOpen) {
          crispRect.setAttribute('x', '0');
          crispRect.setAttribute('y', '0');
          crispRect.setAttribute('width', String(cardWidth));
          crispRect.setAttribute('height', String(cardH));
          crispRect.setAttribute('rx', '26');
          crispRect.setAttribute('ry', '26');
        } else {
          crispRect.setAttribute('x', String(originX - R));
          crispRect.setAttribute('y', '0');
          crispRect.setAttribute('width', String(D));
          crispRect.setAttribute('height', String(D));
          crispRect.setAttribute('rx', String(R));
          crispRect.setAttribute('ry', String(R));
        }
        return;
      }

      crispRect.setAttribute('opacity', '0');
      gooGroup.setAttribute('opacity', '1');

      const pDrop = Math.max(0, Math.min(1.06, a.dropP));
      const pH = Math.max(0, Math.min(1.05, a.heightP));
      const pW = Math.max(0, Math.min(1.05, a.widthP));

      // 1. Origin top anchor circle (always holds the top liquid crown)
      anchorCircle.setAttribute('cx', String(originX));
      anchorCircle.setAttribute('cy', String(R));
      anchorCircle.setAttribute('r', String(R));

      // 2. Main morphing card body (grows vertically first, then blooms horizontally)
      const curW = Math.max(D, D + (cardWidth - D) * Math.max(0, pW));
      const curH = Math.max(D, D + (cardH - D) * Math.max(0, pH));
      let curX: number;
      if (align === 'center') curX = originX - curW * 0.5;
      else if (align === 'start') curX = 0;
      else curX = cardWidth - curW;

      // Radius transitions smoothly from full circle (R) to rounded card (26px)
      const targetRadius = 26;
      const curRx = Math.min(
        curW * 0.5,
        curH * 0.5,
        R + (targetRadius - R) * Math.max(0, Math.min(1, pW * 1.15)),
      );
      bodyRect.setAttribute('x', String(curX));
      bodyRect.setAttribute('y', '0');
      bodyRect.setAttribute('width', String(curW));
      bodyRect.setAttribute('height', String(curH));
      bodyRect.setAttribute('rx', String(curRx));
      bodyRect.setAttribute('ry', String(curRx));

      // 3. Falling / Retracting Teardrop Circle (gives the exact Video 3 hanging drop silhouette!)
      // Visible strongest while widthP is low (teardrop phase), then absorbed as width blooms!
      const dropRadius = R * (0.94 - 0.24 * Math.min(1, pW));
      const maxDropY = cardH - dropRadius - 3;
      const dropCy = R + Math.max(0, maxDropY - R) * Math.min(1.02, pDrop);
      const dropCx =
        align === 'center'
          ? originX
          : align === 'start'
            ? originX + (cardWidth * 0.5 - originX) * Math.min(1, pW)
            : originX + (cardWidth * 0.5 - originX) * Math.min(1, pW);

      dropCircle.setAttribute('cx', String(dropCx));
      dropCircle.setAttribute('cy', String(dropCy));
      dropCircle.setAttribute('r', String(Math.max(1, dropRadius)));
      dropCircle.setAttribute('opacity', pDrop > 0.01 ? '1' : '0');
    },
    [align, cardWidth, originX, triggerSize],
  );

  const stopLoop = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    lastTimeRef.current = 0;
  }, []);

  const openRef = useRef(open);
  openRef.current = open;

  const wake = useCallback(() => {
    if (rafRef.current) return;
    lastTimeRef.current = 0;

    const tick = (now: number) => {
      const dt = lastTimeRef.current
        ? Math.min((now - lastTimeRef.current) / 1000, 0.036)
        : 1 / 60;
      lastTimeRef.current = now;

      const a = animRef.current;

      // Droplet vertical drip spring
      const dk = a.targetDrop > a.dropP ? 255 : 250;
      const dd = a.targetDrop > a.dropP ? 21 : 24;
      a.dropV += ((a.targetDrop - a.dropP) * dk - a.dropV * dd) * dt;
      a.dropP += a.dropV * dt;

      // Body height spring
      const hk = a.targetHeight > a.heightP ? 225 : 245;
      const hd = a.targetHeight > a.heightP ? 23 : 24;
      a.heightV += ((a.targetHeight - a.heightP) * hk - a.heightV * hd) * dt;
      a.heightP += a.heightV * dt;

      // Body width bloom spring
      const wk = a.targetWidth > a.widthP ? 205 : 265;
      const wd = a.targetWidth > a.widthP ? 22 : 25;
      a.widthV += ((a.targetWidth - a.widthP) * wk - a.widthV * wd) * dt;
      a.widthP += a.widthV * dt;

      const settled =
        Math.abs(a.targetDrop - a.dropP) < 0.003 &&
        Math.abs(a.dropV) < 0.006 &&
        Math.abs(a.targetHeight - a.heightP) < 0.003 &&
        Math.abs(a.heightV) < 0.006 &&
        Math.abs(a.targetWidth - a.widthP) < 0.003 &&
        Math.abs(a.widthV) < 0.006;

      if (settled) {
        a.dropP = a.targetDrop;
        a.dropV = 0;
        a.heightP = a.targetHeight;
        a.heightV = 0;
        a.widthP = a.targetWidth;
        a.widthV = 0;
        applyFrame(true, openRef.current);
        rafRef.current = 0;
        lastTimeRef.current = 0;
        return;
      }

      applyFrame(false, openRef.current);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [applyFrame]);

  // Orchestrate Video 3's two-stage teardrop drip -> bloom (open) & pinch -> retract (close)
  useEffect(() => {
    clearTimers();
    const a = animRef.current;

    if (reducedMotionRef.current) {
      stopLoop();
      a.targetDrop = open ? 1 : 0;
      a.dropP = a.targetDrop;
      a.dropV = 0;
      a.targetHeight = open ? 1 : 0;
      a.heightP = a.targetHeight;
      a.heightV = 0;
      a.targetWidth = open ? 1 : 0;
      a.widthP = a.targetWidth;
      a.widthV = 0;
      setIconVisible(!open);
      setContentVisible(open);
      applyFrame(true, open);
      return;
    }

    if (open) {
      setIconVisible(false);
      // Stage 1: vertical droplet drips downward
      a.targetDrop = 1;
      a.targetHeight = 1;
      wake();
      // Stage 2: horizontal bloom once droplet has dropped (~130ms)
      phaseTimersRef.current.push(
        window.setTimeout(() => {
          animRef.current.targetWidth = 1;
          wake();
        }, 130),
      );
      // Stage 3: staggered content fade-in once silhouette forms (~280ms)
      phaseTimersRef.current.push(
        window.setTimeout(() => {
          setContentVisible(true);
        }, 280),
      );
    } else {
      // Stage 1: fade content out quickly & pinch width inward first (inverted teardrop!)
      setContentVisible(false);
      a.targetWidth = 0;
      wake();
      // Stage 2: suck teardrop back up into origin circle (~95ms)
      phaseTimersRef.current.push(
        window.setTimeout(() => {
          animRef.current.targetHeight = 0;
          animRef.current.targetDrop = 0;
          wake();
        }, 95),
      );
      // Stage 3: sparkle icon reappears cleanly in circle (~310ms)
      phaseTimersRef.current.push(
        window.setTimeout(() => {
          setIconVisible(true);
        }, 310),
      );
    }
  }, [open, applyFrame, clearTimers, stopLoop, wake]);

  // Initial static draw
  useLayoutEffect(() => {
    applyFrame(true, open);
  }, [applyFrame, measuredH]);

  useEffect(() => () => {
    clearTimers();
    stopLoop();
  }, [clearTimers, stopLoop]);

  // Escape & outside click
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const hasDisplayClass = /\b(hidden|block|flex|inline-flex|grid|inline-block)\b/.test(className);

  return (
    <div
      ref={rootRef}
      className={`relative ${hasDisplayClass ? '' : 'inline-block'} shrink-0 ${open ? 'z-40' : 'z-10'} ${className}`}
      style={{ width: `${triggerSize}px`, height: `${triggerSize}px` }}
    >
      {/* Morphing SVG Silhouette Overlay (anchored to trigger without shifting layout) */}
      <div
        className="pointer-events-none absolute top-0"
        style={{
          left: `${panelLeft}px`,
          width: `${cardWidth}px`,
        }}
      >
        <svg
          ref={svgRef}
          aria-hidden="true"
          className="overflow-visible"
          style={{
            filter: 'drop-shadow(0 10px 28px var(--goo-shadow))',
          }}
        >
          <defs>
            <filter
              id={filterId}
              x="-20%"
              y="-15%"
              width="140%"
              height="140%"
              colorInterpolationFilters="sRGB"
            >
              <feGaussianBlur in="SourceGraphic" stdDeviation="7.5" result="blur" />
              <feColorMatrix
                in="blur"
                mode="matrix"
                values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -11"
                result="goo"
              />
            </filter>
          </defs>
          <g ref={gooGroupRef} filter={`url(#${filterId})`} fill="var(--goo-surface)" opacity="0">
            <circle ref={anchorCircleRef} />
            <rect ref={bodyRectRef} />
            <circle ref={dropCircleRef} opacity="0" />
          </g>
          <rect ref={crispRectRef} fill="var(--goo-surface)" opacity="1" />
        </svg>

        {/* Expanded Card Content Overlay */}
        <div
          ref={contentMeasureRef}
          role="dialog"
          aria-label={title}
          aria-hidden={!open}
          className="absolute top-0 left-0 w-full px-5 pt-4 pb-5"
          style={{
            pointerEvents: open && contentVisible ? 'auto' : 'none',
          }}
        >
          {/* Card Header: Title + Circular Subtle Close Button */}
          <div
            className="flex items-center justify-between gap-2 transition-all duration-200"
            style={{
              opacity: contentVisible ? 1 : 0,
              transform: contentVisible ? 'translateY(0)' : 'translateY(-4px)',
            }}
          >
            <span
              className="truncate text-[14.5px] font-semibold tracking-[-0.015em]"
              style={{ color: 'var(--goo-fg)' }}
            >
              {title}
            </span>
            <button
              type="button"
              aria-label={closeAriaLabel}
              tabIndex={open ? 0 : -1}
              onClick={() => setOpen(false)}
              className="focus-ring flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors"
              style={{
                backgroundColor: 'var(--goo-btn-subtle)',
                color: 'var(--goo-fg)',
              }}
            >
              <X className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>

          {/* Staggered Numbered Rows (01..05 — exact Video 3 cadence!) */}
          {items.length > 0 ? (
            <ul className="mt-3.5 space-y-0.5">
              {items.map((item, idx) => {
                const num = item.index ?? String(idx + 1).padStart(2, '0');
                return (
                  <li
                    key={item.id}
                    className="transition-all duration-220"
                    style={{
                      opacity: contentVisible ? 1 : 0,
                      transform: contentVisible ? 'translateY(0)' : 'translateY(5px)',
                      transitionDelay: contentVisible ? `${35 + idx * 35}ms` : '0ms',
                    }}
                  >
                    <button
                      type="button"
                      tabIndex={open ? 0 : -1}
                      onClick={() => {
                        setOpen(false);
                        item.onSelect();
                      }}
                      className="gooey-item-btn flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors"
                      style={{
                        backgroundColor: item.active ? 'var(--goo-hover)' : undefined,
                      }}
                    >
                      <span
                        className="w-5 shrink-0 text-[11.5px] font-medium tabular-nums"
                        style={{ color: 'var(--goo-fg-muted)' }}
                      >
                        {num}
                      </span>
                      <span
                        className="min-w-0 flex-1 truncate text-[13.5px] font-medium"
                        style={{ color: 'var(--goo-fg)' }}
                      >
                        {item.label}
                      </span>
                      {item.detail && (
                        <span
                          className="shrink-0 text-[11px] tabular-nums"
                          style={{ color: 'var(--goo-fg-muted)' }}
                        >
                          {item.detail}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : emptyText ? (
            <p
              className="mt-3 text-[12.5px] transition-opacity duration-200"
              style={{
                color: 'var(--goo-fg-muted)',
                opacity: contentVisible ? 1 : 0,
              }}
            >
              {emptyText}
            </p>
          ) : null}
        </div>
      </div>

      {/* Circular Trigger Button (sits right on top of closed circle) */}
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
        className="focus-ring relative z-10 flex h-full w-full cursor-pointer items-center justify-center rounded-full transition-transform active:scale-95"
        style={{
          color: 'var(--goo-fg)',
          pointerEvents: open ? 'none' : 'auto',
        }}
      >
        <span
          className="flex items-center justify-center transition-all duration-150"
          style={{
            opacity: iconVisible ? 1 : 0,
            transform: iconVisible ? 'scale(1)' : 'scale(0.45)',
          }}
        >
          {icon ?? <FourPointSparkle className="h-[17px] w-[17px]" />}
        </span>
      </button>
    </div>
  );
}

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

interface GooeySwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  'aria-label'?: string;
  className?: string;
}

const TRACK_W = 44;
const TRACK_H = 24;
const PAD = 3;
const THUMB_R = (TRACK_H - PAD * 2) / 2; // 9
const OFF_CX = PAD + THUMB_R; // 12
const ON_CX = TRACK_W - PAD - THUMB_R; // 32

export function GooeySwitch({
  checked,
  onCheckedChange,
  disabled = false,
  'aria-label': ariaLabel,
  className = '',
}: GooeySwitchProps) {
  const rawId = useId();
  const filterId = `norn-goo-sw-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const leadRef = useRef<SVGCircleElement | null>(null);
  const trailRef = useRef<SVGCircleElement | null>(null);
  const bridgeRef = useRef<SVGRectElement | null>(null);
  const crispRef = useRef<SVGCircleElement | null>(null);
  const gooGroupRef = useRef<SVGGElement | null>(null);

  const reducedMotionRef = useRef(false);
  const initializedRef = useRef(false);
  const rafRef = useRef(0);
  const lastTimeRef = useRef(0);
  const dragStartXRef = useRef<number | null>(null);
  const draggedRef = useRef(false);

  const springRef = useRef({
    target: checked ? 1 : 0,
    lead: checked ? 1 : 0,
    leadV: 0,
    trail: checked ? 1 : 0,
    trailV: 0,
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

  const applyFrame = useCallback((settled: boolean) => {
    const s = springRef.current;
    const leadEl = leadRef.current;
    const trailEl = trailRef.current;
    const bridgeEl = bridgeRef.current;
    const crispEl = crispRef.current;
    const gooGroup = gooGroupRef.current;
    if (!leadEl || !trailEl || !bridgeEl || !crispEl || !gooGroup) return;

    const cy = TRACK_H / 2;

    if (settled) {
      const cx = OFF_CX + (ON_CX - OFF_CX) * s.target;
      crispEl.setAttribute('cx', String(cx));
      crispEl.setAttribute('cy', String(cy));
      crispEl.setAttribute('r', String(THUMB_R));
      crispEl.setAttribute('opacity', '1');
      gooGroup.setAttribute('opacity', '0');
      return;
    }

    crispEl.setAttribute('opacity', '0');
    gooGroup.setAttribute('opacity', '1');

    const cL = OFF_CX + (ON_CX - OFF_CX) * s.lead;
    const cT = OFF_CX + (ON_CX - OFF_CX) * s.trail;
    const sep = Math.min(1, Math.abs(cL - cT) / 14);

    const rLead = THUMB_R * (1 - 0.06 * sep);
    const rTrail = THUMB_R * (1 - 0.22 * sep);

    leadEl.setAttribute('cx', String(cL));
    leadEl.setAttribute('cy', String(cy));
    leadEl.setAttribute('r', String(rLead));

    trailEl.setAttribute('cx', String(cT));
    trailEl.setAttribute('cy', String(cy));
    trailEl.setAttribute('r', String(rTrail));

    const left = Math.min(cL, cT);
    const right = Math.max(cL, cT);
    const w = right - left;
    if (w > 1) {
      const bh = THUMB_R * 2 * (0.48 + 0.26 * (1 - sep));
      bridgeEl.setAttribute('x', String(left));
      bridgeEl.setAttribute('y', String(cy - bh / 2));
      bridgeEl.setAttribute('width', String(w));
      bridgeEl.setAttribute('height', String(bh));
      bridgeEl.setAttribute('rx', String(bh / 2));
      bridgeEl.setAttribute('ry', String(bh / 2));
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

      // Snappy leading droplet
      s.leadV += ((s.target - s.lead) * 440 - s.leadV * 28) * dt;
      s.lead = Math.max(-0.04, Math.min(1.04, s.lead + s.leadV * dt));

      // Viscous trailing tail
      s.trailV += ((s.target - s.trail) * 165 - s.trailV * 20) * dt;
      s.trail = Math.max(-0.04, Math.min(1.04, s.trail + s.trailV * dt));

      const settled =
        Math.abs(s.target - s.lead) < 0.004 &&
        Math.abs(s.target - s.trail) < 0.005 &&
        Math.abs(s.leadV) < 0.02 &&
        Math.abs(s.trailV) < 0.02;

      if (settled) {
        s.lead = s.target;
        s.trail = s.target;
        s.leadV = 0;
        s.trailV = 0;
        applyFrame(true);
        rafRef.current = 0;
        lastTimeRef.current = 0;
        return;
      }

      applyFrame(false);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [applyFrame]);

  useLayoutEffect(() => {
    const next = checked ? 1 : 0;
    const s = springRef.current;
    s.target = next;
    if (!initializedRef.current || reducedMotionRef.current) {
      stopLoop();
      s.lead = next;
      s.trail = next;
      s.leadV = 0;
      s.trailV = 0;
      initializedRef.current = true;
      applyFrame(true);
    } else {
      startLoop();
    }
  }, [checked, applyFrame, startLoop, stopLoop]);

  useEffect(() => () => stopLoop(), [stopLoop]);

  const toggle = () => {
    if (!disabled) onCheckedChange(!checked);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      toggle();
    } else if (e.key === 'ArrowRight' && !checked) {
      e.preventDefault();
      onCheckedChange(true);
    } else if (e.key === 'ArrowLeft' && checked) {
      e.preventDefault();
      onCheckedChange(false);
    }
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled || e.button !== 0) return;
    dragStartXRef.current = e.clientX;
    draggedRef.current = false;
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled || dragStartXRef.current === null) return;
    const dx = e.clientX - dragStartXRef.current;
    if (Math.abs(dx) > 8) {
      draggedRef.current = true;
      const wantOn = dx > 0;
      if (wantOn !== checked) onCheckedChange(wantOn);
      dragStartXRef.current = e.clientX;
    }
  };

  const handlePointerUp = () => {
    dragStartXRef.current = null;
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onClick={() => {
        if (draggedRef.current) {
          draggedRef.current = false;
          return;
        }
        toggle();
      }}
      onKeyDown={handleKeyDown}
      className={`focus-ring relative inline-flex shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-45 ${className}`}
      style={{
        width: `${TRACK_W}px`,
        height: `${TRACK_H}px`,
        backgroundColor: checked ? 'var(--ink)' : 'var(--surface-chip-hover)',
        boxShadow: 'inset 0 0 0 1px var(--hairline)',
        touchAction: 'pan-y',
      }}
    >
      <svg
        aria-hidden="true"
        width={TRACK_W}
        height={TRACK_H}
        viewBox={`0 0 ${TRACK_W} ${TRACK_H}`}
        className="pointer-events-none block overflow-visible"
      >
        <defs>
          <filter
            id={filterId}
            x="-30%"
            y="-40%"
            width="160%"
            height="180%"
            colorInterpolationFilters="sRGB"
          >
            <feGaussianBlur in="SourceGraphic" stdDeviation="3.4" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9.5"
              result="goo"
            />
          </filter>
        </defs>
        <g
          ref={gooGroupRef}
          filter={`url(#${filterId})`}
          fill={checked ? 'var(--ink-inverse)' : 'var(--card-bg)'}
          opacity="0"
        >
          <circle ref={trailRef} />
          <rect ref={bridgeRef} />
          <circle ref={leadRef} />
        </g>
        <circle
          ref={crispRef}
          fill={checked ? 'var(--ink-inverse)' : 'var(--card-bg)'}
          cx={checked ? ON_CX : OFF_CX}
          cy={TRACK_H / 2}
          r={THUMB_R}
        />
      </svg>
    </button>
  );
}

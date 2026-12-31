import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  ariaLabel?: string;
}

interface LiquidSegmentedControlProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  role?: 'tablist' | 'radiogroup';
  /** Full-width equal columns (e.g. 3-way form selector) vs snug content-sized pill */
  fullWidth?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

export function LiquidSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  role = 'radiogroup',
  fullWidth = false,
  size = 'md',
  className = '',
}: LiquidSegmentedControlProps<T>) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const thumbRef = useRef<HTMLDivElement | null>(null);

  const [dragging, setDragging] = useState(false);
  const [previewValue, setPreviewValue] = useState<T>(value);

  // Measured geometry of each option relative to track
  const rectsRef = useRef<{ left: number; width: number }[]>([]);

  // Spring physics state for liquid glass pill
  const physRef = useRef({
    x: 0,
    w: 0,
    vx: 0,
    vw: 0,
    tx: 0,
    tw: 0,
    lift: 0,
    vLift: 0,
    targetLift: 0,
    initialized: false,
    raf: 0,
    lastTs: 0,
  });

  const dragRef = useRef({
    pointerId: -1,
    active: false,
    moved: false,
    startX: 0,
    grabOffset: 0,
    currentCandidate: value,
    lastPointerCommitTs: 0,
  });

  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.value === (dragging ? previewValue : value)),
  );

  const applyThumbTransform = useCallback(() => {
    const thumb = thumbRef.current;
    if (!thumb) return;
    const p = physRef.current;
    if (p.w <= 0) return;

    // Velocity-driven elastic liquid stretch while sliding
    const speed = Math.min(Math.abs(p.vx), 900);
    const stretch = Math.min(0.11, speed * 0.00012);
    const liftScale = 1 + p.lift * 0.048;
    const sx = liftScale + stretch;
    const sy = liftScale - stretch * 0.45;

    thumb.style.width = `${p.w}px`;
    thumb.style.transform = `translate3d(${p.x}px, 0, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
    thumb.style.opacity = '1';

    // Optical glass transition: settled milky-crystal -> elevated translucent refractive lens
    const l = Math.max(0, Math.min(1, p.lift));
    thumb.style.setProperty('--lg-lift', l.toFixed(3));
  }, []);

  const stepSpring = useCallback(
    (now: number) => {
      const p = physRef.current;
      const dt = p.lastTs ? Math.min((now - p.lastTs) / 1000, 0.032) : 1 / 60;
      p.lastTs = now;

      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) {
        p.x = p.tx;
        p.w = p.tw;
        p.lift = p.targetLift;
        p.vx = 0;
        p.vw = 0;
        p.vLift = 0;
        applyThumbTransform();
        p.raf = 0;
        p.lastTs = 0;
        return;
      }

      const draggingNow = dragRef.current.active;
      const kx = draggingNow ? 520 : 380;
      const dx = draggingNow ? 34 : 28;
      const kw = 360;
      const dw = 28;
      const kl = 340;
      const dl = 26;

      p.vx += ((p.tx - p.x) * kx - p.vx * dx) * dt;
      p.x += p.vx * dt;

      p.vw += ((p.tw - p.w) * kw - p.vw * dw) * dt;
      p.w = Math.max(12, p.w + p.vw * dt);

      p.vLift += ((p.targetLift - p.lift) * kl - p.vLift * dl) * dt;
      p.lift = Math.max(0, Math.min(1.15, p.lift + p.vLift * dt));

      applyThumbTransform();

      const settled =
        Math.abs(p.tx - p.x) < 0.12 &&
        Math.abs(p.vx) < 0.4 &&
        Math.abs(p.tw - p.w) < 0.12 &&
        Math.abs(p.vw) < 0.4 &&
        Math.abs(p.targetLift - p.lift) < 0.004 &&
        Math.abs(p.vLift) < 0.02;

      if (settled && !draggingNow) {
        p.x = p.tx;
        p.w = p.tw;
        p.lift = p.targetLift;
        p.vx = 0;
        p.vw = 0;
        p.vLift = 0;
        applyThumbTransform();
        p.raf = 0;
        p.lastTs = 0;
      } else {
        p.raf = requestAnimationFrame(stepSpring);
      }
    },
    [applyThumbTransform],
  );

  const wakeSpring = useCallback(() => {
    const p = physRef.current;
    if (!p.raf) {
      p.lastTs = 0;
      p.raf = requestAnimationFrame(stepSpring);
    }
  }, [stepSpring]);

  const measureRects = useCallback(
    (snap: boolean) => {
      const track = trackRef.current;
      if (!track) return;
      const trackRect = track.getBoundingClientRect();
      const nextRects: { left: number; width: number }[] = [];
      for (let i = 0; i < options.length; i++) {
        const btn = itemRefs.current[i];
        if (!btn) {
          nextRects.push({ left: 4, width: 0 });
          continue;
        }
        const r = btn.getBoundingClientRect();
        nextRects.push({
          left: r.left - trackRect.left,
          width: r.width,
        });
      }
      rectsRef.current = nextRects;

      const idx = Math.max(
        0,
        options.findIndex((o) => o.value === value),
      );
      const target = nextRects[idx];
      if (!target || target.width <= 0) return;

      const p = physRef.current;
      p.tx = target.left;
      p.tw = target.width;
      if (snap || !p.initialized) {
        p.x = target.left;
        p.w = target.width;
        p.vx = 0;
        p.vw = 0;
        p.initialized = true;
        applyThumbTransform();
      } else {
        wakeSpring();
      }
    },
    [options, value, applyThumbTransform, wakeSpring],
  );

  useLayoutEffect(() => {
    if (!dragRef.current.active) {
      setPreviewValue(value);
      measureRects(false);
    }
  }, [value, options.length, measureRects]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const ro = new ResizeObserver(() => {
      if (!dragRef.current.active) measureRects(true);
    });
    ro.observe(track);
    for (const el of itemRefs.current) {
      if (el) ro.observe(el);
    }
    return () => {
      ro.disconnect();
      if (physRef.current.raf) cancelAnimationFrame(physRef.current.raf);
      physRef.current.raf = 0;
    };
  }, [measureRects, options.length]);

  const findNearestIndex = (centerX: number): number => {
    const rects = rectsRef.current;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < rects.length; i++) {
      const c = rects[i].left + rects[i].width * 0.5;
      const d = Math.abs(centerX - c);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const track = trackRef.current;
    if (!track) return;
    measureRects(false);

    const trackRect = track.getBoundingClientRect();
    const localX = e.clientX - trackRect.left;
    const p = physRef.current;

    // Check if pressing on or near the current thumb -> keep smooth grab offset,
    // otherwise slide thumb toward pointer immediately
    const onThumb = localX >= p.x - 4 && localX <= p.x + p.w + 4;
    const grabOffset = onThumb ? localX - p.x : p.w * 0.5;

    track.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      active: true,
      moved: false,
      startX: e.clientX,
      grabOffset,
      currentCandidate: value,
      lastPointerCommitTs: dragRef.current.lastPointerCommitTs,
    };

    p.targetLift = 1;
    setDragging(true);
    wakeSpring();
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    const track = trackRef.current;
    const rects = rectsRef.current;
    if (!track || rects.length === 0) return;

    if (Math.abs(e.clientX - d.startX) > 3) {
      d.moved = true;
    }

    const trackRect = track.getBoundingClientRect();
    const localX = e.clientX - trackRect.left;
    const p = physRef.current;

    const minX = rects[0].left;
    const last = rects[rects.length - 1];
    const maxX = last.left + last.width - p.w;

    let desiredX = localX - d.grabOffset;
    // Tactile iOS rubber-banding past track bounds
    if (desiredX < minX) {
      desiredX = minX - (minX - desiredX) * 0.22;
    } else if (desiredX > maxX) {
      desiredX = maxX + (desiredX - maxX) * 0.22;
    }

    const nearestIdx = findNearestIndex(desiredX + p.w * 0.5);
    const nearestRect = rects[nearestIdx];
    const nextVal = options[nearestIdx]?.value;

    p.tx = desiredX;
    if (nearestRect) p.tw = nearestRect.width;

    if (nextVal && nextVal !== d.currentCandidate) {
      d.currentCandidate = nextVal;
      setPreviewValue(nextVal);
    }
    wakeSpring();
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;

    const track = trackRef.current;
    if (track && track.hasPointerCapture(e.pointerId)) {
      track.releasePointerCapture(e.pointerId);
    }

    const rects = rectsRef.current;
    let chosenValue = value;

    if (!cancelled) {
      if (d.moved) {
        chosenValue = d.currentCandidate;
      } else if (track && rects.length > 0) {
        // Regular click/tap: pick whichever option the pointer landed on
        const localX = e.clientX - track.getBoundingClientRect().left;
        let clickedIdx = findNearestIndex(localX);
        for (let i = 0; i < rects.length; i++) {
          if (localX >= rects[i].left && localX <= rects[i].left + rects[i].width) {
            clickedIdx = i;
            break;
          }
        }
        chosenValue = options[clickedIdx]?.value ?? value;
      }
    }

    d.active = false;
    d.pointerId = -1;
    d.lastPointerCommitTs = performance.now();
    setDragging(false);
    setPreviewValue(chosenValue);

    const targetIdx = Math.max(
      0,
      options.findIndex((o) => o.value === chosenValue),
    );
    const targetRect = rects[targetIdx];
    const p = physRef.current;
    if (targetRect) {
      p.tx = targetRect.left;
      p.tw = targetRect.width;
    }
    p.targetLift = 0;
    wakeSpring();

    if (chosenValue !== value) {
      onChange(chosenValue);
    }
  };

  const padBtn =
    size === 'sm'
      ? 'px-2.5 py-1.5 text-[12px]'
      : 'px-3.5 py-1.5 text-[13px]';

  return (
    <div
      ref={trackRef}
      role={role}
      aria-label={ariaLabel}
      onPointerDown={handleTrackPointerDown}
      onPointerMove={handleTrackPointerMove}
      onPointerUp={(e) => finishDrag(e, false)}
      onPointerCancel={(e) => finishDrag(e, true)}
      className={`liquid-glass-track relative inline-grid select-none touch-none items-center rounded-full p-1 ${
        fullWidth ? 'w-full' : ''
      } ${dragging ? 'cursor-grabbing' : 'cursor-pointer'} ${className}`}
      style={{
        gridTemplateColumns: fullWidth
          ? `repeat(${options.length}, minmax(0, 1fr))`
          : `repeat(${options.length}, auto)`,
      }}
    >
      {/* Refractive Liquid Glass Sliding Pill Thumb */}
      <div
        ref={thumbRef}
        aria-hidden="true"
        data-dragging={dragging ? 'true' : 'false'}
        className="liquid-glass-thumb pointer-events-none absolute top-1 bottom-1 left-0 rounded-full opacity-0 will-change-transform"
      />

      {options.map((opt, idx) => {
        const selected = idx === activeIdx;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              itemRefs.current[idx] = el;
            }}
            type="button"
            role={role === 'tablist' ? 'tab' : 'radio'}
            aria-label={opt.ariaLabel}
            aria-selected={role === 'tablist' ? selected : undefined}
            aria-checked={role === 'radiogroup' ? selected : undefined}
            onClick={() => {
              // Skip duplicate click right after pointerUp already committed the gesture
              if (performance.now() - dragRef.current.lastPointerCommitTs < 120) return;
              if (opt.value !== value) {
                onChange(opt.value);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                const next = options[(idx + 1) % options.length];
                onChange(next.value);
                itemRefs.current[(idx + 1) % options.length]?.focus();
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                const prev = options[(idx - 1 + options.length) % options.length];
                onChange(prev.value);
                itemRefs.current[(idx - 1 + options.length) % options.length]?.focus();
              }
            }}
            className={`focus-ring relative z-10 flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium transition-[color,transform] duration-150 ${padBtn} ${
              selected ? 'text-[#17161b]' : 'text-[#5e605c] hover:text-[#17161b]'
            } ${dragging && selected ? 'scale-[1.03]' : ''}`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

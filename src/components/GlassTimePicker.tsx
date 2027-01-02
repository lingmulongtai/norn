import { GlassButton } from '@glass-hq/liquid-glass/react';
import { Check, ChevronsUpDown } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';

interface GlassTimePickerProps {
  value: string;
  options: string[];
  onChange: (next: string) => void;
  ariaLabel: string;
  align?: 'start' | 'end';
  compact?: boolean;
}

const MENU_WIDTH = 136;
const MAX_MENU_HEIGHT = 276;
const VIEWPORT_MARGIN = 10;

export function GlassTimePicker({
  value,
  options,
  onChange,
  ariaLabel,
  align = 'end',
  compact = false,
}: GlassTimePickerProps) {
  const listboxId = useId();
  const triggerWrapRef = useRef<HTMLDivElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState<number>(() =>
    Math.max(0, options.indexOf(value)),
  );
  const [pos, setPos] = useState<{
    top: number;
    left: number;
    maxHeight: number;
    placement: 'bottom' | 'top';
  } | null>(null);

  const computePosition = useCallback(() => {
    const el = triggerWrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const spaceBelow = vh - rect.bottom - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - VIEWPORT_MARGIN;
    const openBelow = spaceBelow >= 176 || spaceBelow >= spaceAbove;

    const available = openBelow ? spaceBelow : spaceAbove;
    const maxHeight = Math.max(120, Math.min(MAX_MENU_HEIGHT, available - 6));

    const desiredLeft = align === 'end' ? rect.right - MENU_WIDTH : rect.left;
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(vw - MENU_WIDTH - VIEWPORT_MARGIN, desiredLeft),
    );
    const top = openBelow
      ? rect.bottom + 6
      : Math.max(VIEWPORT_MARGIN, rect.top - maxHeight - 6);

    setPos({
      top,
      left,
      maxHeight,
      placement: openBelow ? 'bottom' : 'top',
    });
  }, [align]);

  // Compute coordinates and scroll the currently selected option into center on open
  useLayoutEffect(() => {
    if (!open) return;
    computePosition();
    const idx = Math.max(0, options.indexOf(value));
    setHighlightIdx(idx);

    const raf = requestAnimationFrame(() => {
      const listEl = listRef.current;
      const activeBtn = optionRefs.current.get(value);
      if (listEl && activeBtn) {
        const targetTop =
          activeBtn.offsetTop - listEl.clientHeight / 2 + activeBtn.offsetHeight / 2;
        listEl.scrollTop = Math.max(0, targetTop);
      }
      // Adjust exact top when opening upward and actual menu height < maxHeight
      if (popupRef.current && triggerWrapRef.current) {
        const triggerRect = triggerWrapRef.current.getBoundingClientRect();
        const actualH = popupRef.current.offsetHeight;
        setPos((prev) => {
          if (!prev || prev.placement !== 'top') return prev;
          const nextTop = Math.max(VIEWPORT_MARGIN, triggerRect.top - actualH - 6);
          return Math.abs(nextTop - prev.top) < 1 ? prev : { ...prev, top: nextTop };
        });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [open, value, options, computePosition]);

  // Close on outside click, Escape, or viewport resize (never block touch scroll inside the menu!)
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        triggerWrapRef.current?.contains(target) ||
        popupRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };
    const onResize = () => computePosition();
    document.addEventListener('pointerdown', onPointerDown, { capture: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, { capture: true });
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [open, computePosition]);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = Math.min(options.length - 1, highlightIdx + 1);
      setHighlightIdx(next);
      optionRefs.current.get(options[next])?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const next = Math.max(0, highlightIdx - 1);
      setHighlightIdx(next);
      optionRefs.current.get(options[next])?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Home') {
      e.preventDefault();
      setHighlightIdx(0);
      optionRefs.current.get(options[0])?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'End') {
      e.preventDefault();
      const last = options.length - 1;
      setHighlightIdx(last);
      optionRefs.current.get(options[last])?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const opt = options[highlightIdx];
      if (opt) {
        onChange(opt);
        setOpen(false);
      }
    }
  };

  return (
    <div ref={triggerWrapRef} className="inline-flex" onKeyDown={handleKeyDown}>
      <GlassButton
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => setOpen((v) => !v)}
        style={
          compact
            ? ({
                '--lg-button-height': '28px',
                '--lg-button-padding': '9px',
              } as CSSProperties)
            : ({
                '--lg-button-height': '32px',
                '--lg-button-padding': '12px',
              } as CSSProperties)
        }
      >
        <span
          className={`tabular-nums font-medium ${
            compact ? 'text-[12px]' : 'text-[13px]'
          }`}
        >
          {value}
        </span>
        <ChevronsUpDown
          className={`shrink-0 opacity-50 ${compact ? 'h-3 w-3' : 'h-3.5 w-3.5'}`}
          strokeWidth={1.75}
        />
      </GlassButton>

      {open &&
        pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popupRef}
            className="norn-time-popover animate-dialog-in fixed z-[80] overflow-hidden rounded-[20px] border border-[var(--hairline-strong)] shadow-[0_14px_38px_rgba(0,0,0,0.2)]"
            style={{
              top: `${pos.top}px`,
              left: `${pos.left}px`,
              width: `${MENU_WIDTH}px`,
            }}
          >
            <div
              ref={listRef}
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel}
              className="overflow-y-auto overscroll-contain p-1.5"
              style={{
                maxHeight: `${pos.maxHeight}px`,
                touchAction: 'pan-y',
                WebkitOverflowScrolling: 'touch',
              }}
            >
              {options.map((opt, idx) => {
                const selected = opt === value;
                const highlighted = idx === highlightIdx;
                return (
                  <button
                    key={opt}
                    ref={(el) => {
                      if (el) optionRefs.current.set(opt, el);
                      else optionRefs.current.delete(opt);
                    }}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onMouseEnter={() => setHighlightIdx(idx)}
                    onClick={() => {
                      onChange(opt);
                      setOpen(false);
                    }}
                    className={`flex w-full cursor-pointer items-center gap-2 rounded-[12px] px-2.5 py-2 text-left text-[13.5px] tabular-nums transition-colors ${
                      selected
                        ? 'bg-[var(--ink)] font-semibold text-[var(--ink-inverse)]'
                        : highlighted
                          ? 'bg-[var(--surface-chip)] text-[var(--ink)]'
                          : 'text-[var(--ink)] hover:bg-[var(--surface-chip)]'
                    }`}
                  >
                    <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                      {selected && <Check className="h-3.5 w-3.5" strokeWidth={2.4} />}
                    </span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

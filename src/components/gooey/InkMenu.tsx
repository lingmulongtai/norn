import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { InkButton } from './InkButton';

export interface InkMenuEntry {
  id: string;
  label: string;
  icon?: ReactNode;
  destructive?: boolean;
  separatorBefore?: boolean;
  onSelect: () => void;
}

interface InkMenuProps {
  ariaLabel: string;
  triggerIcon: ReactNode;
  items: InkMenuEntry[];
  width?: number;
  align?: 'start' | 'end';
}

const VIEWPORT_MARGIN = 10;

export function InkMenu({
  ariaLabel,
  triggerIcon,
  items,
  width = 208,
  align = 'end',
}: InkMenuProps) {
  const triggerRef = useRef<HTMLDivElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{
    top: number;
    left: number;
    placement: 'bottom' | 'top';
  } | null>(null);

  const computePos = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const estH = Math.min(280, items.length * 38 + 20);
    const openBelow = vh - rect.bottom - VIEWPORT_MARGIN >= estH || rect.bottom < vh * 0.6;
    const desiredLeft = align === 'end' ? rect.right - width : rect.left;
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(vw - width - VIEWPORT_MARGIN, desiredLeft),
    );
    const top = openBelow
      ? rect.bottom + 6
      : Math.max(VIEWPORT_MARGIN, rect.top - estH - 6);
    setPos({ top, left, placement: openBelow ? 'bottom' : 'top' });
  }, [align, width, items.length]);

  useLayoutEffect(() => {
    if (!open) return;
    computePos();
    const raf = requestAnimationFrame(() => {
      if (popupRef.current && triggerRef.current) {
        const triggerRect = triggerRef.current.getBoundingClientRect();
        const actualH = popupRef.current.offsetHeight;
        setPos((prev) => {
          if (!prev || prev.placement !== 'top') return prev;
          const nextTop = Math.max(VIEWPORT_MARGIN, triggerRect.top - actualH - 6);
          return Math.abs(nextTop - prev.top) < 1 ? prev : { ...prev, top: nextTop };
        });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [open, computePos]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || popupRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };
    const onScrollOrResize = () => computePos();
    document.addEventListener('pointerdown', onPointerDown, { capture: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, { capture: true });
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open, computePos]);

  return (
    <div ref={triggerRef} className="inline-flex">
      <InkButton
        variant="secondary"
        size="sm"
        round
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {triggerIcon}
      </InkButton>

      {open &&
        pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popupRef}
            role="menu"
            aria-label={ariaLabel}
            className="norn-time-popover animate-dialog-in fixed z-[80] overflow-hidden rounded-[20px] border border-[var(--hairline-strong)] p-1.5 shadow-[0_14px_38px_rgba(0,0,0,0.2)]"
            style={{
              top: `${pos.top}px`,
              left: `${pos.left}px`,
              width: `${width}px`,
            }}
          >
            {items.map((item) => (
              <div key={item.id}>
                {item.separatorBefore && (
                  <div className="my-1 h-px bg-[var(--hairline)]" role="separator" />
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    item.onSelect();
                  }}
                  className={`flex w-full cursor-pointer items-center gap-2.5 rounded-[12px] px-2.5 py-2 text-left text-[13px] font-medium transition-colors hover:bg-[var(--surface-chip)] ${
                    item.destructive ? 'text-[#d93025]' : 'text-[var(--ink)]'
                  }`}
                >
                  {item.icon && (
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center opacity-80">
                      {item.icon}
                    </span>
                  )}
                  <span className="truncate">{item.label}</span>
                </button>
              </div>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}

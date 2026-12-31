import {
  GlassMenu,
  GlassMenuItem,
  GlassMenuPopup,
  GlassMenuTrigger,
} from '@glass-hq/liquid-glass/react';
import { ChevronsUpDown } from 'lucide-react';
import type React from 'react';

interface GlassTimePickerProps {
  value: string;
  options: string[];
  onChange: (next: string) => void;
  ariaLabel: string;
  align?: 'start' | 'end';
  compact?: boolean;
}

export function GlassTimePicker({
  value,
  options,
  onChange,
  ariaLabel,
  align = 'end',
  compact = false,
}: GlassTimePickerProps) {
  return (
    <GlassMenu>
      <GlassMenuTrigger
        aria-label={ariaLabel}
        style={
          compact
            ? ({
                '--lg-button-height': '28px',
                '--lg-button-padding': '9px',
              } as React.CSSProperties)
            : ({
                '--lg-button-height': '32px',
                '--lg-button-padding': '12px',
              } as React.CSSProperties)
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
      </GlassMenuTrigger>
      <GlassMenuPopup
        aria-label={ariaLabel}
        align={align}
        style={{ '--lg-menu-width': '132px' } as React.CSSProperties}
      >
        {options.map((opt) => (
          <GlassMenuItem
            key={opt}
            checked={opt === value}
            onSelect={() => onChange(opt)}
          >
            <span className="tabular-nums">{opt}</span>
          </GlassMenuItem>
        ))}
      </GlassMenuPopup>
    </GlassMenu>
  );
}

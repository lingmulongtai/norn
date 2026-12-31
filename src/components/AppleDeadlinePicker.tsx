import { refreshGlass } from '@glass-hq/liquid-glass';
import {
  GlassButton,
  GlassToolbar,
  GlassToolbarButton,
} from '@glass-hq/liquid-glass/react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  WEEKDAYS_JA,
  buildMonthGrid,
  formatDateJa,
  formatDateShortJa,
  formatMonthHeading,
  parseIsoDate,
  shiftMonth,
  toIsoDate,
} from '../lib/dates';

interface AppleDeadlinePickerProps {
  value: string;
  onChange: (iso: string) => void;
  candidateDates: string[];
  defaultMonth: string;
}

function addDaysIso(baseDate: Date, days: number): string {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + days);
  return toIsoDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

function shiftIsoDate(iso: string, days: number): string {
  const { year, month, day } = parseIsoDate(iso);
  const d = new Date(year, month - 1, day + days);
  return toIsoDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

export function AppleDeadlinePicker({
  value,
  onChange,
  candidateDates,
  defaultMonth,
}: AppleDeadlinePickerProps) {
  const today = useMemo(() => new Date(), []);
  const todayIso = useMemo(
    () => toIsoDate(today.getFullYear(), today.getMonth() + 1, today.getDate()),
    [today],
  );

  const [open, setOpen] = useState(false);
  const [settledOpen, setSettledOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState<string>(
    () => value?.slice(0, 7) || defaultMonth || todayIso.slice(0, 7),
  );

  useEffect(() => {
    if (value) {
      setViewMonth(value.slice(0, 7));
    }
  }, [value]);

  // Reset clip state immediately when closing so collapse clips cleanly
  useEffect(() => {
    if (!open) {
      setSettledOpen(false);
    }
  }, [open]);

  const candidateSet = useMemo(() => new Set(candidateDates), [candidateDates]);

  const presets = useMemo(() => {
    const list: { label: string; iso: string }[] = [
      { label: '3日後', iso: addDaysIso(today, 3) },
      { label: '1週間後', iso: addDaysIso(today, 7) },
    ];
    if (candidateDates.length > 0) {
      const dayBefore = shiftIsoDate(candidateDates[0], -1);
      if (dayBefore >= todayIso && !list.some((p) => p.iso === dayBefore)) {
        list.push({ label: '候補日の前日', iso: dayBefore });
      }
    }
    return list;
  }, [today, todayIso, candidateDates]);

  const { cells } = useMemo(() => buildMonthGrid(viewMonth), [viewMonth]);
  const hasVisibleCandidate = useMemo(
    () => cells.some((c) => candidateSet.has(c.iso)),
    [cells, candidateSet],
  );

  const handleSelectDate = (iso: string) => {
    onChange(iso);
    setViewMonth(iso.slice(0, 7));
  };

  return (
    <div className="px-4 py-3">
      {/* Main Apple Settings key-value row */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[13.5px] font-medium text-[#17161b]">回答締切日</div>
          <div
            className={`mt-0.5 text-[11.5px] tabular-nums ${
              value ? 'font-medium text-[#5e605c]' : 'text-[#8a8d87]'
            }`}
          >
            {value ? `${formatDateJa(value)} まで` : '未設定（いつでも回答可）'}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {value && (
            <button
              type="button"
              aria-label="締切日を解除"
              onClick={() => onChange('')}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-black/[0.045] text-[#8a8d87] transition-colors hover:bg-black/[0.09] hover:text-[#17161b]"
            >
              <X className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          )}
          <GlassButton
            type="button"
            aria-expanded={open}
            aria-label="回答締切日を選択"
            tint={open ? '#17161b' : undefined}
            style={
              {
                ...(open ? { color: '#fefffd' } : {}),
                '--lg-button-height': '30px',
                '--lg-button-padding': '11px',
              } as React.CSSProperties
            }
            onClick={() => setOpen((v) => !v)}
            className="text-[12px] font-medium"
          >
            <CalendarIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span className="tabular-nums">
              {value ? formatDateShortJa(value) : '日付を選ぶ'}
            </span>
          </GlassButton>
        </div>
      </div>

      {/* Smooth spring-eased inline Apple mini-calendar */}
      <div
        className={`accordion-grid ${open ? 'accordion-open' : 'accordion-closed'}`}
        onTransitionEnd={(e) => {
          if (e.propertyName === 'grid-template-rows') {
            if (open) setSettledOpen(true);
            refreshGlass();
          }
        }}
      >
        <div className={settledOpen ? 'overflow-visible' : 'overflow-hidden'}>
          <div
            className={`pt-3 transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              open ? 'translate-y-0 opacity-100' : '-translate-y-2 opacity-0'
            }`}
          >
            <div className="rounded-[16px] border border-black/[0.055] bg-[#f7f8f5] p-3">
              {/* Quick-pick presets */}
              <div className="mb-3 flex flex-wrap items-center gap-1.5">
                {presets.map((preset) => {
                  const active = value === preset.iso;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => handleSelectDate(preset.iso)}
                      className={`rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-all duration-150 ${
                        active
                          ? 'bg-[#17161b] text-[#fefffd] shadow-[0_1px_4px_rgba(23,22,27,0.2)]'
                          : 'bg-[#fefffd] text-[#5e605c] shadow-[inset_0_0_0_1px_rgba(23,22,27,0.08)] hover:text-[#17161b]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
                {value && (
                  <button
                    type="button"
                    onClick={() => onChange('')}
                    className="ml-auto px-1.5 py-1 text-[11.5px] text-[#8a8d87] transition-colors hover:text-[#17161b]"
                  >
                    解除
                  </button>
                )}
              </div>

              {/* Mini-calendar month header with native Liquid Glass toolbar */}
              <div className="mb-2 flex items-center justify-between px-0.5">
                <span className="text-[13px] font-semibold tracking-[-0.015em] text-[#17161b] tabular-nums">
                  {formatMonthHeading(viewMonth)}
                </span>
                <GlassToolbar aria-label="締切カレンダーの月を切り替え">
                  <GlassToolbarButton
                    type="button"
                    aria-label="前の月"
                    onClick={() => setViewMonth((m) => shiftMonth(m, -1))}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.9} />
                  </GlassToolbarButton>
                  <GlassToolbarButton
                    type="button"
                    aria-label="次の月"
                    onClick={() => setViewMonth((m) => shiftMonth(m, 1))}
                  >
                    <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.9} />
                  </GlassToolbarButton>
                </GlassToolbar>
              </div>

              {/* Weekday labels */}
              <div className="mb-1 grid grid-cols-7 text-center">
                {WEEKDAYS_JA.map((w) => (
                  <span
                    key={w}
                    className="py-1 text-[10.5px] font-medium text-[#8a8d87]"
                  >
                    {w}
                  </span>
                ))}
              </div>

              {/* Day buttons */}
              <div className="grid grid-cols-7 gap-y-0.5 text-center">
                {cells.map((cell) => {
                  const selected = value === cell.iso;
                  const isToday = cell.iso === todayIso;
                  const isCandidate = candidateSet.has(cell.iso);

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => handleSelectDate(cell.iso)}
                      aria-pressed={selected}
                      aria-label={formatDateJa(cell.iso)}
                      className={`relative mx-auto flex h-8 w-8 flex-col items-center justify-center rounded-full text-[12.5px] tabular-nums transition-all duration-150 ${
                        selected
                          ? 'scale-[1.04] bg-[#17161b] font-semibold text-[#fefffd] shadow-[0_2px_8px_rgba(23,22,27,0.22)]'
                          : isToday
                            ? 'font-semibold text-[#17161b] ring-1 ring-[#17161b]/25 hover:bg-[#ebedea]'
                            : cell.inCurrentMonth
                              ? 'text-[#17161b] hover:bg-[#ebedea]'
                              : 'text-[#c6c8c4] hover:bg-[#ebedea]/70'
                      }`}
                    >
                      <span className="leading-none">{cell.day}</span>
                      {isCandidate && (
                        <span
                          aria-hidden="true"
                          className={`mt-0.5 h-1 w-1 rounded-full ${
                            selected ? 'bg-[#fefffd]/80' : 'bg-[#17161b]/40'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {hasVisibleCandidate && (
                <div className="mt-2 flex items-center justify-end gap-1.5 px-1 text-[10.5px] text-[#8a8d87]">
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#17161b]/40" />
                  <span>イベント候補日</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

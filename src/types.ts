export type ScheduleGranularity = 'date' | 'period' | 'time';
export type Availability = 'ok' | 'maybe';

export interface PeriodOption {
  id: string;
  label: string;
  start?: string; // HH:MM
  end?: string;   // HH:MM
}

export interface TimeConfig {
  /** Used when granularity === 'time' */
  startMinute: number; // e.g. 540 = 09:00
  endMinute: number;   // e.g. 1260 = 21:00
  stepMinutes: 30 | 60 | 120;
  /** Used when granularity === 'period' */
  periods: PeriodOption[];
}

export interface PollResponse {
  id: string;
  name: string;
  comment: string;
  /**
   * Key format depends on granularity:
   * - date:   "YYYY-MM-DD"
   * - time:   "YYYY-MM-DDTHH:MM"
   * - period: "YYYY-MM-DD@<periodId>"
   */
  marks: Record<string, Availability>;
  updatedAt: string;
}

export interface PollEvent {
  id: string;
  title: string;
  description: string;
  granularity: ScheduleGranularity;
  timeConfig: TimeConfig;
  /** Explicit selectable candidate dates (YYYY-MM-DD). Empty allowed only in date mode. */
  candidateDates: string[];
  /** Initial month to display (YYYY-MM) */
  defaultMonth: string;
  allowMaybe: boolean;
  deadline: string | null; // YYYY-MM-DD
  closed: boolean;
  /** Decided date or slot key, or merged time range "YYYY-MM-DDTHH:MM~HH:MM" */
  decidedSlot: string | null;
  hasPasscode: boolean;
  createdAt: string;
  responses: PollResponse[];
}

export interface PollSummary {
  id: string;
  title: string;
  granularity: ScheduleGranularity;
  defaultMonth: string;
  candidateCount: number;
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
  responseCount: number;
  closed: boolean;
  decidedSlot: string | null;
  createdAt: string;
}

export interface SlotAggregate {
  key: string;
  date: string;
  ok: PollResponse[];
  maybe: PollResponse[];
  unavailable: PollResponse[];
  okCount: number;
  maybeCount: number;
  totalAvailable: number;
  score: number;
  ratio: number;
}

export interface CandidateBlock {
  /** Key used for deciding & inspecting (single slot key or merged "YYYY-MM-DDTHH:MM~HH:MM") */
  id: string;
  date: string;
  /** All underlying slot keys covered by this block */
  slotKeys: string[];
  /** Human-readable Japanese label e.g. "3/14 (日) 13:00〜16:00" */
  label: string;
  shortTimeLabel?: string;
  startMinute?: number;
  endMinute?: number;
  ok: PollResponse[];
  maybe: PollResponse[];
  okCount: number;
  maybeCount: number;
  totalAvailable: number;
  score: number;
}

export const DEFAULT_PERIODS: PeriodOption[] = [
  { id: 'morning', label: '午前', start: '09:00', end: '12:00' },
  { id: 'afternoon', label: '午後', start: '13:00', end: '17:00' },
  { id: 'evening', label: '夜', start: '18:00', end: '21:00' },
];

export const PHOTO_PERIODS: PeriodOption[] = [
  { id: 'early', label: '早朝', start: '06:00', end: '09:00' },
  { id: 'day', label: '日中', start: '10:00', end: '15:00' },
  { id: 'golden', label: '夕景〜夜', start: '16:00', end: '20:00' },
];

export const DEFAULT_TIME_CONFIG: TimeConfig = {
  startMinute: 9 * 60,
  endMinute: 21 * 60,
  stepMinutes: 60,
  periods: DEFAULT_PERIODS,
};

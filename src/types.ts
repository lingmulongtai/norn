export type ScheduleGranularity = 'date' | 'period' | 'time' | 'custom';
export type Availability = 'ok' | 'maybe';
export type ResultsVisibility = 'public' | 'anonymous' | 'organizer_only';

export interface PeriodOption {
  id: string;
  label: string;
  start?: string; // HH:MM
  end?: string;   // HH:MM
}

export interface CustomSlotOption {
  id: string;
  date: string;   // YYYY-MM-DD
  start?: string; // HH:MM
  end?: string;   // HH:MM
  label?: string; // Optional short note e.g. "1次会"
}

export interface TimeConfig {
  /** Used when granularity === 'time' */
  startMinute: number; // e.g. 540 = 09:00
  endMinute: number;   // e.g. 1260 = 21:00
  stepMinutes: 30 | 60 | 120;
  /** Used when granularity === 'period' */
  periods: PeriodOption[];
  /** Used when granularity === 'custom' */
  customSlots?: CustomSlotOption[];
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
   * - custom: "YYYY-MM-DD#<customSlotId>"
   * Empty object {} represents "none of the dates work" (unavailable all).
   */
  marks: Record<string, Availability>;
  updatedAt: string;
  /** True when the respondent set a personal passcode for cross-device editing */
  hasPasscode?: boolean;
  /** True when this response belongs to the current viewer (matched via editToken) */
  isMine?: boolean;
  /** True when name/comment were anonymized for this viewer */
  anonymized?: boolean;
}

export interface CoverCredit {
  author: string;
  authorUrl?: string;
  source: 'unsplash' | 'pexels' | 'openverse' | 'wikimedia';
  sourceLabel?: string;
  sourceUrl: string;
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
  /** IANA timezone the event times are authored in (e.g. "Asia/Tokyo") */
  timeZone: string;
  allowMaybe: boolean;
  deadline: string | null; // YYYY-MM-DD or YYYY-MM-DDTHH:MM
  closed: boolean;
  /** Decided date or slot key, or merged time range "YYYY-MM-DDTHH:MM~HH:MM" */
  decidedSlot: string | null;
  resultsVisibility: ResultsVisibility;
  allowMultipleResponses: boolean;
  /** Cover background: null | "preset:<id>" | "/api/covers/<id>" | allowlisted stock HTTPS URL */
  coverImage: string | null;
  /** Photographer attribution for external stock covers (Unsplash / Pexels / Wikimedia) */
  coverCredit?: CoverCredit | null;
  hasPasscode: boolean;
  createdAt: string;
  responses: PollResponse[];
  /** Total response count (accurate even when responses are hidden in organizer_only mode) */
  responseCount: number;
  /** True if the current request authenticated as organizer (via creatorToken or passcode) */
  isOrganizer?: boolean;
  /** True if responses were redacted from this viewer due to organizer_only visibility */
  resultsRestricted?: boolean;
}

export interface PollSummary {
  id: string;
  title: string;
  granularity: ScheduleGranularity;
  defaultMonth: string;
  timeZone: string;
  candidateCount: number;
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
  responseCount: number;
  closed: boolean;
  decidedSlot: string | null;
  deadline: string | null;
  resultsVisibility: ResultsVisibility;
  coverImage: string | null;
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
  /** Human-readable localized label e.g. "3/14 (日) 13:00〜16:00" */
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
  customSlots: [],
};

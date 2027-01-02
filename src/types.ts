export type ScheduleGranularity = 'date' | 'period' | 'time' | 'custom';
export type ScheduleKind = 'dates' | 'weekdays';
export type PollKind = 'schedule' | 'shift';
export type Availability = 'preferred' | 'ok' | 'maybe';
export type ResultsVisibility = 'public' | 'anonymous' | 'organizer_only';

export interface PeriodOption {
  id: string;
  label: string;
  start?: string; // HH:MM
  end?: string;   // HH:MM
}

export interface CustomSlotOption {
  id: string;
  date: string;   // YYYY-MM-DD (or dow:1..dow:7)
  start?: string; // HH:MM
  end?: string;   // HH:MM
  label?: string; // Optional short note e.g. "1次会"
}

export interface TimeConfig {
  /** Used when granularity === 'time' */
  startMinute: number; // e.g. 540 = 09:00
  endMinute: number;   // e.g. 1260 = 21:00
  stepMinutes: 15 | 30 | 60 | 120;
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
   * Key format depends on granularity & scheduleKind:
   * - date:   "YYYY-MM-DD" or "dow:1".."dow:7"
   * - time:   "<date>THH:MM"
   * - period: "<date>@<periodId>"
   * - custom: "<date>#<customSlotId>"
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
  /** Optional role/position tag chosen by staff in shift mode (e.g. "ホール", "キッチン") */
  roleTag?: string;
  /** Optional desired maximum number of shifts in shift mode */
  maxShifts?: number | null;
}

export interface PollComment {
  id: string;
  author: string;
  body: string;
  createdAt: string;
  isOrganizer?: boolean;
}

export interface CoverCredit {
  author: string;
  authorUrl?: string;
  source: 'unsplash' | 'pexels' | 'openverse' | 'wikimedia';
  sourceLabel?: string;
  sourceUrl: string;
}

export interface PollExtraConfig {
  pollKind?: PollKind;
  scheduleKind?: ScheduleKind;
  allowPreferred?: boolean;
  location?: string;
  expectedMembers?: string[];
  maxVotesPerSlot?: number | null;
  singleChoice?: boolean;
  requiredHeadcount?: number | null;
  shiftRoles?: string[];
  shiftAssignments?: Record<string, string[]>;
}

export interface PollEvent {
  id: string;
  title: string;
  description: string;
  granularity: ScheduleGranularity;
  /** 'schedule' (find 1 best time) or 'shift' (collect availability & assign required headcount per slot) */
  pollKind?: PollKind;
  /** 'dates' (calendar dates) or 'weekdays' (recurring Mon..Sun without specific dates) */
  scheduleKind?: ScheduleKind;
  timeConfig: TimeConfig;
  /** Explicit selectable candidate dates ("YYYY-MM-DD" or "dow:1".."dow:7"). Empty allowed only in date mode. */
  candidateDates: string[];
  /** Initial month to display (YYYY-MM) */
  defaultMonth: string;
  /** IANA timezone the event times are authored in (e.g. "Asia/Tokyo") */
  timeZone: string;
  allowMaybe: boolean;
  /** Allow ◎ preferred / top-choice availability brush */
  allowPreferred?: boolean;
  /** Optional physical location or online meeting URL (Zoom / Google Meet / Maps) */
  location?: string;
  /** Optional roster of expected participant names for 1-tap selection & non-responder tracking */
  expectedMembers?: string[];
  /** Optional per-slot capacity cap (e.g. 1 for 1-on-1 booking / shift picking) */
  maxVotesPerSlot?: number | null;
  /** Restrict each respondent to pick at most one slot */
  singleChoice?: boolean;
  /** Target staff count per slot in shift mode */
  requiredHeadcount?: number | null;
  /** Optional role/position tags selectable by respondents in shift mode */
  shiftRoles?: string[];
  /** Organizer-assigned response IDs per slot key (slotKey -> responseId[]) in shift mode */
  shiftAssignments?: Record<string, string[]>;
  /** True when a server-side Discord/Slack/Teams notification webhook is configured (URL itself is never exposed) */
  hasWebhook?: boolean;
  deadline: string | null; // YYYY-MM-DD or YYYY-MM-DDTHH:MM
  closed: boolean;
  /** Decided date or slot key, or merged time range "<date>THH:MM~HH:MM" */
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
  /** Event-level discussion comments */
  comments?: PollComment[];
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
  pollKind?: PollKind;
  scheduleKind?: ScheduleKind;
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
  preferred: PollResponse[];
  ok: PollResponse[];
  maybe: PollResponse[];
  unavailable: PollResponse[];
  preferredCount: number;
  okCount: number;
  maybeCount: number;
  totalAvailable: number;
  score: number;
  ratio: number;
}

export interface CandidateBlock {
  /** Key used for deciding & inspecting (single slot key or merged "<date>THH:MM~HH:MM") */
  id: string;
  date: string;
  /** All underlying slot keys covered by this block */
  slotKeys: string[];
  /** Human-readable localized label e.g. "3/14 (日) 13:00〜16:00" */
  label: string;
  shortTimeLabel?: string;
  startMinute?: number;
  endMinute?: number;
  preferred?: PollResponse[];
  ok: PollResponse[];
  maybe: PollResponse[];
  preferredCount?: number;
  okCount: number;
  maybeCount: number;
  totalAvailable: number;
  score: number;
}

export const WEEKDAY_KEYS = [
  'dow:1',
  'dow:2',
  'dow:3',
  'dow:4',
  'dow:5',
  'dow:6',
  'dow:7',
] as const;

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

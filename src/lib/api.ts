import type {
  Availability,
  CoverCredit,
  PollComment,
  PollEvent,
  PollKind,
  PollResponse,
  PollSummary,
  ResultsVisibility,
  ScheduleGranularity,
  ScheduleKind,
  TimeConfig,
} from '../types';
import type { StockPhotoResult } from './covers';

export class ApiError extends Error {
  status: number;
  code?: string;
  existingResponseId?: string;

  constructor(
    message: string,
    status: number,
    code?: string,
    existingResponseId?: string,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.existingResponseId = existingResponseId;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
    existingResponseId?: string;
  };
  if (!res.ok) {
    throw new ApiError(
      data.error ?? `Request failed (${res.status})`,
      res.status,
      data.code,
      data.existingResponseId,
    );
  }
  return data;
}

export async function fetchEventsByIds(ids: string[]): Promise<PollSummary[]> {
  if (ids.length === 0) return [];
  const qs = new URLSearchParams({ ids: ids.join(',') });
  const data = await requestJson<{ events: PollSummary[] }>(`/api/events?${qs.toString()}`);
  return data.events;
}

export async function fetchEvent(
  id: string,
  auth?: {
    creatorToken?: string;
    organizerPasscode?: string;
    editToken?: string;
    responseId?: string;
  },
): Promise<PollEvent> {
  const headers: Record<string, string> = {};
  if (auth?.creatorToken) headers['X-Creator-Token'] = auth.creatorToken;
  if (auth?.organizerPasscode) headers['X-Organizer-Passcode'] = auth.organizerPasscode;
  if (auth?.editToken) headers['X-Edit-Token'] = auth.editToken;
  if (auth?.responseId) headers['X-Response-Id'] = auth.responseId;

  const data = await requestJson<{ event: PollEvent }>(
    `/api/events/${encodeURIComponent(id)}`,
    { headers },
  );
  return data.event;
}

export async function createEventApi(payload: {
  title: string;
  description: string;
  granularity: ScheduleGranularity;
  pollKind?: PollKind;
  scheduleKind?: ScheduleKind;
  timeConfig: TimeConfig;
  candidateDates: string[];
  defaultMonth: string;
  timeZone: string;
  allowMaybe: boolean;
  allowPreferred?: boolean;
  location?: string;
  expectedMembers?: string[];
  maxVotesPerSlot?: number | null;
  singleChoice?: boolean;
  requiredHeadcount?: number | null;
  shiftRoles?: string[];
  webhookUrl?: string | null;
  deadline: string | null;
  resultsVisibility: ResultsVisibility;
  allowMultipleResponses: boolean;
  coverImage: string | null;
  coverCredit?: CoverCredit | null;
  passcode?: string;
}): Promise<{ event: PollEvent; creatorToken: string }> {
  return requestJson<{ event: PollEvent; creatorToken: string }>('/api/events', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteEventApi(
  eventId: string,
  auth?: { creatorToken?: string; passcode?: string },
): Promise<{ ok: true }> {
  return requestJson<{ ok: true }>(`/api/events/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
    headers: auth?.creatorToken ? { 'X-Creator-Token': auth.creatorToken } : undefined,
    body: JSON.stringify({
      creatorToken: auth?.creatorToken,
      passcode: auth?.passcode,
    }),
  });
}

export async function submitResponseApi(
  eventId: string,
  payload: {
    responseId?: string;
    name: string;
    comment: string;
    marks: Record<string, Availability>;
    roleTag?: string;
    maxShifts?: number | null;
    editToken?: string;
    responsePasscode?: string;
    newResponsePasscode?: string;
    allowDuplicateName?: boolean;
    creatorToken?: string;
    organizerPasscode?: string;
  },
): Promise<{ event: PollEvent; response: PollResponse; editToken?: string }> {
  const headers: Record<string, string> = {};
  if (payload.creatorToken) headers['X-Creator-Token'] = payload.creatorToken;
  if (payload.editToken) headers['X-Edit-Token'] = payload.editToken;
  return requestJson<{ event: PollEvent; response: PollResponse; editToken?: string }>(
    `/api/events/${encodeURIComponent(eventId)}/responses`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    },
  );
}

export async function deleteResponseApi(
  eventId: string,
  responseId: string,
  auth?: {
    editToken?: string;
    responsePasscode?: string;
    creatorToken?: string;
    organizerPasscode?: string;
  },
): Promise<{ event: PollEvent }> {
  const headers: Record<string, string> = {};
  if (auth?.creatorToken) headers['X-Creator-Token'] = auth.creatorToken;
  if (auth?.editToken) headers['X-Edit-Token'] = auth.editToken;
  return requestJson<{ event: PollEvent }>(
    `/api/events/${encodeURIComponent(eventId)}/responses/${encodeURIComponent(responseId)}`,
    {
      method: 'DELETE',
      headers,
      body: JSON.stringify(auth ?? {}),
    },
  );
}

export async function updateEventApi(
  eventId: string,
  payload: {
    title?: string;
    description?: string;
    granularity?: ScheduleGranularity;
    pollKind?: PollKind;
    scheduleKind?: ScheduleKind;
    timeConfig?: TimeConfig;
    candidateDates?: string[];
    defaultMonth?: string;
    timeZone?: string;
    allowMaybe?: boolean;
    allowPreferred?: boolean;
    location?: string;
    expectedMembers?: string[];
    maxVotesPerSlot?: number | null;
    singleChoice?: boolean;
    requiredHeadcount?: number | null;
    shiftRoles?: string[];
    shiftAssignments?: Record<string, string[]>;
    notifyShiftsPublished?: boolean;
    webhookUrl?: string | null;
    deadline?: string | null;
    closed?: boolean;
    decidedSlot?: string | null;
    resultsVisibility?: ResultsVisibility;
    allowMultipleResponses?: boolean;
    coverImage?: string | null;
    coverCredit?: CoverCredit | null;
    passcode?: string;
    creatorToken?: string;
  },
): Promise<{ event: PollEvent }> {
  return requestJson<{ event: PollEvent }>(`/api/events/${encodeURIComponent(eventId)}`, {
    method: 'PATCH',
    headers: payload.creatorToken ? { 'X-Creator-Token': payload.creatorToken } : undefined,
    body: JSON.stringify(payload),
  });
}

export async function postCommentApi(
  eventId: string,
  payload: {
    author: string;
    body: string;
    creatorToken?: string;
    organizerPasscode?: string;
  },
): Promise<{ event: PollEvent; comment: PollComment }> {
  const headers: Record<string, string> = {};
  if (payload.creatorToken) headers['X-Creator-Token'] = payload.creatorToken;
  if (payload.organizerPasscode) headers['X-Organizer-Passcode'] = payload.organizerPasscode;
  return requestJson<{ event: PollEvent; comment: PollComment }>(
    `/api/events/${encodeURIComponent(eventId)}/comments`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    },
  );
}

export async function deleteCommentApi(
  eventId: string,
  commentId: string,
  auth?: { creatorToken?: string; organizerPasscode?: string },
): Promise<{ event: PollEvent }> {
  const headers: Record<string, string> = {};
  if (auth?.creatorToken) headers['X-Creator-Token'] = auth.creatorToken;
  if (auth?.organizerPasscode) headers['X-Organizer-Passcode'] = auth.organizerPasscode;
  return requestJson<{ event: PollEvent }>(
    `/api/events/${encodeURIComponent(eventId)}/comments/${encodeURIComponent(commentId)}`,
    {
      method: 'DELETE',
      headers,
      body: JSON.stringify(auth ?? {}),
    },
  );
}

export async function uploadCoverImageApi(
  dataUrl: string,
): Promise<{ url: string; id: string }> {
  return requestJson<{ url: string; id: string }>('/api/covers', {
    method: 'POST',
    body: JSON.stringify({ dataUrl }),
  });
}

export async function searchCoverPhotosApi(query: string): Promise<{
  provider: 'unsplash' | 'pexels' | 'openverse' | 'wikimedia';
  results: StockPhotoResult[];
}> {
  const qs = new URLSearchParams({ q: query });
  return requestJson(`/api/covers/search?${qs.toString()}`);
}

export async function trackCoverSelectionApi(downloadLocation: string): Promise<void> {
  try {
    await fetch('/api/covers/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ downloadLocation }),
    });
  } catch {
    // non-blocking analytics ping
  }
}

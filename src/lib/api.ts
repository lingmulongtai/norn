import type {
  Availability,
  PollEvent,
  PollResponse,
  PollSummary,
  ScheduleGranularity,
  TimeConfig,
} from '../types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchEvents(): Promise<PollSummary[]> {
  const data = await requestJson<{ events: PollSummary[] }>('/api/events');
  return data.events;
}

export async function fetchEvent(id: string): Promise<PollEvent> {
  const data = await requestJson<{ event: PollEvent }>(`/api/events/${encodeURIComponent(id)}`);
  return data.event;
}

export async function createEventApi(payload: {
  title: string;
  description: string;
  granularity: ScheduleGranularity;
  timeConfig: TimeConfig;
  candidateDates: string[];
  defaultMonth: string;
  allowMaybe: boolean;
  deadline: string | null;
  passcode?: string;
}): Promise<PollEvent> {
  const data = await requestJson<{ event: PollEvent }>('/api/events', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.event;
}

export async function submitResponseApi(
  eventId: string,
  payload: {
    responseId?: string;
    name: string;
    comment: string;
    marks: Record<string, Availability>;
  },
): Promise<{ event: PollEvent; response: PollResponse }> {
  return requestJson<{ event: PollEvent; response: PollResponse }>(
    `/api/events/${encodeURIComponent(eventId)}/responses`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export async function deleteResponseApi(
  eventId: string,
  responseId: string,
): Promise<{ event: PollEvent }> {
  return requestJson<{ event: PollEvent }>(
    `/api/events/${encodeURIComponent(eventId)}/responses/${encodeURIComponent(responseId)}`,
    {
      method: 'DELETE',
    },
  );
}

export async function updateEventApi(
  eventId: string,
  payload: {
    title?: string;
    description?: string;
    deadline?: string | null;
    closed?: boolean;
    decidedSlot?: string | null;
    passcode?: string;
  },
): Promise<{ event: PollEvent }> {
  return requestJson<{ event: PollEvent }>(`/api/events/${encodeURIComponent(eventId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

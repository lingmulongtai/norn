import { deleteEvent, getEvent, updateEvent } from '../../../server/store.js';
import type {
  CoverCredit,
  PollKind,
  ResultsVisibility,
  ScheduleGranularity,
  ScheduleKind,
  TimeConfig,
} from '../../../src/types.js';

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function getId(request: Request): string {
  const pathname = new URL(request.url).pathname;
  const match = pathname.match(/^\/api\/events\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : '';
}

export async function GET(request: Request): Promise<Response> {
  try {
    const id = getId(request);
    if (!id) return json({ error: 'Invalid event id' }, 400);
    const ev = await getEvent(id, {
      creatorToken: request.headers.get('x-creator-token') ?? undefined,
      passcode: request.headers.get('x-organizer-passcode') ?? undefined,
      editToken: request.headers.get('x-edit-token') ?? undefined,
      responseId: request.headers.get('x-response-id') ?? undefined,
    });
    if (!ev) return json({ error: 'イベントが見つかりません' }, 404);
    return json({ event: ev }, 200);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Failed to fetch event' }, 500);
  }
}

export async function PATCH(request: Request): Promise<Response> {
  try {
    const id = getId(request);
    if (!id) return json({ error: 'Invalid event id' }, 400);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const creatorTokenHeader = request.headers.get('x-creator-token') ?? undefined;
    const result = await updateEvent(id, {
      title: typeof body.title === 'string' ? body.title : undefined,
      description: typeof body.description === 'string' ? body.description : undefined,
      granularity: body.granularity as ScheduleGranularity | undefined,
      pollKind: body.pollKind as PollKind | undefined,
      scheduleKind: body.scheduleKind as ScheduleKind | undefined,
      timeConfig:
        body.timeConfig && typeof body.timeConfig === 'object'
          ? (body.timeConfig as Partial<TimeConfig>)
          : undefined,
      candidateDates: Array.isArray(body.candidateDates)
        ? body.candidateDates.map(String)
        : undefined,
      defaultMonth: typeof body.defaultMonth === 'string' ? body.defaultMonth : undefined,
      timeZone: typeof body.timeZone === 'string' ? body.timeZone : undefined,
      allowMaybe: typeof body.allowMaybe === 'boolean' ? body.allowMaybe : undefined,
      allowPreferred:
        typeof body.allowPreferred === 'boolean' ? body.allowPreferred : undefined,
      location: typeof body.location === 'string' ? body.location : undefined,
      expectedMembers: Array.isArray(body.expectedMembers)
        ? body.expectedMembers.map(String)
        : undefined,
      maxVotesPerSlot:
        body.maxVotesPerSlot === null || typeof body.maxVotesPerSlot === 'number'
          ? body.maxVotesPerSlot
          : undefined,
      singleChoice: typeof body.singleChoice === 'boolean' ? body.singleChoice : undefined,
      requiredHeadcount:
        body.requiredHeadcount === null || typeof body.requiredHeadcount === 'number'
          ? body.requiredHeadcount
          : undefined,
      shiftRoles: Array.isArray(body.shiftRoles) ? body.shiftRoles.map(String) : undefined,
      shiftAssignments:
        body.shiftAssignments && typeof body.shiftAssignments === 'object'
          ? (body.shiftAssignments as Record<string, string[]>)
          : undefined,
      notifyShiftsPublished: Boolean(body.notifyShiftsPublished),
      webhookUrl:
        body.webhookUrl === null || typeof body.webhookUrl === 'string'
          ? body.webhookUrl
          : undefined,
      deadline:
        body.deadline === null || typeof body.deadline === 'string' ? body.deadline : undefined,
      closed: typeof body.closed === 'boolean' ? body.closed : undefined,
      decidedSlot:
        body.decidedSlot === null || typeof body.decidedSlot === 'string'
          ? body.decidedSlot
          : undefined,
      resultsVisibility: body.resultsVisibility as ResultsVisibility | undefined,
      allowMultipleResponses:
        typeof body.allowMultipleResponses === 'boolean'
          ? body.allowMultipleResponses
          : undefined,
      coverImage:
        body.coverImage === null || typeof body.coverImage === 'string'
          ? body.coverImage
          : undefined,
      coverCredit:
        body.coverCredit === null || (body.coverCredit && typeof body.coverCredit === 'object')
          ? (body.coverCredit as CoverCredit | null)
          : undefined,
      passcode: typeof body.passcode === 'string' ? body.passcode : undefined,
      creatorToken:
        typeof body.creatorToken === 'string' ? body.creatorToken : creatorTokenHeader,
    });
    if ('error' in result) {
      return json({ error: result.error, code: result.code }, result.status);
    }
    return json(result, 200);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Failed to update event' }, 500);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  try {
    const id = getId(request);
    if (!id) return json({ error: 'Invalid event id' }, 400);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const creatorTokenHeader = request.headers.get('x-creator-token') ?? undefined;
    const result = await deleteEvent(id, {
      passcode: typeof body.passcode === 'string' ? body.passcode : undefined,
      creatorToken:
        typeof body.creatorToken === 'string' ? body.creatorToken : creatorTokenHeader,
    });
    if ('error' in result) return json({ error: result.error }, result.status);
    return json(result, 200);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Failed to delete event' }, 500);
  }
}

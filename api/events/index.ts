import { checkRateLimit, getClientIp } from '../../server/rateLimit.js';
import { createEvent, listEventsByIds } from '../../server/store.js';
import type {
  CoverCredit,
  PollKind,
  ResultsVisibility,
  ScheduleGranularity,
  ScheduleKind,
  TimeConfig,
} from '../../src/types.js';

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export async function GET(request: Request): Promise<Response> {
  try {
    const idsParam = new URL(request.url).searchParams.get('ids') ?? '';
    const ids = idsParam ? idsParam.split(',').filter(Boolean) : [];
    return json({ events: await listEventsByIds(ids) }, 200);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Failed to list events' }, 500);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const ip = getClientIp(request.headers);
    const rl = checkRateLimit(`create:${ip}`, 25, 10 * 60 * 1000);
    if (!rl.ok) {
      return json({ error: '作成回数の上限に達しました。少し時間をおいてお試しください。' }, 429);
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const created = await createEvent({
      title: String(body.title ?? ''),
      description: typeof body.description === 'string' ? body.description : '',
      granularity: body.granularity as ScheduleGranularity | undefined,
      pollKind: body.pollKind as PollKind | undefined,
      scheduleKind: body.scheduleKind as ScheduleKind | undefined,
      timeConfig:
        body.timeConfig && typeof body.timeConfig === 'object'
          ? (body.timeConfig as Partial<TimeConfig>)
          : undefined,
      candidateDates: Array.isArray(body.candidateDates) ? body.candidateDates.map(String) : [],
      defaultMonth: String(body.defaultMonth ?? new Date().toISOString().slice(0, 7)),
      timeZone: typeof body.timeZone === 'string' ? body.timeZone : undefined,
      allowMaybe: typeof body.allowMaybe === 'boolean' ? body.allowMaybe : true,
      allowPreferred: typeof body.allowPreferred === 'boolean' ? body.allowPreferred : false,
      location: typeof body.location === 'string' ? body.location : undefined,
      expectedMembers: Array.isArray(body.expectedMembers)
        ? body.expectedMembers.map(String)
        : undefined,
      maxVotesPerSlot:
        body.maxVotesPerSlot === null || typeof body.maxVotesPerSlot === 'number'
          ? body.maxVotesPerSlot
          : undefined,
      singleChoice: typeof body.singleChoice === 'boolean' ? body.singleChoice : false,
      requiredHeadcount:
        body.requiredHeadcount === null || typeof body.requiredHeadcount === 'number'
          ? body.requiredHeadcount
          : undefined,
      shiftRoles: Array.isArray(body.shiftRoles) ? body.shiftRoles.map(String) : undefined,
      webhookUrl:
        body.webhookUrl === null || typeof body.webhookUrl === 'string'
          ? body.webhookUrl
          : undefined,
      deadline:
        body.deadline === null || typeof body.deadline === 'string' ? body.deadline : null,
      resultsVisibility: body.resultsVisibility as ResultsVisibility | undefined,
      allowMultipleResponses:
        typeof body.allowMultipleResponses === 'boolean' ? body.allowMultipleResponses : true,
      coverImage:
        body.coverImage === null || typeof body.coverImage === 'string'
          ? body.coverImage
          : null,
      coverCredit:
        body.coverCredit === null || (body.coverCredit && typeof body.coverCredit === 'object')
          ? (body.coverCredit as CoverCredit | null)
          : null,
      passcode: typeof body.passcode === 'string' ? body.passcode : undefined,
    });
    if ('error' in created) {
      return json({ error: created.error }, created.status);
    }
    return json(created, 201);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Failed to create event' }, 500);
  }
}

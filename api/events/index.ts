import { createEvent, listEventsByIds } from '../../server/store.js';
import type { ScheduleGranularity, TimeConfig } from '../../src/types.js';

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
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const created = await createEvent({
      title: String(body.title ?? ''),
      description: typeof body.description === 'string' ? body.description : '',
      granularity: body.granularity as ScheduleGranularity | undefined,
      timeConfig:
        body.timeConfig && typeof body.timeConfig === 'object'
          ? (body.timeConfig as Partial<TimeConfig>)
          : undefined,
      candidateDates: Array.isArray(body.candidateDates) ? body.candidateDates.map(String) : [],
      defaultMonth: String(body.defaultMonth ?? new Date().toISOString().slice(0, 7)),
      allowMaybe: typeof body.allowMaybe === 'boolean' ? body.allowMaybe : true,
      deadline:
        body.deadline === null || typeof body.deadline === 'string' ? body.deadline : null,
      passcode: typeof body.passcode === 'string' ? body.passcode : undefined,
    });
    return json(created, 201);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Failed to create event' }, 500);
  }
}

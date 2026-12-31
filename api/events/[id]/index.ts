import { deleteEvent, getEvent, updateEvent } from '../../../server/store.js';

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
    const ev = await getEvent(id);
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
    const result = await updateEvent(id, {
      title: typeof body.title === 'string' ? body.title : undefined,
      description: typeof body.description === 'string' ? body.description : undefined,
      deadline:
        body.deadline === null || typeof body.deadline === 'string' ? body.deadline : undefined,
      closed: typeof body.closed === 'boolean' ? body.closed : undefined,
      decidedSlot:
        body.decidedSlot === null || typeof body.decidedSlot === 'string'
          ? body.decidedSlot
          : undefined,
      passcode: typeof body.passcode === 'string' ? body.passcode : undefined,
    });
    if ('error' in result) return json({ error: result.error }, result.status);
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

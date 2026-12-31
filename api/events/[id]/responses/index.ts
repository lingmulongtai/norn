import { upsertResponse } from '../../../../server/store.js';
import type { Availability } from '../../../../src/types.js';

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export async function POST(request: Request): Promise<Response> {
  try {
    const pathname = new URL(request.url).pathname;
    const match = pathname.match(/^\/api\/events\/([a-zA-Z0-9_-]+)\/responses/);
    const eventId = match ? match[1] : '';
    if (!eventId) return json({ error: 'Invalid event id' }, 400);

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const result = await upsertResponse(eventId, {
      responseId: typeof body.responseId === 'string' ? body.responseId : undefined,
      name: String(body.name ?? ''),
      comment: typeof body.comment === 'string' ? body.comment : '',
      marks:
        body.marks && typeof body.marks === 'object'
          ? (body.marks as Record<string, Availability>)
          : {},
    });
    if ('error' in result) return json({ error: result.error }, result.status);
    return json(result, 200);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Failed to save response' }, 500);
  }
}

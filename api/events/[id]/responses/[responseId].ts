import { deleteResponse } from '../../../../server/store.js';

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export async function DELETE(request: Request): Promise<Response> {
  try {
    const pathname = new URL(request.url).pathname;
    const match = pathname.match(/^\/api\/events\/([a-zA-Z0-9_-]+)\/responses\/([a-zA-Z0-9_-]+)/);
    if (!match) return json({ error: 'Invalid response path' }, 400);

    const result = await deleteResponse(match[1], match[2]);
    if ('error' in result) return json({ error: result.error }, result.status);
    return json(result, 200);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Failed to delete response' }, 500);
  }
}

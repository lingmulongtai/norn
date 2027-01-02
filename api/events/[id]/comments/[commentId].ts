import { deleteComment } from '../../../../server/store.js';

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
    const match = pathname.match(
      /^\/api\/events\/([a-zA-Z0-9_-]+)\/comments\/([a-zA-Z0-9_-]+)$/,
    );
    const eventId = match ? match[1] : '';
    const commentId = match ? match[2] : '';
    if (!eventId || !commentId) return json({ error: 'Invalid comment id' }, 400);

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const result = await deleteComment(eventId, commentId, {
      creatorToken:
        typeof body.creatorToken === 'string'
          ? body.creatorToken
          : (request.headers.get('x-creator-token') ?? undefined),
      organizerPasscode:
        typeof body.organizerPasscode === 'string'
          ? body.organizerPasscode
          : (request.headers.get('x-organizer-passcode') ?? undefined),
    });
    if ('error' in result) {
      return json({ error: result.error, code: result.code }, result.status);
    }
    return json(result, 200);
  } catch (err) {
    return json(
      { error: err instanceof Error ? err.message : 'Failed to delete comment' },
      500,
    );
  }
}

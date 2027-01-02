import { checkRateLimit, getClientIp } from '../../../../server/rateLimit.js';
import { addComment } from '../../../../server/store.js';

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
    const ip = getClientIp(request.headers);
    const rl = checkRateLimit(`comment:${ip}`, 40, 5 * 60 * 1000);
    if (!rl.ok) {
      return json({ error: '投稿が多すぎます。少し時間をおいてお試しください。' }, 429);
    }

    const pathname = new URL(request.url).pathname;
    const match = pathname.match(/^\/api\/events\/([a-zA-Z0-9_-]+)\/comments/);
    const eventId = match ? match[1] : '';
    if (!eventId) return json({ error: 'Invalid event id' }, 400);

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const result = await addComment(eventId, {
      author: String(body.author ?? ''),
      body: String(body.body ?? ''),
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
    return json(result, 201);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Failed to post comment' }, 500);
  }
}

import { checkRateLimit, getClientIp } from '../../../../server/rateLimit.js';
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
    const ip = getClientIp(request.headers);
    const rl = checkRateLimit(`resp:${ip}`, 60, 5 * 60 * 1000);
    if (!rl.ok) {
      return json({ error: '送信が多すぎます。少し時間をおいてお試しください。' }, 429);
    }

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
      roleTag: typeof body.roleTag === 'string' ? body.roleTag : undefined,
      maxShifts:
        body.maxShifts === null || typeof body.maxShifts === 'number'
          ? body.maxShifts
          : undefined,
      editToken:
        typeof body.editToken === 'string'
          ? body.editToken
          : (request.headers.get('x-edit-token') ?? undefined),
      responsePasscode:
        typeof body.responsePasscode === 'string' ? body.responsePasscode : undefined,
      newResponsePasscode:
        typeof body.newResponsePasscode === 'string'
          ? body.newResponsePasscode
          : undefined,
      allowDuplicateName: Boolean(body.allowDuplicateName),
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
      return json(
        {
          error: result.error,
          code: result.code,
          existingResponseId: result.existingResponseId,
        },
        result.status,
      );
    }
    return json(result, 200);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Failed to save response' }, 500);
  }
}

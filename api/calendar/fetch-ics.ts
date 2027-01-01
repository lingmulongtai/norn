import { checkRateLimit, getClientIp } from '../../server/rateLimit.js';
import { fetchIcsUrlSafe } from '../../server/store.js';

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
    const rl = checkRateLimit(`ics:${ip}`, 30, 5 * 60 * 1000);
    if (!rl.ok) {
      return json({ error: 'カレンダー取得回数の上限に達しました。少し時間をおいてお試しください。' }, 429);
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const result = await fetchIcsUrlSafe(typeof body.url === 'string' ? body.url : '');
    if ('error' in result) return json({ error: result.error }, result.status);
    return json(result, 200);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Failed to fetch iCal' }, 500);
  }
}

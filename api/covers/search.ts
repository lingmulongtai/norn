import { searchStockCoverPhotos } from '../../server/coverSearch.js';
import { checkRateLimit, getClientIp } from '../../server/rateLimit.js';

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
    },
  });
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ip = getClientIp(request.headers);
    const rl = checkRateLimit(`cover-search:${ip}`, 40, 5 * 60 * 1000);
    if (!rl.ok) {
      return json({ error: '検索回数の上限に達しました。少し時間をおいてお試しください。' }, 429);
    }
    const q = new URL(request.url).searchParams.get('q') ?? '';
    const result = await searchStockCoverPhotos(q);
    return json(result, 200);
  } catch (err) {
    return json(
      { error: err instanceof Error ? err.message : '画像の検索に失敗しました' },
      502,
    );
  }
}

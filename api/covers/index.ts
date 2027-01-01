import { saveCoverImage } from '../../server/coverStore.js';
import { checkRateLimit, getClientIp } from '../../server/rateLimit.js';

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
    const rl = checkRateLimit(`cover:${ip}`, 20, 10 * 60 * 1000);
    if (!rl.ok) {
      return json({ error: '画像アップロード回数の上限に達しました。少しお待ちください。' }, 429);
    }

    const contentType = request.headers.get('content-type') ?? '';
    let buffer: Buffer;
    let mime = contentType;

    if (contentType.includes('application/json')) {
      const body = (await request.json().catch(() => ({}))) as {
        dataUrl?: string;
      };
      const match =
        typeof body.dataUrl === 'string'
          ? body.dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/)
          : null;
      if (!match) {
        return json({ error: 'JPEG / PNG / WebP の画像データを選択してください' }, 400);
      }
      mime = match[1];
      buffer = Buffer.from(match[2], 'base64');
    } else {
      const ab = await request.arrayBuffer();
      buffer = Buffer.from(ab);
    }

    const result = await saveCoverImage(buffer, mime);
    if ('error' in result) return json({ error: result.error }, result.status);
    return json(result, 201);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Failed to upload cover' }, 500);
  }
}

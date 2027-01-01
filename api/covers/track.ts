import { trackUnsplashDownload } from '../../server/coverSearch.js';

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
    const body = (await request.json().catch(() => ({}))) as {
      downloadLocation?: string;
    };
    const tracked =
      typeof body.downloadLocation === 'string'
        ? await trackUnsplashDownload(body.downloadLocation)
        : false;
    return json({ ok: tracked }, 200);
  } catch {
    return json({ ok: false }, 200);
  }
}

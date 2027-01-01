import { NON_CORS_STOCK_HOSTS } from '../../src/lib/covers.js';

function isAllowedProxyUrl(raw: string): boolean {
  if (!raw || raw.length > 1024 || !raw.startsWith('https://')) return false;
  try {
    const u = new URL(raw);
    return (NON_CORS_STOCK_HOSTS as readonly string[]).includes(u.hostname);
  } catch {
    return false;
  }
}

export async function GET(request: Request): Promise<Response> {
  const target = new URL(request.url).searchParams.get('url') ?? '';
  if (!isAllowedProxyUrl(target)) {
    return new Response('Invalid or disallowed image host', { status: 400 });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const upstream = await fetch(target, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'norn-schedule-app/1.0 (https://norn.lingmulongtai.dev)',
        Accept: 'image/jpeg, image/png, image/webp, image/*',
      },
    });
    if (!upstream.ok) {
      return new Response('Upstream error', { status: 502 });
    }
    if (upstream.url && !isAllowedProxyUrl(upstream.url)) {
      return new Response('Disallowed redirect host', { status: 400 });
    }
    const ct = (upstream.headers.get('content-type') ?? 'image/jpeg')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (!ct.startsWith('image/')) {
      return new Response('Unsupported media type', { status: 415 });
    }
    const ab = await upstream.arrayBuffer();
    if (ab.byteLength === 0 || ab.byteLength > 6 * 1024 * 1024) {
      return new Response('Image too large', { status: 413 });
    }

    return new Response(ab, {
      status: 200,
      headers: {
        'Content-Type': ct,
        'Access-Control-Allow-Origin': '*',
        'Cache-Control':
          'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new Response('Upstream timeout', { status: 504 });
  } finally {
    clearTimeout(timer);
  }
}

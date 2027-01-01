import { readCoverImage } from '../../server/coverStore.js';

export async function GET(request: Request): Promise<Response> {
  try {
    const pathname = new URL(request.url).pathname;
    const match = pathname.match(/^\/api\/covers\/([a-zA-Z0-9_.-]+)$/);
    const id = match ? match[1] : '';
    if (!id) return new Response('Not found', { status: 404 });

    const asset = await readCoverImage(id);
    if (!asset) return new Response('Not found', { status: 404 });

    return new Response(new Uint8Array(asset.buffer), {
      status: 200,
      headers: {
        'Content-Type': asset.contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new Response('Internal error', { status: 500 });
  }
}

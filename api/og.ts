import { renderOgImageResponse } from '../server/ogImage.js';

export async function GET(request: Request): Promise<Response> {
  try {
    const id = new URL(request.url).searchParams.get('id');
    return await renderOgImageResponse(id);
  } catch (err) {
    console.error('OG render error:', err);
    return new Response('Failed to generate OG image', { status: 500 });
  }
}

import { isExternalStockCover, type StockPhotoResult } from '../src/lib/covers.js';

export interface StockSearchResponse {
  provider: 'unsplash' | 'pexels' | 'openverse' | 'wikimedia';
  results: StockPhotoResult[];
}

const JA_QUERY_MAP: Record<string, string> = {
  桜: 'cherry blossom',
  さくら: 'cherry blossom',
  花見: 'cherry blossom park',
  カフェ: 'coffee cafe',
  コーヒー: 'coffee cafe',
  海: 'ocean beach',
  夏: 'summer ocean',
  キャンプ: 'camping forest',
  山: 'mountain landscape',
  紅葉: 'autumn leaves',
  秋: 'autumn foliage',
  雪: 'winter snow',
  冬: 'winter snow',
  夜景: 'city night',
  星空: 'starry sky',
  京都: 'kyoto japan',
  東京: 'tokyo skyline',
  旅行: 'travel landscape',
  合宿: 'mountain cabin',
  飲み会: 'restaurant dinner',
  食事: 'dining table food',
  ディナー: 'dinner restaurant',
  ランチ: 'cafe brunch',
  会議: 'modern office',
  ゼミ: 'library study',
  勉強: 'desk notebook',
  撮影: 'camera photography',
  写真: 'golden hour landscape',
  音楽: 'acoustic music',
  花火: 'fireworks night',
  花: 'spring flowers',
  空: 'pastel sky',
  夕焼け: 'sunset sky',
  料理: 'food table',
};

function expandSearchQuery(raw: string): string {
  const trimmed = raw.trim().slice(0, 80);
  if (!trimmed) return 'nature landscape';
  if (JA_QUERY_MAP[trimmed]) return JA_QUERY_MAP[trimmed];
  for (const [jp, en] of Object.entries(JA_QUERY_MAP)) {
    if (trimmed.includes(jp)) return en;
  }
  return trimmed;
}

function withUnsplashUtm(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    u.searchParams.set('utm_source', 'norn');
    u.searchParams.set('utm_medium', 'referral');
    return u.toString();
  } catch {
    return 'https://unsplash.com/?utm_source=norn&utm_medium=referral';
  }
}

async function searchUnsplash(query: string, accessKey: string): Promise<StockSearchResponse> {
  const url = new URL('https://api.unsplash.com/search/photos');
  url.searchParams.set('query', query);
  url.searchParams.set('per_page', '12');
  url.searchParams.set('orientation', 'landscape');
  url.searchParams.set('content_filter', 'high');

  const res = await fetch(url.toString(), {
    headers: {
      Authorization: `Client-ID ${accessKey}`,
      'Accept-Version': 'v1',
    },
  });
  if (!res.ok) {
    throw new Error(`Unsplash API error (${res.status})`);
  }
  const data = (await res.json()) as {
    results?: Array<{
      id: string;
      width: number;
      height: number;
      alt_description?: string | null;
      description?: string | null;
      urls: { small: string; regular: string };
      links?: { download_location?: string; html?: string };
      user?: { name?: string; links?: { html?: string } };
    }>;
  };

  const results: StockPhotoResult[] = (data.results ?? [])
    .filter((p) => p.urls?.regular && p.urls?.small)
    .map((p) => ({
      id: p.id,
      thumbUrl: p.urls.small,
      fullUrl: p.urls.regular,
      alt: p.alt_description || p.description || query,
      width: p.width,
      height: p.height,
      author: p.user?.name || 'Unsplash Photographer',
      authorUrl: p.user?.links?.html ? withUnsplashUtm(p.user.links.html) : undefined,
      source: 'unsplash',
      sourceLabel: 'Unsplash',
      sourceUrl: 'https://unsplash.com/?utm_source=norn&utm_medium=referral',
      downloadLocation: p.links?.download_location,
    }));

  return { provider: 'unsplash', results };
}

async function searchPexels(query: string, apiKey: string): Promise<StockSearchResponse> {
  const url = new URL('https://api.pexels.com/v1/search');
  url.searchParams.set('query', query);
  url.searchParams.set('per_page', '12');
  url.searchParams.set('orientation', 'landscape');

  const res = await fetch(url.toString(), {
    headers: { Authorization: apiKey },
  });
  if (!res.ok) {
    throw new Error(`Pexels API error (${res.status})`);
  }
  const data = (await res.json()) as {
    photos?: Array<{
      id: number;
      width: number;
      height: number;
      alt?: string;
      photographer?: string;
      photographer_url?: string;
      url?: string;
      src: { medium: string; large2x?: string; large: string };
    }>;
  };

  const results: StockPhotoResult[] = (data.photos ?? []).map((p) => ({
    id: String(p.id),
    thumbUrl: p.src.medium,
    fullUrl: p.src.large2x || p.src.large,
    alt: p.alt || query,
    width: p.width,
    height: p.height,
    author: p.photographer || 'Pexels Photographer',
    authorUrl: p.photographer_url,
    source: 'pexels',
    sourceLabel: 'Pexels',
    sourceUrl: p.url || 'https://www.pexels.com/',
  }));

  return { provider: 'pexels', results };
}

function prettifyOpenverseSource(raw?: string): string {
  if (!raw) return 'Openverse';
  const lower = raw.toLowerCase();
  if (lower === 'stocksnap') return 'StockSnap';
  if (lower === 'rawpixel') return 'Rawpixel';
  if (lower === 'flickr') return 'Flickr';
  if (lower === 'wikimedia') return 'Wikimedia';
  return raw.slice(0, 24);
}

async function searchOpenverse(query: string): Promise<StockSearchResponse> {
  const url = new URL('https://api.openverse.org/v1/images/');
  url.searchParams.set('q', query);
  url.searchParams.set('aspect_ratio', 'wide');
  url.searchParams.set('size', 'large');
  url.searchParams.set('category', 'photograph');
  url.searchParams.set('page_size', '18');

  const res = await fetch(url.toString(), {
    headers: {
      'User-Agent': 'norn-schedule-app/1.0 (https://norn.lingmulongtai.dev)',
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`Openverse API error (${res.status})`);
  }
  const data = (await res.json()) as {
    results?: Array<{
      id: string;
      title?: string | null;
      url?: string;
      thumbnail?: string;
      foreign_landing_url?: string;
      creator?: string | null;
      creator_url?: string | null;
      width?: number | null;
      height?: number | null;
      source?: string;
    }>;
  };

  const results: StockPhotoResult[] = [];
  for (const item of data.results ?? []) {
    if (!item.url || !isExternalStockCover(item.url)) continue;
    const w = item.width ?? 1200;
    const h = item.height ?? 800;
    const sourceUrl =
      item.foreign_landing_url && item.foreign_landing_url.startsWith('https://')
        ? item.foreign_landing_url
        : 'https://openverse.org/';
    const authorUrl =
      item.creator_url && item.creator_url.startsWith('https://')
        ? item.creator_url
        : sourceUrl;

    results.push({
      id: item.id,
      thumbUrl: item.url,
      fullUrl: item.url,
      alt: (item.title || query).slice(0, 80),
      width: w,
      height: h,
      author: (item.creator || 'Openverse Contributor').slice(0, 64),
      authorUrl,
      source: 'openverse',
      sourceLabel: prettifyOpenverseSource(item.source),
      sourceUrl,
    });
    if (results.length >= 12) break;
  }

  return { provider: 'openverse', results };
}

function stripHtmlTags(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64);
}

async function searchWikimedia(query: string): Promise<StockSearchResponse> {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.searchParams.set('action', 'query');
  url.searchParams.set('generator', 'search');
  url.searchParams.set('gsrnamespace', '6');
  url.searchParams.set('gsrsearch', `${query} filetype:bitmap`);
  url.searchParams.set('gsrlimit', '24');
  url.searchParams.set('prop', 'imageinfo');
  url.searchParams.set('iiprop', 'url|mime|size|extmetadata');
  url.searchParams.set('iiurlwidth', '1280');
  url.searchParams.set('format', 'json');

  const res = await fetch(url.toString(), {
    headers: {
      'User-Agent': 'norn-schedule-app/1.0 (https://norn.lingmulongtai.dev)',
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`Wikimedia API error (${res.status})`);
  }
  const data = (await res.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          pageid: number;
          index?: number;
          title: string;
          imageinfo?: Array<{
            url?: string;
            thumburl?: string;
            descriptionurl?: string;
            mime?: string;
            width?: number;
            height?: number;
            extmetadata?: {
              Artist?: { value?: string };
              ImageDescription?: { value?: string };
            };
          }>;
        }
      >;
    };
  };

  const pages = Object.values(data.query?.pages ?? {}).sort(
    (a, b) => (a.index ?? 999) - (b.index ?? 999),
  );

  const results: StockPhotoResult[] = [];
  for (const page of pages) {
    const info = page.imageinfo?.[0];
    if (!info) continue;
    if (info.mime !== 'image/jpeg' && info.mime !== 'image/png' && info.mime !== 'image/webp') {
      continue;
    }
    const w = info.width ?? 0;
    const h = info.height ?? 0;
    if (w < 800 || h < 450 || w < h * 1.05) continue;

    // Strip query params Wikimedia appends to thumburl so cached standard widths resolve cleanly
    const rawFull = (info.thumburl || info.url || '').split('?')[0];
    if (!rawFull || !isExternalStockCover(rawFull)) continue;

    const thumbUrl = rawFull.replace(/\/\d+px-([^/]+)$/, '/500px-$1');
    const artist = stripHtmlTags(info.extmetadata?.Artist?.value) || 'Wikimedia Commons';
    const cleanTitle = page.title.replace(/^File:/i, '').replace(/\.[^.]+$/, '');

    results.push({
      id: String(page.pageid),
      thumbUrl,
      fullUrl: rawFull,
      alt: stripHtmlTags(info.extmetadata?.ImageDescription?.value) || cleanTitle,
      width: w,
      height: h,
      author: artist,
      authorUrl: info.descriptionurl,
      source: 'wikimedia',
      sourceLabel: 'Wikimedia Commons',
      sourceUrl: info.descriptionurl || 'https://commons.wikimedia.org/',
    });
    if (results.length >= 12) break;
  }

  return { provider: 'wikimedia', results };
}

export async function searchStockCoverPhotos(rawQuery: string): Promise<StockSearchResponse> {
  const expanded = expandSearchQuery(rawQuery);
  const unsplashKey = process.env.UNSPLASH_ACCESS_KEY?.trim();
  const pexelsKey = process.env.PEXELS_API_KEY?.trim();

  if (unsplashKey) {
    try {
      const res = await searchUnsplash(expanded, unsplashKey);
      if (res.results.length > 0) return res;
    } catch {
      // Fall through cleanly if demo hourly quota is momentarily exhausted
    }
  }
  if (pexelsKey) {
    try {
      const res = await searchPexels(expanded, pexelsKey);
      if (res.results.length > 0) return res;
    } catch {
      // Fall through cleanly
    }
  }
  try {
    const res = await searchOpenverse(expanded);
    if (res.results.length > 0) return res;
  } catch {
    // Fall through to Wikimedia Commons if Openverse anonymous quota is momentarily reached
  }
  return searchWikimedia(expanded);
}

/**
 * Trigger Unsplash download_location endpoint on the server when a user selects an Unsplash photo
 * (required by official Unsplash API Guidelines).
 */
export async function trackUnsplashDownload(downloadLocation: string): Promise<boolean> {
  const unsplashKey = process.env.UNSPLASH_ACCESS_KEY?.trim();
  if (!unsplashKey) return false;
  let parsed: URL;
  try {
    parsed = new URL(downloadLocation);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'api.unsplash.com') {
    return false;
  }
  try {
    const res = await fetch(parsed.toString(), {
      headers: {
        Authorization: `Client-ID ${unsplashKey}`,
        'Accept-Version': 'v1',
      },
    });
    return res.ok;
  } catch {
    return false;
  }
}

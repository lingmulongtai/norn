export interface CoverPreset {
  id: string;
  value: string; // "preset:<id>"
  labelKey: string;
  fallbackLabel: string;
  /** CSS background used on the page, cards, and picker thumbnail */
  cssBackground: string;
  /** Simple gradient string compatible with Satori / @vercel/og */
  ogBackground: string;
  /** Dominant tone so overlays & cards tune subtle contrast */
  tone: 'light' | 'dark';
}

export const COVER_PRESETS: readonly CoverPreset[] = [
  {
    id: 'sakura-mist',
    value: 'preset:sakura-mist',
    labelKey: 'cover.preset.sakura',
    fallbackLabel: '桜かすみ',
    cssBackground:
      'radial-gradient(65% 80% at 18% 20%, rgba(255, 206, 217, 0.85) 0%, transparent 64%), radial-gradient(68% 85% at 86% 24%, rgba(188, 228, 248, 0.88) 0%, transparent 62%), radial-gradient(75% 75% at 52% 92%, rgba(246, 221, 229, 0.9) 0%, #f9f3f5 100%)',
    ogBackground:
      'linear-gradient(135deg, #ffd6e0 0%, #fbe4ec 45%, #c7e7fa 100%)',
    tone: 'light',
  },
  {
    id: 'kyoto-twilight',
    value: 'preset:kyoto-twilight',
    labelKey: 'cover.preset.twilight',
    fallbackLabel: '夕暮れ',
    cssBackground:
      'radial-gradient(60% 78% at 20% 22%, rgba(245, 165, 122, 0.72) 0%, transparent 60%), radial-gradient(70% 85% at 82% 28%, rgba(107, 134, 198, 0.72) 0%, transparent 62%), linear-gradient(155deg, #273248 0%, #3d314a 52%, #1d2230 100%)',
    ogBackground:
      'linear-gradient(135deg, #f3a67c 0%, #6d6a9c 52%, #232b40 100%)',
    tone: 'dark',
  },
  {
    id: 'matcha-paper',
    value: 'preset:matcha-paper',
    labelKey: 'cover.preset.matcha',
    fallbackLabel: '若葉の紙',
    cssBackground:
      'radial-gradient(64% 80% at 15% 18%, rgba(198, 225, 202, 0.88) 0%, transparent 62%), radial-gradient(66% 80% at 88% 82%, rgba(226, 232, 205, 0.85) 0%, transparent 62%), linear-gradient(140deg, #eef4ee 0%, #e4ece4 100%)',
    ogBackground:
      'linear-gradient(135deg, #cde3cf 0%, #e6efe3 52%, #dce5c9 100%)',
    tone: 'light',
  },
  {
    id: 'ocean-glass',
    value: 'preset:ocean-glass',
    labelKey: 'cover.preset.ocean',
    fallbackLabel: '海辺の朝',
    cssBackground:
      'radial-gradient(62% 80% at 18% 18%, rgba(169, 217, 240, 0.88) 0%, transparent 60%), radial-gradient(65% 80% at 85% 75%, rgba(173, 198, 238, 0.85) 0%, transparent 60%), linear-gradient(150deg, #e7f3fb 0%, #dce8f8 100%)',
    ogBackground:
      'linear-gradient(135deg, #a7d9f2 0%, #d4ebfb 48%, #a6c4ee 100%)',
    tone: 'light',
  },
  {
    id: 'amber-film',
    value: 'preset:amber-film',
    labelKey: 'cover.preset.amber',
    fallbackLabel: 'フィルム陽だまり',
    cssBackground:
      'radial-gradient(60% 78% at 24% 22%, rgba(244, 211, 162, 0.88) 0%, transparent 60%), radial-gradient(64% 80% at 82% 80%, rgba(232, 187, 159, 0.82) 0%, transparent 60%), linear-gradient(145deg, #f8f1e6 0%, #efe2d1 100%)',
    ogBackground:
      'linear-gradient(135deg, #f5d3a1 0%, #f5ead9 50%, #e7b89c 100%)',
    tone: 'light',
  },
  {
    id: 'midnight-ink',
    value: 'preset:midnight-ink',
    labelKey: 'cover.preset.midnight',
    fallbackLabel: '夜空インク',
    cssBackground:
      'radial-gradient(55% 75% at 78% 18%, rgba(92, 114, 168, 0.55) 0%, transparent 62%), radial-gradient(65% 75% at 20% 85%, rgba(65, 92, 128, 0.45) 0%, transparent 62%), linear-gradient(155deg, #171923 0%, #11131b 60%, #0b0c12 100%)',
    ogBackground:
      'linear-gradient(135deg, #273252 0%, #151824 55%, #0c0d14 100%)',
    tone: 'dark',
  },
] as const;

export interface StockPhotoResult {
  id: string;
  thumbUrl: string;
  fullUrl: string;
  alt: string;
  width: number;
  height: number;
  author: string;
  authorUrl?: string;
  source: 'unsplash' | 'pexels' | 'openverse' | 'wikimedia';
  sourceLabel?: string;
  sourceUrl: string;
  /** Unsplash download_location endpoint to ping when selected (required by Unsplash API guidelines) */
  downloadLocation?: string;
}

export const STOCK_COVER_HOSTS = [
  'images.unsplash.com',
  'images.pexels.com',
  'cdn.stocksnap.io',
  'images.rawpixel.com',
  'live.staticflickr.com',
  'upload.wikimedia.org',
  'thumb.wikimedia.org',
] as const;

/** Stock hosts that do not send Access-Control-Allow-Origin headers (proxied via edge cache for WebGL Liquid Glass refraction) */
export const NON_CORS_STOCK_HOSTS = [
  'cdn.stocksnap.io',
  'images.rawpixel.com',
  'live.staticflickr.com',
] as const;

export function getCoverPreset(coverImage: string | null | undefined): CoverPreset | null {
  if (!coverImage || !coverImage.startsWith('preset:')) return null;
  return COVER_PRESETS.find((p) => p.value === coverImage) ?? null;
}

export function isUploadedCover(coverImage: string | null | undefined): boolean {
  return Boolean(coverImage && coverImage.startsWith('/api/covers/'));
}

export function isExternalStockCover(coverImage: string | null | undefined): boolean {
  if (!coverImage || !coverImage.startsWith('https://')) return false;
  try {
    const u = new URL(coverImage);
    return (STOCK_COVER_HOSTS as readonly string[]).includes(u.hostname);
  } catch {
    return false;
  }
}

export function isPhotoCover(coverImage: string | null | undefined): boolean {
  return isUploadedCover(coverImage) || isExternalStockCover(coverImage);
}

/**
 * Returns a CORS-safe URL for browser rendering.
 * Unsplash / Pexels / Wikimedia already send ACAO: * and are hotlinked directly (Unsplash API requirement);
 * non-CORS stock CDNs route through the allowlisted edge-cached proxy so WebGL Liquid Glass refracts cleanly.
 */
export function resolveRenderableCoverUrl(coverImage: string | null | undefined): string {
  if (!coverImage) return '';
  if (coverImage.startsWith('https://')) {
    try {
      const u = new URL(coverImage);
      if ((NON_CORS_STOCK_HOSTS as readonly string[]).includes(u.hostname)) {
        return `/api/covers/proxy?url=${encodeURIComponent(coverImage)}`;
      }
    } catch {
      return coverImage;
    }
  }
  return coverImage;
}

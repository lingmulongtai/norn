import { ImageResponse } from '@vercel/og';
import { getCoverPreset, isExternalStockCover, isUploadedCover } from '../src/lib/covers.js';
import type { PollSummary } from '../src/types.js';
import { readCoverImage } from './coverStore.js';
import { getEventSummary } from './store.js';

async function fetchStockCoverDataUrl(url: string): Promise<string | null> {
  if (!isExternalStockCover(url)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'norn-og-renderer/1.0 (https://norn.lingmulongtai.dev)',
        Accept: 'image/jpeg, image/png',
      },
    });
    if (!res.ok) return null;
    if (res.url && !isExternalStockCover(res.url)) return null;
    const ct = (res.headers.get('content-type') ?? 'image/jpeg').split(';')[0].trim().toLowerCase();
    if (ct !== 'image/jpeg' && ct !== 'image/jpg' && ct !== 'image/png') return null;
    const ab = await res.arrayBuffer();
    if (ab.byteLength === 0 || ab.byteLength > 4 * 1024 * 1024) return null;
    return `data:${ct === 'image/jpg' ? 'image/jpeg' : ct};base64,${Buffer.from(ab).toString('base64')}`;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const fontCache = new Map<string, ArrayBuffer>();

async function loadSubsetFont(
  family: string,
  weight: 500 | 700,
  text: string,
): Promise<ArrayBuffer | null> {
  const uniqueChars = Array.from(new Set(text.replace(/\s+/g, ' '))).sort().join('');
  if (!uniqueChars) return null;
  const cacheKey = `${family}:${weight}:${uniqueChars}`;
  const cached = fontCache.get(cacheKey);
  if (cached) return cached;

  try {
    const cssUrl = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(
      family,
    )}:wght@${weight}&text=${encodeURIComponent(uniqueChars)}`;
    // Legacy UA prompts Google Fonts to return TrueType (.ttf) which Satori supports natively
    const cssRes = await fetch(cssUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_8; de-at) AppleWebKit/533.21.1 (KHTML, like Gecko) Version/5.0.5 Safari/533.21.1',
      },
    });
    if (!cssRes.ok) return null;
    const css = await cssRes.text();
    const urlMatch = css.match(/src:\s*url\(([^)]+)\)\s*format\(['"](?:truetype|opentype)['"]\)/);
    const fontUrl = urlMatch?.[1]?.replace(/^['"]|['"]$/g, '');
    if (!fontUrl) return null;

    const fontRes = await fetch(fontUrl);
    if (!fontRes.ok) return null;
    const buf = await fontRes.arrayBuffer();
    if (fontCache.size > 120) fontCache.clear();
    fontCache.set(cacheKey, buf);
    return buf;
  } catch {
    return null;
  }
}

const DOW_JA = ['日', '月', '火', '水', '木', '金', '土'] as const;
const WEEKDAY_KEY_JA: Record<string, string> = {
  'dow:1': '毎週月曜',
  'dow:2': '毎週火曜',
  'dow:3': '毎週水曜',
  'dow:4': '毎週木曜',
  'dow:5': '毎週金曜',
  'dow:6': '毎週土曜',
  'dow:7': '毎週日曜',
};

function formatDateShort(iso: string): string {
  if (WEEKDAY_KEY_JA[iso]) return WEEKDAY_KEY_JA[iso];
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dow = DOW_JA[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}/${d} (${dow})`;
}

function formatDeadline(raw: string): string {
  const datePart = formatDateShort(raw.slice(0, 10));
  if (raw.length >= 16 && raw[10] === 'T') {
    return `${datePart} ${raw.slice(11, 16)}`;
  }
  return datePart;
}

function formatRange(summary: PollSummary): string {
  if (!summary.dateRangeStart) return '全日対象';
  const s = formatDateShort(summary.dateRangeStart);
  if (!summary.dateRangeEnd || summary.dateRangeEnd === summary.dateRangeStart) return s;
  return `${s} 〜 ${formatDateShort(summary.dateRangeEnd)}`;
}

function granularityLabel(g: PollSummary['granularity']): string {
  if (g === 'time') return '時間刻み';
  if (g === 'period') return '時間帯';
  if (g === 'custom') return 'カスタム枠';
  return '日単位';
}

// Helper for building Satori-compatible React element trees without requiring JSX transpilation
type NodeChild = SatoriNode | string | number | false | null | undefined;
interface SatoriNode {
  type: string;
  props: Record<string, unknown>;
}

function h(
  type: string,
  props: Record<string, unknown> | null,
  ...children: NodeChild[]
): SatoriNode {
  const flat = children.filter(
    (c): c is SatoriNode | string | number => c !== null && c !== undefined && c !== false,
  );
  return {
    type,
    props: {
      ...(props ?? {}),
      ...(flat.length === 1 ? { children: flat[0] } : flat.length > 1 ? { children: flat } : {}),
    },
  };
}

function nornMarkSvg(width: number, height: number, color = '#17161b'): SatoriNode {
  return h(
    'svg',
    { width, height, viewBox: '0 0 24 16', fill: 'none' },
    h('path', {
      d: 'M7 1.5C3.962 1.5 1.5 3.962 1.5 7V9C1.5 12.038 3.962 14.5 7 14.5C9.1 14.5 10.6 13.1 12 13.1C13.4 13.1 14.9 14.5 17 14.5C20.038 14.5 22.5 12.038 22.5 9V7C22.5 3.962 20.038 1.5 17 1.5C14.9 1.5 13.4 2.9 12 2.9C10.6 2.9 9.1 1.5 7 1.5Z',
      fill: color,
    }),
  );
}

/**
 * Render a 1200x630 OGP PNG for either a specific poll event or the default norn landing card.
 * - Without cover image: Design B (Liquid Ink Split + deadline badge + CTA pill)
 * - With uploaded/preset cover image: Photo Design 3 (Liquid Split Photo + unified Design B CTA & deadline)
 */
export async function renderOgImageResponse(eventId?: string | null): Promise<Response> {
  const summary = eventId ? await getEventSummary(eventId) : null;

  const title = summary ? summary.title : 'なぞって選ぶ、溶け合うスケジューリング';
  const dateRange = summary ? formatRange(summary) : '日単位・時間帯・時間刻み・カレンダー連携';
  const responseLabel = summary
    ? summary.closed
      ? `締切済 · 回答 ${summary.responseCount}人`
      : `回答 ${summary.responseCount}人`
    : '登録不要 · URL共有だけ';
  const deadlineText = summary?.deadline ? `締切 ${formatDeadline(summary.deadline)}` : null;
  const modePill = summary
    ? summary.pollKind === 'shift'
      ? `シフト募集 · ${granularityLabel(summary.granularity)}`
      : granularityLabel(summary.granularity)
    : null;
  const ctaText = summary?.closed
    ? '集計結果を見る →'
    : summary
      ? summary.pollKind === 'shift'
        ? '希望シフトを入力する →'
        : 'タップして回答する →'
      : '今すぐ日程調整・シフト募集 →';

  // Resolve cover image if configured (uploaded cover, external stock photo, or curated preset)
  let coverPhotoDataUrl: string | null = null;
  const preset = summary ? getCoverPreset(summary.coverImage) : null;
  if (summary && isUploadedCover(summary.coverImage)) {
    const coverId = summary.coverImage!.slice('/api/covers/'.length);
    const asset = await readCoverImage(coverId);
    if (asset) {
      coverPhotoDataUrl = `data:${asset.contentType};base64,${asset.buffer.toString('base64')}`;
    }
  } else if (summary && isExternalStockCover(summary.coverImage)) {
    coverPhotoDataUrl = await fetchStockCoverDataUrl(summary.coverImage!);
  }
  const hasCover = Boolean(coverPhotoDataUrl || preset);

  const allText = [
    'norn',
    'スケジューリング',
    '日程調整',
    '·',
    title,
    dateRange,
    responseLabel,
    deadlineText ?? '',
    modePill ?? '',
    ctaText,
  ].join(' ');

  const [fontBold, fontMedium] = await Promise.all([
    loadSubsetFont('Noto Sans JP', 700, allText),
    loadSubsetFont('Noto Sans JP', 500, allText),
  ]);

  const fonts: { name: string; data: ArrayBuffer; weight: 500 | 700; style: 'normal' }[] = [];
  if (fontBold) fonts.push({ name: 'NornJP', data: fontBold, weight: 700, style: 'normal' });
  if (fontMedium) fonts.push({ name: 'NornJP', data: fontMedium, weight: 500, style: 'normal' });

  const titleFontSize = hasCover
    ? title.length > 30
      ? 38
      : title.length > 20
        ? 44
        : title.length > 11
          ? 48
          : 56
    : title.length > 34
      ? 42
      : title.length > 22
        ? 48
        : title.length > 14
          ? 54
          : 60;

  // Shared left-side editorial column (exact y=48..582 inside 1200x630 canvas)
  const leftColumn = h(
    'div',
    {
      style: {
        position: 'absolute',
        top: 48,
        left: 60,
        bottom: 48,
        width: hasCover ? 595 : 655,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
      },
    },
    // Top Brand Header
    h(
      'div',
      {
        style: {
          display: 'flex',
          alignItems: 'center',
          gap: 16,
        },
      },
      nornMarkSvg(58, 38, '#17161b'),
      h(
        'span',
        {
          style: {
            fontSize: 36,
            fontWeight: 700,
            letterSpacing: '-0.04em',
            color: '#17161b',
          },
        },
        'norn',
      ),
      h(
        'span',
        {
          style: {
            fontSize: 22,
            fontWeight: 500,
            color: '#767973',
          },
        },
        summary ? `· 日程調整${modePill ? `（${modePill}）` : ''}` : '· スケジューリング',
      ),
    ),

    // Middle: Title + Date Range + Response Count + Deadline
    h(
      'div',
      {
        style: {
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        },
      },
      h(
        'div',
        {
          style: {
            fontSize: titleFontSize,
            fontWeight: 700,
            lineHeight: 1.24,
            letterSpacing: '-0.03em',
            color: '#17161b',
            display: 'flex',
            flexWrap: 'wrap',
          },
        },
        title,
      ),
      h(
        'div',
        {
          style: {
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 14,
            fontSize: 24,
            fontWeight: 500,
            color: '#575955',
          },
        },
        h('span', null, dateRange),
        h('span', { style: { color: '#c4c7c2' } }, '·'),
        h('span', null, responseLabel),
      ),
      deadlineText
        ? h(
            'div',
            {
              style: {
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                fontSize: 22,
                fontWeight: 700,
                color: '#b8352e',
              },
            },
            h('div', {
              style: {
                width: 12,
                height: 12,
                borderRadius: 999,
                backgroundColor: '#cf3e36',
              },
            }),
            h('span', null, deadlineText),
          )
        : null,
    ),

    // Bottom CTA pill (Design B unified across both no-photo and photo cards)
    h(
      'div',
      {
        style: {
          display: 'flex',
          alignItems: 'center',
        },
      },
      h(
        'div',
        {
          style: {
            display: 'flex',
            alignItems: 'center',
            backgroundColor: '#17161b',
            color: '#fefffd',
            borderRadius: 999,
            padding: '14px 30px',
            fontSize: 23,
            fontWeight: 700,
            letterSpacing: '-0.01em',
          },
        },
        ctaText,
      ),
    ),
  );

  // Root 1200x630 canvas
  const root = hasCover
    ? // Photo Design 3: Liquid Split Photo (Right crisp photo + Left organic paper wave)
      h(
        'div',
        {
          style: {
            position: 'relative',
            display: 'flex',
            width: 1200,
            height: 630,
            backgroundColor: '#fefffd',
            fontFamily: 'NornJP, sans-serif',
            overflow: 'hidden',
          },
        },
        // Right clear cover image or preset gradient
        coverPhotoDataUrl
          ? h('img', {
              src: coverPhotoDataUrl,
              width: 600,
              height: 630,
              style: {
                position: 'absolute',
                top: 0,
                right: 0,
                width: 600,
                height: 630,
                objectFit: 'cover',
              },
            })
          : h('div', {
              style: {
                position: 'absolute',
                top: 0,
                right: 0,
                width: 600,
                height: 630,
                backgroundImage: preset?.ogBackground,
              },
            }),
        // Organic white paper wave masking the left 60% cleanly
        h(
          'svg',
          {
            width: 1200,
            height: 630,
            viewBox: '0 0 1200 630',
            fill: 'none',
            style: { position: 'absolute', top: 0, left: 0 },
          },
          h('path', {
            d: 'M0 0H708C666 114 744 228 678 348C618 462 714 546 666 630H0V0Z',
            fill: '#fefffd',
          }),
        ),
        leftColumn,
      )
    : // Design B: Liquid Ink Split (Clean paper + Right organic obsidian ink with melted blobs)
      h(
        'div',
        {
          style: {
            position: 'relative',
            display: 'flex',
            width: 1200,
            height: 630,
            backgroundColor: '#f9fbf8',
            fontFamily: 'NornJP, sans-serif',
            overflow: 'hidden',
          },
        },
        h(
          'svg',
          {
            width: 480,
            height: 630,
            viewBox: '0 0 480 630',
            fill: 'none',
            style: { position: 'absolute', top: 0, right: 0 },
          },
          h('path', {
            d: 'M138 0H480V630H96C38 528 128 438 74 330C26 234 106 102 138 0Z',
            fill: '#17161b',
          }),
          h('path', {
            d: 'M224 162C200 162 181 181 181 205V222C181 246 200 265 224 265C240 265 251 254 262 254C273 254 284 265 300 265H354C378 265 397 246 397 222V205C397 181 378 162 354 162H224Z',
            fill: '#fefffd',
            fillOpacity: '0.18',
          }),
          h('path', {
            d: 'M192 336C168 336 149 355 149 379V396C149 420 168 439 192 439H310C334 439 353 420 353 396V379C353 355 334 336 310 336H192Z',
            fill: '#fefffd',
            fillOpacity: '0.94',
          }),
          h('circle', { cx: '390', cy: '388', r: '30', fill: '#cf3e36' }),
        ),
        leftColumn,
      );

  const image = new ImageResponse(
    root as unknown as ConstructorParameters<typeof ImageResponse>[0],
    {
    width: 1200,
    height: 630,
    fonts: fonts.length > 0 ? fonts : undefined,
    headers: {
      'Cache-Control': summary
        ? 'public, s-maxage=60, stale-while-revalidate=300'
        : 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
  return image;
}

import { getEventSummary } from '../server/store.js';

let cachedHtmlTemplate: string | null = null;

function escapeHtmlAttr(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const DOW_JA = ['日', '月', '火', '水', '木', '金', '土'] as const;
const WEEKDAY_KEY_JA: Record<string, string> = {
  'dow:1': '月曜',
  'dow:2': '火曜',
  'dow:3': '水曜',
  'dow:4': '木曜',
  'dow:5': '金曜',
  'dow:6': '土曜',
  'dow:7': '日曜',
};

function formatShortDate(iso: string): string {
  if (WEEKDAY_KEY_JA[iso]) return WEEKDAY_KEY_JA[iso];
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dow = DOW_JA[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}/${d}(${dow})`;
}

async function loadSpaTemplate(origin: string): Promise<string | null> {
  if (cachedHtmlTemplate) return cachedHtmlTemplate;
  try {
    const res = await fetch(`${origin}/index.html`, {
      headers: { Accept: 'text/html' },
    });
    if (res.ok) {
      const html = await res.text();
      if (html.includes('<div id="root">')) {
        cachedHtmlTemplate = html;
        return html;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export async function GET(request: Request): Promise<Response> {
  const reqUrl = new URL(request.url);
  const id = reqUrl.searchParams.get('id') ?? '';
  const origin = reqUrl.origin;

  const [summary, template] = await Promise.all([
    id ? getEventSummary(id) : Promise.resolve(null),
    loadSpaTemplate(origin),
  ]);

  const pageUrl = id ? `${origin}/e/${encodeURIComponent(id)}` : origin;
  const pageTitle = summary
    ? `${summary.title} — norn`
    : 'norn — スケジューリング・日程調整アプリ';

  const descParts: string[] = [];
  if (summary) {
    if (summary.dateRangeStart) {
      const range =
        summary.dateRangeEnd && summary.dateRangeEnd !== summary.dateRangeStart
          ? `${formatShortDate(summary.dateRangeStart)}〜${formatShortDate(summary.dateRangeEnd)}`
          : formatShortDate(summary.dateRangeStart);
      descParts.push(`候補: ${range}`);
    }
    if (summary.deadline) {
      const dlDate = formatShortDate(summary.deadline.slice(0, 10));
      const dlTime = summary.deadline.length >= 16 ? ` ${summary.deadline.slice(11, 16)}` : '';
      descParts.push(`締切: ${dlDate}${dlTime}`);
    }
    descParts.push(`回答 ${summary.responseCount}人`);
    descParts.push('登録不要・なぞって回答');
  }
  const description =
    descParts.length > 0
      ? descParts.join(' · ')
      : 'norn は登録不要・URL共有だけで使えるスケジューリング・日程調整Webアプリ。';

  // Include lightweight cache-buster based on count/cover/deadline so link previews stay fresh
  const ogVersion = summary
    ? `${summary.responseCount}-${summary.closed ? 1 : 0}-${summary.coverImage ? summary.coverImage.slice(-6) : '0'}-${summary.deadline ?? '0'}`
    : 'home';
  const ogImageUrl = summary
    ? `${origin}/api/og?id=${encodeURIComponent(summary.id)}&v=${encodeURIComponent(ogVersion)}`
    : `${origin}/api/og`;

  const ogTags = [
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="norn" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(pageTitle)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(pageUrl)}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(ogImageUrl)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(pageTitle)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(ogImageUrl)}" />`,
  ].join('\n    ');

  if (!template) {
    const fallback = `<!doctype html><html lang="ja"><head><meta charset="UTF-8" /><title>${escapeHtmlText(pageTitle)}</title><meta name="description" content="${escapeHtmlAttr(description)}" />${ogTags}</head><body><script>location.replace(${JSON.stringify(pageUrl)});</script></body></html>`;
    return new Response(fallback, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=300',
      },
    });
  }

  // Strip static OG / Twitter / title / description tags and inject dynamic event metadata
  const html = template
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlText(pageTitle)}</title>`)
    .replace(
      /<meta\s+name="description"[\s\S]*?\/>/i,
      `<meta name="description" content="${escapeHtmlAttr(description)}" />`,
    )
    .replace(/<meta\s+property="og:[^"]*"[\s\S]*?\/>\s*/gi, '')
    .replace(/<meta\s+name="twitter:[^"]*"[\s\S]*?\/>\s*/gi, '')
    .replace('</head>', `    ${ogTags}\n  </head>`);

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=300',
    },
  });
}

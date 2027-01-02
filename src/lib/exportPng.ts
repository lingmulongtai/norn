import type { PollEvent, SlotAggregate } from '../types';
import { formatSlotKeyJa, getAllValidSlotKeys } from './dates';
import type { Locale } from './i18n';

interface ExportPngOptions {
  event: PollEvent;
  aggregates: Map<string, SlotAggregate>;
  locale: Locale;
  displayTimeZone?: string;
  theme: 'light' | 'dark';
  sortedKeys?: string[];
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxW) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

/**
 * Render a crisp 2x Retina PNG results summary card (Norn Paper & Ink palette)
 * and trigger download so organizers can paste directly into LINE / Slack / Discord.
 */
export async function exportMatrixAsPng({
  event,
  aggregates,
  locale,
  displayTimeZone,
  theme,
  sortedKeys,
}: ExportPngOptions): Promise<void> {
  const keys = (sortedKeys && sortedKeys.length > 0 ? sortedKeys : getAllValidSlotKeys(event)).slice(
    0,
    24,
  );
  const respondents = event.responses.slice(0, 14);

  const isDark = theme === 'dark';
  const bg = isDark ? '#0f1014' : '#f9fbf8';
  const card = isDark ? '#15171d' : '#fefffd';
  const border = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(23,22,27,0.1)';
  const ink = isDark ? '#f4f6f3' : '#17161b';
  const muted = isDark ? '#8e939e' : '#5e605c';
  const chipBg = isDark ? '#232630' : '#ebedea';
  const maybeBg = isDark ? '#3a3f4d' : '#d8dcd5';

  const pad = 32;
  const headerH = 74;
  const rowH = 34;
  const colSlotW = 210;
  const colCountW = 42;
  const colPersonW = 68;
  const tableW = Math.max(
    520,
    colSlotW + colCountW * (event.allowMaybe ? 2 : 1) + respondents.length * colPersonW,
  );
  const width = tableW + pad * 2;
  const tableH = rowH * (keys.length + 1);
  const footerH = 36;
  const height = pad + headerH + tableH + footerH + pad;

  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.scale(scale, scale);

  // Page backdrop
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Outer card
  ctx.fillStyle = card;
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(pad - 12, pad - 12, width - (pad - 12) * 2, height - (pad - 12) * 2, 22);
  ctx.fill();
  ctx.stroke();

  // Header
  ctx.fillStyle = ink;
  ctx.font = '700 20px Inter, "Noto Sans JP", sans-serif';
  ctx.fillText(truncateText(ctx, event.title, tableW - 90), pad, pad + 24);

  ctx.fillStyle = muted;
  ctx.font = '500 12px Inter, "Noto Sans JP", sans-serif';
  const metaText = `${event.responseCount} ${locale === 'ja' ? '人回答' : 'responses'}${
    event.location ? ` · ${event.location}` : ''
  }`;
  ctx.fillText(truncateText(ctx, metaText, tableW - 90), pad, pad + 46);

  // Brand badge top-right
  ctx.fillStyle = ink;
  ctx.font = '700 14px Inter, sans-serif';
  const brandW = ctx.measureText('norn').width;
  ctx.fillText('norn', width - pad - brandW, pad + 24);

  // Table header
  const tableTop = pad + headerH;
  ctx.fillStyle = chipBg;
  ctx.beginPath();
  ctx.roundRect(pad, tableTop, tableW, rowH, [10, 10, 0, 0]);
  ctx.fill();

  ctx.fillStyle = muted;
  ctx.font = '600 11.5px Inter, "Noto Sans JP", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(locale === 'ja' ? '候補日時' : 'Option', pad + 12, tableTop + rowH / 2);

  let x = pad + colSlotW;
  ctx.textAlign = 'center';
  ctx.fillStyle = ink;
  ctx.fillText('○', x + colCountW / 2, tableTop + rowH / 2);
  x += colCountW;
  if (event.allowMaybe) {
    ctx.fillStyle = muted;
    ctx.fillText('△', x + colCountW / 2, tableTop + rowH / 2);
    x += colCountW;
  }

  for (const r of respondents) {
    ctx.fillStyle = ink;
    ctx.fillText(truncateText(ctx, r.name, colPersonW - 8), x + colPersonW / 2, tableTop + rowH / 2);
    x += colPersonW;
  }

  // Rows
  let maxScore = 0;
  for (const k of keys) {
    const agg = aggregates.get(k);
    if (agg && agg.score > maxScore) maxScore = agg.score;
  }

  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const agg = aggregates.get(k);
    const y = tableTop + rowH * (i + 1);
    const isBest = Boolean(agg && maxScore > 0 && agg.score === maxScore);

    if (isBest) {
      ctx.fillStyle = isDark ? 'rgba(244,246,243,0.08)' : 'rgba(23,22,27,0.05)';
      ctx.fillRect(pad, y, tableW, rowH);
    }

    ctx.strokeStyle = border;
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(pad + tableW, y);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = ink;
    ctx.font = `${isBest ? '600' : '500'} 12px Inter, "Noto Sans JP", sans-serif`;
    const slotLabel = formatSlotKeyJa(event, k, locale, displayTimeZone);
    ctx.fillText(truncateText(ctx, slotLabel, colSlotW - 20), pad + 12, y + rowH / 2);

    let cx = pad + colSlotW;
    ctx.textAlign = 'center';
    ctx.font = '600 12px Inter, sans-serif';
    ctx.fillStyle = ink;
    ctx.fillText(String(agg?.okCount ?? 0), cx + colCountW / 2, y + rowH / 2);
    cx += colCountW;
    if (event.allowMaybe) {
      ctx.fillStyle = muted;
      ctx.fillText(String(agg?.maybeCount ?? 0), cx + colCountW / 2, y + rowH / 2);
      cx += colCountW;
    }

    for (const r of respondents) {
      const m = r.marks[k];
      const cellCx = cx + colPersonW / 2;
      const cellCy = y + rowH / 2;
      if (m === 'preferred' || m === 'ok') {
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.arc(cellCx, cellCy, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isDark ? '#14151a' : '#fefffd';
        ctx.font = '700 11px Inter, sans-serif';
        ctx.fillText(m === 'preferred' ? '◎' : '○', cellCx, cellCy + 0.5);
      } else if (m === 'maybe') {
        ctx.fillStyle = maybeBg;
        ctx.beginPath();
        ctx.arc(cellCx, cellCy, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = ink;
        ctx.font = '700 10.5px Inter, sans-serif';
        ctx.fillText('△', cellCx, cellCy + 0.5);
      } else {
        ctx.fillStyle = muted;
        ctx.font = '500 11px Inter, sans-serif';
        ctx.fillText('–', cellCx, cellCy);
      }
      cx += colPersonW;
    }
  }

  // Footer caption
  ctx.textAlign = 'left';
  ctx.fillStyle = muted;
  ctx.font = '500 11px Inter, "Noto Sans JP", sans-serif';
  ctx.fillText('norn.lingmulongtai.dev', pad, tableTop + tableH + 22);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png'),
  );
  if (!blob) throw new Error('PNG export failed');

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${event.title.replace(/[\\/:*?"<>|]/g, '_')}_results.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

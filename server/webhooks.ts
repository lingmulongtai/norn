import dns from 'node:dns/promises';
import net from 'node:net';

function isPrivateIp(ip: string): boolean {
  const lower = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (lower.startsWith('::ffff:')) {
    return isPrivateIp(lower.slice(7));
  }
  const version = net.isIP(lower);
  if (version === 4) {
    const [a, b] = lower.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    if (
      lower === '::' ||
      lower === '::1' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe8') ||
      lower.startsWith('fe9') ||
      lower.startsWith('fea') ||
      lower.startsWith('feb')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export async function validateWebhookUrlSafe(
  rawUrl: string,
): Promise<{ url: string } | { error: string }> {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { error: 'Webhook URL が空です' };
  if (trimmed.length > 512) {
    return { error: 'Webhook URL は 512 文字以内で入力してください' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { error: '有効な https:// の Webhook URL を入力してください' };
  }
  if (parsed.protocol !== 'https:') {
    return { error: 'Webhook URL は https:// で始まる必要があります' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return { error: 'ローカルアドレスは Webhook URL に指定できません' };
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      return { error: 'プライベート IP は Webhook URL に指定できません' };
    }
    return { url: parsed.toString() };
  }

  try {
    const resolved = await dns.lookup(host, { all: true });
    if (resolved.length === 0 || resolved.some((r) => isPrivateIp(r.address))) {
      return { error: 'プライベートネットワークのアドレスは指定できません' };
    }
  } catch {
    return { error: 'Webhook URL のホスト名を解決できませんでした' };
  }

  return { url: parsed.toString() };
}

export type PollWebhookPayload =
  | {
      kind: 'response_submitted';
      eventId: string;
      eventTitle: string;
      respondentName: string;
      isUpdate: boolean;
      responseCount: number;
      expectedCount: number;
      allResponded: boolean;
    }
  | {
      kind: 'slot_decided';
      eventId: string;
      eventTitle: string;
      decidedSlotLabel: string;
      location?: string;
    }
  | {
      kind: 'shifts_published';
      eventId: string;
      eventTitle: string;
      filledSlots: number;
      totalSlots: number;
      shortageSlots: number;
      location?: string;
    };

function getPublicBaseUrl(): string {
  const envUrl = (process.env.PUBLIC_APP_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || '').trim();
  if (envUrl) {
    return envUrl.startsWith('http') ? envUrl.replace(/\/$/, '') : `https://${envUrl.replace(/\/$/, '')}`;
  }
  return 'https://norn.lingmulongtai.dev';
}

function buildWebhookMessage(payload: PollWebhookPayload): {
  title: string;
  body: string;
  url: string;
} {
  const url = `${getPublicBaseUrl()}/e/${encodeURIComponent(payload.eventId)}`;
  if (payload.kind === 'shifts_published') {
    const status =
      payload.shortageSlots === 0
        ? `全 ${payload.totalSlots} 枠が充足しました`
        : `充足 ${payload.filledSlots}/${payload.totalSlots} 枠（不足 ${payload.shortageSlots} 枠）`;
    const lines = [
      `🗓️ シフト表が更新されました（${status}）`,
      payload.location ? `📍 場所 / URL: ${payload.location}` : null,
      `🔗 ${url}?view=results`,
    ].filter(Boolean);
    return {
      title: `シフト確定・更新 — ${payload.eventTitle}`,
      body: lines.join('\n'),
      url: `${url}?view=results`,
    };
  }

  if (payload.kind === 'slot_decided') {
    const lines = [
      `📅 確定日程: **${payload.decidedSlotLabel}**`,
      payload.location ? `📍 場所 / URL: ${payload.location}` : null,
      `🔗 ${url}`,
    ].filter(Boolean);
    return {
      title: `日程が確定しました — ${payload.eventTitle}`,
      body: lines.join('\n'),
      url,
    };
  }

  const action = payload.isUpdate ? '回答を更新しました' : '回答しました';
  const progress =
    payload.expectedCount > 0
      ? `（回答 ${payload.responseCount}/${payload.expectedCount}名${payload.allResponded ? ' · 全員回答完了!' : ''}）`
      : `（現在の回答 ${payload.responseCount}名）`;
  const lines = [
    `✍️ **${payload.respondentName}** さんが${action} ${progress}`,
    payload.allResponded ? '🎉 予定メンバー全員の回答がそろいました！結果を確認できます。' : null,
    `🔗 ${url}`,
  ].filter(Boolean);

  return {
    title: payload.allResponded
      ? `全員回答完了 — ${payload.eventTitle}`
      : `新しい回答 — ${payload.eventTitle}`,
    body: lines.join('\n'),
    url,
  };
}

function formatWebhookBody(url: URL, payload: PollWebhookPayload): Record<string, unknown> {
  const msg = buildWebhookMessage(payload);
  const host = url.hostname.toLowerCase();

  // Discord Webhook
  if (
    (host === 'discord.com' ||
      host === 'discordapp.com' ||
      host.endsWith('.discord.com')) &&
    url.pathname.includes('/webhooks/')
  ) {
    return {
      username: 'norn',
      embeds: [
        {
          title: msg.title,
          description: msg.body,
          url: msg.url,
          color:
            payload.kind === 'slot_decided' || payload.kind === 'shifts_published'
              ? 0x16a34a
              : 0x17161b,
          footer: { text: 'norn — スケジューリング' },
          timestamp: new Date().toISOString(),
        },
      ],
    };
  }

  // Slack Incoming Webhook
  if (host === 'hooks.slack.com') {
    const slackText = msg.body.replace(/\*\*/g, '*');
    return {
      text: `${msg.title}\n${slackText}`,
      blocks: [
        {
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: `*${msg.title}*\n${slackText}`,
          },
        },
      ],
    };
  }

  // Microsoft Teams / Power Automate Webhook or generic JSON webhook
  return {
    event: payload.kind,
    title: msg.title,
    text: `**${msg.title}**\n\n${msg.body}`,
    url: msg.url,
    eventId: payload.eventId,
    eventTitle: payload.eventTitle,
  };
}

/**
 * Fire-and-forget safe webhook delivery with strict SSRF re-validation and 2.5s timeout.
 * Never throws so poll actions always succeed even if the external chat service is down.
 */
export async function dispatchPollWebhook(
  webhookUrl: string | null | undefined,
  payload: PollWebhookPayload,
): Promise<void> {
  if (!webhookUrl) return;
  const checked = await validateWebhookUrlSafe(webhookUrl);
  if ('error' in checked) return;

  const parsed = new URL(checked.url);
  const body = formatWebhookBody(parsed, payload);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);

  try {
    await fetch(checked.url, {
      method: 'POST',
      redirect: 'error',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'User-Agent': 'norn-webhook/1.0 (https://norn.lingmulongtai.dev)',
      },
      body: JSON.stringify(body),
    });
  } catch {
    // Non-blocking notification failure
  } finally {
    clearTimeout(timer);
  }
}

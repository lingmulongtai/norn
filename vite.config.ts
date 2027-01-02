import type { IncomingMessage, ServerResponse } from 'node:http';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { readCoverImage, saveCoverImage } from './server/coverStore';
import { searchStockCoverPhotos, trackUnsplashDownload } from './server/coverSearch';
import { renderOgImageResponse } from './server/ogImage';
import { NON_CORS_STOCK_HOSTS } from './src/lib/covers';
import {
  addComment,
  createEvent,
  deleteComment,
  deleteEvent,
  deleteResponse,
  fetchIcsUrlSafe,
  getEvent,
  listEventsByIds,
  updateEvent,
  upsertResponse,
} from './server/store';
import type {
  Availability,
  CoverCredit,
  PollKind,
  ResultsVisibility,
  ScheduleGranularity,
  ScheduleKind,
  TimeConfig,
} from './src/types';

function readBodyBuffer(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const buf = await readBodyBuffer(req);
  const raw = buf.toString('utf8');
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

function readHeader(req: IncomingMessage, name: string): string | undefined {
  const v = req.headers[name.toLowerCase()];
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return v[0];
  return undefined;
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function localApiPlugin(): Plugin {
  const attach = (middlewares: {
    use: (
      fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void,
    ) => void;
  }) => {
    middlewares.use(async (req, res, next) => {
      const urlStr = req.url ?? '';
      if (!urlStr.startsWith('/api/')) {
        next();
        return;
      }

      const url = new URL(urlStr, 'http://localhost');
      const pathname = url.pathname;
      const method = req.method ?? 'GET';

      try {
        if (pathname === '/api/og' && method === 'GET') {
          const ogRes = await renderOgImageResponse(url.searchParams.get('id'));
          res.statusCode = ogRes.status;
          ogRes.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await ogRes.arrayBuffer()));
          return;
        }

        if (pathname === '/api/covers/search' && method === 'GET') {
          const q = url.searchParams.get('q') ?? '';
          const result = await searchStockCoverPhotos(q);
          sendJson(res, 200, result);
          return;
        }

        if (pathname === '/api/covers/track' && method === 'POST') {
          const body = await readJsonBody(req);
          const ok =
            typeof body.downloadLocation === 'string'
              ? await trackUnsplashDownload(body.downloadLocation)
              : false;
          sendJson(res, 200, { ok });
          return;
        }

        if (pathname === '/api/covers/proxy' && method === 'GET') {
          const target = url.searchParams.get('url') ?? '';
          let allowed = false;
          try {
            const parsed = new URL(target);
            allowed =
              parsed.protocol === 'https:' &&
              (NON_CORS_STOCK_HOSTS as readonly string[]).includes(parsed.hostname);
          } catch {
            allowed = false;
          }
          if (!allowed) {
            res.statusCode = 400;
            res.end('Disallowed host');
            return;
          }
          const upstream = await fetch(target, {
            headers: {
              'User-Agent': 'norn-schedule-app/1.0 (https://norn.lingmulongtai.dev)',
              Accept: 'image/jpeg, image/png, image/webp, image/*',
            },
          });
          if (!upstream.ok) {
            res.statusCode = 502;
            res.end('Upstream error');
            return;
          }
          const ct = (upstream.headers.get('content-type') ?? 'image/jpeg').split(';')[0].trim();
          const buf = Buffer.from(await upstream.arrayBuffer());
          res.statusCode = 200;
          res.setHeader('Content-Type', ct);
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.setHeader('Cache-Control', 'public, max-age=86400');
          res.end(buf);
          return;
        }

        if (pathname === '/api/covers' && method === 'POST') {
          const contentType = readHeader(req, 'content-type') ?? '';
          let buffer: Buffer;
          let mime = contentType;
          if (contentType.includes('application/json')) {
            const body = await readJsonBody(req);
            const match =
              typeof body.dataUrl === 'string'
                ? body.dataUrl.match(
                    /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/,
                  )
                : null;
            if (!match) {
              sendJson(res, 400, { error: 'JPEG / PNG / WebP の画像データを選択してください' });
              return;
            }
            mime = match[1];
            buffer = Buffer.from(match[2], 'base64');
          } else {
            buffer = await readBodyBuffer(req);
          }
          const result = await saveCoverImage(buffer, mime);
          if ('error' in result) {
            sendJson(res, result.status, { error: result.error });
            return;
          }
          sendJson(res, 201, result);
          return;
        }

        const coverGetMatch = pathname.match(/^\/api\/covers\/([a-zA-Z0-9_.-]+)$/);
        if (coverGetMatch && method === 'GET') {
          const asset = await readCoverImage(coverGetMatch[1]);
          if (!asset) {
            res.statusCode = 404;
            res.end('Not found');
            return;
          }
          res.statusCode = 200;
          res.setHeader('Content-Type', asset.contentType);
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          res.end(asset.buffer);
          return;
        }

        if (pathname === '/api/calendar/fetch-ics' && method === 'POST') {
          const body = await readJsonBody(req);
          const result = await fetchIcsUrlSafe(
            typeof body.url === 'string' ? body.url : '',
          );
          if ('error' in result) {
            sendJson(res, result.status, { error: result.error });
            return;
          }
          sendJson(res, 200, result);
          return;
        }

        if (pathname === '/api/events' && method === 'GET') {
          const idsParam = url.searchParams.get('ids') ?? '';
          const ids = idsParam ? idsParam.split(',').filter(Boolean) : [];
          sendJson(res, 200, { events: await listEventsByIds(ids) });
          return;
        }

        if (pathname === '/api/events' && method === 'POST') {
          const body = await readJsonBody(req);
          const created = await createEvent({
            title: String(body.title ?? ''),
            description: typeof body.description === 'string' ? body.description : '',
            granularity: body.granularity as ScheduleGranularity | undefined,
            pollKind: body.pollKind as PollKind | undefined,
            scheduleKind: body.scheduleKind as ScheduleKind | undefined,
            timeConfig:
              body.timeConfig && typeof body.timeConfig === 'object'
                ? (body.timeConfig as Partial<TimeConfig>)
                : undefined,
            candidateDates: Array.isArray(body.candidateDates)
              ? body.candidateDates.map(String)
              : [],
            defaultMonth: String(body.defaultMonth ?? new Date().toISOString().slice(0, 7)),
            timeZone: typeof body.timeZone === 'string' ? body.timeZone : undefined,
            allowMaybe: typeof body.allowMaybe === 'boolean' ? body.allowMaybe : true,
            allowPreferred:
              typeof body.allowPreferred === 'boolean' ? body.allowPreferred : false,
            location: typeof body.location === 'string' ? body.location : undefined,
            expectedMembers: Array.isArray(body.expectedMembers)
              ? body.expectedMembers.map(String)
              : undefined,
            maxVotesPerSlot:
              body.maxVotesPerSlot === null || typeof body.maxVotesPerSlot === 'number'
                ? body.maxVotesPerSlot
                : undefined,
            singleChoice: typeof body.singleChoice === 'boolean' ? body.singleChoice : false,
            requiredHeadcount:
              body.requiredHeadcount === null || typeof body.requiredHeadcount === 'number'
                ? body.requiredHeadcount
                : undefined,
            shiftRoles: Array.isArray(body.shiftRoles) ? body.shiftRoles.map(String) : undefined,
            webhookUrl:
              body.webhookUrl === null || typeof body.webhookUrl === 'string'
                ? body.webhookUrl
                : undefined,
            deadline:
              body.deadline === null || typeof body.deadline === 'string'
                ? body.deadline
                : null,
            resultsVisibility: body.resultsVisibility as ResultsVisibility | undefined,
            allowMultipleResponses:
              typeof body.allowMultipleResponses === 'boolean'
                ? body.allowMultipleResponses
                : true,
            coverImage:
              body.coverImage === null || typeof body.coverImage === 'string'
                ? body.coverImage
                : null,
            coverCredit:
              body.coverCredit === null ||
              (body.coverCredit && typeof body.coverCredit === 'object')
                ? (body.coverCredit as CoverCredit | null)
                : null,
            passcode: typeof body.passcode === 'string' ? body.passcode : undefined,
          });
          if ('error' in created) {
            sendJson(res, created.status, { error: created.error });
            return;
          }
          sendJson(res, 201, created);
          return;
        }

        const eventMatch = pathname.match(/^\/api\/events\/([a-zA-Z0-9_-]+)$/);
        if (eventMatch && method === 'GET') {
          const ev = await getEvent(eventMatch[1], {
            creatorToken: readHeader(req, 'x-creator-token'),
            passcode: readHeader(req, 'x-organizer-passcode'),
            editToken: readHeader(req, 'x-edit-token'),
            responseId: readHeader(req, 'x-response-id'),
          });
          if (!ev) {
            sendJson(res, 404, { error: 'イベントが見つかりません' });
            return;
          }
          sendJson(res, 200, { event: ev });
          return;
        }

        if (eventMatch && method === 'PATCH') {
          const body = await readJsonBody(req);
          const headerToken = readHeader(req, 'x-creator-token');
          const result = await updateEvent(eventMatch[1], {
            title: typeof body.title === 'string' ? body.title : undefined,
            description: typeof body.description === 'string' ? body.description : undefined,
            granularity: body.granularity as ScheduleGranularity | undefined,
            pollKind: body.pollKind as PollKind | undefined,
            scheduleKind: body.scheduleKind as ScheduleKind | undefined,
            timeConfig:
              body.timeConfig && typeof body.timeConfig === 'object'
                ? (body.timeConfig as Partial<TimeConfig>)
                : undefined,
            candidateDates: Array.isArray(body.candidateDates)
              ? body.candidateDates.map(String)
              : undefined,
            defaultMonth:
              typeof body.defaultMonth === 'string' ? body.defaultMonth : undefined,
            timeZone: typeof body.timeZone === 'string' ? body.timeZone : undefined,
            allowMaybe: typeof body.allowMaybe === 'boolean' ? body.allowMaybe : undefined,
            allowPreferred:
              typeof body.allowPreferred === 'boolean' ? body.allowPreferred : undefined,
            location: typeof body.location === 'string' ? body.location : undefined,
            expectedMembers: Array.isArray(body.expectedMembers)
              ? body.expectedMembers.map(String)
              : undefined,
            maxVotesPerSlot:
              body.maxVotesPerSlot === null || typeof body.maxVotesPerSlot === 'number'
                ? body.maxVotesPerSlot
                : undefined,
            singleChoice:
              typeof body.singleChoice === 'boolean' ? body.singleChoice : undefined,
            requiredHeadcount:
              body.requiredHeadcount === null || typeof body.requiredHeadcount === 'number'
                ? body.requiredHeadcount
                : undefined,
            shiftRoles: Array.isArray(body.shiftRoles) ? body.shiftRoles.map(String) : undefined,
            shiftAssignments:
              body.shiftAssignments && typeof body.shiftAssignments === 'object'
                ? (body.shiftAssignments as Record<string, string[]>)
                : undefined,
            notifyShiftsPublished: Boolean(body.notifyShiftsPublished),
            webhookUrl:
              body.webhookUrl === null || typeof body.webhookUrl === 'string'
                ? body.webhookUrl
                : undefined,
            deadline:
              body.deadline === null || typeof body.deadline === 'string'
                ? body.deadline
                : undefined,
            closed: typeof body.closed === 'boolean' ? body.closed : undefined,
            decidedSlot:
              body.decidedSlot === null || typeof body.decidedSlot === 'string'
                ? body.decidedSlot
                : undefined,
            resultsVisibility: body.resultsVisibility as ResultsVisibility | undefined,
            allowMultipleResponses:
              typeof body.allowMultipleResponses === 'boolean'
                ? body.allowMultipleResponses
                : undefined,
            coverImage:
              body.coverImage === null || typeof body.coverImage === 'string'
                ? body.coverImage
                : undefined,
            coverCredit:
              body.coverCredit === null ||
              (body.coverCredit && typeof body.coverCredit === 'object')
                ? (body.coverCredit as CoverCredit | null)
                : undefined,
            passcode: typeof body.passcode === 'string' ? body.passcode : undefined,
            creatorToken:
              typeof body.creatorToken === 'string' ? body.creatorToken : headerToken,
          });
          if ('error' in result) {
            sendJson(res, result.status, { error: result.error, code: result.code });
            return;
          }
          sendJson(res, 200, result);
          return;
        }

        if (eventMatch && method === 'DELETE') {
          const body = await readJsonBody(req).catch(() => ({} as Record<string, unknown>));
          const headerToken = readHeader(req, 'x-creator-token');
          const result = await deleteEvent(eventMatch[1], {
            passcode: typeof body.passcode === 'string' ? body.passcode : undefined,
            creatorToken:
              typeof body.creatorToken === 'string' ? body.creatorToken : headerToken,
          });
          if ('error' in result) {
            sendJson(res, result.status, { error: result.error });
            return;
          }
          sendJson(res, 200, result);
          return;
        }

        const respListMatch = pathname.match(/^\/api\/events\/([a-zA-Z0-9_-]+)\/responses$/);
        if (respListMatch && method === 'POST') {
          const body = await readJsonBody(req);
          const result = await upsertResponse(respListMatch[1], {
            responseId: typeof body.responseId === 'string' ? body.responseId : undefined,
            name: String(body.name ?? ''),
            comment: typeof body.comment === 'string' ? body.comment : '',
            marks:
              body.marks && typeof body.marks === 'object'
                ? (body.marks as Record<string, Availability>)
                : {},
            roleTag: typeof body.roleTag === 'string' ? body.roleTag : undefined,
            maxShifts:
              body.maxShifts === null || typeof body.maxShifts === 'number'
                ? body.maxShifts
                : undefined,
            editToken:
              typeof body.editToken === 'string'
                ? body.editToken
                : readHeader(req, 'x-edit-token'),
            responsePasscode:
              typeof body.responsePasscode === 'string' ? body.responsePasscode : undefined,
            newResponsePasscode:
              typeof body.newResponsePasscode === 'string'
                ? body.newResponsePasscode
                : undefined,
            allowDuplicateName: Boolean(body.allowDuplicateName),
            creatorToken:
              typeof body.creatorToken === 'string'
                ? body.creatorToken
                : readHeader(req, 'x-creator-token'),
            organizerPasscode:
              typeof body.organizerPasscode === 'string'
                ? body.organizerPasscode
                : readHeader(req, 'x-organizer-passcode'),
          });
          if ('error' in result) {
            sendJson(res, result.status, {
              error: result.error,
              code: result.code,
              existingResponseId: result.existingResponseId,
            });
            return;
          }
          sendJson(res, 200, result);
          return;
        }

        const respItemMatch = pathname.match(
          /^\/api\/events\/([a-zA-Z0-9_-]+)\/responses\/([a-zA-Z0-9_-]+)$/,
        );
        if (respItemMatch && method === 'DELETE') {
          const body = await readJsonBody(req).catch(() => ({} as Record<string, unknown>));
          const result = await deleteResponse(respItemMatch[1], respItemMatch[2], {
            editToken:
              typeof body.editToken === 'string'
                ? body.editToken
                : readHeader(req, 'x-edit-token'),
            responsePasscode:
              typeof body.responsePasscode === 'string' ? body.responsePasscode : undefined,
            creatorToken:
              typeof body.creatorToken === 'string'
                ? body.creatorToken
                : readHeader(req, 'x-creator-token'),
            organizerPasscode:
              typeof body.organizerPasscode === 'string'
                ? body.organizerPasscode
                : readHeader(req, 'x-organizer-passcode'),
          });
          if ('error' in result) {
            sendJson(res, result.status, { error: result.error, code: result.code });
            return;
          }
          sendJson(res, 200, result);
          return;
        }

        const commentListMatch = pathname.match(/^\/api\/events\/([a-zA-Z0-9_-]+)\/comments$/);
        if (commentListMatch && method === 'POST') {
          const body = await readJsonBody(req);
          const result = await addComment(commentListMatch[1], {
            author: String(body.author ?? ''),
            body: String(body.body ?? ''),
            creatorToken:
              typeof body.creatorToken === 'string'
                ? body.creatorToken
                : readHeader(req, 'x-creator-token'),
            organizerPasscode:
              typeof body.organizerPasscode === 'string'
                ? body.organizerPasscode
                : readHeader(req, 'x-organizer-passcode'),
          });
          if ('error' in result) {
            sendJson(res, result.status, { error: result.error, code: result.code });
            return;
          }
          sendJson(res, 201, result);
          return;
        }

        const commentItemMatch = pathname.match(
          /^\/api\/events\/([a-zA-Z0-9_-]+)\/comments\/([a-zA-Z0-9_-]+)$/,
        );
        if (commentItemMatch && method === 'DELETE') {
          const body = await readJsonBody(req).catch(() => ({} as Record<string, unknown>));
          const result = await deleteComment(commentItemMatch[1], commentItemMatch[2], {
            creatorToken:
              typeof body.creatorToken === 'string'
                ? body.creatorToken
                : readHeader(req, 'x-creator-token'),
            organizerPasscode:
              typeof body.organizerPasscode === 'string'
                ? body.organizerPasscode
                : readHeader(req, 'x-organizer-passcode'),
          });
          if ('error' in result) {
            sendJson(res, result.status, { error: result.error, code: result.code });
            return;
          }
          sendJson(res, 200, result);
          return;
        }

        sendJson(res, 404, { error: 'Not found' });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Internal server error';
        sendJson(res, 500, { error: message });
      }
    });
  };

  return {
    name: 'norn-local-api',
    configureServer(server) {
      attach(server.middlewares);
    },
    configurePreviewServer(server) {
      attach(server.middlewares);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localApiPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'liquid-glass': ['@glass-hq/liquid-glass', '@glass-hq/liquid-glass/react'],
        },
      },
    },
  },
  server: {
    watch: {
      ignored: ['**/data/**'],
    },
  },
});

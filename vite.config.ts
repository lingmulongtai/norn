import type { IncomingMessage, ServerResponse } from 'node:http';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import {
  createEvent,
  deleteEvent,
  deleteResponse,
  fetchIcsUrlSafe,
  getEvent,
  listEventsByIds,
  updateEvent,
  upsertResponse,
} from './server/store';
import type { ScheduleGranularity, TimeConfig } from './src/types';

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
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
            timeConfig:
              body.timeConfig && typeof body.timeConfig === 'object'
                ? (body.timeConfig as Partial<TimeConfig>)
                : undefined,
            candidateDates: Array.isArray(body.candidateDates)
              ? body.candidateDates.map(String)
              : [],
            defaultMonth: String(body.defaultMonth ?? new Date().toISOString().slice(0, 7)),
            allowMaybe: typeof body.allowMaybe === 'boolean' ? body.allowMaybe : true,
            deadline:
              body.deadline === null || typeof body.deadline === 'string'
                ? body.deadline
                : null,
            passcode: typeof body.passcode === 'string' ? body.passcode : undefined,
          });
          sendJson(res, 201, created);
          return;
        }

        const eventMatch = pathname.match(/^\/api\/events\/([a-zA-Z0-9_-]+)$/);
        if (eventMatch && method === 'GET') {
          const ev = await getEvent(eventMatch[1]);
          if (!ev) {
            sendJson(res, 404, { error: 'イベントが見つかりません' });
            return;
          }
          sendJson(res, 200, { event: ev });
          return;
        }

        if (eventMatch && method === 'PATCH') {
          const body = await readJsonBody(req);
          const headerToken =
            typeof req.headers['x-creator-token'] === 'string'
              ? req.headers['x-creator-token']
              : undefined;
          const result = await updateEvent(eventMatch[1], {
            title: typeof body.title === 'string' ? body.title : undefined,
            description: typeof body.description === 'string' ? body.description : undefined,
            granularity: body.granularity as ScheduleGranularity | undefined,
            timeConfig:
              body.timeConfig && typeof body.timeConfig === 'object'
                ? (body.timeConfig as Partial<TimeConfig>)
                : undefined,
            candidateDates: Array.isArray(body.candidateDates)
              ? body.candidateDates.map(String)
              : undefined,
            defaultMonth:
              typeof body.defaultMonth === 'string' ? body.defaultMonth : undefined,
            allowMaybe: typeof body.allowMaybe === 'boolean' ? body.allowMaybe : undefined,
            deadline:
              body.deadline === null || typeof body.deadline === 'string'
                ? body.deadline
                : undefined,
            closed: typeof body.closed === 'boolean' ? body.closed : undefined,
            decidedSlot:
              body.decidedSlot === null || typeof body.decidedSlot === 'string'
                ? body.decidedSlot
                : undefined,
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

        if (eventMatch && method === 'DELETE') {
          const body = await readJsonBody(req).catch(() => ({} as Record<string, unknown>));
          const headerToken =
            typeof req.headers['x-creator-token'] === 'string'
              ? req.headers['x-creator-token']
              : undefined;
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
                ? (body.marks as Record<string, 'ok' | 'maybe'>)
                : {},
          });
          if ('error' in result) {
            sendJson(res, result.status, { error: result.error });
            return;
          }
          sendJson(res, 200, result);
          return;
        }

        const respItemMatch = pathname.match(
          /^\/api\/events\/([a-zA-Z0-9_-]+)\/responses\/([a-zA-Z0-9_-]+)$/,
        );
        if (respItemMatch && method === 'DELETE') {
          const result = await deleteResponse(respItemMatch[1], respItemMatch[2]);
          if ('error' in result) {
            sendJson(res, result.status, { error: result.error });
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

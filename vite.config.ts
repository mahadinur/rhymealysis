import react from '@vitejs/plugin-react';
import { readFile } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = '';
    request.setEncoding('utf8');
    request.on('data', (chunk: string) => (body += chunk));
    request.on('end', () => resolve(body));
    request.on('error', reject);
  });
}

/**
 * Serves the share and search APIs (api/share.ts, api/search.ts on Vercel) and
 * share-link pages (api/share-page.ts) from the dev server, so sharing works
 * with `npm run dev`.
 * Shares are kept in memory unless Upstash credentials are in .env.local
 * (e.g. from `vercel env pull`).
 */
function shareApiForDevelopment(): Plugin {
  return {
    name: 'rhymealysis:share-api',
    configureServer(server) {
      // Share links get their preview tags, as api/share-page.ts does on Vercel.
      server.middlewares.use(async (req, res, next) => {
        if (req.method !== 'GET' || !/^\/s\/[^/?]+\/?(\?|$)/.test(req.url ?? '')) return next();
        try {
          const { handleSharePage } = await server.ssrLoadModule('/server/sharePage.ts');
          const { storeFromEnvironment } = await server.ssrLoadModule('/server/store.ts');
          const url = new URL(req.url!, `http://${req.headers.host ?? 'localhost'}`);
          const response: Response = await handleSharePage(
            new Request(url),
            storeFromEnvironment(),
            async () => server.transformIndexHtml(req.url!, await readFile('index.html', 'utf8')),
          );
          res.statusCode = response.status;
          response.headers.forEach((value, key) => res.setHeader(key, value));
          res.end(await response.text());
        } catch (error) {
          next(error);
        }
      });
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/search')) return next();
        try {
          const { handleSearchRequest } = await server.ssrLoadModule('/server/searchHandler.ts');
          const { storeFromEnvironment } = await server.ssrLoadModule('/server/store.ts');
          const response: Response = await handleSearchRequest(
            new Request(new URL(req.url, 'http://localhost')),
            storeFromEnvironment(),
          );
          res.statusCode = response.status;
          response.headers.forEach((value, key) => res.setHeader(key, value));
          res.end(await response.text());
        } catch (error) {
          next(error);
        }
      });
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/share')) return next();
        try {
          const { handleShareRequest } = await server.ssrLoadModule('/server/shareHandler.ts');
          const { storeFromEnvironment } = await server.ssrLoadModule('/server/store.ts');
          const request = new Request(new URL(req.url, 'http://localhost'), {
            method: req.method,
            headers: {
              'content-type': req.headers['content-type'] ?? 'application/json',
              'x-forwarded-for': req.socket.remoteAddress ?? 'local',
            },
            body: req.method === 'POST' ? await readBody(req) : undefined,
          });
          const response: Response = await handleShareRequest(request, storeFromEnvironment());
          res.statusCode = response.status;
          response.headers.forEach((value, key) => res.setHeader(key, value));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (error) {
          next(error);
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Make Upstash credentials from .env.local visible to the dev share API.
  const env = loadEnv(mode, process.cwd(), ['KV_', 'UPSTASH_']);
  Object.assign(process.env, env);

  return {
    plugins: [react(), shareApiForDevelopment()],
    // Port 3000 matches the original Create React App setup, so lyrics saved
    // in the browser's localStorage under that origin are still picked up.
    server: { port: 3000 },
    preview: { port: 3000 },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.ts'],
      css: true,
    },
  };
});

import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { ZodError } from 'zod';
import { APP_REQUEST_HEADER } from '@dsim/shared';
import { config, ensureDirectories } from './config';
import { AppError } from './lib/errors';
import { settingsRoutes } from './routes/settings';
import { challengeRoutes } from './routes/challenge';

export interface BuildAppOptions {
  logger?: boolean;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  ensureDirectories();

  const app = Fastify({
    logger: options.logger ?? true,
    bodyLimit: 256 * 1024,
  });

  // CORS is intentionally permissive for LOCAL DEV only (explicit origin list).
  // No `credentials` flag: nothing in the app uses cookies, and allowing
  // credentialed cross-origin requests would only loosen the policy for free.
  await app.register(cors, { origin: config.corsOrigins });

  // The local-app CSRF defense: any website open in the player's browser can
  // fire "simple" cross-origin POSTs at this server (CORS only stops it READING
  // the response), and this API is deliberately unauthenticated — so every
  // mutating request must carry the app's custom header. A cross-origin page
  // cannot attach one without passing a CORS preflight, which the allowlist
  // above refuses; the app's own fetch helpers attach it centrally (api.ts).
  // Reads stay open (GET mutates nothing and cross-origin reads are already
  // CORS-blocked), and OPTIONS must pass untouched or the dev-mode preflight
  // that AUTHORIZES the header could itself never succeed.
  app.addHook('onRequest', async (req, reply) => {
    const m = req.method;
    if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return;
    if (req.headers[APP_REQUEST_HEADER] !== undefined) return;
    return reply
      .code(403)
      .send({ error: 'Cross-site request refused — this API only answers the Heartmorrow app.' });
  });

  // Serve the built web client when it exists (single-container / production
  // image). Guarded by existsSync so local two-process dev — where Vite serves
  // the client on :5173 — skips this branch entirely and is unaffected.
  const webDist = path.resolve(config.serverRoot, '../web/dist');
  if (fs.existsSync(webDist)) {
    await app.register(fastifyStatic, {
      root: webDist,
      prefix: '/',
      // Register a route per built asset (no catch-all), so unmatched client
      // routes fall through to the SPA fallback below. This registration
      // decorates reply.sendFile (the uploads one above opted out).
      wildcard: false,
      index: 'index.html',
    });
    // SPA fallback: any non-API, non-upload GET that matched no asset returns
    // index.html so client-side deep links (e.g. /games) resolve.
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api')) {
        return reply.sendFile('index.html');
      }
      reply.code(404).send({ error: 'Not found.' });
    });
  }

  app.setErrorHandler((err: Error & { statusCode?: number }, req, reply) => {
    if (err instanceof AppError) {
      reply.code(err.statusCode).send({ error: err.message, details: err.details });
      return;
    }
    if (err instanceof ZodError) {
      reply.code(400).send({ error: 'Validation failed.', details: err.flatten() });
      return;
    }
    // Fastify/AJV schema validation failures (from route `schema` options) —
    // normalise to the same shape the manual parseInput() path returns.
    const validation = (err as { validation?: unknown }).validation;
    if (validation) {
      reply.code(400).send({ error: 'Validation failed.', details: validation });
      return;
    }
    const statusCode = typeof err.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 600
      ? err.statusCode
      : 500;
    if (statusCode >= 500) req.log.error(err);
    reply.code(statusCode).send({ error: err.message || 'Internal server error.' });
  });

  await app.register(
    async (api) => {
      api.get('/health', async () => ({ ok: true }));
      await api.register(settingsRoutes);
      await api.register(challengeRoutes);
    },
    { prefix: '/api' },
  );

  return app;
}

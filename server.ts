import cors from 'cors';
import express from 'express';
import fs from 'fs';
import helmet from 'helmet';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { connectDB } from './backend/config/db.ts';
import { env } from './backend/config/env.ts';
import { errorHandler } from './backend/middleware/errorHandler.ts';
import { apiRateLimiter } from './backend/middleware/rateLimiter.ts';
import apiRouter from './backend/routes/index.ts';
import { attachLiveVoiceWebSocket } from './backend/services/liveVoiceService.ts';
import { startReminderScheduler } from './backend/services/reminderScheduler.ts';

export async function createApp() {
  await connectDB();

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (
          origin.startsWith('http://localhost:') ||
          origin.startsWith('http://127.0.0.1:') ||
          origin === env.appUrl ||
          origin.endsWith('.run.app') ||
          origin.endsWith('.vercel.app')
        ) {
          return callback(null, true);
        }
        return callback(new Error('Origin not allowed by CORS'));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  app.use('/api', apiRateLimiter, apiRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  app.use(errorHandler);

  return app;
}

async function startServer() {
  const app = await createApp();
  const server = http.createServer(app);

  attachLiveVoiceWebSocket(server);
  startReminderScheduler();

  if (env.nodeEnv !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  server.listen(env.port, '0.0.0.0', () => {
    console.log(`[SARA AI] Server listening on http://0.0.0.0:${env.port}`);
  });
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  void startServer().catch((err) => {
    console.error('[SARA AI] Failed to start server:', err);
    process.exit(1);
  });
}

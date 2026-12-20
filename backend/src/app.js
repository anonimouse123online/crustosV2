import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import pinoHttp from 'pino-http';
import { router } from './routes.js';
import { logger } from './logger.js';
import { AppError } from './errors.js';
import { prisma } from './db.js';

export const app = express();
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: (process.env.FRONTEND_ORIGIN || 'http://localhost:5173').split(',').map(s => s.trim()), credentials: false }));
app.use(express.json({ limit: '1mb' }));
app.use(pinoHttp({ logger }));
app.use('/api', rateLimit({ windowMs: 60_000, limit: 300 }));
app.get('/api/health', async (_req,res) => {
  let database = 'ready';
  let demoData = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    demoData = await prisma.branch.count({ where: { code: { startsWith: 'CRUSTOS-DEMO-V1-' } } }) > 0;
  } catch { database = 'unavailable'; }
  res.status(database === 'ready' ? 200 : 503).json({ status: 'ok', database, demoData, timestamp: new Date().toISOString() });
});
app.use('/api', router);
app.use((_req,_res,next) => next(new AppError(404, 'Route not found', 'NOT_FOUND')));
app.use((err, req, res, _next) => {
  const tooLarge = err.type === 'entity.too.large';
  const status = err instanceof AppError ? err.status : tooLarge ? 413 : err.code === 'P2002' ? 409 : err.code === 'P2025' ? 404 : 500;
  const code = err instanceof AppError ? err.code : tooLarge ? 'PAYLOAD_TOO_LARGE' : err.code === 'P2002' ? 'CONFLICT' : status === 500 ? 'INTERNAL_ERROR' : 'REQUEST_FAILED';
  req.log?.error({ err, status }, 'Request failed');
  const message = status === 500 ? 'Internal server error' : tooLarge ? 'Sales images must be 10 MB or smaller.' : err.code === 'P2002' ? 'A record with that username or unique identifier already exists' : err.message;
  res.status(status).json({ error: { code, message } });
});

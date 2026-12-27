import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import healthRoutes from './routes/healthRoutes.js';
import authRoutes from './routes/authRoutes.js';
import tenantRoutes from './routes/tenantRoutes.js';
import fileRoutes from './routes/fileRoutes.js';
import shareRoutes from './routes/shareRoutes.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

export function createApp({
  authRouter = authRoutes,
  tenantRouter = tenantRoutes,
  fileRouter = fileRoutes,
  shareRouter = shareRoutes
} = {}) {
  const app = express();

  const allowedOrigins = env.frontendUrl
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  app.use(helmet());
  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true
    })
  );
  app.use(express.json({ limit: '1mb' }));

  // Mandatory /health and centralized /api/config routes
  app.use('/', healthRoutes);

  // Wave 1 feature routes (Auth & Tenant isolation)
  app.use('/', authRouter);
  app.use('/', tenantRouter);

  // Wave 2 feature routes (Core File Vault, Versioning & Expiring Share Links)
  app.use('/', fileRouter);
  app.use('/', shareRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export default createApp();

import express, { type RequestHandler } from 'express';
import cors from 'cors';
import * as helmetImport from 'helmet';
import type { HelmetOptions } from 'helmet';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import { corsOrigins } from './config/env.js';
import { errorHandler } from './lib/errors.js';
import authRoutes from './routes/auth.js';
import adminRoutes from './routes/admin.js';
import driverRoutes from './routes/driver.js';
import transitRoutes from './routes/transit.js';
import waitRequestRoutes from './routes/waitRequests.js';
import profileRoutes from './routes/profile.js';

type HelmetFactory = (options?: Readonly<HelmetOptions>) => RequestHandler;
const helmet: HelmetFactory =
  (helmetImport as unknown as { default?: HelmetFactory }).default ??
  (helmetImport as unknown as HelmetFactory);

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Rate limiting
  const generalLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many authentication attempts. Please wait and retry.' } },
  });

  app.use('/api', generalLimiter);
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/request-reset', authLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'campusride-api', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/driver', driverRoutes);
  app.use('/api/transit', transitRoutes);
  app.use('/api/wait-requests', waitRequestRoutes);
  app.use('/api/profile', profileRoutes);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API endpoint not found.' } });
  });

  app.use(errorHandler);
  return app;
}

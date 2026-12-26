import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  USE_LOCAL_STORE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  DATABASE_URL: z.string().optional().default(''),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters').default('dev-secret-change-in-production-min-32-chars'),
  JWT_EXPIRES_IN: z.string().default('12h'),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  ROUTING_PROVIDER: z.enum(['google', 'osrm', 'fallback']).default('osrm'),
  GOOGLE_ROUTES_API_KEY: z.string().optional().default(''),
  OSRM_BASE_URL: z.string().default('https://router.project-osrm.org'),
  GPS_STALE_SECONDS: z.coerce.number().int().positive().default(25),
  ETA_CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(12),
  WAIT_REQUEST_EXPIRY_SECONDS: z.coerce.number().int().positive().default(60),
  WAIT_REQUEST_COOLDOWN_SECONDS: z.coerce.number().int().positive().default(90),
  WAIT_REQUEST_MAX_WALK_SECONDS: z.coerce.number().int().positive().default(150),
  WAIT_REQUEST_MAX_BUS_ETA_SECONDS: z.coerce.number().int().positive().default(90),
  GPS_HISTORY_RETENTION_DAYS: z.coerce.number().int().positive().default(14),
  ALLOW_SIMULATION_MODE: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const corsOrigins = [
  ...env.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean),
  ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : []),
  ...(process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? [`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`]
    : []),
];

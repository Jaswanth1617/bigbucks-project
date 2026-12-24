import { PrismaClient } from '@prisma/client';
import { env } from '../config/env.js';
import { createMemoryPrismaClient } from './memoryPrisma.js';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const isUsingLocalStore = env.USE_LOCAL_STORE || !env.DATABASE_URL;

export const prisma: PrismaClient =
  globalForPrisma.prisma ??
  (isUsingLocalStore
    ? (createMemoryPrismaClient() as PrismaClient)
    : new PrismaClient({
        log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
      }));

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

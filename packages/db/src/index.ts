/**
 * @fit/db — Prisma 7 database access layer for the fit-aware shopping workspace.
 *
 * Provides the PrismaService (NestJS-injectable PrismaClient wrapper) and
 * re-exports the generated client and model types. Apps import only `@fit/db`,
 * never `@prisma/client` directly (Prisma 7 anti-pattern).
 *
 * @packageDocumentation
 */

export { PrismaModule } from './lib/prisma.module.js';
export { PrismaService } from './lib/prisma.service.js';
export { Prisma } from './generated/prisma/client.js';
export type { User, FitProfile } from './generated/prisma/client.js';

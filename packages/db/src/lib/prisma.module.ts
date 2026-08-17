import { Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

/**
 * Shared Nest module for the PrismaService. Feature modules (auth, fit-profiles,
 * fit) import PrismaModule to inject the single app-wide PrismaService instance.
 */
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
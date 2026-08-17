import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '@fit/db';
import { ENGINE_VERSION } from '@fit/types';
import { Public } from '../auth/auth.guard';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  async check() {
    await this.prisma.$queryRaw`SELECT 1`;
    return {
      status: 'ok',
      db: 'up',
      engineVersion: ENGINE_VERSION,
    };
  }
}
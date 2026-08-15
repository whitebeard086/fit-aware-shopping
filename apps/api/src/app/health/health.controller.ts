import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '@fit/db';
import { ENGINE_VERSION } from '@fit/types';

@Controller('v1/health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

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

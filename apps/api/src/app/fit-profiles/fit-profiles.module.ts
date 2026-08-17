import { Module } from '@nestjs/common';
import { PrismaModule } from '@fit/db';
import { FitProfilesController } from './fit-profiles.controller';
import { FitProfilesService } from './fit-profiles.service';

@Module({
  imports: [PrismaModule],
  controllers: [FitProfilesController],
  providers: [FitProfilesService],
})
export class FitProfilesModule {}

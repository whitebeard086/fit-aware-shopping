import { Module } from '@nestjs/common';
import { PrismaModule } from '@fit/db';
import { FitProfilesController } from './fit-profiles.controller';
import { FitProfilesService } from './fit-profiles.service';

@Module({
  imports: [PrismaModule],
  controllers: [FitProfilesController],
  providers: [FitProfilesService],
  // 02-04: FitService injects FitProfilesService for the evaluate endpoint's
  // D-06 ownership split (getOwnedProfile / toDomainProfile).
  exports: [FitProfilesService],
})
export class FitProfilesModule {}

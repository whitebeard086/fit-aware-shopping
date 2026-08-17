import { Module } from '@nestjs/common';
import { FitProfilesModule } from '../fit-profiles/fit-profiles.module';
import { FitController } from './fit.controller';
import { FitService } from './fit.service';

@Module({
  // FitProfilesModule (02-03) provides FitProfilesService — the evaluate
  // endpoint's D-06 ownership split (getOwnedProfile / toDomainProfile).
  imports: [FitProfilesModule],
  controllers: [FitController],
  providers: [FitService],
})
export class FitModule {}

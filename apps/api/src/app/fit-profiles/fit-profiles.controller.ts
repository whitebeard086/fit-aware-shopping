import { Body, Controller, Delete, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { CreateProfileDto } from './dto/create-profile.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { FitProfilesService } from './fit-profiles.service';

interface AuthenticatedRequest extends Request {
  /** Set by the 02-02 AuthGuard after JWT verification (fail-closed, no @Public()). */
  user?: { sub: string };
}

/**
 * /v1/fit-profiles CRUD (R001). Deliberately NO @Public(): the global AuthGuard
 * protects every route (D-06). The controller is a thin pass-through - no fit
 * logic here (handoff: controllers must not contain fit-scoring algorithms).
 */
@Controller('fit-profiles')
export class FitProfilesController {
  constructor(private readonly fitProfilesService: FitProfilesService) {}

  @Get()
  list(@Req() req: AuthenticatedRequest) {
    return this.fitProfilesService.listForUser(req.user!.sub);
  }

  @Post()
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreateProfileDto) {
    return this.fitProfilesService.create(req.user!.sub, dto);
  }

  @Get(':id')
  get(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.fitProfilesService.getOwnedProfile(id, req.user!.sub);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.fitProfilesService.update(id, req.user!.sub, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    // Returns 200 with the deleted row (chosen over 204 so the client sees what
    // was removed; noted in the plan summary).
    return this.fitProfilesService.remove(id, req.user!.sub);
  }
}

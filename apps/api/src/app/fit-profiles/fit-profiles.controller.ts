import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UnauthorizedException } from '@nestjs/common';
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

  /** Extract userId from the request, throwing 401 if the guard did not set it (WR-03). */
  private requireUserId(req: AuthenticatedRequest): string {
    if (!req.user?.sub) {
      throw new UnauthorizedException();
    }
    return req.user.sub;
  }

  @Get()
  list(@Req() req: AuthenticatedRequest) {
    return this.fitProfilesService.listForUser(this.requireUserId(req));
  }

  @Post()
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreateProfileDto) {
    return this.fitProfilesService.create(this.requireUserId(req), dto);
  }

  @Get(':id')
  get(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.fitProfilesService.getOwnedProfile(id, this.requireUserId(req));
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.fitProfilesService.update(id, this.requireUserId(req), dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    // Returns 200 with the deleted row (chosen over 204 so the client sees what
    // was removed; noted in the plan summary).
    return this.fitProfilesService.remove(id, this.requireUserId(req));
  }
}

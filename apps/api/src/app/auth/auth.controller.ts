import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { AuthService } from './auth.service';
import { Public } from './auth.guard';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { RegisterDto } from './dto/register.dto';

/** Minimal request shape — AuthService stays DEFAULT-scoped; IP arrives as an argument. */
interface RequestWithIp {
  ip?: string;
}

/**
 * Identity endpoints (D-04/D-05). All routes carry their own credentials, so
 * every one is @Public() — the APP_GUARD admits them without a Bearer token.
 * Single-segment controller: the 'v1' prefix comes from the global prefix.
 */
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  register(@Body() dto: RegisterDto, @Req() req: RequestWithIp) {
    return this.authService.register(dto.email, dto.password, req.ip);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('login')
  login(@Body() dto: LoginDto, @Req() req: RequestWithIp) {
    return this.authService.login(dto.email, dto.password, req.ip);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('refresh')
  refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto.refreshToken);
  }
}
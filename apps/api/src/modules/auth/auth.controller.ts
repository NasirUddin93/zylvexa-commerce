import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { TENANT_HEADER } from '@zylvexa/contracts';
import { type CookieOptions, type Request, type Response } from 'express';
import { AppConfigService } from '../../config/app-config.service';
import { CurrentUser, Public } from '../../common/decorators/auth.decorators';
import { ResponseMessage } from '../../common/decorators/http.decorators';
import { type AuthUser } from '../../common/context/tenant-context';
import { headerValue } from '../../common/utils/http';
import { type AuthResult, AuthService } from './auth.service';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RefreshDto,
  RegisterDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from './dto/auth.dto';

export const REFRESH_COOKIE = 'zyl_rt';
const REFRESH_COOKIE_PATH = '/api/v1/auth';
/** Native/POS clients opt in to receiving the refresh token in the body instead of a cookie. */
const NATIVE_CLIENT_HEADER = 'x-client-type';

const authThrottle = () => ({
  default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 10), ttl: 60_000 },
});

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: AppConfigService,
  ) {}

  @Public()
  @Throttle(authThrottle())
  @Post('register')
  @ResponseMessage('Account created')
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(await this.auth.register(dto), req, res);
  }

  @Public()
  @Throttle(authThrottle())
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Logged in')
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(await this.auth.login(dto), req, res);
  }

  @Public()
  @Throttle(authThrottle())
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Body() dto: RefreshDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const raw = dto.refreshToken ?? (req.cookies?.[REFRESH_COOKIE] as string | undefined);
    try {
      return this.respond(await this.auth.refresh(raw), req, res);
    } catch (err) {
      res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
      throw err;
    }
  }

  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Logged out')
  async logout(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(user);
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
    return null;
  }

  @ApiBearerAuth()
  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Logged out from all devices')
  async logoutAll(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
    return this.auth.logoutAll(user);
  }

  @ApiBearerAuth()
  @Get('me')
  me(@CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.auth.me(user, headerValue(req, TENANT_HEADER));
  }

  @ApiBearerAuth()
  @Get('sessions')
  sessions(@CurrentUser() user: AuthUser) {
    return this.auth
      .listSessions(user.userId)
      .then((rows) => rows.map((s) => ({ ...s, current: s.id === user.sessionId })));
  }

  @ApiBearerAuth()
  @Delete('sessions/:id')
  @ResponseMessage('Session revoked')
  async revokeSession(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.auth.revokeSession(user, id);
    return null;
  }

  @Public()
  @Throttle(authThrottle())
  @Post('forgot-password')
  @HttpCode(HttpStatus.ACCEPTED)
  @ResponseMessage('If the account exists, a reset link has been sent')
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.auth.forgotPassword(dto.email);
    return null;
  }

  @Public()
  @Throttle(authThrottle())
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Password updated. Please log in again.')
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await this.auth.resetPassword(dto.token, dto.password);
    return null;
  }

  @ApiBearerAuth()
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Password changed. Other sessions were signed out.')
  async changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    await this.auth.changePassword(user, dto);
    return null;
  }

  @Public()
  @Throttle(authThrottle())
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Email verified')
  async verifyEmail(@Body() dto: VerifyEmailDto) {
    await this.auth.verifyEmail(dto.token);
    return null;
  }

  @ApiBearerAuth()
  @Throttle(authThrottle())
  @Post('resend-verification')
  @HttpCode(HttpStatus.ACCEPTED)
  @ResponseMessage('Verification email queued')
  async resendVerification(@CurrentUser() user: AuthUser) {
    await this.auth.resendVerification(user);
    return null;
  }

  private cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.config.get('COOKIE_SECURE'),
      sameSite: 'strict',
      path: REFRESH_COOKIE_PATH,
    };
  }

  /** Browsers get the refresh token only as an httpOnly cookie (not readable by scripts). */
  private respond(result: AuthResult, req: Request, res: Response) {
    res.cookie(REFRESH_COOKIE, result.refreshToken, {
      ...this.cookieOptions(),
      maxAge: this.config.get('REFRESH_TOKEN_TTL_DAYS') * 24 * 3600 * 1000,
    });
    const native = headerValue(req, NATIVE_CLIENT_HEADER) === 'native';
    return {
      user: result.user,
      accessToken: result.accessToken,
      accessTokenExpiresIn: result.accessTokenExpiresIn,
      ...(native ? { refreshToken: result.refreshToken } : {}),
    };
  }
}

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
import { TENANT_HEADER } from '@zylvexa/contracts';
import { type CookieOptions, type Request, type Response } from 'express';
import { AppConfigService } from '../../config/app-config.service';
import { AuthThrottle, CurrentUser, Public } from '../../common/decorators/auth.decorators';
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
const isNative = (req: Request) => headerValue(req, NATIVE_CLIENT_HEADER) === 'native';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: AppConfigService,
  ) {}

  @Public()
  @AuthThrottle()
  @Post('register')
  @ResponseMessage('Account created')
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(await this.auth.register(dto), isNative(req), res);
  }

  @Public()
  @AuthThrottle()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Logged in')
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(await this.auth.login(dto), isNative(req), res);
  }

  @Public()
  @AuthThrottle()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Body() dto: RefreshDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const raw = dto.refreshToken ?? (req.cookies?.[REFRESH_COOKIE] as string | undefined);
    // A script on the page can send the cookie and any header, but it must never read the token. So
    // only a client that had the token already gets the next one in the body.
    const native = isNative(req) && !!dto.refreshToken;
    try {
      return this.respond(await this.auth.refresh(raw), native, res);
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
  @AuthThrottle()
  @Post('forgot-password')
  @HttpCode(HttpStatus.ACCEPTED)
  @ResponseMessage('If the account exists, a reset link has been sent')
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.auth.forgotPassword(dto.email);
    return null;
  }

  @Public()
  @AuthThrottle()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Password updated. Please log in again.')
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await this.auth.resetPassword(dto.token, dto.password);
    return null;
  }

  @ApiBearerAuth()
  @AuthThrottle()
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Password changed. Other sessions were signed out.')
  async changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    await this.auth.changePassword(user, dto);
    return null;
  }

  @Public()
  @AuthThrottle()
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Email verified')
  async verifyEmail(@Body() dto: VerifyEmailDto) {
    await this.auth.verifyEmail(dto.token);
    return null;
  }

  @ApiBearerAuth()
  @AuthThrottle()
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
  private respond(result: AuthResult, native: boolean, res: Response) {
    if (!native) {
      res.cookie(REFRESH_COOKIE, result.refreshToken, {
        ...this.cookieOptions(),
        maxAge: this.config.get('REFRESH_TOKEN_TTL_DAYS') * 24 * 3600 * 1000,
      });
    }
    return {
      user: result.user,
      accessToken: result.accessToken,
      accessTokenExpiresIn: result.accessTokenExpiresIn,
      ...(native ? { refreshToken: result.refreshToken } : {}),
    };
  }
}

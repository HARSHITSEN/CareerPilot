import { Body, Controller, Get, HttpCode, Patch, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import type { UserProfileInfo } from '@careerpilot/shared-types';
import { AuthContext, CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthCookiesService } from '../auth/auth-cookies.service';
import { DeleteAccountDto, UpdateProfileDto } from './dto/update-profile.dto';
import { UsersService } from './users.service';

@Controller('users/me')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly cookies: AuthCookiesService,
  ) {}

  @Get('profile')
  profile(@CurrentUser() user: AuthContext): Promise<UserProfileInfo> {
    return this.users.getProfile(user.userId);
  }

  @Patch('profile')
  update(@CurrentUser() user: AuthContext, @Body() dto: UpdateProfileDto): Promise<UserProfileInfo> {
    return this.users.updateProfile(user.userId, dto);
  }

  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @Get('export')
  async export(@CurrentUser() user: AuthContext, @Res({ passthrough: true }) res: Response) {
    res.setHeader('Content-Disposition', `attachment; filename="careerpilot-export-${new Date().toISOString().slice(0, 10)}.json"`);
    return this.users.exportData(user.userId);
  }

  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @Post('delete')
  @HttpCode(204)
  async delete(@CurrentUser() user: AuthContext, @Body() dto: DeleteAccountDto, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.users.deleteAccount(user.userId, dto.password);
    this.cookies.clearAuthCookies(res);
  }
}

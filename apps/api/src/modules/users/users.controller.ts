import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { type UserDto } from '@zylvexa/contracts';
import { CurrentUser } from '../../common/decorators/auth.decorators';
import { ResponseMessage } from '../../common/decorators/http.decorators';
import { type AuthUser } from '../../common/context/tenant-context';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { toUserDto } from '../auth/auth.service';

export class UpdateProfileDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;
}

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get('me')
  async me(@CurrentUser() user: AuthUser): Promise<UserDto> {
    return toUserDto(await this.prisma.user.findUniqueOrThrow({ where: { id: user.userId } }));
  }

  @Patch('me')
  @ResponseMessage('Profile updated')
  async update(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto): Promise<UserDto> {
    const updated = await this.prisma.user.update({
      where: { id: user.userId },
      data: { name: dto.name },
    });
    await this.audit.record({
      action: 'user.profile_updated',
      entityType: 'user',
      entityId: user.userId,
    });
    return toUserDto(updated);
  }
}

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@zylvexa/contracts';
import {
  AuthThrottle,
  CurrentTenant,
  CurrentUser,
  RequirePermissions,
  TenantScoped,
  WorksWithoutSubscription,
} from '../../common/decorators/auth.decorators';
import { ResponseMessage } from '../../common/decorators/http.decorators';
import { type AuthUser, type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import {
  AcceptInvitationDto,
  AddDomainDto,
  CreateInvitationDto,
  CreateTenantDto,
  SetMemberBranchesDto,
  SetMemberRolesDto,
  UpdateMemberStatusDto,
  UpdateTenantDto,
  UpsertSettingDto,
} from './dto/tenant.dto';
import { InvitationsService } from './invitations.service';
import { MembersService } from './members.service';
import { MembershipResolver } from './membership-resolver.service';
import { TenantsService } from './tenants.service';

@ApiTags('Tenants')
@ApiBearerAuth()
@Controller('tenants')
export class TenantsController {
  constructor(
    private readonly tenants: TenantsService,
    private readonly memberships: MembershipResolver,
  ) {}

  /** Businesses the current user belongs to. */
  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.tenants.listForUser(user);
  }

  @Post()
  @ResponseMessage('Business created')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTenantDto) {
    return this.tenants.create(user, dto);
  }

  @Get('current')
  @TenantScoped()
  current(@CurrentTenant() ctx: TenantContext) {
    return this.tenants.get(ctx.tenantId);
  }

  @Patch('current')
  @RequirePermissions(PERMISSIONS.TENANT_MANAGE)
  @ResponseMessage('Business updated')
  update(@CurrentTenant() ctx: TenantContext, @Body() dto: UpdateTenantDto) {
    return this.tenants.update(ctx, dto);
  }

  @Get('current/settings')
  @TenantScoped()
  settings(@CurrentTenant() ctx: TenantContext) {
    return this.tenants.getSettings(ctx);
  }

  @Put('current/settings/:key')
  @RequirePermissions(PERMISSIONS.TENANT_MANAGE)
  @ResponseMessage('Setting saved')
  upsertSetting(
    @CurrentTenant() ctx: TenantContext,
    @Param('key') key: string,
    @Body() dto: UpsertSettingDto,
  ) {
    return this.tenants.upsertSetting(ctx, key, dto.value);
  }

  @Get('current/domains')
  @RequirePermissions(PERMISSIONS.TENANT_MANAGE)
  domains(@CurrentTenant() ctx: TenantContext) {
    return this.tenants.listDomains(ctx);
  }

  @Post('current/domains')
  @RequirePermissions(PERMISSIONS.TENANT_MANAGE)
  @ResponseMessage('Domain added; verification pending')
  addDomain(@CurrentTenant() ctx: TenantContext, @Body() dto: AddDomainDto) {
    return this.tenants.addDomain(ctx, dto);
  }

  @Post('current/domains/:id/verify')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.TENANT_MANAGE)
  @ResponseMessage('Domain verified')
  verifyDomain(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.tenants.verifyDomain(ctx, id);
  }

  @Delete('current/domains/:id')
  @RequirePermissions(PERMISSIONS.TENANT_MANAGE)
  @WorksWithoutSubscription()
  @ResponseMessage('Domain removed')
  async removeDomain(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.tenants.removeDomain(ctx, id);
    return null;
  }

  /** Path-addressed read; membership is still verified (never trust the id alone). */
  @Get(':tenantId')
  async get(@CurrentUser() user: AuthUser, @Param('tenantId', ParseUUIDPipe) tenantId: string) {
    if (!(await this.memberships.resolve(user.userId, tenantId))) {
      throw new AppException(
        'TENANT_ACCESS_DENIED',
        'You do not have access to this business',
        HttpStatus.FORBIDDEN,
      );
    }
    return this.tenants.get(tenantId);
  }
}

@ApiTags('Employees')
@ApiBearerAuth()
@Controller()
export class MembersController {
  constructor(
    private readonly members: MembersService,
    private readonly invitations: InvitationsService,
  ) {}

  @Get('members')
  @RequirePermissions(PERMISSIONS.MEMBERS_READ)
  list(@CurrentTenant() ctx: TenantContext) {
    return this.members.list(ctx);
  }

  @Patch('members/:id/status')
  @WorksWithoutSubscription()
  @RequirePermissions(PERMISSIONS.MEMBERS_MANAGE)
  @ResponseMessage('Member status updated')
  updateStatus(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMemberStatusDto,
  ) {
    return this.members.updateStatus(ctx, id, dto.status);
  }

  @Put('members/:id/roles')
  @RequirePermissions(PERMISSIONS.MEMBERS_MANAGE)
  @ResponseMessage('Member roles updated')
  setRoles(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetMemberRolesDto,
  ) {
    return this.members.setRoles(ctx, id, dto.roleIds);
  }

  @Put('members/:id/branches')
  @RequirePermissions(PERMISSIONS.MEMBERS_MANAGE)
  @ResponseMessage('Member branch access updated')
  setBranches(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetMemberBranchesDto,
  ) {
    return this.members.setBranches(ctx, id, dto.branchIds);
  }

  @Get('invitations')
  @RequirePermissions(PERMISSIONS.MEMBERS_READ)
  listInvitations(@CurrentTenant() ctx: TenantContext) {
    return this.invitations.listPending(ctx);
  }

  @Post('invitations')
  @AuthThrottle()
  @RequirePermissions(PERMISSIONS.MEMBERS_INVITE)
  @ResponseMessage('Invitation sent')
  invite(@CurrentTenant() ctx: TenantContext, @Body() dto: CreateInvitationDto) {
    return this.invitations.create(ctx, dto);
  }

  @Delete('invitations/:id')
  @WorksWithoutSubscription()
  @RequirePermissions(PERMISSIONS.MEMBERS_INVITE)
  @ResponseMessage('Invitation revoked')
  async revoke(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.invitations.revoke(ctx, id);
    return null;
  }

  /** Accepted by the invited (logged-in) user; no tenant header needed. */
  @Post('invitations/accept')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Invitation accepted')
  accept(@CurrentUser() user: AuthUser, @Body() dto: AcceptInvitationDto) {
    return this.invitations.accept(user, dto.token);
  }
}

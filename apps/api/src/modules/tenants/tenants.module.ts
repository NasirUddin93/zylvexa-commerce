import { Module } from '@nestjs/common';
import { RolesModule } from '../roles/roles.module';
import { InvitationsService } from './invitations.service';
import { MembersService } from './members.service';
import { MembershipResolver } from './membership-resolver.service';
import { MembersController, TenantsController } from './tenants.controller';
import { TenantsService } from './tenants.service';

@Module({
  imports: [RolesModule],
  controllers: [TenantsController, MembersController],
  providers: [TenantsService, MembersService, InvitationsService, MembershipResolver],
  exports: [MembershipResolver, InvitationsService, TenantsService],
})
export class TenantsModule {}

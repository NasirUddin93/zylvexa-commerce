import { Global, Module } from '@nestjs/common';
import { EntitlementsService } from './entitlements.service';

/** Global, because every module with something limited asks it. Knows nothing about paying. */
@Global()
@Module({ providers: [EntitlementsService], exports: [EntitlementsService] })
export class EntitlementsModule {}

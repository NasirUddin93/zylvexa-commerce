import { Injectable } from '@nestjs/common';
import { hkdfSync } from 'node:crypto';
import { ProviderUnavailableError } from '../common/errors/provider-unavailable.error';
import { decryptSecret, encryptSecret } from '../common/utils/crypto';
import { AppConfigService } from './app-config.service';

/** Encrypts the passwords that businesses give us for their own accounts at other companies. */
@Injectable()
export class SecretsService {
  constructor(private readonly config: AppConfigService) {}

  /** Why nothing can be encrypted on this server, or null. */
  get unavailable(): string | null {
    return this.key()
      ? null
      : 'This server is not set up for it: CREDENTIALS_ENCRYPTION_KEY is missing';
  }

  /** `context` says whose secret it is; the same one is needed to read it. */
  encrypt(plain: string, context: string): string {
    const key = this.key();
    if (!key) throw new Error('CREDENTIALS_ENCRYPTION_KEY is missing');
    return encryptSecret(plain, key, context);
  }

  decrypt(stored: string, context: string): string {
    try {
      return decryptSecret(stored, this.key()!, context);
    } catch {
      throw new ProviderUnavailableError(
        'The saved password cannot be read. Enter it again in the settings',
      );
    }
  }

  private key(): Buffer | null {
    const key = this.config.get('CREDENTIALS_ENCRYPTION_KEY');
    if (key) return Buffer.from(key, 'base64');
    if (this.config.get('NODE_ENV') !== 'development') return null;
    // On a developer's computer the settings work without preparing anything.
    const secret = this.config.get('JWT_ACCESS_SECRET');
    return Buffer.from(hkdfSync('sha256', secret, '', 'credentials-encryption', 32));
  }
}

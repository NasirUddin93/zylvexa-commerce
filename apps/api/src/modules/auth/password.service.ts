import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';

/** OWASP-recommended Argon2id parameters (19 MiB memory, 2 iterations, 1 lane). */
const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

@Injectable()
export class PasswordService {
  /** Pre-computed hash used to equalize timing when the account does not exist. */
  private dummyHash?: Promise<string>;

  hash(password: string): Promise<string> {
    return argon2.hash(password, ARGON2_OPTIONS);
  }

  async verify(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  needsRehash(hash: string): boolean {
    return argon2.needsRehash(hash, ARGON2_OPTIONS);
  }

  /** Spends the same work as a real verification so response time does not reveal unknown emails. */
  async verifyDummy(password: string): Promise<void> {
    this.dummyHash ??= this.hash('zylvexa-timing-equalizer-password-1');
    await this.verify(await this.dummyHash, password);
  }
}

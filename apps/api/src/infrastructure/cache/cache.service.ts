import { Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { sha256 } from '../../common/utils/crypto';
import { InjectRedis } from '../redis/redis.module';

/**
 * Tenant-scoped read-through cache. Redis is only a cache here: every value can be rebuilt
 * from PostgreSQL. Invalidation bumps a per-tenant namespace version instead of scanning keys.
 */
@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);

  constructor(@InjectRedis() private readonly redis: Redis) {}

  static tenantKey(tenantId: string, ...parts: string[]): string {
    return `tenant:${tenantId}:${parts.join(':')}`;
  }

  static hash(value: unknown): string {
    return sha256(JSON.stringify(value)).slice(0, 16);
  }

  async namespaceVersion(tenantId: string, namespace: string): Promise<string> {
    try {
      return (await this.redis.get(CacheService.tenantKey(tenantId, namespace, 'version'))) ?? '0';
    } catch {
      return 'unavailable';
    }
  }

  async invalidateNamespace(tenantId: string, namespace: string): Promise<void> {
    try {
      await this.redis.incr(CacheService.tenantKey(tenantId, namespace, 'version'));
    } catch (err) {
      this.logger.warn(`Cache invalidation failed: ${(err as Error).message}`);
    }
  }

  /** Returns the cached value or computes, stores and returns it. Cache failures never fail the request. */
  async getOrSet<T>(key: string, ttlSeconds: number, compute: () => Promise<T>): Promise<T> {
    try {
      const hit = await this.redis.get(key);
      if (hit !== null) return JSON.parse(hit) as T;
    } catch (err) {
      this.logger.warn(`Cache read failed: ${(err as Error).message}`);
      return compute();
    }
    const value = await compute();
    try {
      await this.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch (err) {
      this.logger.warn(`Cache write failed: ${(err as Error).message}`);
    }
    return value;
  }
}

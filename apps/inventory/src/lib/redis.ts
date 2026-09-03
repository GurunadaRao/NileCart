import { Redis } from 'ioredis';
import { config } from '../config.js';

let client: InstanceType<typeof Redis> | null = null;

export function getRedis(): InstanceType<typeof Redis> | null {
  if (client) return client;
  try {
    client = new Redis(config.redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableReadyCheck: true,
      retryStrategy: () => null,
    });
    client.on('error', (e: Error) => console.warn('[redis] error', e.message));
    client.connect().catch(() => console.warn('[redis] connect failed, hot-SKU gate disabled'));
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.warn('[redis] init failed', msg);
    client = null;
  }
  return client;
}

export async function isRedisReady(): Promise<boolean> {
  const c = getRedis();
  return !!c && c.status === 'ready';
}

const key = (sku: string) => `inv:hot:${sku}`;

/** Cached available count, or null if not warmed (gate skipped). */
export async function hotAvailable(sku: string): Promise<number | null> {
  const c = getRedis();
  if (c && c.status === 'ready') {
    try {
      const v = await c.get(key(sku));
      return v === null ? null : parseInt(v, 10);
    } catch {}
  }
  return null;
}

/** Set the authoritative available count (called after every PG mutation). */
export async function warmHot(sku: string, available: number): Promise<void> {
  const c = getRedis();
  if (c && c.status === 'ready') {
    try {
      await c.set(key(sku), String(available));
      return;
    } catch {}
  }
}

export async function deleteHot(sku: string): Promise<void> {
  const c = getRedis();
  if (c && c.status === 'ready') {
    try {
      await c.del(key(sku));
    } catch {}
  }
}

import { Redis } from 'ioredis';
import { config } from '../config.js';

let client: InstanceType<typeof Redis> | null = null;
const memoryFallback = new Map<string, { value: string; exp: number }>();

export function getRedis(): InstanceType<typeof Redis> | null {
  if (client) return client;
  try {
    client = new Redis(config.redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableReadyCheck: true,
      retryStrategy: () => null,
    });
    client.on('error', (e: Error) => {
      console.warn('[redis] error', e.message);
    });
    client.connect().catch(() => {
      console.warn('[redis] connect failed, using memory fallback');
    });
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

export async function redisSetEx(key: string, seconds: number, value: string) {
  const c = getRedis();
  if (c && c.status === 'ready') {
    try {
      await c.set(key, value, 'EX', seconds);
      return;
    } catch {}
  }
  memoryFallback.set(key, { value, exp: Date.now() + seconds * 1000 });
}

export async function redisGet(key: string): Promise<string | null> {
  const c = getRedis();
  if (c && c.status === 'ready') {
    try {
      return await c.get(key);
    } catch {}
  }
  const v = memoryFallback.get(key);
  if (!v) return null;
  if (Date.now() > v.exp) {
    memoryFallback.delete(key);
    return null;
  }
  return v.value;
}

export async function redisDel(key: string) {
  const c = getRedis();
  if (c && c.status === 'ready') {
    try {
      await c.del(key);
      return;
    } catch {}
  }
  memoryFallback.delete(key);
}

export async function redisKeys(pattern: string): Promise<string[]> {
  const c = getRedis();
  if (c && c.status === 'ready') {
    try {
      const keys: string[] = [];
      let cursor = '0';
      do {
        const [next, found] = await c.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
        cursor = next;
        keys.push(...found);
      } while (cursor !== '0');
      return keys;
    } catch {}
  }
  return [...memoryFallback.keys()].filter((k) => k.match(pattern.replace(/\*/g, '.*')));
}

export async function redisTtl(key: string): Promise<number> {
  const c = getRedis();
  if (c && c.status === 'ready') {
    try {
      return await c.ttl(key);
    } catch {}
  }
  const v = memoryFallback.get(key);
  if (!v) return -2;
  return Math.max(0, Math.floor((v.exp - Date.now()) / 1000));
}

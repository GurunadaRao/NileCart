import { Kafka, type Consumer } from 'kafkajs';
import { config } from '../config.js';
import { getRedis, redisKeys } from '../lib/redis.js';
import { loadCart, saveCart, type Cart } from '../lib/cartStore.js';

/**
 * Price-sync worker: consumes Catalog events and refreshes cart item
 * price/name snapshots so the cart never serves stale prices (FR-CAT-011).
 * Tolerant of broker/Redis outage — exits cleanly if it cannot connect.
 */
async function main() {
  const redis = getRedis();
  if (!redis) {
    console.error('[cart-consumer] redis unavailable, aborting');
    process.exit(1);
  }

  const kafka = new Kafka({
    clientId: 'cart-price-sync',
    brokers: config.kafkaBrokers,
    retry: { initialRetryTime: 500, retries: 3 },
  });
  const consumer: Consumer = kafka.consumer({ groupId: 'cart-price-sync' });

  try {
    await consumer.connect();
    await consumer.subscribe({ topic: 'catalog.events', fromBeginning: false });
  } catch (e: any) {
    console.error('[cart-consumer] kafka unavailable, aborting:', e.message);
    process.exit(1);
  }

  console.log('[cart-consumer] subscribed to catalog.events');
  await consumer.run({
    eachMessage: async ({ message }) => {
      if (!message.value) return;
      let evt: any;
      try {
        evt = JSON.parse(message.value.toString());
      } catch {
        return;
      }
      const p = evt?.payload?.product ?? evt?.payload;
      const sku = p?.sku;
      if (!sku) return;
      const price = typeof p.price === 'number' ? p.price : undefined;
      const name = p.name;
      const currency = p.currency;
      const image = p.image;

      const keys = await redisKeys('cart:*');
      for (const key of keys) {
        const cart: Cart | null = await loadCart(key);
        if (!cart) continue;
        let changed = false;
        for (const item of cart.items) {
          if (item.sku === sku) {
            if (price !== undefined) item.price = price;
            if (typeof name === 'string') item.name = name;
            if (typeof currency === 'string') item.currency = currency;
            if (typeof image === 'string') item.image = image;
            changed = true;
          }
        }
        if (changed) await saveCart(key, cart);
      }
    },
  });

  const shutdown = async () => {
    await consumer.disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((e) => {
  console.error('[cart-consumer] fatal', e);
  process.exit(1);
});

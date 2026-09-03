import { createConsumer } from '../src/lib/kafka.js';
import { config } from '../src/config.js';
import { listProducts } from '../src/lib/db.js';
import { indexProduct, deleteIndexedProduct, createIndex, isOsReady } from '../src/lib/opensearch.js';
import { toIndexedDoc } from '../src/modules/catalog/catalog.service.js';

async function bootstrapReadModel() {
  if (!(await isOsReady())) {
    console.warn('[consumer] OpenSearch unavailable; skipping bootstrap sync.');
    return;
  }
  await createIndex();
  let cursor: string | undefined;
  let total = 0;
  do {
    const { items, nextCursor } = await listProducts({ limit: 100, cursor });
    for (const row of items) {
      await indexProduct(toIndexedDoc(row));
      total++;
    }
    cursor = nextCursor || undefined;
  } while (cursor);
  console.log(`[consumer] bootstrapped read model with ${total} products`);
}

async function main() {
  await bootstrapReadModel();
  const consumer = await createConsumer('catalog-read-model');
  try {
    await consumer.connect();
    await consumer.subscribe({ topic: config.kafkaTopic, fromBeginning: true });
    console.log(`[consumer] subscribed to ${config.kafkaTopic}`);
    await consumer.run({
      eachMessage: async ({ message }) => {
        if (!message.value) return;
        try {
          const event = JSON.parse(message.value.toString());
          const p = event.type === 'catalog.product.deleted' ? event.product : event.product;
          if (event.type === 'catalog.product.deleted') {
            await deleteIndexedProduct(p.id);
            console.log(`[consumer] removed ${p.id} from read model`);
          } else {
            await indexProduct(p);
            console.log(`[consumer] indexed ${p.id} (${event.type})`);
          }
        } catch (e: any) {
          console.warn('[consumer] failed to process message:', e.message);
        }
      },
    });
  } catch (e: any) {
    console.warn('[consumer] Kafka unavailable, running in bootstrap-only mode:', e.message);
    // Keep process alive so it can be retried, but exit if OS also down.
    if (!(await isOsReady())) process.exit(1);
  }
}

main().catch((e) => {
  console.error('[consumer] fatal', e);
  process.exit(1);
});

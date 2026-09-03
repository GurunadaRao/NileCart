import { config } from '../config.js';
import { isDbReady } from '../lib/db.js';
import { getProducer } from '../lib/kafka.js';
import { getStore } from '../modules/order/order.store.js';
import { recoverStuckSagas } from '../modules/order/saga.js';

/**
 * Order worker (FR-ORD-004 / FR-ORD-009):
 *  - relay: drains the transactional outbox → Kafka (exactly-once-ish via published flag)
 *  - recovery: resumes stuck sagas from their last completed step
 */
async function main() {
  if (!(await isDbReady())) {
    console.error('[worker] database unavailable, aborting');
    process.exit(1);
  }
  const producer = await getProducer().catch(() => null);
  if (!producer) {
    console.error('[worker] kafka unavailable, aborting (outbox relay needs kafka)');
    process.exit(1);
  }
  const store = await getStore();
  console.log('[worker] running (relay every', config.relayIntervalMs, 'ms, recovery every', config.sagaStuckMs, 'ms)');

  const relay = async () => {
    try {
      const batch = await store.getUnpublishedOutbox(100);
      for (const row of batch) {
        try {
          await producer.send({
            topic: config.kafkaTopic,
            messages: [
              {
                key: row.aggregate_id,
                value: JSON.stringify({ event_type: row.event_type, timestamp: new Date().toISOString(), payload: row.payload }),
              },
            ],
          });
          await store.markPublished([row.id]);
        } catch {
          break; // keep remaining unpublished for next tick
        }
      }
    } catch (e: any) {
      console.warn('[worker] relay error', e.message);
    }
  };

  const recover = async () => {
    try {
      const before = new Date(Date.now() - config.sagaStuckMs);
      const n = await recoverStuckSagas(before);
      if (n) console.log(`[worker] resumed ${n} stuck saga(s)`);
    } catch (e: any) {
      console.warn('[worker] recovery error', e.message);
    }
  };

  await relay();
  await recover();
  setInterval(relay, config.relayIntervalMs);
  setInterval(recover, config.sagaStuckMs);

  const shutdown = async () => {
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((e) => {
  console.error('[worker] fatal', e);
  process.exit(1);
});

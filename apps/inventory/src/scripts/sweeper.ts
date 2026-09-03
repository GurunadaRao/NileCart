import { config } from '../config.js';
import { isDbReady } from '../lib/db.js';
import { inventoryService } from '../modules/inventory/inventory.service.js';
import { getProducer } from '../lib/kafka.js';

/**
 * Background worker (FR-INV-005 / FR-INV-006):
 *  - periodically releases expired reservations
 *  - periodically reconciles the Redis hot cache from the authoritative store
 * Exits cleanly if the database is unreachable so the orchestrator can restart it.
 */
async function main() {
  if (!(await isDbReady())) {
    console.error('[sweeper] database unavailable, aborting');
    process.exit(1);
  }
  getProducer().catch(() => {});
  console.log('[sweeper] running (sweep every', config.sweepIntervalMs, 'ms)');

  const tick = async () => {
    try {
      const released = await inventoryService.sweepExpired();
      if (released) console.log(`[sweeper] released ${released} expired reservation(s)`);
      await inventoryService.reconcile();
    } catch (e: any) {
      console.warn('[sweeper] tick error', e.message);
    }
  };

  await tick();
  const timer = setInterval(tick, config.sweepIntervalMs);

  const shutdown = async () => {
    clearInterval(timer);
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((e) => {
  console.error('[sweeper] fatal', e);
  process.exit(1);
});

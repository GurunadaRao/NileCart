import { buildApp } from './app.js';
import { config } from './config.js';
import { getProducer, disconnectKafka } from './lib/kafka.js';

async function main() {
  const app = await buildApp();
  try {
    await app.listen({ port: config.port, host: config.host });
    console.log(`[catalog] listening on ${config.host}:${config.port}`);
  } catch (e) {
    app.log.error(e);
    process.exit(1);
  }
  // Connect Kafka producer lazily; events buffer if the broker is down.
  getProducer().catch(() => {});
}

async function shutdown() {
  await disconnectKafka();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

main();

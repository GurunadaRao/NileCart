import { buildApp } from './app.js';
import { config } from './config.js';
import { disconnectKafka, getProducer } from './lib/kafka.js';

async function main() {
  const app = await buildApp();
  await app.listen({ port: config.port, host: config.host });
  console.log(`[cart] listening on ${config.host}:${config.port}`);

  // warm the Kafka producer (non-fatal if broker is down)
  getProducer().catch(() => {});

  const shutdown = async (sig: string) => {
    console.log(`[cart] ${sig} received, shutting down`);
    await app.close();
    await disconnectKafka();
    process.exit(0);
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((e) => {
  console.error('[cart] fatal', e);
  process.exit(1);
});

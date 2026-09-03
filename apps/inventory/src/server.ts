import { buildApp } from './app.js';
import { config } from './config.js';
import { migrate } from './db/migrate.js';
import { disconnectKafka, getProducer } from './lib/kafka.js';

async function main() {
  await migrate().catch((e) => console.warn('[migrate] skipped:', e.message));
  const app = await buildApp();
  await app.listen({ port: config.port, host: config.host });
  console.log(`[inventory] listening on ${config.host}:${config.port}`);

  getProducer().catch(() => {});

  const shutdown = async (sig: string) => {
    console.log(`[inventory] ${sig} received, shutting down`);
    await app.close();
    await disconnectKafka();
    process.exit(0);
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((e) => {
  console.error('[inventory] fatal', e);
  process.exit(1);
});

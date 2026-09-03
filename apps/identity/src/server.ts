import { buildApp } from './app.js';
import { config } from './config.js';

const app = await buildApp();

try {
  await app.listen({ port: config.port, host: config.host });
  console.log(`[identity] listening on http://${config.host}:${config.port}`);
  console.log(`[identity] JWKS http://${config.host}:${config.port}/.well-known/jwks.json`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}

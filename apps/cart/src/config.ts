import 'dotenv/config';

export const config = {
  port: parseInt(process.env.PORT || '3003', 10),
  host: process.env.HOST || '0.0.0.0',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6380',
  cartTtlSeconds: parseInt(process.env.CART_TTL_SECONDS || '2592000', 10), // 30 days
  catalogUrl: process.env.CATALOG_URL || 'http://localhost:3002',
  kafkaBrokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(',').map((s) => s.trim()),
  kafkaTopic: process.env.KAFKA_TOPIC || 'cart.events',
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  // Identity header injected by the API gateway (SRS §3.1: internal services trust it).
  userHeader: process.env.USER_HEADER || 'x-user-id',
  roleHeader: process.env.ROLE_HEADER || 'x-user-role',
};

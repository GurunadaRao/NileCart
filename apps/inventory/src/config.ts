import 'dotenv/config';

export const config = {
  port: parseInt(process.env.PORT || '3004', 10),
  host: process.env.HOST || '0.0.0.0',
  databaseUrl:
    process.env.DATABASE_URL || 'postgres://nilecaer:password123@localhost:5440/nilecaer_db',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6380',
  reservationTtlMs: parseInt(process.env.RESERVATION_TTL_MS || '900000', 10), // 15 min
  sweepIntervalMs: parseInt(process.env.SWEEP_INTERVAL_MS || '30000', 10),
  kafkaBrokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(',').map((s) => s.trim()),
  kafkaTopic: process.env.KAFKA_TOPIC || 'inventory.events',
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
};

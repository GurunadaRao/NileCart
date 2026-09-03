import 'dotenv/config';

export const config = {
  port: parseInt(process.env.PORT || '3005', 10),
  host: process.env.HOST || '0.0.0.0',
  databaseUrl:
    process.env.DATABASE_URL || 'postgres://nilecaer:password123@localhost:5440/nilecaer_db',
  inventoryUrl: process.env.INVENTORY_URL || 'http://localhost:3004',
  paymentUrl: process.env.PAYMENT_URL || '',
  kafkaBrokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(',').map((s) => s.trim()),
  kafkaTopic: process.env.KAFKA_TOPIC || 'order.events',
  sagaStuckMs: parseInt(process.env.SAGA_STUCK_MS || '120000', 10),
  relayIntervalMs: parseInt(process.env.RELAY_INTERVAL_MS || '5000', 10),
  // Identity header injected by the API gateway (SRS §3.1).
  userHeader: process.env.USER_HEADER || 'x-user-id',
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
};

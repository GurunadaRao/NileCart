import { Kafka, type Producer } from 'kafkajs';
import { config } from '../config.js';

let producer: Producer | null = null;
let connected = false;
const outboxQueue: { topic: string; messages: { key: string; value: string }[] }[] = [];

export function getKafka(): Kafka {
  return new Kafka({
    clientId: 'order-service',
    brokers: config.kafkaBrokers,
    connectionTimeout: 2000,
    requestTimeout: 3000,
    retry: { initialRetryTime: 300, retries: 2 },
  });
}

export async function getProducer(): Promise<Producer | null> {
  if (producer && connected) return producer;
  try {
    const k = getKafka();
    producer = k.producer({ idempotent: true });
    await producer.connect();
    connected = true;
    if (outboxQueue.length) {
      for (const batch of outboxQueue) await producer.send(batch);
      outboxQueue.length = 0;
    }
    console.log('[kafka] producer connected');
  } catch (e: any) {
    console.warn('[kafka] producer unavailable, events buffered:', e.message);
    connected = false;
    producer = null;
  }
  return producer;
}

export async function publishEvent(type: string, payload: any): Promise<void> {
  const message = {
    key: payload.orderId || payload.aggregate_id || 'order',
    value: JSON.stringify({ event_type: type, timestamp: new Date().toISOString(), payload }),
  };
  const producer = await getProducer();
  if (producer) {
    try {
      await producer.send({ topic: config.kafkaTopic, messages: [message] });
      return;
    } catch (e: any) {
      console.warn('[kafka] publish failed, buffering:', e.message);
      connected = false;
    }
  }
  outboxQueue.push({ topic: config.kafkaTopic, messages: [message] });
}

export async function disconnectKafka(): Promise<void> {
  if (producer && connected) {
    await producer.disconnect();
    connected = false;
    producer = null;
  }
}

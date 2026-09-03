import { Kafka, type Producer, type Consumer } from 'kafkajs';
import { config } from '../config.js';

let producer: Producer | null = null;
let connected = false;
const outbox: { topic: string; messages: { key: string; value: string }[] }[] = [];

export function getKafka(): Kafka {
  return new Kafka({
    clientId: 'catalog-service',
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
    // Flush any events buffered while Kafka was unavailable.
    if (outbox.length) {
      for (const batch of outbox) await producer.send(batch);
      outbox.length = 0;
    }
    console.log('[kafka] producer connected');
  } catch (e: any) {
    console.warn('[kafka] producer unavailable, events buffered:', e.message);
    connected = false;
    producer = null;
  }
  return producer;
}

export async function publishEvent(type: string, product: any): Promise<void> {
  const payload = {
    type,
    product,
    timestamp: new Date().toISOString(),
  };
  const message = { key: product.id, value: JSON.stringify(payload) };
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
  // Buffer when Kafka is down so events are not lost (flushed on reconnect).
  outbox.push({ topic: config.kafkaTopic, messages: [message] });
}

export async function disconnectKafka(): Promise<void> {
  if (producer && connected) {
    await producer.disconnect();
    connected = false;
    producer = null;
  }
}

export async function createConsumer(groupId: string): Promise<Consumer> {
  const k = getKafka();
  const consumer = k.consumer({ groupId });
  return consumer;
}

import { randomUUID } from 'node:crypto';
import { config } from '../config.js';

export interface ReserveResult {
  sku: string;
  reservationId: string;
  quantity: number;
}
export interface ChargeResult {
  chargeId: string;
  status: 'succeeded' | 'failed';
}

export interface DownstreamClients {
  reserveInventory(
    orderId: string,
    items: { sku: string; quantity: number }[],
  ): Promise<ReserveResult[]>;
  releaseInventory(items: { sku: string; reservationId: string }[]): Promise<void>;
  chargePayment(input: {
    orderId: string;
    userId: string;
    amount: number;
    currency: string;
  }): Promise<ChargeResult>;
  refundPayment(input: { chargeId: string; orderId: string }): Promise<void>;
}

async function httpPost(url: string, body: any): Promise<any> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) throw Object.assign(new Error(data.error || `downstream ${res.status}`), { statusCode: res.status });
  return data;
}

function makeHttpClients(): DownstreamClients {
  return {
    async reserveInventory(orderId, items) {
      const results: ReserveResult[] = [];
      for (const it of items) {
        const data = await httpPost(
          `${config.inventoryUrl}/api/v1/inventory/${encodeURIComponent(it.sku)}/reserve`,
          { quantity: it.quantity, orderId },
        );
        results.push({ sku: it.sku, reservationId: data.reservation.id, quantity: it.quantity });
      }
      return results;
    },
    async releaseInventory(items) {
      await Promise.allSettled(
        items.map((it) =>
          httpPost(`${config.inventoryUrl}/api/v1/inventory/${encodeURIComponent(it.sku)}/release`, {
            reservationId: it.reservationId,
          }),
        ),
      );
    },
    async chargePayment(input) {
      if (!config.paymentUrl) {
        // Deterministic mock (FR-PAY-007 provider mock). Succeeds unless injected.
        if (process.env.INJECT_PAYMENT_FAILURE === '1') {
          return { chargeId: randomUUID(), status: 'failed' };
        }
        return { chargeId: randomUUID(), status: 'succeeded' };
      }
      const data = await httpPost(`${config.paymentUrl}/api/v1/payments/charge`, input);
      return { chargeId: data.chargeId, status: data.status };
    },
    async refundPayment(input) {
      if (!config.paymentUrl) return; // mock: nothing to refund
      await httpPost(`${config.paymentUrl}/api/v1/payments/refund`, input);
    },
  };
}

let clients: DownstreamClients = makeHttpClients();

export function setClients(c: DownstreamClients) {
  clients = c;
}
export function getClients(): DownstreamClients {
  return clients;
}

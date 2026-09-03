import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { redisGet, redisSetEx, redisDel } from './redis.js';

export interface CartItem {
  sku: string;
  name: string;
  price: number;
  currency: string;
  quantity: number;
  attributes?: Record<string, any>;
  image?: string;
  addedAt: string;
}

export interface Cart {
  id: string; // cartId (guest) or `u:${userId}`
  ownerId: string; // userId when authenticated, else guest cartId
  items: CartItem[];
  createdAt: string;
  updatedAt: string;
}

export interface CartIdentity {
  userId?: string;
  guestId?: string;
}

export function resolveCartKey(identity: CartIdentity): { key: string; ownerId: string } {
  if (identity.userId) {
    return { key: `cart:user:${identity.userId}`, ownerId: identity.userId };
  }
  const guestId = identity.guestId || randomUUID();
  return { key: `cart:guest:${guestId}`, ownerId: guestId };
}

export function newCart(ownerId: string): Cart {
  const now = new Date().toISOString();
  return { id: ownerId, ownerId, items: [], createdAt: now, updatedAt: now };
}

export async function loadCart(key: string): Promise<Cart | null> {
  const raw = await redisGet(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Cart;
  } catch {
    return null;
  }
}

export async function saveCart(key: string, cart: Cart): Promise<void> {
  cart.updatedAt = new Date().toISOString();
  await redisSetEx(key, config.cartTtlSeconds, JSON.stringify(cart));
}

export async function deleteCart(key: string): Promise<void> {
  await redisDel(key);
}

import {
  resolveCartKey,
  loadCart,
  saveCart,
  deleteCart,
  newCart,
  type Cart,
  type CartItem,
  type CartIdentity,
} from '../../lib/cartStore.js';
import { resolveProduct } from '../../lib/catalog.js';
import { publishEvent } from '../../lib/kafka.js';
import type { AddItemInput, UpdateItemInput } from './cart.schema.js';

export interface CartTotals {
  itemCount: number;
  subtotal: number;
  currency: string;
}

export const cartService = {
  async get(identity: CartIdentity): Promise<Cart> {
    const { key } = resolveCartKey(identity);
    const existing = await loadCart(key);
    return existing ?? newCart(resolveCartKey(identity).ownerId);
  },

  async addItem(identity: CartIdentity, input: AddItemInput): Promise<Cart> {
    const { key, ownerId } = resolveCartKey(identity);
    const cart = (await loadCart(key)) ?? newCart(ownerId);

    let name = input.name;
    let price = input.price;
    let currency = input.currency;
    let attributes = input.attributes;
    let image = input.image;

    if (name === undefined || price === undefined) {
      const resolved = await resolveProduct(input.sku);
      name = name ?? resolved?.name;
      price = price ?? resolved?.price;
      currency = currency ?? resolved?.currency ?? 'USD';
      attributes = attributes ?? resolved?.attributes;
      image = image ?? resolved?.image;
    }
    currency = currency ?? 'USD';

    if (name === undefined || price === undefined) {
      throw Object.assign(
        new Error('Product details unavailable (catalog unreachable and not provided)'),
        { statusCode: 502 },
      );
    }

    const existing = cart.items.find((i) => i.sku === input.sku);
    if (existing) {
      existing.quantity += input.quantity;
      existing.name = name;
      existing.price = price;
      existing.currency = currency;
      existing.attributes = attributes;
      existing.image = image;
    } else {
      const item: CartItem = {
        sku: input.sku,
        name,
        price,
        currency,
        quantity: input.quantity,
        attributes,
        image,
        addedAt: new Date().toISOString(),
      };
      cart.items.push(item);
    }

    await saveCart(key, cart);
    await publishEvent('CartUpdated', { ownerId, cartId: cart.id, items: cart.items.length });
    return cart;
  },

  async updateItem(identity: CartIdentity, sku: string, input: UpdateItemInput): Promise<Cart> {
    const { key, ownerId } = resolveCartKey(identity);
    const cart = (await loadCart(key)) ?? newCart(ownerId);
    const item = cart.items.find((i) => i.sku === sku);
    if (!item) throw Object.assign(new Error('Item not in cart'), { statusCode: 404 });
    item.quantity = input.quantity;
    await saveCart(key, cart);
    await publishEvent('CartUpdated', { ownerId, cartId: cart.id, items: cart.items.length });
    return cart;
  },

  async removeItem(identity: CartIdentity, sku: string): Promise<Cart> {
    const { key, ownerId } = resolveCartKey(identity);
    const cart = (await loadCart(key)) ?? newCart(ownerId);
    cart.items = cart.items.filter((i) => i.sku !== sku);
    await saveCart(key, cart);
    await publishEvent('CartUpdated', { ownerId, cartId: cart.id, items: cart.items.length });
    return cart;
  },

  async clear(identity: CartIdentity): Promise<void> {
    const { key, ownerId } = resolveCartKey(identity);
    await deleteCart(key);
    await publishEvent('CartCleared', { ownerId });
  },

  async merge(userId: string, guestCartId: string): Promise<Cart> {
    const userKey = `cart:user:${userId}`;
    const guestKey = `cart:guest:${guestCartId}`;
    const userCart = (await loadCart(userKey)) ?? newCart(userId);
    const guestCart = await loadCart(guestKey);

    if (guestCart && guestCart.items.length) {
      for (const gItem of guestCart.items) {
        const existing = userCart.items.find((i) => i.sku === gItem.sku);
        if (existing) {
          existing.quantity += gItem.quantity;
        } else {
          userCart.items.push({ ...gItem });
        }
      }
      await deleteCart(guestKey);
    }

    await saveCart(userKey, userCart);
    await publishEvent('CartMerged', {
      ownerId: userId,
      cartId: userCart.id,
      mergedFrom: guestCartId,
      items: userCart.items.length,
    });
    return userCart;
  },

  totals(cart: Cart): CartTotals {
    const itemCount = cart.items.reduce((n, i) => n + i.quantity, 0);
    const subtotal = cart.items.reduce((s, i) => s + i.price * i.quantity, 0);
    const currency = cart.items[0]?.currency || 'USD';
    return { itemCount, subtotal: Math.round(subtotal * 100) / 100, currency };
  },
};

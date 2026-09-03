import { describe, it, expect, beforeEach } from 'vitest';
import { cartService } from './cart.service.js';
import { deleteCart, resolveCartKey } from '../../lib/cartStore.js';

const GUEST = { guestId: 'guest-test' };
const USER = { userId: 'user-test' };

beforeEach(async () => {
  const g = resolveCartKey(GUEST);
  const u = resolveCartKey(USER);
  await deleteCart(g.key);
  await deleteCart(u.key);
});

describe('cart.service', () => {
  it('adds an item and computes totals', async () => {
    const cart = await cartService.addItem(GUEST, {
      sku: 'A-1',
      quantity: 2,
      name: 'Widget',
      price: 10,
      currency: 'USD',
    });
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0].quantity).toBe(2);
    const totals = cartService.totals(cart);
    expect(totals.itemCount).toBe(2);
    expect(totals.subtotal).toBe(20);
  });

  it('merges quantity when same sku added twice', async () => {
    await cartService.addItem(GUEST, { sku: 'A-1', quantity: 1, name: 'W', price: 5 });
    const cart = await cartService.addItem(GUEST, { sku: 'A-1', quantity: 3, name: 'W', price: 5 });
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0].quantity).toBe(4);
  });

  it('updates item quantity', async () => {
    await cartService.addItem(GUEST, { sku: 'A-1', quantity: 1, name: 'W', price: 5 });
    const cart = await cartService.updateItem(GUEST, 'A-1', { quantity: 9 });
    expect(cart.items[0].quantity).toBe(9);
  });

  it('removes an item', async () => {
    await cartService.addItem(GUEST, { sku: 'A-1', quantity: 1, name: 'W', price: 5 });
    await cartService.addItem(GUEST, { sku: 'A-2', quantity: 1, name: 'X', price: 5 });
    const cart = await cartService.removeItem(GUEST, 'A-1');
    expect(cart.items.map((i) => i.sku)).toEqual(['A-2']);
  });

  it('clears the cart', async () => {
    await cartService.addItem(GUEST, { sku: 'A-1', quantity: 1, name: 'W', price: 5 });
    await cartService.clear(GUEST);
    const cart = await cartService.get(GUEST);
    expect(cart.items).toHaveLength(0);
  });

  it('merges a guest cart into a user cart', async () => {
    await cartService.addItem(GUEST, { sku: 'A-1', quantity: 2, name: 'W', price: 5 });
    await cartService.addItem(USER, { sku: 'A-1', quantity: 1, name: 'W', price: 5 });
    const merged = await cartService.merge(USER.userId!, 'guest-test');
    expect(merged.items).toHaveLength(1);
    expect(merged.items[0].quantity).toBe(3);
    const guestCart = await cartService.get(GUEST);
    expect(guestCart.items).toHaveLength(0);
  });

  it('rejects add when product details are unavailable', async () => {
    await expect(cartService.addItem(GUEST, { sku: 'missing', quantity: 1 })).rejects.toMatchObject({
      statusCode: 502,
    });
  });
});

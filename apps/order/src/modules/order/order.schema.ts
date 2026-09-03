import { z } from 'zod';

export const createOrderSchema = z.object({
  idempotencyKey: z.string().max(128).optional(),
  currency: z.string().length(3).optional(),
  items: z
    .array(
      z.object({
        sku: z.string().min(1).max(64),
        name: z.string().max(256).optional(),
        quantity: z.number().int().min(1).max(999),
        unitPrice: z.number().nonnegative().max(1_000_000),
      }),
    )
    .min(1)
    .max(50),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;

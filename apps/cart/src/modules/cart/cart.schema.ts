import { z } from 'zod';

export const addItemSchema = z.object({
  sku: z.string().min(1).max(64),
  quantity: z.number().int().min(1).max(999).default(1),
  name: z.string().max(256).optional(),
  price: z.number().nonnegative().max(1_000_000).optional(),
  currency: z.string().length(3).optional(),
  attributes: z.record(z.any()).optional(),
  image: z.string().max(512).optional(),
});

export const updateItemSchema = z.object({
  quantity: z.number().int().min(1).max(999),
});

export const mergeSchema = z.object({
  guestCartId: z.string().min(1).max(64),
});

export type AddItemInput = z.infer<typeof addItemSchema>;
export type UpdateItemInput = z.infer<typeof updateItemSchema>;
export type MergeInput = z.infer<typeof mergeSchema>;

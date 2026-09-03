import { z } from 'zod';

export const upsertSchema = z.object({
  sku: z.string().min(1).max(64),
  available: z.number().int().min(0).max(10_000_000),
  reserved: z.number().int().min(0).max(10_000_000).optional().default(0),
});

export const reserveSchema = z.object({
  quantity: z.number().int().min(1).max(9999),
  orderId: z.string().max(64).optional(),
  ttlMs: z.number().int().min(1000).max(3_600_000).optional(),
});

export const commitSchema = z.object({
  reservationId: z.string().uuid(),
});

export const releaseSchema = z.object({
  reservationId: z.string().uuid(),
});

export type UpsertInput = z.infer<typeof upsertSchema>;
export type ReserveInput = z.infer<typeof reserveSchema>;
export type CommitInput = z.infer<typeof commitSchema>;
export type ReleaseInput = z.infer<typeof releaseSchema>;

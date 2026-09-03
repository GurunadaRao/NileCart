import { z } from 'zod';

export const createProductSchema = z.object({
  sku: z.string().min(1).max(64),
  name: z.string().min(1).max(256),
  description: z.string().max(4000).optional().default(''),
  category: z.string().min(1).max(128),
  categoryPath: z.string().max(512).optional().default(''),
  brand: z.string().min(1).max(128),
  price: z.number().nonnegative().max(1_000_000),
  currency: z.string().length(3).default('USD'),
  rating: z.number().min(0).max(5).default(0),
  reviewCount: z.number().int().nonnegative().default(0),
  inStock: z.boolean().default(true),
  stockQty: z.number().int().nonnegative().default(0),
  attributes: z.record(z.any()).default({}),
  tags: z.array(z.string()).default([]),
});

export const updateProductSchema = createProductSchema.partial().omit({ sku: true });

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const searchQuerySchema = z.object({
  q: z.string().max(200).optional(),
  category: z.string().max(128).optional(),
  brand: z.string().max(128).optional(),
  minPrice: z.coerce.number().nonnegative().optional(),
  maxPrice: z.coerce.number().nonnegative().optional(),
  inStock: z.coerce.boolean().optional(),
  cursor: z.string().optional(),
  size: z.coerce.number().int().min(1).max(100).default(20),
});

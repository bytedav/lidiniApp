import { z } from 'zod';

export const r2UploadRequestSchema = z.object({
  folder: z.string().optional(),
  oldUrl: z.string().optional(),
  previousUrl: z.string().optional(),
  base64: z.string().optional(),
  name: z.string().optional(),
});

export const r2DeleteRequestSchema = z.object({
  url: z.string().optional().nullable(),
  key: z.string().optional().nullable(),
});

export const privateMediaQuerySchema = z.object({
  key: z.string().min(1),
});

export const mediaR2StatusToolArgsSchema = z.object({});

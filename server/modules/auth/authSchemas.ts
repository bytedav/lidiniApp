import { z } from 'zod';

export const registerAuthRequestSchema = z.object({
  businessName: z.string().trim().min(1),
  username: z.string().trim().min(1),
  category: z.string().trim().min(1),
  whatsappNumber: z.string().trim().min(1),
  personalPhone: z.string().optional().nullable(),
  country: z.string().optional().nullable(),
  email: z.string().trim().min(1),
  password: z.string().trim().min(1),
});

export const loginAuthRequestSchema = z.object({
  email: z.string().trim().min(1),
  password: z.string().trim().min(1),
});

export const authStoreAccessSummaryToolArgsSchema = z.object({});

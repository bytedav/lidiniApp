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

export const registerUserOnlySchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  phone: z.string().trim().max(32).optional().nullable(),
  countryCode: z.string().trim().max(12).optional().nullable(),
  password: z.string().trim().min(8).max(128),
});

export const loginAuthRequestSchema = z.object({
  email: z.string().trim().min(1),
  password: z.string().trim().min(1),
});

export const capturePhoneSchema = z.object({
  phone: z.string().trim().min(6).max(32),
  countryCode: z.string().trim().min(2).max(12).default('+51'),
});

export const saveOnboardingProfileSchema = z.object({
  salesChannels: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
  dailyOrdersRange: z.string().trim().max(80).optional(),
  businessModel: z.string().trim().max(80).optional(),
  catalogSizeRange: z.string().trim().max(80).optional(),
  monthlyAdSpendRange: z.string().trim().max(80).optional(),
  acquisitionSource: z.string().trim().max(120).optional(),
  acquisitionOtherDetail: z.string().trim().max(240).optional().nullable(),
  whatsappOnboardingOptIn: z.boolean().optional(),
  completedSteps: z.number().int().min(0).max(6).optional(),
  markCompleted: z.boolean().optional(),
});

export const completeStoreRequestSchema = z.object({
  businessName: z.string().trim().min(1).max(120),
  username: z.string().trim().min(3).max(60).optional().nullable(),
  category: z.string().trim().min(1).max(120),
  whatsappNumber: z.string().trim().max(32).optional().nullable(),
  personalPhone: z.string().trim().max(32).optional().nullable(),
  country: z.string().trim().max(60).optional().nullable(),
  currency: z.string().trim().min(2).max(12).optional().nullable(),
  whatsappOnboardingOptIn: z.boolean().optional(),
  createAdditional: z.boolean().optional(),
});

export const respondStoreInvitationSchema = z.object({
  action: z.enum(['accept', 'reject']),
});

export const acceptStoreInvitationTokenSchema = z.object({
  token: z.string().trim().min(10).max(2048),
});

export const authStoreAccessSummaryToolArgsSchema = z.object({});

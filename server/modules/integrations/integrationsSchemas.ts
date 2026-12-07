import { z } from 'zod';
import { validateWebhookUrlSyntax } from '../../core';

export const WEBHOOK_SUPPORTED_EVENTS = [
  'order.created',
  'order.status_changed',
  'product.stock_changed',
] as const;

export type WebhookSupportedEvent = (typeof WEBHOOK_SUPPORTED_EVENTS)[number];

export const webhookAutomationConfigSchema = z.object({
  webhookUrl: z
    .string()
    .trim()
    .min(8, 'Ingresa una URL HTTPS válida.')
    .max(2048)
    .refine((val) => validateWebhookUrlSyntax(val).ok, {
      message: 'La URL debe usar HTTPS y apuntar a un dominio público válido.',
    }),
  signingSecret: z
    .string()
    .trim()
    .min(12, 'El secreto de firma debe tener al menos 12 caracteres.')
    .max(256)
    .optional()
    .or(z.literal('')),
  events: z
    .array(z.enum(WEBHOOK_SUPPORTED_EVENTS))
    .min(1, 'Selecciona al menos un evento para notificar.')
    .max(10)
    .default(['order.created', 'order.status_changed']),
});

export const integrationConnectRequestSchema = z.object({
  storeSlug: z.string().trim().min(1).max(120).optional(),
  config: z.record(z.string(), z.unknown()).default({}),
});

export const integrationDisconnectRequestSchema = z.object({
  storeSlug: z.string().trim().min(1).max(120).optional(),
});

export const moduleConfigUpdateSchema = z.object({
  enabled: z.boolean().optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
});

export const integrationsListCatalogToolArgsSchema = z.object({
  onlyConnected: z.boolean().optional(),
});

export const integrationsToggleModuleToolArgsSchema = z.object({
  moduleKey: z.string().trim().min(1).max(80),
  enabled: z.boolean(),
});

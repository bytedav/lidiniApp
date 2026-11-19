import { z } from 'zod';

export const chatbotGetStatusToolArgsSchema = z.object({});

export const chatbotToggleSellerOrBotToolArgsSchema = z.object({
  isEnabled: z.boolean().optional(),
  sellerActive: z.boolean().optional(),
  whatsapp: z.boolean().optional(),
  instagram: z.boolean().optional(),
  messenger: z.boolean().optional(),
  tiktok: z.boolean().optional(),
});

export const chatbotSetConversationModeToolArgsSchema = z.object({
  conversationIdentifier: z.string().trim().min(1, 'Debes indicar el ID o teléfono de la conversación.'),
  mode: z.enum(['IA', 'PERSONAL']),
});

export const chatbotListTagsAndTemplatesToolArgsSchema = z.object({});

export const updateExcludedPhonesRequestSchema = z.object({
  excludedPhones: z.array(z.string()),
});

export const updateSellerConfigRequestSchema = z.object({
  sellerActive: z.boolean().optional(),
  channels: z.record(z.string(), z.unknown()).optional(),
  rules: z.record(z.string(), z.unknown()).optional(),
});

export const createTagRequestSchema = z.object({
  name: z.string().trim().min(1, 'El nombre de la etiqueta es requerido'),
  color: z.string().optional(),
});

export const updateTagRequestSchema = z.object({
  name: z.string().optional(),
  color: z.string().optional(),
});

export const updateConversationTagsRequestSchema = z.object({
  tagIds: z.array(z.string()),
});

export const updateConversationMetadataRequestSchema = z.record(z.string(), z.unknown());

export const updateConversationModeRequestSchema = z.object({
  mode: z.enum(['IA', 'PERSONAL']).optional(),
});

export const replyTextRequestSchema = z.object({
  text: z.string().trim().min(1, 'El mensaje no puede estar vacío'),
});

export const createTemplateRequestSchema = z.object({
  name: z.string().trim().min(1, 'Nombre y contenido son requeridos'),
  content: z.string().trim().min(1, 'Nombre y contenido son requeridos'),
});

export const simulateTurnRequestSchema = z.object({
  message: z.string().trim().min(1, 'Ingresa un mensaje para simular'),
  mode: z.enum(['publicado', 'borrador']).optional(),
  draftOverride: z.record(z.string(), z.unknown()).optional(),
  customerName: z.string().optional(),
  conversationState: z.any().optional(),
  recentHistory: z.array(z.any()).optional(),
});

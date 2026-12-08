import { z } from 'zod';

export const chatbotGetStatusToolArgsSchema = z.object({});

export const chatbotToggleSellerOrBotToolArgsSchema = z.object({
  isEnabled: z.boolean().optional(),
  sellerActive: z.boolean().optional(),
  whatsapp: z.boolean().optional(),
});

export const chatbotSetConversationModeToolArgsSchema = z.object({
  conversationIdentifier: z.string().trim().min(1, 'Debes indicar el ID o teléfono de la conversación.'),
  mode: z.enum(['IA', 'PERSONAL']),
});

export const chatbotListTagsToolArgsSchema = z.object({});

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

export const simulateTurnRequestSchema = z.object({
  message: z.string().trim().min(1, 'Ingresa un mensaje para simular'),
  mode: z.enum(['publicado', 'borrador']).optional(),
  draftOverride: z.record(z.string(), z.unknown()).optional(),
  customerName: z.string().optional(),
  conversationState: z.any().optional(),
  recentHistory: z.array(z.any()).optional(),
});

export const generateReminderRequestSchema = z.object({
  temperature: z.enum(['frio', 'tibio', 'caliente']).default('caliente'),
  stepKey: z.enum(['first', 'second']).default('first'),
  sellerWrites: z.boolean().default(true),
  writingStyle: z.string().optional(),
  fixedMessage: z.string().optional(),
  sendCases: z
    .object({
      noPago: z.boolean().optional(),
      hizoPregunta: z.boolean().optional(),
      mostroInteres: z.boolean().optional(),
      loVaAPensar: z.boolean().optional(),
    })
    .optional(),
  customRules: z
    .array(
      z.object({
        id: z.string().optional(),
        when: z.string(),
        whatToDo: z.string(),
      })
    )
    .optional(),
  attachmentName: z.string().optional(),
  scenarioKey: z.string().optional(),
  conversationId: z.string().optional(),
  customerName: z.string().optional(),
  recentHistory: z
    .array(
      z.object({
        sender: z.string(),
        text: z.string(),
      })
    )
    .optional(),
  mode: z.enum(['generate', 'suggest_template']).default('generate'),
  draftOverride: z.record(z.string(), z.unknown()).optional(),
});

export const metaCloudConfigRequestSchema = z.object({
  phoneNumberId: z
    .string()
    .trim()
    .regex(/^\d{5,30}$/, 'El Phone Number ID debe contener solo dígitos (5 a 30 caracteres).'),
  accessToken: z
    .string()
    .trim()
    .min(10, 'El Access Token debe tener al menos 10 caracteres.')
    .max(2048)
    .optional()
    .or(z.literal('')),
  businessAcctId: z
    .string()
    .trim()
    .regex(/^\d{5,30}$/, 'El WhatsApp Business Account ID debe contener solo dígitos.')
    .optional()
    .or(z.literal('')),
  appId: z.string().trim().max(64).optional().or(z.literal('')),
  appSecret: z
    .string()
    .trim()
    .min(8, 'El App Secret debe tener al menos 8 caracteres.')
    .max(512)
    .optional()
    .or(z.literal('')),
  apiVersion: z
    .string()
    .trim()
    .regex(/^v\d+\.\d+$/i, 'La versión de Cloud API debe tener formato vXX.Y (ej. v23.0).')
    .optional()
    .or(z.literal('')),
  webhookVerificationToken: z.string().trim().max(256).optional().or(z.literal('')),
  verifyBeforeSave: z.boolean().optional(),
});

export const metaEmbeddedSignupRequestSchema = z.object({
  code: z.string().trim().min(6, 'Código de autorización de Meta inválido o vacío.'),
  wabaId: z
    .string()
    .trim()
    .regex(/^\d{5,30}$/, 'El WABA ID debe contener solo dígitos.')
    .optional()
    .or(z.literal('')),
  phoneNumberId: z
    .string()
    .trim()
    .regex(/^\d{5,30}$/, 'El Phone Number ID debe contener solo dígitos.')
    .optional()
    .or(z.literal('')),
  connectionMode: z.enum(['coexistence', 'cloud_api']).default('coexistence'),
});

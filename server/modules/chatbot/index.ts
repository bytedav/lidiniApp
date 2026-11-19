import { invalidateStoreFeatureFlagsCache, type PlatformModule } from '../../core';
import { createChatbotModule, type ChatbotRouterDeps } from '../../chatbot/chatbotRouter';
import {
  getAgentConfigForStore,
  getOrCreateChatbotConfig,
  listConversationsForStore,
  listTagsForStore,
  listTemplatesForStore,
  updateChatbotConfig,
  updateConversationFields,
  updateSellerConfig,
} from './chatbotRepo';
import {
  chatbotGetStatusToolArgsSchema,
  chatbotListTagsAndTemplatesToolArgsSchema,
  chatbotSetConversationModeToolArgsSchema,
  chatbotToggleSellerOrBotToolArgsSchema,
} from './chatbotSchemas';
import { invalidateAllChatbotRuntimeCaches } from './chatbotRuntime';
import { invalidateStoreContextCache } from '../../chatbot/storeContext';
import {
  getChatbotModuleSummaryForAgent,
  listChatbotTagsAndTemplatesForAgent,
  setConversationModeForAgent,
  toggleChatbotSellerOrModeForAgent,
} from './chatbotService';

export {
  createChatbotModule,
  getAgentConfigForStore,
  getChatbotModuleSummaryForAgent,
  getOrCreateChatbotConfig,
  listChatbotTagsAndTemplatesForAgent,
  listConversationsForStore,
  listTagsForStore,
  listTemplatesForStore,
  setConversationModeForAgent,
  toggleChatbotSellerOrModeForAgent,
  updateChatbotConfig,
  updateConversationFields,
  updateSellerConfig,
  type ChatbotRouterDeps,
};

export const chatbotModule: PlatformModule = {
  key: 'chatbot',
  name: 'Chatbot, Inbox y Vendedor IA',
  description:
    'Gestiona la conexión WhatsApp (Evolution Go), inbox multicanal en tiempo real (SSE), vendedor IA entrenable (flujos, FAQs, recordatorios, catálogos visuales), reglas de pausa automática, etiquetas y plantillas de respuesta rápida.',
  version: '1.0.0',
  requiresPlan: null,
  featureFlagKey: 'sellerActive',
  defaultEnabled: true,
  permissions: ['chatbot:read', 'chatbot:write'],
  services: {
    getOrCreateChatbotConfig,
    updateChatbotConfig,
    updateSellerConfig,
    listConversationsForStore,
    listTagsForStore,
    listTemplatesForStore,
    getAgentConfigForStore,
    updateConversationFields,
    getChatbotModuleSummaryForAgent,
    toggleChatbotSellerOrModeForAgent,
    setConversationModeForAgent,
    listChatbotTagsAndTemplatesForAgent,
  },
  tools: [
    {
      name: 'chatbot_get_status',
      description:
        'Consulta el estado actual del chatbot y vendedor IA de la tienda: conexión WhatsApp, canales activos, reglas de pausa, resumen de conversaciones (IA vs Personal y no leídos) y metadata del agente publicado.',
      inputSchema: chatbotGetStatusToolArgsSchema,
      parameters: {
        type: 'object',
        properties: {},
      },
      requiredPermissions: ['chatbot:read'],
      isMutating: false,
      execute: async (ctx) => {
        const summary = await getChatbotModuleSummaryForAgent(ctx.prisma, ctx.storeId);
        return {
          success: true,
          data: summary,
          summary: `WhatsApp ${summary.connectionStatus} | Bot ${summary.isEnabled ? 'activo' : 'apagado'} | Vendedor IA ${summary.sellerActive ? 'activo' : 'pausado'} | ${summary.conversations.total} conversación(es) (${summary.conversations.iaMode} IA, ${summary.conversations.personalMode} Personal).`,
        };
      },
    },
    {
      name: 'chatbot_toggle_seller_or_bot',
      description:
        'Activa o desactiva el bot global, el Vendedor IA o canales específicos (WhatsApp, Instagram, Messenger, TikTok) de la tienda.',
      inputSchema: chatbotToggleSellerOrBotToolArgsSchema,
      parameters: {
        type: 'object',
        properties: {
          isEnabled: {
            type: 'boolean',
            description: 'Activa o apaga la recepción/respuesta del bot de WhatsApp.',
          },
          sellerActive: {
            type: 'boolean',
            description: 'Activa o pausa el módulo Vendedor IA.',
          },
          whatsapp: {
            type: 'boolean',
            description: 'Activa o desactiva respuestas automáticas en el canal WhatsApp.',
          },
          instagram: {
            type: 'boolean',
            description: 'Activa o desactiva respuestas automáticas en Instagram.',
          },
          messenger: {
            type: 'boolean',
            description: 'Activa o desactiva respuestas automáticas en Messenger.',
          },
          tiktok: {
            type: 'boolean',
            description: 'Activa o desactiva respuestas automáticas en TikTok.',
          },
        },
      },
      requiredPermissions: ['chatbot:write'],
      isMutating: true,
      requiresConfirmation: true,
      execute: async (ctx, args) => {
        const channels: Record<string, boolean> = {};
        if (typeof args.whatsapp === 'boolean') channels.whatsapp = args.whatsapp;
        if (typeof args.instagram === 'boolean') channels.instagram = args.instagram;
        if (typeof args.messenger === 'boolean') channels.messenger = args.messenger;
        if (typeof args.tiktok === 'boolean') channels.tiktok = args.tiktok;

        if (
          typeof args.isEnabled !== 'boolean' &&
          typeof args.sellerActive !== 'boolean' &&
          Object.keys(channels).length === 0
        ) {
          return {
            success: false,
            summary: 'Debes indicar al menos un parámetro booleano a modificar.',
            error: 'INVALID_ARGS',
          };
        }

        const updated = await toggleChatbotSellerOrModeForAgent(ctx.prisma, {
          storeId: ctx.storeId,
          isEnabled: typeof args.isEnabled === 'boolean' ? args.isEnabled : undefined,
          sellerActive: typeof args.sellerActive === 'boolean' ? args.sellerActive : undefined,
          channels: Object.keys(channels).length > 0 ? (channels as any) : undefined,
          actor: ctx.actorLabel,
        });

        return {
          success: true,
          data: updated,
          summary: `Configuración del chatbot actualizada (bot: ${updated.isEnabled ? 'activo' : 'apagado'}, vendedor IA: ${updated.sellerActive ? 'activo' : 'pausado'}).`,
          affectedIds: [ctx.storeId],
        };
      },
    },
    {
      name: 'chatbot_set_conversation_mode',
      description:
        'Cambia el modo de atención de una conversación del Inbox entre IA (automático) y PERSONAL (pausado para atención humana).',
      inputSchema: chatbotSetConversationModeToolArgsSchema,
      parameters: {
        type: 'object',
        properties: {
          conversationIdentifier: {
            type: 'string',
            description: 'ID de la conversación o teléfono del cliente.',
          },
          mode: {
            type: 'string',
            enum: ['IA', 'PERSONAL'],
            description: 'Nuevo modo deseado: IA o PERSONAL.',
          },
        },
        required: ['conversationIdentifier', 'mode'],
      },
      requiredPermissions: ['chatbot:write'],
      isMutating: true,
      requiresConfirmation: true,
      execute: async (ctx, args) => {
        const updated = await setConversationModeForAgent(ctx.prisma, {
          storeId: ctx.storeId,
          conversationIdentifier: args.conversationIdentifier,
          mode: args.mode,
        });
        if (!updated) {
          return {
            success: false,
            summary: `No se encontró ninguna conversación coincidente con "${args.conversationIdentifier}".`,
            error: 'CONVERSATION_NOT_FOUND',
          };
        }
        return {
          success: true,
          data: updated,
          summary: `Conversación con ${updated.customerName || updated.realPhone || updated.customerPhone} cambiada a modo ${updated.mode}.`,
          affectedIds: [updated.id],
        };
      },
    },
    {
      name: 'chatbot_list_tags_and_templates',
      description:
        'Lista las etiquetas del Inbox y las plantillas de respuesta rápida configuradas para la tienda.',
      inputSchema: chatbotListTagsAndTemplatesToolArgsSchema,
      parameters: {
        type: 'object',
        properties: {},
      },
      requiredPermissions: ['chatbot:read'],
      isMutating: false,
      execute: async (ctx) => {
        const result = await listChatbotTagsAndTemplatesForAgent(ctx.prisma, ctx.storeId);
        return {
          success: true,
          data: result,
          summary: `${result.tags.length} etiqueta(s) y ${result.templates.length} plantilla(s) rápida(s).`,
        };
      },
    },
  ],
  emits: ['agent.config_changed', 'order.created', 'contact.updated'],
  subscribesTo: {
    'agent.config_changed': async (payload) => {
      invalidateStoreFeatureFlagsCache(payload.storeId);
      invalidateAllChatbotRuntimeCaches(payload.storeId);
      invalidateStoreContextCache(payload.storeId);
    },
    'product.price_changed': async (payload) => {
      invalidateAllChatbotRuntimeCaches(payload.storeId);
      invalidateStoreContextCache(payload.storeId);
    },
    'product.stock_changed': async (payload) => {
      invalidateAllChatbotRuntimeCaches(payload.storeId);
      invalidateStoreContextCache(payload.storeId);
    },
    'promotion.activated': async (payload) => {
      invalidateAllChatbotRuntimeCaches(payload.storeId);
      invalidateStoreContextCache(payload.storeId);
    },
    'contact.updated': async (payload) => {
      invalidateAllChatbotRuntimeCaches(payload.storeId);
      invalidateStoreContextCache(payload.storeId);
    },
    'order.status_changed': async (payload) => {
      invalidateStoreContextCache(payload.storeId);
    },
  },
};

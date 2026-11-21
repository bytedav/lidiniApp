import { invalidateStoreFeatureFlagsCache, type PlatformModule } from '../../core';
import { createChatbotModule, type ChatbotRouterDeps } from '../../chatbot/chatbotRouter';
import {
  getAgentConfigForStore,
  getOrCreateChatbotConfig,
  listConversationsForStore,
  listTagsForStore,
  updateChatbotConfig,
  updateConversationFields,
  updateSellerConfig,
} from './chatbotRepo';
import {
  chatbotGetStatusToolArgsSchema,
  chatbotListTagsToolArgsSchema,
  chatbotSetConversationModeToolArgsSchema,
  chatbotToggleSellerOrBotToolArgsSchema,
} from './chatbotSchemas';
import {
  cancelAllChatbotDebounceForStore,
  invalidateAllChatbotRuntimeCaches,
} from './chatbotRuntime';
import { invalidateStoreContextCache } from '../../chatbot/storeContext';
import {
  getChatbotModuleSummaryForAgent,
  listChatbotTagsForAgent,
  setConversationModeForAgent,
  toggleChatbotSellerOrModeForAgent,
} from './chatbotService';

export {
  createChatbotModule,
  getAgentConfigForStore,
  getChatbotModuleSummaryForAgent,
  getOrCreateChatbotConfig,
  listChatbotTagsForAgent,
  listConversationsForStore,
  listTagsForStore,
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
    'Gestiona la conexión WhatsApp (Evolution Go), inbox en tiempo real (SSE), vendedor IA entrenable (flujos, FAQs, recordatorios, catálogos visuales), reglas de pausa automática y etiquetas.',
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
    getAgentConfigForStore,
    updateConversationFields,
    getChatbotModuleSummaryForAgent,
    toggleChatbotSellerOrModeForAgent,
    setConversationModeForAgent,
    listChatbotTagsForAgent,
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
        'Activa o desactiva el bot global, el Vendedor IA o el canal WhatsApp de la tienda.',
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
        },
      },
      requiredPermissions: ['chatbot:write'],
      isMutating: true,
      requiresConfirmation: true,
      execute: async (ctx, args) => {
        const channels: Record<string, boolean> = {};
        if (typeof args.whatsapp === 'boolean') channels.whatsapp = args.whatsapp;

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
      name: 'chatbot_list_tags',
      description: 'Lista las etiquetas del Inbox configuradas para la tienda.',
      inputSchema: chatbotListTagsToolArgsSchema,
      parameters: {
        type: 'object',
        properties: {},
      },
      requiredPermissions: ['chatbot:read'],
      isMutating: false,
      execute: async (ctx) => {
        const result = await listChatbotTagsForAgent(ctx.prisma, ctx.storeId);
        return {
          success: true,
          data: result,
          summary: `${result.tags.length} etiqueta(s) configurada(s).`,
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
      if (payload.sellerActive === false) {
        cancelAllChatbotDebounceForStore(payload.storeId);
      }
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

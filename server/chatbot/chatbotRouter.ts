import express from 'express';
import { getAiProvider } from './aiProvider';
import {
  createChatbotRuntime,
  type ChatbotRouterDeps,
} from '../modules/chatbot/chatbotRuntime';
import { createChatbotAiOrchestrator } from '../modules/chatbot/chatbotAiOrchestrator';
import { registerChatbotChannelRoutes } from '../modules/chatbot/channelRoutes';
import { registerChatbotInboxRoutes } from '../modules/chatbot/inboxRoutes';
import { registerChatbotAgentConfigRoutes } from '../modules/chatbot/agentConfigRoutes';
import {
  createEvolutionWebhookHandler,
  extractWebhookCustomerIdentity,
  extractWebhookMediaTokens,
  extractWebhookMessageTimestampMs,
  unwrapEvolutionMessage,
} from '../modules/chatbot/webhookHandler';
import { createMetaWebhookHandlers } from '../modules/chatbot/metaWebhookHandler';
import { registerChatbotAdminAndMonitor } from '../modules/chatbot/adminAndMonitorRoutes';

export {
  extractWebhookCustomerIdentity,
  extractWebhookMediaTokens,
  extractWebhookMessageTimestampMs,
  unwrapEvolutionMessage,
  type ChatbotRouterDeps,
};

export function createChatbotModule(deps: ChatbotRouterDeps) {
  // Inicializa la configuración de IA una sola vez al arrancar (emite un único warn si falta)
  getAiProvider();

  const router = express.Router();
  const adminRouter = express.Router();

  const runtime = createChatbotRuntime(deps);
  const { processIncomingCustomerMessage } = createChatbotAiOrchestrator(runtime);

  registerChatbotChannelRoutes(router, runtime);
  registerChatbotInboxRoutes(router, runtime);
  registerChatbotAgentConfigRoutes(router, runtime);

  const handleWebhook = createEvolutionWebhookHandler(runtime, processIncomingCustomerMessage);
  const {
    handleVerifyGet: handleMetaWebhookVerify,
    handleEventPost: handleMetaWebhookEvent,
  } = createMetaWebhookHandlers(runtime, processIncomingCustomerMessage);
  const { notifyOrderStatusChangeToWhatsapp, startChatbotHealthMonitor } =
    registerChatbotAdminAndMonitor(adminRouter, runtime);

  return {
    router,
    adminRouter,
    handleWebhook,
    handleMetaWebhookVerify,
    handleMetaWebhookEvent,
    notifyOrderStatusChangeToWhatsapp,
    startChatbotHealthMonitor,
    cleanupStoreState: runtime.cleanupStoreState,
    invalidateStoreCache: runtime.invalidateStoreCache,
  };
}

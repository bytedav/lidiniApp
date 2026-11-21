import type { PrismaClient } from '@prisma/client';
import {
  domainEventBus,
  invalidateStoreFeatureFlagsCache,
} from '../../core';
import { publishStoreEvent } from '../../chatbot/chatbotRealtime';
import { invalidateStoreContextCache } from '../../chatbot/storeContext';
import {
  cancelAllChatbotDebounceForStore,
  invalidateAllChatbotRuntimeCaches,
} from './chatbotRuntime';
import {
  type ChatbotPauseReasonType,
  type SellerChannelsState,
  computeAutoResumeAt,
  getAgentConfigForStore,
  getOrCreateChatbotConfig,
  listConversationsForStore,
  listTagsForStore,
  updateChatbotConfig,
  updateConversationFields,
  updateSellerConfig,
} from '../../chatbot/chatbotStoreRepo';

function useDb(prisma: PrismaClient): boolean {
  return Boolean(
    process.env.DATABASE_URL &&
      typeof (prisma as any)?.chatbotConversation?.findMany === 'function'
  );
}

export async function getChatbotModuleSummaryForAgent(
  prisma: PrismaClient,
  storeId: string
) {
  const [config, agentConfig] = await Promise.all([
    getOrCreateChatbotConfig(prisma, storeId),
    getAgentConfigForStore(prisma, storeId),
  ]);

  let total = 0;
  let iaMode = 0;
  let personalMode = 0;
  let unreadConversations = 0;

  if (useDb(prisma) && typeof (prisma as any)?.chatbotConversation?.count === 'function') {
    const [totalCount, iaCount, personalCount, unreadCount] = await Promise.all([
      prisma.chatbotConversation.count({ where: { storeId } }),
      prisma.chatbotConversation.count({ where: { storeId, mode: 'IA' } }),
      prisma.chatbotConversation.count({ where: { storeId, mode: 'PERSONAL' } }),
      prisma.chatbotConversation.count({ where: { storeId, unreadCount: { gt: 0 } } }),
    ]);
    total = totalCount;
    iaMode = iaCount;
    personalMode = personalCount;
    unreadConversations = unreadCount;
  } else {
    const conversations = await listConversationsForStore(prisma, storeId);
    total = conversations.length;
    iaMode = conversations.filter((c) => c.mode === 'IA').length;
    personalMode = conversations.filter((c) => c.mode === 'PERSONAL').length;
    unreadConversations = conversations.filter((c) => c.unreadCount > 0).length;
  }

  return {
    isEnabled: config.isEnabled,
    sellerActive: config.sellerActive,
    connectionStatus: config.connectionStatus,
    hasConnectedBefore: config.hasConnectedBefore,
    connectedPhone: config.connectedPhone,
    evolutionInstanceName: config.evolutionInstanceName,
    excludedPhonesCount: config.excludedPhones.length,
    channels: config.channels,
    rules: config.rules,
    conversations: {
      total,
      iaMode,
      personalMode,
      unreadConversations,
    },
    agentConfig: {
      sellerName: agentConfig.personality.sellerName,
      tone: agentConfig.personality.tone,
      hasPublishedOnce: agentConfig.sellerOverview.hasPublishedOnce,
      hasUnsavedDraftChanges: agentConfig.sellerOverview.hasUnsavedDraftChanges,
      lastPublishedAt: agentConfig.sellerOverview.lastPublishedAt || null,
      flowsCount: Array.isArray(agentConfig.flows?.nodes) ? agentConfig.flows.nodes.length : 0,
      faqsCount: Array.isArray(agentConfig.faqs)
        ? agentConfig.faqs.filter((f) => f.isActive).length
        : 0,
      remindersEnabled: Boolean(agentConfig.reminders?.enabled),
    },
  };
}

export async function toggleChatbotSellerOrModeForAgent(
  prisma: PrismaClient,
  params: {
    storeId: string;
    isEnabled?: boolean;
    sellerActive?: boolean;
    channels?: Partial<SellerChannelsState>;
    actor?: string;
  }
) {
  let latest = await getOrCreateChatbotConfig(prisma, params.storeId);

  if (typeof params.isEnabled === 'boolean') {
    latest = await updateChatbotConfig(prisma, params.storeId, {
      isEnabled: params.isEnabled,
    });
  }

  if (typeof params.sellerActive === 'boolean' || params.channels) {
    latest = await updateSellerConfig(prisma, params.storeId, {
      ...(typeof params.sellerActive === 'boolean'
        ? { sellerActive: params.sellerActive }
        : {}),
      ...(params.channels ? { channels: params.channels } : {}),
    });
  }

  invalidateStoreFeatureFlagsCache(params.storeId);
  invalidateAllChatbotRuntimeCaches(params.storeId);
  invalidateStoreContextCache(params.storeId);
  if (!latest.isEnabled || !latest.sellerActive || !latest.channels.whatsapp) {
    cancelAllChatbotDebounceForStore(params.storeId);
  }

  publishStoreEvent({
    type: 'config:updated',
    storeId: params.storeId,
    config: {
      isEnabled: latest.isEnabled,
      sellerActive: latest.sellerActive,
      channels: latest.channels,
      connectionStatus: latest.connectionStatus,
    },
  });

  await domainEventBus.emit(
    'agent.config_changed',
    {
      storeId: params.storeId,
      scope: 'seller_config',
      sellerActive: latest.sellerActive,
      actor: params.actor || 'chatbot_module',
      changedAt: new Date().toISOString(),
    },
    'chatbot'
  );

  return {
    isEnabled: latest.isEnabled,
    sellerActive: latest.sellerActive,
    channels: latest.channels,
    connectionStatus: latest.connectionStatus,
  };
}

export async function setConversationModeForAgent(
  prisma: PrismaClient,
  params: {
    storeId: string;
    conversationIdentifier: string;
    mode: 'IA' | 'PERSONAL' | 'ia' | 'personal';
    pauseReason?: ChatbotPauseReasonType | null;
  }
) {
  const cleanId = String(params.conversationIdentifier || '').trim();
  if (!cleanId) return null;

  const digitsOnly = cleanId.replace(/\D/g, '');
  let targetConv: {
    id: string;
    customerPhone: string;
    realPhone: string | null;
    customerName: string | null;
  } | null = null;

  if (useDb(prisma)) {
    targetConv = await prisma.chatbotConversation.findFirst({
      where: {
        storeId: params.storeId,
        OR: [
          { id: cleanId },
          { customerPhone: cleanId },
          ...(digitsOnly.length >= 6
            ? [
                { customerPhone: { contains: digitsOnly } },
                { realPhone: { contains: digitsOnly } },
              ]
            : []),
        ],
      },
      orderBy: { lastMessageAt: 'desc' },
      select: {
        id: true,
        customerPhone: true,
        realPhone: true,
        customerName: true,
      },
    });
  } else {
    const list = await listConversationsForStore(prisma, params.storeId);
    const match = list.find(
      (c) =>
        c.id === cleanId ||
        c.customerPhone === cleanId ||
        (digitsOnly.length >= 6 &&
          (c.customerPhone.replace(/\D/g, '').endsWith(digitsOnly) ||
            (c.realPhone || '').replace(/\D/g, '').endsWith(digitsOnly)))
    );
    if (match) {
      targetConv = {
        id: match.id,
        customerPhone: match.customerPhone,
        realPhone: match.realPhone,
        customerName: match.customerName,
      };
    }
  }

  if (!targetConv) return null;

  const targetMode: 'IA' | 'PERSONAL' =
    String(params.mode || '').trim().toUpperCase() === 'PERSONAL' ? 'PERSONAL' : 'IA';
  const config = await getOrCreateChatbotConfig(prisma, params.storeId);
  const pauseReason: ChatbotPauseReasonType | null =
    targetMode === 'IA' ? null : params.pauseReason ?? 'manual';
  const autoResumeAt: Date | null =
    targetMode === 'IA' ? null : computeAutoResumeAt(config.rules.manualResumeMode);

  await updateConversationFields(prisma, targetConv.id, {
    mode: targetMode,
    pauseReason,
    autoResumeAt,
  });

  publishStoreEvent({
    type: 'conversation:updated',
    storeId: params.storeId,
    conversationId: targetConv.id,
    patch: {
      mode: targetMode,
      pauseReason,
      autoResumeAt: autoResumeAt ? autoResumeAt.toISOString() : null,
    },
  });

  return {
    id: targetConv.id,
    customerPhone: targetConv.customerPhone,
    realPhone: targetConv.realPhone,
    customerName: targetConv.customerName,
    mode: targetMode,
    pauseReason,
    autoResumeAt: autoResumeAt ? autoResumeAt.toISOString() : null,
  };
}

export async function listChatbotTagsForAgent(
  prisma: PrismaClient,
  storeId: string
) {
  const tags = await listTagsForStore(prisma, storeId);

  return {
    tags,
  };
}

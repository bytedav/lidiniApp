import type { PrismaClient } from '@prisma/client';
import type { ChatbotCustomerContext } from '../../chatbot/storeContext';

export {
  appendChatMessage,
  appendCopilotMessageForStore,
  autoResumeExpiredConversations,
  computeAutoResumeAt,
  createCopilotSessionForStore,
  createStoreTag,
  deleteStoreTag,
  findMessageByExternalId,
  findStoreIdsWithExpiredAutoResumeInRepo,
  formatChatbotMessagePreview,
  getAgentConfigForStore,
  getCachedAgentConfigFast,
  getConversationById,
  getConversationMetaById,
  getEffectivePublishedAgentSnapshot,
  getOrCreateChatbotConfig,
  getOrCreateConversation,
  isPhoneExcludedFromBot,
  listConversationsForStore,
  listCopilotSessionsForStore,
  listMessagesForConversation,
  listTagsForStore,
  markCopilotMessageAppliedForStore,
  normalizeExcludedPhonesList,
  normalizeSellerResumeMode,
  normalizeSellerWhenOccurs,
  preserveCartCrmMeta,
  purgeExpiredChatbotData,
  purgeInMemoryChatbotStore,
  reactivatePausedConversations,
  removeMatchingExcludedPhones,
  resolveResumeModeForPauseReason,
  saveAgentConfigForStore,
  setConversationTags,
  syncAutoResumeForChangedPauseRulesInRepo,
  syncExcludedConversationsToPersonal,
  updateChatbotConfig,
  updateConversationFields,
  updateCopilotAuthorizationForStore,
  updateMessageById,
  updateMessageDeliveryStatusByExternalId,
  updateSellerConfig,
  updateStoreTag,
} from '../../chatbot/chatbotStoreRepo';

export type LiteStoreRecord = {
  id: string;
  userId: string;
  username: string;
  businessName: string;
  whatsappNumber: string | null;
  personalPhone: string | null;
};

export async function findStoreLiteBySlugOrIdInRepo(
  prisma: PrismaClient,
  key: string
): Promise<LiteStoreRecord | null> {
  return prisma.store.findFirst({
    where: {
      OR: [
        { username: key },
        { id: key },
        { businessName: { equals: key, mode: 'insensitive' } },
      ],
    },
    select: {
      id: true,
      userId: true,
      username: true,
      businessName: true,
      whatsappNumber: true,
      personalPhone: true,
    },
  });
}

export async function findStoreLiteByOwnerInRepo(
  prisma: PrismaClient,
  userId: string,
  cleanEmail: string,
  extraUserId?: string
): Promise<LiteStoreRecord | null> {
  const ors: any[] = [{ userId }];
  if (cleanEmail) ors.push({ email: { equals: cleanEmail, mode: 'insensitive' } });
  if (extraUserId) ors.push({ userId: extraUserId });
  return prisma.store.findFirst({
    where: { OR: ors },
    select: {
      id: true,
      userId: true,
      username: true,
      businessName: true,
      whatsappNumber: true,
      personalPhone: true,
    },
  });
}

export async function findCustomerContextForChatbotInRepo(
  prisma: PrismaClient,
  storeId: string,
  customerPhoneDigits: string,
  customerName?: string | null
): Promise<ChatbotCustomerContext | null> {
  if (!process.env.DATABASE_URL || typeof (prisma as any)?.storeCustomer?.findFirst !== 'function') {
    return customerName ? { name: customerName } : null;
  }
  try {
    const cust = await (prisma as any).storeCustomer.findFirst({
      where: {
        storeId,
        OR: [
          ...(customerPhoneDigits ? [{ phone: customerPhoneDigits }] : []),
          ...(customerName ? [{ name: { equals: customerName, mode: 'insensitive' } }] : []),
        ],
      },
      select: {
        name: true,
        email: true,
        docType: true,
        docNumber: true,
        optInStatus: true,
        ordersCount: true,
        totalSpent: true,
        notes: true,
        memorySummary: true,
        memoryUpdatedAt: true,
        tags: {
          select: {
            tag: { select: { name: true } },
          },
        },
      },
    });

    let ordersCount = cust ? Number(cust.ordersCount) || 0 : 0;
    if (ordersCount === 0 && customerPhoneDigits.length >= 6 && typeof (prisma as any)?.order?.count === 'function') {
      const last9 = customerPhoneDigits.slice(-9);
      const dbOrderCount = await (prisma as any).order
        .count({
          where: {
            storeId,
            status: { notIn: ['Cancelado', 'Rechazado'] },
            OR: [
              { customerPhone: customerPhoneDigits },
              { customerPhone: `+${customerPhoneDigits}` },
              ...(last9.length >= 9 ? [{ customerPhone: { endsWith: last9 } }] : []),
            ],
          },
        })
        .catch(() => 0);
      if (Number(dbOrderCount) > 0) {
        ordersCount = Number(dbOrderCount);
      }
    }

    if (cust) {
      const tagNames = Array.isArray(cust.tags)
        ? cust.tags.map((t: any) => t?.tag?.name).filter((n: unknown): n is string => Boolean(n))
        : [];
      return {
        name: cust.name || customerName || null,
        email: cust.email || null,
        docType: cust.docType || null,
        docNumber: cust.docNumber || null,
        optInStatus: cust.optInStatus ? String(cust.optInStatus) : null,
        tags: tagNames,
        ordersCount,
        totalSpent: Number(cust.totalSpent) || 0,
        notes: cust.notes || null,
        memorySummary: cust.memorySummary || null,
        memoryUpdatedAt: cust.memoryUpdatedAt
          ? new Date(cust.memoryUpdatedAt).toISOString()
          : null,
      };
    }
    if (ordersCount > 0 || customerName) {
      return {
        ...(customerName ? { name: customerName } : {}),
        ordersCount,
      };
    }
  } catch {
    // non-fatal fallback
  }
  return customerName ? { name: customerName } : null;
}

export async function upsertCustomerMemorySummaryInRepo(
  prisma: PrismaClient,
  params: {
    storeId: string;
    customerPhoneDigits: string;
    customerName?: string | null;
    memorySummary: string;
  }
): Promise<void> {
  const cleanSummary = String(params.memorySummary || '').trim().slice(0, 600);
  if (
    !cleanSummary ||
    !process.env.DATABASE_URL ||
    typeof (prisma as any)?.storeCustomer?.findFirst !== 'function' ||
    typeof (prisma as any)?.storeCustomer?.update !== 'function' ||
    params.customerPhoneDigits.length < 6
  ) {
    return;
  }
  try {
    const existing = await (prisma as any).storeCustomer.findFirst({
      where: { storeId: params.storeId, phone: params.customerPhoneDigits },
      select: { id: true },
    });
    if (existing?.id) {
      await (prisma as any).storeCustomer.update({
        where: { id: existing.id },
        data: {
          memorySummary: cleanSummary,
          memoryUpdatedAt: new Date(),
        },
      });
    }
  } catch {
    // non-fatal CRM memory persistence
  }
}

export async function findOrderForChatbotLookupInRepo(
  prisma: PrismaClient,
  params: {
    storeId: string;
    cleanCode?: string;
    orClauses?: any[];
  }
) {
  const orderRepo = (prisma as any)?.order;
  if (!orderRepo || typeof orderRepo.findFirst !== 'function') return null;

  const orderSelect = {
    id: true,
    storeId: true,
    orderNumber: true,
    status: true,
    workflowStage: true,
    amount: true,
    currency: true,
    deliveryMethod: true,
    paymentMethod: true,
    paymentCondition: true,
    pendingPaymentAmount: true,
    shippingCost: true,
    customerName: true,
    customerEmail: true,
    customerPhone: true,
    customerDocType: true,
    customerDocNumber: true,
    createdAt: true,
    items: {
      select: { id: true, productId: true, name: true, price: true, quantity: true },
    },
    store: {
      select: { id: true, username: true, businessName: true, currency: true },
    },
    onlinePayments: {
      where: { provider: 'mercadopago' },
      orderBy: { createdAt: 'desc' as const },
      take: 5,
      select: { id: true, status: true, mpOrderId: true, checkoutUrl: true, amount: true, createdAt: true },
    },
  };

  if (params.cleanCode) {
    return orderRepo
      .findFirst({
        where: {
          storeId: params.storeId,
          id: { equals: params.cleanCode, mode: 'insensitive' },
        },
        select: orderSelect,
      })
      .catch(() => null);
  }

  return orderRepo
    .findFirst({
      where: {
        storeId: params.storeId,
        OR: params.orClauses || [],
      },
      orderBy: { createdAt: 'desc' },
      select: orderSelect,
    })
    .catch(() => null);
}

export async function findOrderForOnlineIntakeInRepo(
  prisma: PrismaClient,
  storeId: string,
  orderId: string
) {
  const orderRepo = (prisma as any)?.order;
  if (!orderRepo || typeof orderRepo.findFirst !== 'function') return null;
  return orderRepo
    .findFirst({
      where: {
        id: { equals: orderId, mode: 'insensitive' },
        storeId,
      },
      select: {
        id: true,
        storeId: true,
        orderNumber: true,
        status: true,
        workflowStage: true,
        amount: true,
        currency: true,
        deliveryMethod: true,
        paymentMethod: true,
        paymentCondition: true,
        pendingPaymentAmount: true,
        shippingCost: true,
        customerName: true,
        customerEmail: true,
        customerPhone: true,
        customerDocType: true,
        customerDocNumber: true,
        items: {
          select: { id: true, productId: true, name: true, price: true, quantity: true },
        },
        store: {
          select: { id: true, username: true, businessName: true, currency: true },
        },
        onlinePayments: {
          where: { provider: 'mercadopago' },
          orderBy: { createdAt: 'desc' as const },
          take: 5,
          select: { id: true, status: true, mpOrderId: true, checkoutUrl: true, amount: true, createdAt: true },
        },
      },
    })
    .catch(() => null);
}

export async function findOrderStatusOnlyForChatbotInRepo(
  prisma: PrismaClient,
  storeId: string,
  orderId: string
): Promise<string | null> {
  const orderRepo = (prisma as any)?.order;
  if (!orderRepo || typeof orderRepo.findFirst !== 'function') return null;
  const dbOrder = await orderRepo
    .findFirst({
      where: {
        id: { equals: orderId, mode: 'insensitive' },
        storeId,
      },
      select: { status: true },
    })
    .catch(() => null);
  return dbOrder?.status ? String(dbOrder.status) : null;
}

export async function syncConversationTagsToCustomerInRepo(
  prisma: PrismaClient,
  storeId: string,
  conversationId: string,
  tagIds: string[]
): Promise<void> {
  if (!process.env.DATABASE_URL || typeof (prisma as any)?.storeCustomer?.findFirst !== 'function') {
    return;
  }
  try {
    const convRow = await prisma.chatbotConversation.findUnique({
      where: { id: conversationId },
      select: { customerId: true, realPhone: true, customerPhone: true },
    });
    let targetCustId = convRow?.customerId || null;
    if (!targetCustId) {
      const digits = String(convRow?.realPhone || convRow?.customerPhone || '')
        .split('@')[0]
        .replace(/\D/g, '');
      if (digits.length >= 6) {
        const found = await prisma.storeCustomer.findFirst({
          where: { storeId, phone: digits },
          select: { id: true },
        });
        if (found?.id) {
          targetCustId = found.id;
          await prisma.chatbotConversation.update({
            where: { id: conversationId },
            data: { customerId: targetCustId },
          });
        }
      }
    }
    if (targetCustId) {
      await prisma.$transaction([
        prisma.storeCustomerTag.deleteMany({ where: { customerId: targetCustId } }),
        ...(tagIds.length > 0
          ? [
              prisma.storeCustomerTag.createMany({
                data: tagIds.map((tagId) => ({ customerId: targetCustId!, tagId })),
                skipDuplicates: true,
              }),
            ]
          : []),
      ]);
    }
  } catch {
    // non-fatal mirror
  }
}

export async function syncConversationMetadataToCustomerInRepo(
  prisma: PrismaClient,
  params: {
    storeId: string;
    conversationId: string;
    phoneDigits: string;
    nextName: string;
    hasCustomerName: boolean;
    customerNameValue?: string | null;
    hasContactEmail: boolean;
    resolvedEmail: string | null;
    hasContactCountry: boolean;
    resolvedCountry: string | null;
    hasContactLanguage: boolean;
    resolvedLanguage: string | null;
    hasUnsubscribed: boolean;
    unsubscribedValue?: boolean;
  }
): Promise<void> {
  if (
    !process.env.DATABASE_URL ||
    typeof (prisma as any)?.storeCustomer?.findFirst !== 'function' ||
    params.phoneDigits.length < 6
  ) {
    return;
  }
  const optInPatch: Record<string, any> = {};
  if (params.hasUnsubscribed) {
    optInPatch.optInStatus = params.unsubscribedValue ? 'de_baja' : 'sin_confirmar';
  }
  const existingCust = await prisma.storeCustomer
    .findFirst({
      where: { storeId: params.storeId, phone: params.phoneDigits },
      select: { id: true },
    })
    .catch(() => null);
  if (existingCust?.id) {
    await prisma.storeCustomer
      .update({
        where: { id: existingCust.id },
        data: {
          ...(params.hasCustomerName && params.customerNameValue
            ? { name: params.customerNameValue }
            : {}),
          ...(params.hasContactEmail ? { email: params.resolvedEmail } : {}),
          ...(params.hasContactCountry ? { country: params.resolvedCountry } : {}),
          ...(params.hasContactLanguage ? { language: params.resolvedLanguage } : {}),
          ...optInPatch,
        },
      })
      .catch(() => {});
    await prisma.chatbotConversation
      .updateMany({
        where: { id: params.conversationId, customerId: null },
        data: { customerId: existingCust.id },
      })
      .catch(() => {});
    return;
  }
  const newCust = await prisma.storeCustomer
    .create({
      data: {
        storeId: params.storeId,
        phone: params.phoneDigits,
        name: params.nextName,
        email: params.resolvedEmail,
        country: params.resolvedCountry,
        language: params.resolvedLanguage,
        ...optInPatch,
      },
    })
    .catch(() => null);
  if (newCust?.id) {
    await prisma.chatbotConversation
      .update({
        where: { id: params.conversationId },
        data: { customerId: newCust.id },
      })
      .catch(() => {});
  }
}

export async function findStoreIdByEvolutionInstanceInRepo(
  prisma: PrismaClient,
  instanceName: string
): Promise<string | null> {
  if (!process.env.DATABASE_URL) return null;
  const foundCfg = await prisma.chatbotConfig.findUnique({
    where: { evolutionInstanceName: instanceName },
    select: { storeId: true },
  });
  return foundCfg?.storeId || null;
}

export async function findAdminChatbotConfigsWithStoreInRepo(prisma: PrismaClient) {
  if (!process.env.DATABASE_URL) return [];
  return prisma.chatbotConfig.findMany({
    orderBy: { updatedAt: 'desc' },
    include: {
      store: {
        select: { id: true, businessName: true, username: true, email: true },
      },
    },
  });
}

export async function findOrderWithStoreForNotificationInRepo(
  prisma: PrismaClient,
  orderId: string
) {
  return prisma.order.findUnique({
    where: { id: orderId },
    include: {
      store: {
        select: { id: true, businessName: true },
      },
    },
  });
}

export async function findConversationIdByStoreAndPhoneCandidateInRepo(
  prisma: PrismaClient,
  storeId: string,
  customerPhone: string
): Promise<string | null> {
  const found = await prisma.chatbotConversation.findUnique({
    where: {
      storeId_customerPhone: { storeId, customerPhone },
    },
    select: { id: true },
  });
  return found?.id || null;
}

export async function findLatestConversationIdByRealPhoneInRepo(
  prisma: PrismaClient,
  storeId: string,
  realPhone: string
): Promise<string | null> {
  const found = await prisma.chatbotConversation.findFirst({
    where: { storeId, realPhone },
    orderBy: { lastMessageAt: 'desc' },
    select: { id: true },
  });
  return found?.id || null;
}

export async function findConnectedChatbotConfigsWithStoreInRepo(prisma: PrismaClient) {
  return prisma.chatbotConfig.findMany({
    where: { connectionStatus: 'connected', evolutionInstanceName: { not: null } },
    include: {
      store: {
        select: { id: true, businessName: true, personalPhone: true, whatsappNumber: true },
      },
    },
  });
}

export async function markChatbotHealthCheckAtInRepo(prisma: PrismaClient, id: string) {
  return prisma.chatbotConfig.update({
    where: { id },
    data: { lastHealthCheckAt: new Date() },
  });
}

export async function findAllChatbotConfigInstanceStatesInRepo(prisma: PrismaClient) {
  return prisma.chatbotConfig.findMany({
    select: { storeId: true, evolutionInstanceName: true, connectionStatus: true },
  });
}

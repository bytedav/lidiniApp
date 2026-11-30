import { PrismaClient } from '@prisma/client';

export async function findStoreForPublicVisitById(prisma: PrismaClient, storeId: string) {
  return prisma.store.findUnique({
    where: { id: storeId },
    select: { id: true, userId: true, isDisabled: true, deletedAt: true },
  });
}

export async function findStoreForPublicVisitBySlug(prisma: PrismaClient, cleanSlug: string) {
  return prisma.store.findFirst({
    where: {
      deletedAt: null,
      OR: [
        { username: cleanSlug },
        { id: cleanSlug },
        { businessName: { equals: cleanSlug, mode: 'insensitive' } },
      ],
    },
    select: { id: true, userId: true, isDisabled: true, deletedAt: true },
  });
}

export async function findStoreForVisitsAuthById(prisma: PrismaClient, storeId: string) {
  return prisma.store.findUnique({
    where: { id: storeId },
    select: { id: true, userId: true },
  });
}

export async function findStoreForVisitsAuthBySlug(prisma: PrismaClient, storeSlug: string) {
  return prisma.store.findFirst({
    where: { username: storeSlug, deletedAt: null },
    select: { id: true, userId: true },
  });
}

export async function findStoreForVisitsAuthByOwner(prisma: PrismaClient, ownerId: string) {
  return prisma.store.findFirst({
    where: { userId: ownerId, deletedAt: null },
    select: { id: true, userId: true },
  });
}

export async function insertUniqueStoreVisit(
  prisma: PrismaClient,
  storeId: string,
  sessionKey: string
): Promise<string | null> {
  const inserted = await prisma.$queryRawUnsafe<{ id: string }[]>(
    `INSERT INTO public.store_visits ("storeId", "sessionKey", "visitedAt")
     VALUES ($1, $2, NOW())
     ON CONFLICT ("storeId", "sessionKey") WHERE "sessionKey" IS NOT NULL DO NOTHING
     RETURNING id`,
    storeId,
    sessionKey
  );
  return inserted?.[0]?.id || null;
}

export async function findStoreVisitsByStoreId(prisma: PrismaClient, storeId: string) {
  return prisma.storeVisit.findMany({
    where: { storeId },
    orderBy: { visitedAt: 'desc' },
    take: 10000,
    select: { id: true, visitedAt: true },
  });
}

export async function fetchStoreSalesAndVisitsSnapshot(
  prisma: PrismaClient,
  storeId: string,
  since: Date | null
) {
  return Promise.all([
    prisma.store.findUnique({
      where: { id: storeId },
      select: { id: true, username: true, businessName: true, currency: true },
    }),
    prisma.order.findMany({
      where: {
        storeId,
        isTestOrder: false,
        ...(since ? { createdAt: { gte: since } } : {}),
      },
      select: {
        id: true,
        orderNumber: true,
        amount: true,
        currency: true,
        status: true,
        workflowStage: true,
        salesChannel: true,
        orderOrigin: true,
        paymentMethod: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.storeVisit.count({
      where: {
        storeId,
        ...(since ? { visitedAt: { gte: since } } : {}),
      },
    }),
  ]);
}

export async function fetchOrderItemsForTopProducts(
  prisma: PrismaClient,
  storeId: string,
  since: Date
) {
  return prisma.orderItem.findMany({
    where: {
      order: {
        storeId,
        isTestOrder: false,
        createdAt: { gte: since },
        status: { notIn: ['Cancelado', 'Rechazado'] },
        workflowStage: { notIn: ['cancelado', 'rechazado'] },
      },
    },
    select: {
      productId: true,
      name: true,
      quantity: true,
      price: true,
    },
  });
}

export async function fetchStoreConversationMetricsSnapshot(
  prisma: PrismaClient,
  storeId: string
) {
  return Promise.all([
    prisma.chatbotConversation.findMany({
      where: { storeId },
      orderBy: { createdAt: 'desc' },
      take: 5000,
      select: {
        id: true,
        channel: true,
        isSale: true,
        createdAt: true,
        lastMessageAt: true,
        _count: {
          select: {
            orders: {
              where: {
                isTestOrder: false,
                status: { notIn: ['Cancelado', 'Rechazado'] },
                workflowStage: { notIn: ['cancelado', 'rechazado'] },
              },
            },
          },
        },
        messages: {
          where: { sender: { in: ['bot', 'store'] } },
          take: 1,
          select: { id: true },
        },
      },
    }),
    prisma.chatbotMessage.findMany({
      where: {
        sender: 'client',
        conversation: { storeId },
      },
      orderBy: { createdAt: 'desc' },
      take: 5000,
      select: {
        createdAt: true,
        conversation: {
          select: { channel: true },
        },
      },
    }),
  ]);
}


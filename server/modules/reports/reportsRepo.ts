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
  const visitId = globalThis.crypto.randomUUID();
  const inserted = await prisma.$queryRawUnsafe<{ id: string }[]>(
    `INSERT INTO public.store_visits ("id", "storeId", "sessionKey", "visitedAt")
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT ("storeId", "sessionKey") WHERE "sessionKey" IS NOT NULL DO NOTHING
     RETURNING id`,
    visitId,
    storeId,
    sessionKey
  );
  return inserted?.[0]?.id || null;
}

export async function findStoreVisitsByStoreId(prisma: PrismaClient, storeId: string) {
  return prisma.$queryRawUnsafe<Array<{ day_str: string; visit_count: number }>>(
    `SELECT to_char(
              sv."visitedAt" AT TIME ZONE COALESCE(NULLIF(s."businessHoursTimezone", ''), 'America/Lima'),
              'YYYY-MM-DD'
            ) AS day_str,
            COUNT(*)::int AS visit_count
     FROM public.store_visits sv
     JOIN public.stores s ON s.id = sv."storeId"
     WHERE sv."storeId" = $1
       AND sv."visitedAt" >= NOW() - INTERVAL '90 days'
     GROUP BY 1
     ORDER BY 1 DESC`,
    storeId
  );
}

export async function fetchStoreSalesAndVisitsSnapshot(
  prisma: PrismaClient,
  storeId: string,
  since: Date | null
) {
  return Promise.all([
    prisma.store.findUnique({
      where: { id: storeId },
      select: {
        id: true,
        username: true,
        businessName: true,
        currency: true,
        businessHoursTimezone: true,
      },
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
  const [conversations, clientMessageBuckets] = await Promise.all([
    prisma.$queryRawUnsafe<
      Array<{
        id: string;
        channel: string | null;
        createdAt: Date;
        lastMessageAt: Date;
        hasReply: boolean;
        isSale: boolean;
      }>
    >(
      `SELECT
         cc.id,
         cc.channel::text AS channel,
         cc."createdAt",
         cc."lastMessageAt",
         EXISTS (
           SELECT 1
           FROM public.chatbot_messages cm
           WHERE cm."conversationId" = cc.id
             AND cm.sender::text IN ('bot', 'store')
         ) AS "hasReply",
         (
           COALESCE(cc."isSale", false)
           OR EXISTS (
             SELECT 1
             FROM public.orders o
             WHERE o."chatbotConversationId" = cc.id
               AND o."isTestOrder" = false
               AND o.status::text NOT IN ('Cancelado', 'Rechazado')
               AND o."workflowStage"::text NOT IN ('cancelado', 'rechazado')
           )
         ) AS "isSale"
       FROM public.chatbot_conversations cc
       WHERE cc."storeId" = $1
       ORDER BY cc."createdAt" DESC
       LIMIT 5000`,
      storeId
    ),
    prisma.$queryRawUnsafe<
      Array<{
        hourBucket: Date;
        channel: string | null;
        msgCount: number;
      }>
    >(
      `SELECT
         date_trunc('hour', cm."createdAt") AS "hourBucket",
         cm.channel,
         COUNT(*)::int AS "msgCount"
       FROM (
         SELECT m."createdAt", c.channel::text AS channel
         FROM public.chatbot_messages m
         INNER JOIN public.chatbot_conversations c ON c.id = m."conversationId"
         WHERE c."storeId" = $1
           AND m.sender::text = 'client'
         ORDER BY m."createdAt" DESC
         LIMIT 5000
       ) cm
       GROUP BY 1, 2
       ORDER BY 1 DESC`,
      storeId
    ),
  ]);

  return [conversations, clientMessageBuckets] as const;
}


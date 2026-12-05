import type { PrismaClient } from '@prisma/client';
import { measureDb } from '../../core';

export async function generateNextStoreOrderNumberInRepo(
  prisma: PrismaClient,
  storeId: string
): Promise<string> {
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ maxnum: string | null }>>(
      `SELECT COALESCE(MAX(CASE WHEN "orderNumber" ~ '^\\d+$' THEN "orderNumber"::bigint ELSE 0 END), 0)::text AS maxnum
       FROM "orders" WHERE "storeId" = $1`,
      storeId
    );
    const maxNum = Number(rows?.[0]?.maxnum || 0);
    return String(Math.max(177500, maxNum) + 1);
  } catch {
    return String(Math.floor(177500 + Math.random() * 80000));
  }
}

export async function findOrderWithStoreForStatusInRepo(prisma: PrismaClient, orderId: string) {
  return prisma.order.findUnique({
    where: { id: orderId },
    include: {
      store: {
        select: { userId: true, isDisabled: true, disabledReason: true, suspensionReason: true },
      },
    },
  });
}

export async function findOrdersWithStoreByIdsInRepo(prisma: PrismaClient, orderIds: string[]) {
  return prisma.order.findMany({
    where: { id: { in: orderIds } },
    include: {
      store: {
        select: { userId: true, isDisabled: true, disabledReason: true, suspensionReason: true },
      },
    },
  });
}

export async function findOrderWithItemsAndStoreByIdInRepo(
  prisma: PrismaClient,
  orderId: string
) {
  return prisma.order.findUnique({
    where: { id: orderId },
    include: {
      items: true,
      onlinePayments: {
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          provider: true,
          mpOrderId: true,
          checkoutUrl: true,
          providerPaymentId: true,
          status: true,
          amount: true,
          statusDetail: true,
          paidAt: true,
          createdAt: true,
          updatedAt: true,
        },
      },
      store: {
        select: {
          id: true,
          userId: true,
          isDisabled: true,
          disabledReason: true,
          suspensionReason: true,
        },
      },
    },
  });
}

export async function updateOrderWithHistoryInRepo(
  prisma: PrismaClient,
  params: {
    orderId: string;
    data: Record<string, any>;
    historyEntry: {
      action: string;
      fromStage: string;
      toStage: string;
      title: string;
      details: string;
      actor: string;
    };
  }
) {
  return prisma.order.update({
    where: { id: params.orderId },
    data: {
      ...params.data,
      history: {
        create: params.historyEntry,
      },
    },
    include: {
      items: true,
      history: { orderBy: { createdAt: 'desc' } },
      onlinePayments: {
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          provider: true,
          mpOrderId: true,
          checkoutUrl: true,
          providerPaymentId: true,
          status: true,
          amount: true,
          statusDetail: true,
          paidAt: true,
          createdAt: true,
          updatedAt: true,
        },
      },
    },
  });
}

export async function bulkUpdateOrdersWithHistoryInRepo(
  prisma: PrismaClient,
  params: {
    groups: Array<{ orderIds: string[]; data: Record<string, any> }>;
    historyRows: Array<{
      orderId: string;
      action: string;
      fromStage: string;
      toStage: string;
      title: string;
      details: string;
      actor: string;
    }>;
    orderedIds: string[];
  }
) {
  return prisma.$transaction(async (tx) => {
    for (const group of params.groups) {
      if (group.orderIds.length === 0) continue;
      await tx.order.updateMany({
        where: { id: { in: group.orderIds } },
        data: group.data,
      });
    }

    if (params.historyRows.length > 0 && typeof (tx as any)?.orderHistory?.createMany === 'function') {
      await tx.orderHistory.createMany({
        data: params.historyRows,
      });
    }

    const fetched = await tx.order.findMany({
      where: { id: { in: params.orderedIds } },
      include: {
        items: true,
        history: { orderBy: { createdAt: 'desc' } },
        onlinePayments: {
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: {
            id: true,
            provider: true,
            mpOrderId: true,
            checkoutUrl: true,
            providerPaymentId: true,
            status: true,
            amount: true,
            statusDetail: true,
            paidAt: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });

    const byId = new Map(fetched.map((o: any) => [o.id, o]));
    return params.orderedIds.map((id) => byId.get(id)).filter(Boolean);
  });
}

export async function findStorePromotionByIdInRepo(
  prisma: PrismaClient,
  storeId: string,
  promotionId: string
) {
  if (typeof (prisma as any)?.promotion?.findFirst !== 'function') return null;
  return prisma.promotion.findFirst({
    where: { id: promotionId, storeId },
    select: { id: true, name: true },
  });
}

export async function findStoreProductsImagesByIdsInRepo(
  prisma: PrismaClient,
  storeId: string,
  productIds: string[]
) {
  if (productIds.length === 0) return [];
  return prisma.product.findMany({
    where: { id: { in: productIds }, storeId },
    select: {
      id: true,
      images: true,
      variants: {
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          isCombinable: true,
          selectionType: true,
          options: {
            where: { visible: true },
            orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            select: {
              id: true,
              visible: true,
              imageUrl: true,
              images: true,
            },
          },
        },
      },
      skus: {
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          combinationKey: true,
          optionIds: true,
          visible: true,
          imageUrl: true,
          images: true,
        },
      },
    },
  });
}

export async function applyOrderPatchTransactionInRepo(
  prisma: PrismaClient,
  params: {
    orderId: string;
    updateData: Record<string, any>;
    replacementItems: Array<{
      name: string;
      price: number;
      quantity: number;
      productId: string | null;
      skuId?: string | null;
      imageUrl: string | null;
      variantOptionIds: string[];
    }> | null;
    historyEvents: Array<{
      action: string;
      fromStage?: string | null;
      toStage?: string | null;
      title: string;
      details?: string | null;
    }>;
  }
) {
  return prisma.$transaction(async (tx) => {
    if (params.replacementItems) {
      await tx.orderItem.deleteMany({ where: { orderId: params.orderId } });
    }
    return tx.order.update({
      where: { id: params.orderId },
      data: {
        ...params.updateData,
        ...(params.replacementItems ? { items: { create: params.replacementItems } } : {}),
        ...(params.historyEvents.length > 0
          ? {
              history: {
                create: params.historyEvents.map((ev) => ({
                  action: ev.action,
                  fromStage: ev.fromStage || null,
                  toStage: ev.toStage || null,
                  title: ev.title,
                  details: ev.details || null,
                  actor: 'Tienda',
                })),
              },
            }
          : {}),
      },
      include: {
        items: true,
        history: { orderBy: { createdAt: 'desc' } },
        onlinePayments: {
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: {
            id: true,
            provider: true,
            mpOrderId: true,
            checkoutUrl: true,
            providerPaymentId: true,
            status: true,
            amount: true,
            statusDetail: true,
            paidAt: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });
  });
}

export async function findPublicAvailableStoreProductsInRepo(
  prisma: PrismaClient,
  storeId: string,
  productIds: string[]
) {
  return prisma.product.findMany({
    where: {
      id: { in: productIds },
      storeId,
      isArchived: false,
    },
    include: {
      productCategories: { select: { categoryId: true } },
      variants: {
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        include: {
          options: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] },
        },
      },
      skus: {
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        include: {
          wholesaleTiers: {
            orderBy: [{ minQuantity: 'asc' }, { sortOrder: 'asc' }],
          },
        },
      },
      wholesaleTiers: {
        orderBy: [{ minQuantity: 'asc' }, { sortOrder: 'asc' }],
      },
    },
  });
}

export async function findStoreProductsWithVariantsByIdsInRepo(
  prisma: PrismaClient,
  storeId: string,
  productIds: string[]
) {
  if (productIds.length === 0 || typeof (prisma as any)?.product?.findMany !== 'function') return [];
  return prisma.product.findMany({
    where: { id: { in: productIds }, storeId },
    include: {
      productCategories: { select: { categoryId: true } },
      variants: {
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        include: {
          options: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] },
        },
      },
      skus: {
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        include: {
          wholesaleTiers: {
            orderBy: [{ minQuantity: 'asc' }, { sortOrder: 'asc' }],
          },
        },
      },
      wholesaleTiers: {
        orderBy: [{ minQuantity: 'asc' }, { sortOrder: 'asc' }],
      },
    },
  });
}

export async function decrementProductSkusStockInRepo(
  prisma: PrismaClient,
  deductions: Array<{ skuId: string; quantity: number }>
) {
  if (!process.env.DATABASE_URL || deductions.length === 0) return;
  const skuIds = deductions.map((d) => d.skuId);
  const qtys = deductions.map((d) => Math.max(1, Math.trunc(d.quantity)));
  await prisma
    .$executeRawUnsafe(
      `UPDATE "product_skus" AS ps
       SET "stockQuantity" = GREATEST(0, COALESCE(ps."stockQuantity", 0) - d.qty),
           "hasStock" = (GREATEST(0, COALESCE(ps."stockQuantity", 0) - d.qty) > 0),
           "updatedAt" = NOW()
       FROM unnest($1::text[], $2::int4[]) AS d(id, qty)
       WHERE ps.id = d.id
         AND ps."manageStock" = true
         AND ps."stockQuantity" IS NOT NULL`,
      skuIds,
      qtys
    )
    .catch(() => {});
}

export async function findActiveShippingZonesWithTypesInRepo(
  prisma: PrismaClient,
  storeId: string
) {
  return prisma.shippingZone.findMany({
    where: { storeId, isActive: true },
    orderBy: { sortOrder: 'asc' },
    include: {
      deliveryTypes: {
        where: { isReady: true },
        orderBy: { sortOrder: 'asc' },
      },
    },
  });
}

export async function findStoreCustomerByIdInRepo(
  prisma: PrismaClient,
  storeId: string,
  customerId: string
) {
  return prisma.storeCustomer.findFirst({
    where: { id: customerId, storeId },
  });
}

export async function findStoreCustomerByPhoneOrNameInRepo(
  prisma: PrismaClient,
  storeId: string,
  phone: string,
  name: string
) {
  const custDelegate = (prisma as any)?.storeCustomer;
  if (!custDelegate || (typeof custDelegate.findMany !== 'function' && typeof custDelegate.findFirst !== 'function')) {
    return null;
  }
  if (phone) {
    if (phone.length >= 8 && typeof custDelegate.findMany === 'function') {
      const tail = phone.slice(-9);
      const rows = await custDelegate.findMany({
        where: {
          storeId,
          OR: [{ phone }, { phone: { endsWith: tail } }],
        },
        take: 5,
      });
      if (!Array.isArray(rows) || rows.length === 0) return null;
      return rows.find((r: any) => r.phone === phone) || rows[0];
    }
    const exact = await custDelegate.findFirst({
      where: { storeId, phone },
    });
    if (exact) return exact;
    if (phone.length >= 8) {
      const tail = phone.slice(-9);
      return custDelegate.findFirst({
        where: { storeId, phone: { endsWith: tail } },
      });
    }
    return null;
  }
  if (typeof custDelegate.findFirst !== 'function') return null;
  return custDelegate.findFirst({
    where: {
      storeId,
      OR: [{ phone: null }, { phone: '' }],
      name: { equals: name, mode: 'insensitive' },
    },
  });
}

export async function updateStoreCustomerActivityInRepo(
  prisma: PrismaClient,
  customerId: string,
  data: Record<string, any>
) {
  return prisma.storeCustomer.update({
    where: { id: customerId },
    data,
  });
}

export async function createStoreCustomerInRepo(
  prisma: PrismaClient,
  data: {
    storeId: string;
    name: string;
    phone: string | null;
    countryCode: string;
    email: string | null;
    docType: string | null;
    docNumber: string | null;
    ordersCount: number;
    totalSpent: number;
    lastOrderAt: Date | null;
    lastActivityAt: Date;
  }
) {
  return prisma.storeCustomer.create({ data });
}

export async function createStoreCustomerEventSafeInRepo(
  prisma: PrismaClient,
  data: {
    storeId: string;
    customerId: string;
    eventType: string;
    title: string;
    occurredAt: Date;
  }
) {
  return prisma.storeCustomerEvent.create({ data }).catch(() => {});
}

export async function findStoreConversationByIdInRepo(
  prisma: PrismaClient,
  storeId: string,
  conversationId: string
) {
  if (typeof (prisma as any)?.chatbotConversation?.findFirst !== 'function') return null;
  return prisma.chatbotConversation.findFirst({
    where: { id: conversationId, storeId },
    select: { id: true },
  });
}

export async function createOrderRecordInRepo(
  prisma: PrismaClient,
  data: any,
  options?: { lightIncludes?: boolean }
) {
  if (options?.lightIncludes) {
    return prisma.order.create({
      data,
      include: {
        items: true,
        history: { orderBy: { createdAt: 'desc' } },
      },
    });
  }
  return prisma.order.create({
    data,
    include: {
      items: true,
      history: { orderBy: { createdAt: 'desc' } },
      store: {
        select: {
          id: true,
          username: true,
          businessName: true,
          currency: true,
        },
      },
      onlinePayments: {
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          provider: true,
          mpOrderId: true,
          checkoutUrl: true,
          providerPaymentId: true,
          status: true,
          amount: true,
          statusDetail: true,
          paidAt: true,
          createdAt: true,
          updatedAt: true,
        },
      },
    },
  });
}

export async function deleteOrderAtomicSqlInRepo(
  prisma: PrismaClient,
  params: {
    orderId: string;
    isAdmin: boolean;
    authUserId: string;
    selfPauseReasonLower: string;
    resolvedDbUserId: string;
    authUserEmail?: string;
  }
) {
  const cleanEmail = String(params.authUserEmail || '').trim().toLowerCase();
  const rows = await prisma.$queryRawUnsafe<any[]>(
    `WITH target AS (
       SELECT o.id, o."storeId", o."workflowStage", s."userId", s."isDisabled", s."disabledReason", s."suspensionReason"::text AS "suspensionReason"
       FROM "orders" o
       JOIN "stores" s ON s.id = o."storeId"
       WHERE o.id = $1
     ),
     del AS (
       DELETE FROM "orders" o
       USING target t
       WHERE o.id = t.id
         AND t."workflowStage" <> 'finalizado'
         AND (
           $2::boolean
           OR t."userId" = $3
           OR t."userId" = $5
           OR EXISTS (
             SELECT 1 FROM "store_members" sm
             WHERE sm."storeId" = t."storeId"
               AND LOWER(COALESCE(sm.status, 'active')) = 'active'
               AND LOWER(COALESCE(sm.role, '')) = 'admin'
               AND (
                 sm."userId" = $3
                 OR sm."userId" = $5
                 OR ($6 <> '' AND LOWER(sm.email) = $6)
               )
           )
         )
         AND (
           $2::boolean
           OR NOT (
             t."isDisabled" = true
             AND (
               t."suspensionReason" IN ('admin_suspension', 'admin_deleted')
               OR (t."suspensionReason" IS NULL AND LOWER(COALESCE(t."disabledReason", '')) <> $4)
             )
           )
         )
       RETURNING o.id
     )
     SELECT
       (SELECT COUNT(*)::int FROM target) AS found,
       (SELECT "storeId" FROM target LIMIT 1) AS "storeId",
       (SELECT "workflowStage"::text FROM target LIMIT 1) AS "workflowStage",
       (SELECT "userId" FROM target LIMIT 1) AS "userId",
       (SELECT "isDisabled" FROM target LIMIT 1) AS "isDisabled",
       (SELECT "disabledReason" FROM target LIMIT 1) AS "disabledReason",
       (SELECT "suspensionReason" FROM target LIMIT 1) AS "suspensionReason",
       (SELECT id FROM del LIMIT 1) AS "deletedId"`,
    params.orderId,
    params.isAdmin,
    params.authUserId,
    params.selfPauseReasonLower,
    params.resolvedDbUserId,
    cleanEmail
  );
  return rows?.[0] || null;
}

export async function findOrderForDeleteFallbackInRepo(prisma: PrismaClient, orderId: string) {
  return prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      storeId: true,
      workflowStage: true,
      store: {
        select: { userId: true, isDisabled: true, disabledReason: true, suspensionReason: true },
      },
    },
  });
}

export async function deleteOrderByIdInRepo(prisma: PrismaClient, orderId: string) {
  return prisma.order.delete({ where: { id: orderId } });
}

export async function findOrderForPublicTrackingInRepo(prisma: PrismaClient, orderId: string) {
  return prisma.order.findUnique({
    where: { id: orderId },
    include: {
      items: true,
      onlinePayments: {
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          provider: true,
          mpOrderId: true,
          checkoutUrl: true,
          status: true,
          amount: true,
          paidAt: true,
          createdAt: true,
          updatedAt: true,
        },
      },
      store: {
        select: {
          id: true,
          username: true,
          businessName: true,
          whatsappNumber: true,
          primaryColor: true,
          logoUrl: true,
          currency: true,
        },
      },
    },
  });
}

export async function resolveTargetStoreForOrderInRepo(
  prisma: PrismaClient,
  params: { storeId?: unknown; storeSlug?: unknown }
): Promise<{
  id: string;
  userId: string;
  username?: string;
  businessName?: string;
  currency?: string;
  moduleMayoristas?: boolean;
  isDisabled: boolean;
  disabledReason: string | null;
  suspensionReason: string | null;
} | null> {
  if (params.storeId) {
    return prisma.store.findUnique({
      where: { id: String(params.storeId) },
      select: {
        id: true,
        userId: true,
        username: true,
        businessName: true,
        currency: true,
        moduleMayoristas: true,
        isDisabled: true,
        disabledReason: true,
        suspensionReason: true,
      },
    });
  }
  if (params.storeSlug) {
    const cleanSlug = String(params.storeSlug)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_-]/g, '');
    return prisma.store.findFirst({
      where: {
        deletedAt: null,
        OR: [{ username: cleanSlug }, { id: cleanSlug }],
      },
      select: {
        id: true,
        userId: true,
        username: true,
        businessName: true,
        currency: true,
        moduleMayoristas: true,
        isDisabled: true,
        disabledReason: true,
        suspensionReason: true,
      },
    });
  }
  return null;
}

export async function findStoreOrdersForAgentInRepo(
  prisma: PrismaClient,
  where: Record<string, any>,
  limit: number
) {
  return prisma.order.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: limit,
    include: {
      items: true,
    },
  });
}

export async function findOrderByIdentifierInRepo(
  prisma: PrismaClient,
  storeId: string,
  identifier: string,
  includeDetails: boolean
) {
  if (includeDetails) {
    return prisma.order.findFirst({
      where: {
        storeId,
        OR: [{ id: identifier }, { orderNumber: identifier }],
      },
      include: {
        items: true,
        history: { orderBy: { createdAt: 'desc' }, take: 15 },
      },
    });
  }
  return prisma.order.findFirst({
    where: {
      storeId,
      OR: [{ id: identifier }, { orderNumber: identifier }],
    },
    select: {
      id: true,
      storeId: true,
      orderNumber: true,
      status: true,
      workflowStage: true,
      paymentCondition: true,
    },
  });
}

export async function findPaginatedOrdersByStoreIdInRepo(
  prisma: PrismaClient,
  storeId: string,
  opts: {
    limit: number;
    cursor?: string | null;
    workflowStage?: string | null;
    status?: string | null;
    search?: string | null;
  }
) {
  const safeLimit = Math.max(1, Math.min(100, Math.trunc(opts.limit || 30)));
  const cleanSearch = String(opts.search || '').trim();
  const cleanStage = String(opts.workflowStage || '').trim();
  const cleanStatus = String(opts.status || '').trim();

  const where: Record<string, any> = {
    storeId,
    ...(cleanStage ? { workflowStage: cleanStage } : {}),
    ...(cleanStatus ? { status: cleanStatus === 'Histórico' ? 'Historico' : cleanStatus } : {}),
    ...(cleanSearch
      ? {
          OR: [
            { orderNumber: { contains: cleanSearch, mode: 'insensitive' } },
            { customerName: { contains: cleanSearch, mode: 'insensitive' } },
            { customerPhone: { contains: cleanSearch, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  return measureDb('ordersRepo.findPaginatedOrdersByStoreId', async () => {
    const rows = await prisma.order.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: safeLimit + 1,
      ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
      include: {
        items: {
          include: {
            product: { select: { images: true } },
          },
        },
        onlinePayments: {
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: {
            id: true,
            provider: true,
            mpOrderId: true,
            checkoutUrl: true,
            providerPaymentId: true,
            status: true,
            amount: true,
            statusDetail: true,
            paidAt: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });

    const hasMore = rows.length > safeLimit;
    const sliced = hasMore ? rows.slice(0, safeLimit) : rows;
    const nextCursor = hasMore && sliced.length > 0 ? sliced[sliced.length - 1].id : null;

    return {
      rows: sliced,
      nextCursor,
      hasMore,
    };
  });
}

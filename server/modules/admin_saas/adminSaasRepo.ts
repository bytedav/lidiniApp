import type { AdminAuditAction, AdminAuditTargetEntity, PrismaClient } from '@prisma/client';

export async function insertAdminAuditLog(
  prisma: PrismaClient,
  data: {
    adminUserId?: string;
    action: AdminAuditAction;
    targetEntity: AdminAuditTargetEntity;
    targetId?: string;
    targetName?: string;
    details?: any;
    ip: string;
    userAgent?: string;
  }
) {
  return prisma.adminAuditLog.create({ data });
}

export async function findSaasSettingDefault(prisma: PrismaClient) {
  return prisma.saasSetting.findUnique({ where: { id: 'default' } });
}

export async function upsertSaasSettingDefault(prisma: PrismaClient, data: any) {
  return prisma.saasSetting.upsert({
    where: { id: 'default' },
    update: data,
    create: { id: 'default', ...data },
  });
}

export async function createFeedbackRecord(
  prisma: PrismaClient,
  data: { storeId: string | null; userId: string; message: string }
) {
  return prisma.feedback.create({ data });
}

export async function findPublicNewsItems(prisma: PrismaClient, _targetStoreId: string | null) {
  return prisma.newsItem.findMany({
    where: {
      isPublished: true,
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function findAllAdminNewsItems(prisma: PrismaClient) {
  return prisma.newsItem.findMany({
    orderBy: { createdAt: 'desc' },
  });
}

export async function createNewsItemRecord(prisma: PrismaClient, data: any) {
  return prisma.newsItem.create({ data });
}

export async function updateNewsItemRecord(prisma: PrismaClient, id: string, data: any) {
  return prisma.newsItem.update({ where: { id }, data });
}

export async function findNewsItemById(prisma: PrismaClient, id: string) {
  return prisma.newsItem.findUnique({ where: { id } });
}

export async function deleteNewsItemById(prisma: PrismaClient, id: string) {
  return prisma.newsItem.delete({ where: { id } });
}

export async function findAdminMetricsSnapshot(prisma: PrismaClient) {
  if (process.env.DATABASE_URL && typeof prisma.$queryRawUnsafe === 'function') {
    try {
      const [
        storeAggRows,
        disabledStoreRows,
        expiringRows,
        txAggRows,
        newsCount,
        onboardingProfiles,
        monthlyTxRows,
        monthlyStoreRows,
        chatbotAggRows,
      ] = await Promise.all([
        prisma.$queryRawUnsafe<any[]>(`
          SELECT
            COUNT(*)::int AS "totalStores",
            COUNT(*) FILTER (WHERE NOT s."isDisabled")::int AS "activeStores",
            COALESCE(SUM(s.balance), 0)::double precision AS "totalCirculatingBalance",
            COUNT(*) FILTER (WHERE s."createdAt" >= NOW() - INTERVAL '7 days')::int AS "newStoresThisWeek",
            COUNT(*) FILTER (
              WHERE to_char(s."createdAt" AT TIME ZONE 'America/Lima', 'YYYY-MM') =
                    to_char(NOW() AT TIME ZONE 'America/Lima', 'YYYY-MM')
            )::int AS "newStoresThisMonth",
            COUNT(*) FILTER (
              WHERE NOT EXISTS (SELECT 1 FROM products p WHERE p."storeId" = s.id)
            )::int AS "storesWithoutProducts",
            COUNT(*) FILTER (WHERE sub."planIsActive" IS TRUE)::int AS "activeSubs",
            COUNT(*) FILTER (
              WHERE LOWER(COALESCE(pl."planKey", 'gratuito')) = 'gratuito'
                 OR sub.id IS NULL
                 OR sub."isCancelled" IS TRUE
                 OR sub."planIsActive" IS NOT TRUE
            )::int AS "freeSubs",
            COUNT(*) FILTER (
              WHERE LOWER(COALESCE(pl."planKey", '')) = 'inicial'
                AND sub."isCancelled" IS NOT TRUE
                AND sub."planIsActive" IS TRUE
            )::int AS "inicialSubs",
            COUNT(*) FILTER (
              WHERE LOWER(COALESCE(pl."planKey", '')) = 'comercial'
                AND sub."isCancelled" IS NOT TRUE
                AND sub."planIsActive" IS TRUE
            )::int AS "commercialSubs",
            COUNT(*) FILTER (
              WHERE LOWER(COALESCE(pl."planKey", '')) = 'premium'
                AND sub."isCancelled" IS NOT TRUE
                AND sub."planIsActive" IS TRUE
            )::int AS "premiumSubs"
          FROM stores s
          LEFT JOIN subscriptions sub ON sub."storeId" = s.id
          LEFT JOIN plans pl ON pl.id = sub."planConfigId"
          WHERE s."deletedAt" IS NULL
        `),
        prisma.$queryRawUnsafe<any[]>(`
          SELECT "isDisabled", "disabledReason", "suspensionReason"
          FROM stores
          WHERE "deletedAt" IS NULL AND "isDisabled" IS TRUE
        `),
        prisma.$queryRawUnsafe<any[]>(`
          SELECT
            s.id AS "storeId",
            s.username,
            COALESCE(NULLIF(s."businessName", ''), s.username) AS "businessName",
            COALESCE(s."whatsappNumber", '') AS "whatsappNumber",
            COALESCE(s.email, '') AS email,
            'PLAN_' || UPPER(COALESCE(pl."planKey", 'gratuito')) AS "planName",
            sub."billingCycle"::text AS "billingCycle",
            to_char(sub."planExpiryDate" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "planExpiryDate"
          FROM subscriptions sub
          JOIN stores s ON s.id = sub."storeId"
          LEFT JOIN plans pl ON pl.id = sub."planConfigId"
          WHERE s."deletedAt" IS NULL
            AND sub."isCancelled" IS NOT TRUE
            AND sub."planIsActive" IS TRUE
            AND LOWER(COALESCE(pl."planKey", 'gratuito')) <> 'gratuito'
            AND sub."planExpiryDate" IS NOT NULL
            AND sub."planExpiryDate" <= NOW() + INTERVAL '7 days'
        `),
        prisma.$queryRawUnsafe<any[]>(`
          SELECT
            COUNT(*) FILTER (WHERE bt.status = 'pendiente_verificacion')::int AS "pendingRecharges",
            COALESCE(SUM(CASE WHEN bt.status = 'completado' AND bt.type IN ('recarga_yape', 'recarga_transferencia') THEN bt.amount ELSE 0 END), 0)::double precision AS "revenueTotal",
            COALESCE(SUM(CASE
              WHEN bt.status = 'completado'
               AND bt.type IN ('recarga_yape', 'recarga_transferencia')
               AND to_char(COALESCE(bt."approvedAt", bt."createdAt") AT TIME ZONE 'America/Lima', 'YYYY-MM') =
                   to_char(NOW() AT TIME ZONE 'America/Lima', 'YYYY-MM')
              THEN bt.amount ELSE 0 END), 0)::double precision AS "revenueThisMonth",
            COALESCE(SUM(CASE
              WHEN bt.status = 'completado'
               AND bt.type IN ('recarga_yape', 'recarga_transferencia')
               AND to_char(COALESCE(bt."approvedAt", bt."createdAt") AT TIME ZONE 'America/Lima', 'YYYY-MM') =
                   to_char((NOW() AT TIME ZONE 'America/Lima') - INTERVAL '1 month', 'YYYY-MM')
              THEN bt.amount ELSE 0 END), 0)::double precision AS "revenueLastMonth",
            COALESCE(SUM(CASE
              WHEN bt.status = 'completado'
               AND bt.type IN ('recarga_yape', 'recarga_transferencia')
               AND COALESCE(bt."approvedAt", bt."createdAt") >= NOW() - INTERVAL '30 days'
              THEN bt.amount ELSE 0 END), 0)::double precision AS "revenueLast30Days",
            COALESCE(SUM(CASE
              WHEN bt.status = 'completado'
               AND bt.type = 'pago_plan'
               AND to_char(COALESCE(bt."approvedAt", bt."createdAt") AT TIME ZONE 'America/Lima', 'YYYY-MM') =
                   to_char(NOW() AT TIME ZONE 'America/Lima', 'YYYY-MM')
              THEN ABS(bt.amount) ELSE 0 END), 0)::double precision AS "planSalesThisMonth",
            COALESCE(SUM(CASE
              WHEN bt.status = 'completado' AND bt.type IN ('recarga_yape', 'recarga_transferencia')
              THEN COALESCE(bt."bonusAmount", 0)
              WHEN bt.status = 'completado' AND bt.type = 'recarga_manual_admin'
               AND (COALESCE(bt.title, '') ~* 'bienvenida' OR bt.id ~* '^tx[-_]bono')
              THEN bt.amount + COALESCE(bt."bonusAmount", 0)
              WHEN bt.status = 'completado' AND bt.type = 'recarga_manual_admin'
              THEN COALESCE(bt."bonusAmount", 0)
              ELSE 0 END), 0)::double precision AS "bonusesGrantedTotal"
          FROM balance_transactions bt
          JOIN stores s ON s.id = bt."storeId"
          WHERE s."deletedAt" IS NULL
        `),
        prisma.newsItem.count(),
        prisma.userOnboardingProfile
          .findMany({
            select: {
              acquisitionSource: true,
              acquisitionOtherDetail: true,
              businessModel: true,
              dailyOrdersRange: true,
              whatsappOnboardingOptIn: true,
              completedAt: true,
              createdAt: true,
              store: { select: { businessName: true, username: true } },
            },
            orderBy: { createdAt: 'desc' },
          })
          .catch(() => []),
        prisma.$queryRawUnsafe<any[]>(`
          SELECT
            to_char(COALESCE(bt."approvedAt", bt."createdAt") AT TIME ZONE 'America/Lima', 'YYYY-MM') AS "monthKey",
            COALESCE(SUM(CASE WHEN bt.status = 'completado' AND bt.type IN ('recarga_yape', 'recarga_transferencia') THEN bt.amount ELSE 0 END), 0)::double precision AS "revenue",
            COALESCE(SUM(CASE WHEN bt.status = 'completado' AND bt.type = 'pago_plan' THEN ABS(bt.amount) ELSE 0 END), 0)::double precision AS "planSales"
          FROM balance_transactions bt
          JOIN stores s ON s.id = bt."storeId"
          WHERE s."deletedAt" IS NULL
            AND COALESCE(bt."approvedAt", bt."createdAt") >= NOW() - INTERVAL '7 months'
          GROUP BY 1
        `).catch(() => []),
        prisma.$queryRawUnsafe<any[]>(`
          SELECT
            to_char(s."createdAt" AT TIME ZONE 'America/Lima', 'YYYY-MM') AS "monthKey",
            COUNT(*)::int AS "newStores"
          FROM stores s
          WHERE s."deletedAt" IS NULL
            AND s."createdAt" >= NOW() - INTERVAL '7 months'
          GROUP BY 1
        `).catch(() => []),
        prisma.$queryRawUnsafe<any[]>(`
          SELECT
            COUNT(*) FILTER (WHERE cc."connectionStatus" = 'connected')::int AS "waConnected",
            COUNT(*) FILTER (WHERE cc."connectionStatus" = 'qr')::int AS "waWaitingQr"
          FROM chatbot_configs cc
          JOIN stores s ON s.id = cc."storeId"
          WHERE s."deletedAt" IS NULL
        `).catch(() => []),
      ]);

      return {
        aggregated: {
          storeAgg: storeAggRows?.[0] || {},
          disabledStoreRows: disabledStoreRows || [],
          expiringRows: expiringRows || [],
          txAgg: txAggRows?.[0] || {},
          newsCount,
          monthlyTxRows: monthlyTxRows || [],
          monthlyStoreRows: monthlyStoreRows || [],
          chatbotAgg: chatbotAggRows?.[0] || { waConnected: 0, waWaitingQr: 0 },
        },
        stores: [],
        txs: [],
        newsCount,
        onboardingProfiles,
        waConnected: Number(chatbotAggRows?.[0]?.waConnected) || 0,
        waWaitingQr: Number(chatbotAggRows?.[0]?.waWaitingQr) || 0,
      };
    } catch (err) {
      console.warn('[findAdminMetricsSnapshot] SQL aggregate fallback to Prisma:', err);
    }
  }

  const [stores, txs, newsCount, onboardingProfiles, waConnected, waWaitingQr] = await Promise.all([
    prisma.store.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        username: true,
        businessName: true,
        whatsappNumber: true,
        email: true,
        balance: true,
        isDisabled: true,
        disabledReason: true,
        suspensionReason: true,
        createdAt: true,
        subscription: {
          select: {
            planConfigId: true,
            billingCycle: true,
            planExpiryDate: true,
            planIsActive: true,
            isCancelled: true,
            planConfig: {
              select: {
                planKey: true,
                name: true,
              },
            },
          },
        },
        _count: {
          select: { products: true },
        },
      },
    }),
    prisma.balanceTransaction.findMany({
      where: {
        store: { deletedAt: null },
      },
      select: {
        id: true,
        type: true,
        title: true,
        amount: true,
        bonusAmount: true,
        status: true,
        approvedAt: true,
        createdAt: true,
      },
    }),
    prisma.newsItem.count(),
    prisma.userOnboardingProfile
      .findMany({
        select: {
          acquisitionSource: true,
          acquisitionOtherDetail: true,
          businessModel: true,
          dailyOrdersRange: true,
          whatsappOnboardingOptIn: true,
          completedAt: true,
          createdAt: true,
          store: { select: { businessName: true, username: true } },
        },
        orderBy: { createdAt: 'desc' },
      })
      .catch(() => []),
    prisma.chatbotConfig
      .count({ where: { connectionStatus: 'connected', store: { deletedAt: null } } })
      .catch(() => 0),
    prisma.chatbotConfig
      .count({ where: { connectionStatus: 'qr', store: { deletedAt: null } } })
      .catch(() => 0),
  ]);

  return {
    aggregated: null,
    stores,
    txs,
    newsCount,
    onboardingProfiles,
    waConnected,
    waWaitingQr,
  };
}

export async function findAdminStoresWithPlanCounts(
  prisma: PrismaClient,
  statusFilter: string
) {
  const [stores, plans] = await Promise.all([
    prisma.store.findMany({
      where: {
        deletedAt: null,
        ...(statusFilter === 'activas' ? { isDisabled: false } : {}),
        ...(statusFilter === 'inactivas' || statusFilter === 'deshabilitadas'
          ? { isDisabled: true }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        userId: true,
        username: true,
        businessName: true,
        category: true,
        country: true,
        whatsappNumber: true,
        email: true,
        balance: true,
        isDisabled: true,
        disabledReason: true,
        suspensionReason: true,
        adminNotes: true,
        showMiWebModule: true,
        moduleMayoristas: true,
        moduleAsesores: true,
        createdAt: true,
        subscription: {
          select: {
            planConfigId: true,
            billingCycle: true,
            planExpiryDate: true,
            planIsActive: true,
            isCancelled: true,
            paymentProvider: true,
            mpPreapprovalId: true,
            mpStatus: true,
            autoRenew: true,
            planConfig: {
              select: {
                planKey: true,
                name: true,
                productLimit: true,
              },
            },
          },
        },
        _count: {
          select: {
            products: true,
            orders: {
              where: {
                isTestOrder: false,
                status: { notIn: ['Cancelado', 'Rechazado'] },
                workflowStage: { notIn: ['cancelado', 'rechazado'] },
              },
            },
          },
        },
        user: {
          select: {
            phone: true,
            phoneCountryCode: true,
            onboardingProfile: {
              select: {
                salesChannels: true,
                dailyOrdersRange: true,
                businessModel: true,
                catalogSizeRange: true,
                monthlyAdSpendRange: true,
                acquisitionSource: true,
                acquisitionOtherDetail: true,
                whatsappOnboardingOptIn: true,
                completedAt: true,
              },
            },
          },
        },
      },
    }),
    prisma.planConfig.findMany({ select: { planKey: true, productLimit: true } }),
  ]);

  return { stores, plans };
}

export async function findStoreHistorySnapshot(prisma: PrismaClient, storeId: string) {
  return Promise.all([
    prisma.balanceTransaction.findMany({
      where: { storeId },
      orderBy: { createdAt: 'desc' },
      take: 40,
    }),
    prisma.subscription.findUnique({
      where: { storeId },
      include: { planConfig: { select: { name: true, productLimit: true, planKey: true } } },
    }),
    prisma.store.findUnique({
      where: { id: storeId },
      select: {
        id: true,
        showMiWebModule: true,
        moduleMayoristas: true,
        moduleAsesores: true,
        chatbotConfig: {
          select: {
            connectionStatus: true,
            connectedPhone: true,
            evolutionInstanceName: true,
            isEnabled: true,
            sellerActive: true,
          },
        },
      },
    }),
    prisma.order.aggregate({
      where: {
        storeId,
        isTestOrder: false,
        status: { notIn: ['Cancelado', 'Rechazado'] },
        workflowStage: { notIn: ['cancelado', 'rechazado'] },
      },
      _count: { _all: true },
      _sum: { amount: true },
      _max: { createdAt: true },
    }),
  ]);
}

export async function updateStoreAdminNotesRecord(
  prisma: PrismaClient,
  storeId: string,
  adminNotes: string | null
) {
  return prisma.store.update({
    where: { id: storeId },
    data: { adminNotes },
    select: { id: true, username: true, adminNotes: true },
  });
}

export async function adjustStoreBalanceInTransaction(
  prisma: PrismaClient,
  params: {
    storeId: string;
    isDebit: boolean;
    delta: number;
    amount: number;
    numericBonus: number;
    reason: string;
    adminUserId?: string;
  }
) {
  return prisma.$transaction(async (txPrisma) => {
    const store = await txPrisma.store.findUnique({
      where: { id: params.storeId },
      select: { id: true, username: true, balance: true },
    });
    if (!store) {
      throw new Error('Tienda no encontrada');
    }

    const safeAmount = Number(Number(params.amount || 0).toFixed(2));
    const safeBonus = Number(Math.max(0, Number(params.numericBonus || 0)).toFixed(2));
    const safeDelta = Number(Number(params.delta || 0).toFixed(2));
    const currentBalance = Number(store.balance) || 0;
    const nextBalance = Number((currentBalance + safeDelta).toFixed(2));
    if (nextBalance < 0) {
      throw new Error(
        `El descuento excede el saldo actual (S/ ${currentBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`
      );
    }
    if (!Number.isFinite(nextBalance) || Math.abs(nextBalance) > 99_999_999.99) {
      throw new Error('El saldo resultante supera el límite máximo permitido (S/ 99,999,999.99)');
    }

    await txPrisma.$executeRawUnsafe(`SET LOCAL app.allow_balance_update = 'true';`);
    const updatedStore = await txPrisma.store.update({
      where: { id: params.storeId },
      data: { balance: nextBalance },
      select: { id: true, username: true, balance: true },
    });

    const txRecord = await txPrisma.balanceTransaction.create({
      data: {
        id: `tx_${params.isDebit ? 'adj' : 'adm'}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        storeId: params.storeId,
        type: params.isDebit ? 'ajuste_admin' : 'recarga_manual_admin',
        title: params.isDebit
          ? `Ajuste administrativo: ${params.reason}`
          : `Acreditación manual: ${params.reason}`,
        amount: params.isDebit ? -safeAmount : safeAmount,
        bonusAmount: !params.isDebit && safeBonus > 0 ? safeBonus : null,
        status: 'completado',
        approvedAt: new Date(),
        adminNotes: params.reason,
        adminUserId: params.adminUserId,
      },
    });

    return { updatedStore, txRecord, previousBalance: currentBalance, nextBalance };
  });
}

export async function findStoreForSubscription(prisma: PrismaClient, storeId: string) {
  return prisma.store.findUnique({
    where: { id: storeId },
    select: { id: true, username: true },
  });
}

export async function findPlanConfigByKey(prisma: PrismaClient, planKey: string) {
  return prisma.planConfig.findFirst({
    where: { planKey },
    select: { id: true, name: true },
  });
}

export async function upsertStoreSubscription(
  prisma: PrismaClient,
  params: {
    storeId: string;
    normalizedCycle: string;
    normalizedExpiry: Date | null;
    isFree: boolean;
    planIsActive: boolean;
    planConfigId?: string;
    planKey: string;
  }
) {
  const resolvedConfigId = params.planConfigId || `plan_${params.planKey}`;
  return prisma.subscription.upsert({
    where: { storeId: params.storeId },
    update: {
      billingCycle: params.normalizedCycle as any,
      planExpiryDate: params.normalizedExpiry,
      planIsActive: params.isFree ? true : Boolean(params.planIsActive),
      isCancelled: false,
      planConfigId: resolvedConfigId,
      paymentProvider: params.isFree ? 'free' : 'admin',
      mpPreapprovalId: null,
      mpStatus: null,
      mpNextPaymentDate: null,
      autoRenew: false,
      cancelledAt: null,
    },
    create: {
      id: `sub_${params.storeId}`,
      storeId: params.storeId,
      billingCycle: params.normalizedCycle as any,
      planExpiryDate: params.normalizedExpiry,
      planIsActive: params.isFree ? true : Boolean(params.planIsActive),
      isCancelled: false,
      planConfigId: resolvedConfigId,
      paymentProvider: params.isFree ? 'free' : 'admin',
      autoRenew: false,
    },
    include: {
      planConfig: { select: { id: true, planKey: true, name: true, productLimit: true } },
    },
  });
}

export async function updateStoreDisabledStatus(
  prisma: PrismaClient,
  params: { storeId: string; isDisabled: boolean; disabledReason: string | null }
) {
  return prisma.store.update({
    where: { id: params.storeId },
    data: {
      isDisabled: params.isDisabled,
      disabledReason: params.disabledReason,
      suspensionReason: params.isDisabled ? 'admin_suspension' : null,
    },
    select: {
      id: true,
      username: true,
      isDisabled: true,
      disabledReason: true,
      suspensionReason: true,
    },
  });
}

export async function findStoreForDelete(prisma: PrismaClient, storeId: string) {
  return prisma.store.findUnique({
    where: { id: storeId },
    include: {
      user: true,
      categories: { select: { imageUrl: true } },
      brands: { select: { imageUrl: true } },
      products: {
        select: {
          id: true,
          images: true,
          variants: {
            select: {
              options: { select: { imageUrl: true, images: true } },
            },
          },
          skus: { select: { imageUrl: true, images: true } },
        },
      },
      paymentConfig: { select: { qrImages: true } },
      manualPaymentMethods: { select: { qrImages: true } },
      transactions: { select: { receiptUrl: true } },
      chatbotConfig: { select: { evolutionInstanceName: true } },
      chatbotAgentConfig: { select: { draftJson: true, publishedJson: true } },
      agentFlowNodes: {
        select: {
          mediaItems: { select: { url: true } },
        },
      },
    },
  });
}

export async function findChatbotMessagesMediaByStore(prisma: PrismaClient, storeId: string) {
  return prisma.chatbotMessage.findMany({
    where: {
      conversation: { storeId },
      mediaUrl: { not: null },
    },
    select: { mediaUrl: true },
  });
}

export async function softDeleteStoreRecord(prisma: PrismaClient, storeId: string) {
  return prisma.store.update({
    where: { id: storeId },
    data: {
      deletedAt: new Date(),
      isDisabled: true,
      disabledReason: 'Eliminada por el administrador',
      suspensionReason: 'admin_deleted',
    },
  });
}

export async function findSharedUrlsAcrossOtherStores(
  prisma: PrismaClient,
  storeId: string,
  uniqueCandidateUrls: string[]
) {
  const [
    otherStores,
    otherCategories,
    otherBrands,
    otherProducts,
    otherVarOpts,
    otherSkus,
    otherTxs,
    otherChatbotMedia,
    otherPayConfigs,
    otherManualMethods,
    otherFlowMedia,
    otherAgentConfigs,
  ] = await Promise.all([
    prisma.store.findMany({
      where: {
        id: { not: storeId },
        OR: [
          { logoUrl: { in: uniqueCandidateUrls } },
          { bannerUrl: { in: uniqueCandidateUrls } },
          { mobileBannerUrl: { in: uniqueCandidateUrls } },
        ],
      },
      select: { logoUrl: true, bannerUrl: true, mobileBannerUrl: true },
    }),
    prisma.category.findMany({
      where: { storeId: { not: storeId }, imageUrl: { in: uniqueCandidateUrls } },
      select: { imageUrl: true },
    }),
    prisma.brand.findMany({
      where: { storeId: { not: storeId }, imageUrl: { in: uniqueCandidateUrls } },
      select: { imageUrl: true },
    }),
    prisma.product.findMany({
      where: {
        storeId: { not: storeId },
        images: { hasSome: uniqueCandidateUrls },
      },
      select: { images: true },
    }),
    prisma.productVariantOption.findMany({
      where: {
        variant: { product: { storeId: { not: storeId } } },
        OR: [
          { imageUrl: { in: uniqueCandidateUrls } },
          { images: { hasSome: uniqueCandidateUrls } },
        ],
      },
      select: { imageUrl: true, images: true },
    }),
    prisma.productSku.findMany({
      where: {
        product: { storeId: { not: storeId } },
        OR: [
          { imageUrl: { in: uniqueCandidateUrls } },
          { images: { hasSome: uniqueCandidateUrls } },
        ],
      },
      select: { imageUrl: true, images: true },
    }),
    prisma.balanceTransaction.findMany({
      where: {
        storeId: { not: storeId },
        receiptUrl: { in: uniqueCandidateUrls },
      },
      select: { receiptUrl: true },
    }),
    prisma.chatbotMessage.findMany({
      where: {
        conversation: { storeId: { not: storeId } },
        mediaUrl: { in: uniqueCandidateUrls },
      },
      select: { mediaUrl: true },
    }),
    prisma.storePaymentConfig.findMany({
      where: {
        storeId: { not: storeId },
        qrImages: { hasSome: uniqueCandidateUrls },
      },
      select: { qrImages: true },
    }),
    prisma.storeManualPaymentMethod.findMany({
      where: {
        storeId: { not: storeId },
        qrImages: { hasSome: uniqueCandidateUrls },
      },
      select: { qrImages: true },
    }),
    prisma.agentFlowMediaItem.findMany({
      where: {
        node: { storeId: { not: storeId } },
        url: { in: uniqueCandidateUrls },
      },
      select: { url: true },
    }),
    typeof (prisma as any)?.chatbotAgentConfig?.findMany === 'function'
      ? (prisma as any).chatbotAgentConfig.findMany({
          where: { storeId: { not: storeId } },
          select: { draftJson: true, publishedJson: true },
        })
      : Promise.resolve([]),
  ]);

  return {
    otherStores,
    otherCategories,
    otherBrands,
    otherProducts,
    otherVarOpts,
    otherSkus,
    otherTxs,
    otherChatbotMedia,
    otherPayConfigs,
    otherManualMethods,
    otherFlowMedia,
    otherAgentConfigs,
  };
}

export async function hardDeleteStoreGraphInTransaction(
  prisma: PrismaClient,
  params: {
    storeId: string;
    targetUserId: string | null;
    targetUserEmail: string;
    isOwnerAdmin: boolean;
  }
): Promise<boolean> {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  let userDeleted = false;

  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(
        `DELETE FROM public.chatbot_messages WHERE "conversationId" IN (
          SELECT id FROM public.chatbot_conversations WHERE "storeId" = $1
        )`,
        params.storeId
      );
      await tx.chatbotConversation.deleteMany({ where: { storeId: params.storeId } });
      await tx.chatbotConfig.deleteMany({ where: { storeId: params.storeId } });

      await tx.storeVisit.deleteMany({ where: { storeId: params.storeId } });

      await tx.feedback.deleteMany({
        where: {
          OR: [
            { storeId: params.storeId },
            ...(params.targetUserId && !params.isOwnerAdmin
              ? [{ userId: params.targetUserId }]
              : []),
          ],
        },
      });

      await tx.adminAnnouncementRecipient
        .deleteMany({
          where: { storeId: params.storeId },
        })
        .catch(() => {});
      await tx.adminAnnouncement
        .deleteMany({
          where: {
            isGlobal: false,
            recipients: { none: {} },
          },
        })
        .catch(() => {});
      if (params.targetUserId && !params.isOwnerAdmin) {
        await tx.newsItem
          .updateMany({ where: { authorId: params.targetUserId }, data: { authorId: null } })
          .catch(() => {});
        await tx.adminAnnouncement
          .updateMany({ where: { authorId: params.targetUserId }, data: { authorId: null } })
          .catch(() => {});
        await tx.blogPost
          .updateMany({ where: { authorId: params.targetUserId }, data: { authorId: null } })
          .catch(() => {});
        await tx.tutorialItem
          .updateMany({ where: { authorId: params.targetUserId }, data: { authorId: null } })
          .catch(() => {});
      }

      await tx.$executeRawUnsafe(
        `UPDATE public.order_items
         SET "productId" = NULL
         WHERE "productId" IN (SELECT id FROM public.products WHERE "storeId" = $1)`,
        params.storeId
      );

      await tx.$executeRawUnsafe(
        `DELETE FROM public.order_items WHERE "orderId" IN (SELECT id FROM public.orders WHERE "storeId" = $1)`,
        params.storeId
      );

      await tx.$executeRawUnsafe(
        `DELETE FROM public.order_history WHERE "orderId" IN (SELECT id FROM public.orders WHERE "storeId" = $1)`,
        params.storeId
      );

      await tx.orderOnlinePayment.deleteMany({ where: { storeId: params.storeId } });
      await tx.order.deleteMany({ where: { storeId: params.storeId } });

      await tx.$executeRawUnsafe(
        `DELETE FROM public.product_wholesale_tiers WHERE "productId" IN (
          SELECT id FROM public.products WHERE "storeId" = $1
        )`,
        params.storeId
      );

      await tx.$executeRawUnsafe(
        `DELETE FROM public.product_sku_wholesale_tiers WHERE "productSkuId" IN (
          SELECT ps.id FROM public.product_skus ps
          JOIN public.products p ON ps."productId" = p.id
          WHERE p."storeId" = $1
        )`,
        params.storeId
      );

      await tx.$executeRawUnsafe(
        `DELETE FROM public.product_skus WHERE "productId" IN (
          SELECT id FROM public.products WHERE "storeId" = $1
        )`,
        params.storeId
      );

      await tx.$executeRawUnsafe(
        `DELETE FROM public.product_variant_options WHERE "variantId" IN (
          SELECT pv.id FROM public.product_variants pv
          JOIN public.products p ON pv."productId" = p.id
          WHERE p."storeId" = $1
        )`,
        params.storeId
      );

      await tx.$executeRawUnsafe(
        `DELETE FROM public.product_variants WHERE "productId" IN (
          SELECT id FROM public.products WHERE "storeId" = $1
        )`,
        params.storeId
      );

      await tx.productPriceHistory.deleteMany({ where: { storeId: params.storeId } });
      await tx.stockMovement.deleteMany({ where: { storeId: params.storeId } });
      await tx.product.deleteMany({ where: { storeId: params.storeId } });
      await tx.category.deleteMany({ where: { storeId: params.storeId } });

      await tx.$executeRawUnsafe(
        `DELETE FROM public.time_ranges WHERE "scheduleId" IN (
          SELECT id FROM public.day_schedules WHERE "storeId" = $1
        )`,
        params.storeId
      );

      await tx.daySchedule.deleteMany({ where: { storeId: params.storeId } });
      await tx.subscription.deleteMany({ where: { storeId: params.storeId } });
      await tx.balanceTransaction.deleteMany({ where: { storeId: params.storeId } });
      await tx.promotionHistory.deleteMany({ where: { storeId: params.storeId } });
      await tx.promotion.deleteMany({ where: { storeId: params.storeId } });
      await tx.shippingZone.deleteMany({ where: { storeId: params.storeId } });
      await tx.storeManualPaymentMethod.deleteMany({ where: { storeId: params.storeId } });
      await tx.mercadoPagoOAuthState.deleteMany({ where: { storeId: params.storeId } });
      await tx.storeMercadoPagoCredential.deleteMany({ where: { storeId: params.storeId } });
      await tx.storePaymentConfig.deleteMany({ where: { storeId: params.storeId } });
      await tx.storeMember.deleteMany({ where: { storeId: params.storeId } });
      await tx.storeMayaNumber.deleteMany({ where: { storeId: params.storeId } });
      await tx.storeBillingCard.deleteMany({ where: { storeId: params.storeId } });
      await tx.storeApiKey.deleteMany({ where: { storeId: params.storeId } });
      await tx.storeIntegration.deleteMany({ where: { storeId: params.storeId } });
      await tx.storeDomain.deleteMany({ where: { storeId: params.storeId } });
      await tx.pushSubscription.deleteMany({ where: { storeId: params.storeId } });
      await tx.customerOAuthCode.deleteMany({ where: { storeId: params.storeId } });
      await tx.customerSession.deleteMany({ where: { storeId: params.storeId } });
      await tx.customerOtpChallenge.deleteMany({ where: { storeId: params.storeId } });
      await tx.storeCustomerEvent.deleteMany({ where: { storeId: params.storeId } });
      await tx.contactSegment.deleteMany({ where: { storeId: params.storeId } });
      await tx.contactCustomField.deleteMany({ where: { storeId: params.storeId } });
      await tx.storeCustomer.deleteMany({ where: { storeId: params.storeId } });
      await tx.aiActionLog.deleteMany({ where: { storeId: params.storeId } });
      await tx.agentCopilotSession.deleteMany({ where: { storeId: params.storeId } });
      await tx.agentFlowEdge.deleteMany({ where: { storeId: params.storeId } });
      await tx.agentFlowNode.deleteMany({ where: { storeId: params.storeId } });
      await tx.chatbotAgentConfigVersion.deleteMany({ where: { storeId: params.storeId } });
      await tx.chatbotAgentConfig.deleteMany({ where: { storeId: params.storeId } });
      await tx.chatbotChannelConfig.deleteMany({ where: { storeId: params.storeId } });
      await tx.chatbotPauseRule.deleteMany({ where: { storeId: params.storeId } });
      await tx.chatbotTag.deleteMany({ where: { storeId: params.storeId } });
      await tx.userOnboardingProfile.updateMany({
        where: { storeId: params.storeId },
        data: { storeId: null },
      });

      await tx.store.delete({ where: { id: params.storeId } });

      if (params.targetUserId && !params.isOwnerAdmin) {
        const remainingStores = await tx.store.count({
          where: { userId: params.targetUserId },
        });

        if (remainingStores === 0) {
          console.log(
            `[API /api/admin/stores/delete] Eliminando usuario ${params.targetUserEmail || params.targetUserId} (${params.targetUserId}) de public.users y auth.users...`
          );

          await tx.balanceTransaction.updateMany({
            where: { adminUserId: params.targetUserId },
            data: { adminUserId: null },
          });
          await tx.adminAuditLog.updateMany({
            where: { adminUserId: params.targetUserId },
            data: { adminUserId: null },
          });

          if (uuidRegex.test(params.targetUserId)) {
            await tx.$executeRawUnsafe(
              `DO $$ BEGIN DELETE FROM auth.users WHERE id = $1::uuid; EXCEPTION WHEN OTHERS THEN NULL; END $$;`,
              params.targetUserId
            );
          }

          await tx.user.deleteMany({ where: { id: params.targetUserId } });

          if (params.targetUserEmail) {
            const residualUsers = await tx.user.findMany({
              where: {
                email: { equals: params.targetUserEmail, mode: 'insensitive' },
                role: 'user',
              },
              select: { id: true, _count: { select: { stores: true } } },
            });
            for (const ru of residualUsers) {
              if (ru._count.stores === 0) {
                await tx.feedback.deleteMany({ where: { userId: ru.id } });
                await tx.newsItem
                  .updateMany({ where: { authorId: ru.id }, data: { authorId: null } })
                  .catch(() => {});
                await tx.adminAnnouncement
                  .updateMany({ where: { authorId: ru.id }, data: { authorId: null } })
                  .catch(() => {});
                await tx.blogPost
                  .updateMany({ where: { authorId: ru.id }, data: { authorId: null } })
                  .catch(() => {});
                await tx.tutorialItem
                  .updateMany({ where: { authorId: ru.id }, data: { authorId: null } })
                  .catch(() => {});
                await tx.balanceTransaction.updateMany({
                  where: { adminUserId: ru.id },
                  data: { adminUserId: null },
                });
                await tx.adminAuditLog.updateMany({
                  where: { adminUserId: ru.id },
                  data: { adminUserId: null },
                });
                if (uuidRegex.test(ru.id)) {
                  await tx.$executeRawUnsafe(
                    `DO $$ BEGIN DELETE FROM auth.users WHERE id = $1::uuid; EXCEPTION WHEN OTHERS THEN NULL; END $$;`,
                    ru.id
                  );
                }
                await tx.user.deleteMany({ where: { id: ru.id } });
              }
            }

            const [leftUsers, leftStores] = await Promise.all([
              tx.user.count({
                where: { email: { equals: params.targetUserEmail, mode: 'insensitive' } },
              }),
              tx.store.count({
                where: { email: { equals: params.targetUserEmail, mode: 'insensitive' } },
              }),
            ]);
            if (leftUsers === 0 && leftStores === 0) {
              await tx.$executeRawUnsafe(
                `DO $$ BEGIN DELETE FROM auth.users WHERE LOWER(email) = LOWER($1); EXCEPTION WHEN OTHERS THEN NULL; END $$;`,
                params.targetUserEmail
              );
            }
          }

          userDeleted = true;
        }
      }
    },
    { timeout: 30000 }
  );

  return userDeleted;
}

export async function findAdminRecharges(prisma: PrismaClient, cleanFilter: string) {
  const where: any = {};
  if (cleanFilter === 'pendientes') where.status = 'pendiente_verificacion';
  else if (cleanFilter === 'completados') where.status = 'completado';
  else if (cleanFilter === 'rechazados') where.status = 'rechazado';

  return prisma.balanceTransaction.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 250,
    include: {
      store: { select: { username: true, businessName: true, email: true } },
    },
  });
}

export async function findRechargeForReview(prisma: PrismaClient, txId: string) {
  return prisma.balanceTransaction.findUnique({
    where: { id: txId },
    include: {
      store: { select: { id: true, username: true, businessName: true, balance: true } },
    },
  });
}

export async function approveRechargeTransaction(
  prisma: PrismaClient,
  params: {
    txId: string;
    storeId: string;
    creditToAdd: number;
    cleanNotes: string;
    adminUserId?: string;
  }
) {
  const updatedStore = await prisma.$transaction(async (txPrisma) => {
    await txPrisma.$executeRawUnsafe(`SET LOCAL app.allow_balance_update = 'true';`);
    return txPrisma.store.update({
      where: { id: params.storeId },
      data: {
        balance: { increment: params.creditToAdd },
      },
    });
  });

  await prisma.balanceTransaction.update({
    where: { id: params.txId },
    data: {
      status: 'completado',
      approvedAt: new Date(),
      adminNotes: params.cleanNotes || undefined,
      adminUserId: params.adminUserId,
    },
  });

  return Number(updatedStore.balance);
}

export async function rejectRechargeTransaction(
  prisma: PrismaClient,
  params: {
    txId: string;
    storeId: string;
    amount: number;
    cleanNotes: string;
    effectiveBadge: string;
    newsDesc: string;
    adminUserId?: string;
  }
) {
  const [, announcementItem] = await Promise.all([
    prisma.balanceTransaction.update({
      where: { id: params.txId },
      data: {
        status: 'rechazado',
        adminNotes: params.cleanNotes || undefined,
        adminUserId: params.adminUserId,
      },
    }),
    createAdminAnnouncementRecord(prisma, {
      badge: params.effectiveBadge as any,
      title: `Recarga Rechazada (S/ ${params.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`,
      description: params.newsDesc,
      isGlobal: false,
      isPublished: true,
      authorId: params.adminUserId || null,
      storeIds: [params.storeId],
    }),
  ]);
  return announcementItem.id;
}

export async function findAllPlanConfigs(prisma: PrismaClient) {
  return prisma.planConfig.findMany({
    orderBy: { sortOrder: 'asc' },
  });
}

export async function updatePlanConfigById(
  prisma: PrismaClient,
  planId: string,
  updatePayload: any
) {
  return prisma.planConfig.update({
    where: { id: planId },
    data: updatePayload,
  });
}

export async function findAllBusinessCategories(prisma: PrismaClient) {
  return prisma.businessCategory.findMany({
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });
}

export async function findDuplicateBusinessCategory(
  prisma: PrismaClient,
  cleanName: string,
  excludeId?: string
) {
  return prisma.businessCategory.findFirst({
    where: {
      name: { equals: cleanName, mode: 'insensitive' },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
  });
}

export async function upsertBusinessCategory(
  prisma: PrismaClient,
  params: {
    slugId: string;
    name: string;
    sortOrder?: number;
    isActive?: boolean;
  }
) {
  return prisma.businessCategory.upsert({
    where: { id: params.slugId },
    update: {
      name: params.name,
      ...(params.sortOrder !== undefined ? { sortOrder: Number(params.sortOrder) || 0 } : {}),
      ...(params.isActive !== undefined ? { isActive: Boolean(params.isActive) } : {}),
    },
    create: {
      id: params.slugId,
      name: params.name,
      sortOrder: Number(params.sortOrder) || 0,
      isActive: params.isActive !== false,
    },
  });
}

export async function findBusinessCategoryById(prisma: PrismaClient, id: string) {
  return prisma.businessCategory.findUnique({ where: { id } });
}

export async function deleteBusinessCategoryById(prisma: PrismaClient, id: string) {
  return prisma.businessCategory.delete({ where: { id } });
}

export async function findAdminFeedbacks(prisma: PrismaClient) {
  return prisma.feedback.findMany({
    orderBy: { createdAt: 'desc' },
    take: 150,
    include: {
      store: {
        select: {
          id: true,
          businessName: true,
          username: true,
          email: true,
          whatsappNumber: true,
        },
      },
    },
  });
}

export async function findFeedbackById(prisma: PrismaClient, id: string) {
  return prisma.feedback.findUnique({
    where: { id },
    include: {
      store: { select: { id: true, username: true, businessName: true } },
    },
  });
}

export async function deleteFeedbackRecord(prisma: PrismaClient, id: string) {
  return prisma.feedback.delete({ where: { id } });
}

export async function findAdminAuditLogs(
  prisma: PrismaClient,
  params: { limit: number; q?: string; action?: string }
) {
  const where: any = {};
  if (params.action && params.action !== 'todos') {
    where.action = params.action;
  }
  const cleanQ = String(params.q || '').trim();
  if (cleanQ) {
    where.OR = [
      { targetName: { contains: cleanQ, mode: 'insensitive' } },
      { targetId: { contains: cleanQ, mode: 'insensitive' } },
      { ip: { contains: cleanQ, mode: 'insensitive' } },
      { adminUser: { email: { contains: cleanQ, mode: 'insensitive' } } },
    ];
  }
  return prisma.adminAuditLog.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: params.limit,
    include: {
      adminUser: { select: { email: true, fullName: true } },
    },
  });
}

export async function findAdminUsers(
  prisma: PrismaClient,
  params: { q: string; roleFilter: string }
) {
  const where: any = {};
  if (params.roleFilter === 'admins') {
    where.role = { in: ['admin', 'superadmin'] };
  } else if (params.roleFilter === 'users') {
    where.role = 'user';
  }
  if (params.q) {
    where.OR = [
      { email: { contains: params.q, mode: 'insensitive' } },
      { fullName: { contains: params.q, mode: 'insensitive' } },
      {
        stores: {
          some: {
            OR: [
              { username: { contains: params.q, mode: 'insensitive' } },
              { businessName: { contains: params.q, mode: 'insensitive' } },
            ],
          },
        },
      },
    ];
  }

  return prisma.user.findMany({
    where,
    orderBy: [{ role: 'desc' }, { createdAt: 'desc' }],
    take: 80,
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      isActive: true,
      createdAt: true,
      stores: {
        where: { deletedAt: null },
        select: { id: true, username: true, businessName: true },
      },
    },
  });
}

export async function findUserRoleRecord(prisma: PrismaClient, targetUserId: string) {
  return prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, email: true, role: true, isActive: true },
  });
}

export async function updateUserRoleRecord(
  prisma: PrismaClient,
  targetUserId: string,
  updateData: any
) {
  return prisma.user.update({
    where: { id: targetUserId },
    data: updateData,
    select: { id: true, email: true, role: true, isActive: true },
  });
}

export async function findStoreOwnerAndMembers(prisma: PrismaClient, storeId: string) {
  return prisma.store.findFirst({
    where: { id: storeId, deletedAt: null },
    select: {
      id: true,
      username: true,
      businessName: true,
      userId: true,
      email: true,
      user: {
        select: {
          id: true,
          email: true,
          fullName: true,
        },
      },
      members: {
        orderBy: [{ isOwner: 'desc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          storeId: true,
          userId: true,
          grantedByUserId: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          status: true,
          isOwner: true,
          invitedAt: true,
          acceptedAt: true,
          createdAt: true,
        },
      },
    },
  });
}

export async function findUserByEmailInsensitive(prisma: PrismaClient, cleanEmail: string) {
  return prisma.user.findFirst({
    where: { email: { equals: cleanEmail, mode: 'insensitive' } },
    select: { id: true, email: true, fullName: true, phone: true },
  });
}

export async function upsertStoreMemberByAdmin(
  prisma: PrismaClient,
  params: {
    storeId: string;
    email: string;
    userId: string | null;
    grantedByUserId?: string;
    name: string;
    phone: string;
    role: 'Admin' | 'Usuario';
    status: 'active' | 'pending';
  }
) {
  const acceptedAt = params.status === 'active' ? new Date() : null;
  return prisma.storeMember.upsert({
    where: {
      storeId_email: {
        storeId: params.storeId,
        email: params.email,
      },
    },
    update: {
      ...(params.userId ? { userId: params.userId } : {}),
      ...(params.grantedByUserId ? { grantedByUserId: params.grantedByUserId } : {}),
      ...(params.name ? { name: params.name } : {}),
      ...(params.phone ? { phone: params.phone } : {}),
      role: params.role,
      status: params.status,
      ...(acceptedAt ? { acceptedAt } : { acceptedAt: null }),
    },
    create: {
      id: `mem_adm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      storeId: params.storeId,
      userId: params.userId,
      grantedByUserId: params.grantedByUserId || null,
      name: params.name,
      email: params.email,
      phone: params.phone,
      role: params.role,
      status: params.status,
      isOwner: false,
      invitedAt: new Date(),
      acceptedAt,
    },
  });
}

export async function deleteStoreMemberByAdmin(
  prisma: PrismaClient,
  storeId: string,
  memberId: string
) {
  const existing = await prisma.storeMember.findFirst({
    where: { id: memberId, storeId },
    select: {
      id: true,
      storeId: true,
      userId: true,
      email: true,
      role: true,
      status: true,
      isOwner: true,
    },
  });
  if (!existing) return { found: false as const };
  if (existing.isOwner) return { found: true as const, isOwner: true as const, existing };

  await prisma.storeMember.delete({
    where: { id: memberId },
  });
  return { found: true as const, isOwner: false as const, existing };
}

export async function bulkUpdateStoresDisabledStatus(
  prisma: PrismaClient,
  params: { storeIds: string[]; isDisabled: boolean; disabledReason: string | null }
) {
  const stores = await prisma.store.findMany({
    where: { id: { in: params.storeIds }, deletedAt: null },
    select: { id: true, username: true },
  });
  if (stores.length === 0) return [];
  const validIds = stores.map((s) => s.id);
  await prisma.store.updateMany({
    where: { id: { in: validIds } },
    data: {
      isDisabled: params.isDisabled,
      disabledReason: params.disabledReason,
      suspensionReason: params.isDisabled ? 'admin_suspension' : null,
    },
  });
  return stores;
}

export async function updateStoreModulesRecord(
  prisma: PrismaClient,
  params: {
    storeId: string;
    showMiWebModule?: boolean;
    moduleMayoristas?: boolean;
    moduleAsesores?: boolean;
  }
) {
  const data: any = {};
  if (params.showMiWebModule !== undefined) data.showMiWebModule = Boolean(params.showMiWebModule);
  if (params.moduleMayoristas !== undefined) data.moduleMayoristas = Boolean(params.moduleMayoristas);
  if (params.moduleAsesores !== undefined) data.moduleAsesores = Boolean(params.moduleAsesores);

  return prisma.store.update({
    where: { id: params.storeId },
    data,
    select: {
      id: true,
      username: true,
      showMiWebModule: true,
      moduleMayoristas: true,
      moduleAsesores: true,
    },
  });
}

export async function createTargetedNewsBatch(
  prisma: PrismaClient,
  params: {
    storeIds: string[];
    badge: string;
    title: string;
    description: string;
    authorId?: string | null;
  }
) {
  const stores = await prisma.store.findMany({
    where: { id: { in: params.storeIds }, deletedAt: null },
    select: { id: true, username: true, businessName: true },
  });
  if (stores.length === 0) return { announcement: null, stores: [] };

  const announcement = await createAdminAnnouncementRecord(prisma, {
    badge: params.badge as any,
    title: params.title,
    description: params.description,
    isGlobal: false,
    isPublished: true,
    authorId: params.authorId || null,
    storeIds: stores.map((s) => s.id),
  });

  return { announcement, stores };
}

// ---------------------------------------------------------------------------
// Anuncios / Notificaciones, Blog y Tutoriales (con fallback en memoria si DB no disponible)
// ---------------------------------------------------------------------------

function isTableOrDbUnavailable(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === 'P2021' ||
    code === 'P2022' ||
    code === 'P1001' ||
    msg.includes('does not exist') ||
    msg.includes("can't reach database") ||
    msg.includes('connection')
  );
}

const memoryAnnouncements = new Map<string, any>();
const memoryBlogPosts = new Map<string, any>();
const memoryTutorials = new Map<string, any>();
const DEFAULT_BLOG_CATEGORIES_SEED = [
  { id: 'general', slug: 'general', name: 'General', sortOrder: 0 },
  { id: 'guias', slug: 'guias', name: 'Guías', sortOrder: 1 },
  { id: 'estrategia', slug: 'estrategia', name: 'Estrategia', sortOrder: 2 },
  { id: 'operaciones', slug: 'operaciones', name: 'Operaciones', sortOrder: 3 },
  { id: 'casos-de-exito', slug: 'casos-de-exito', name: 'Casos de éxito', sortOrder: 4 },
  { id: 'novedades', slug: 'novedades', name: 'Novedades', sortOrder: 5 },
  { id: 'comunidad', slug: 'comunidad', name: 'Comunidad', sortOrder: 6 },
];
const DEFAULT_TUTORIAL_CATEGORIES_SEED = [
  { id: 'primeros-pasos', slug: 'primeros-pasos', name: 'Primeros pasos', sortOrder: 0 },
  { id: 'catalogo-y-productos', slug: 'catalogo-y-productos', name: 'Catálogo y Productos', sortOrder: 1 },
  { id: 'ventas-y-caja', slug: 'ventas-y-caja', name: 'Ventas y Caja', sortOrder: 2 },
  { id: 'vendedor-ai', slug: 'vendedor-ai', name: 'Vendedor AI', sortOrder: 3 },
  { id: 'mi-web', slug: 'mi-web', name: 'Mi Web', sortOrder: 4 },
  { id: 'pagos-y-envios', slug: 'pagos-y-envios', name: 'Pagos y Envíos', sortOrder: 5 },
  { id: 'otros', slug: 'otros', name: 'Otros', sortOrder: 6 },
];
const memoryBlogCategories = new Map<string, { id: string; slug: string; name: string; sortOrder: number }>(
  DEFAULT_BLOG_CATEGORIES_SEED.map((c) => [c.id, { ...c }])
);
const memoryTutorialCategories = new Map<string, { id: string; slug: string; name: string; sortOrder: number }>(
  DEFAULT_TUTORIAL_CATEGORIES_SEED.map((c) => [c.id, { ...c }])
);

function generateMemId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function slugifyCategoryLabel(value: string): string {
  const base = String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return base || 'general';
}

const announcementInclude = {
  recipients: {
    select: {
      storeId: true,
      store: { select: { username: true, businessName: true } },
    },
  },
} as const;

export async function findPublicAnnouncements(
  prisma: PrismaClient,
  targetStoreId: string | null
) {
  try {
    return await prisma.adminAnnouncement.findMany({
      where: {
        isPublished: true,
        ...(targetStoreId
          ? {
              OR: [
                { isGlobal: true },
                { recipients: { some: { storeId: targetStoreId } } },
              ],
            }
          : { isGlobal: true }),
      },
      include: announcementInclude,
      orderBy: { createdAt: 'desc' },
    });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    return Array.from(memoryAnnouncements.values())
      .filter((a) => {
        if (!a.isPublished) return false;
        if (a.isGlobal !== false) return true;
        if (!targetStoreId) return false;
        return Array.isArray(a.recipients) && a.recipients.some((r: any) => r.storeId === targetStoreId);
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
}

export async function findAllAdminAnnouncements(prisma: PrismaClient) {
  try {
    return await prisma.adminAnnouncement.findMany({
      orderBy: { createdAt: 'desc' },
      include: announcementInclude,
    });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    return Array.from(memoryAnnouncements.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }
}

function normalizeAnnouncementStoreIds(data: any): { targetStoreIds: string[]; isGlobal: boolean } {
  const rawList: string[] = [];
  if (Array.isArray(data.storeIds)) {
    for (const id of data.storeIds) {
      const clean = String(id || '').trim();
      if (clean) rawList.push(clean);
    }
  }
  if (typeof data.storeId === 'string' && data.storeId.trim()) {
    rawList.push(data.storeId.trim());
  }
  const targetStoreIds = Array.from(new Set(rawList));
  const isGlobal = targetStoreIds.length === 0 ? data.isGlobal !== false : false;
  return { targetStoreIds, isGlobal };
}

export async function createAdminAnnouncementRecord(prisma: PrismaClient, data: any) {
  const { targetStoreIds, isGlobal } = normalizeAnnouncementStoreIds(data);
  const scalarData = {
    badge: data.badge,
    title: data.title,
    description: data.description,
    ctaUrl: data.ctaUrl ?? null,
    isGlobal,
    isPublished: data.isPublished !== false,
    authorId: data.authorId ?? null,
  };
  try {
    return await prisma.adminAnnouncement.create({
      data: {
        ...scalarData,
        ...(targetStoreIds.length > 0
          ? {
              recipients: {
                createMany: {
                  data: targetStoreIds.map((storeId) => ({ storeId })),
                  skipDuplicates: true,
                },
              },
            }
          : {}),
      },
      include: announcementInclude,
    });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    const now = new Date();
    const record = {
      id: generateMemId('ann'),
      ...scalarData,
      recipients: targetStoreIds.map((storeId) => ({ storeId })),
      createdAt: now,
      updatedAt: now,
    };
    memoryAnnouncements.set(record.id, record);
    return record;
  }
}

export async function updateAdminAnnouncementRecord(prisma: PrismaClient, id: string, data: any) {
  const hasRecipientPatch =
    data.storeIds !== undefined || data.storeId !== undefined || data.isGlobal !== undefined;
  const { targetStoreIds, isGlobal } = normalizeAnnouncementStoreIds(data);
  const scalarData = {
    badge: data.badge,
    title: data.title,
    description: data.description,
    ctaUrl: data.ctaUrl ?? null,
    isPublished: data.isPublished !== false,
    ...(hasRecipientPatch ? { isGlobal } : {}),
  };

  try {
    return await prisma.$transaction(async (tx) => {
      if (hasRecipientPatch) {
        await tx.adminAnnouncementRecipient.deleteMany({ where: { announcementId: id } });
        if (!isGlobal && targetStoreIds.length > 0) {
          await tx.adminAnnouncementRecipient.createMany({
            data: targetStoreIds.map((storeId) => ({ announcementId: id, storeId })),
            skipDuplicates: true,
          });
        }
      }
      return tx.adminAnnouncement.update({
        where: { id },
        data: scalarData,
        include: announcementInclude,
      });
    });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    const existing = memoryAnnouncements.get(id);
    if (!existing) throw err;
    const updated = {
      ...existing,
      ...scalarData,
      ...(hasRecipientPatch
        ? { recipients: !isGlobal ? targetStoreIds.map((storeId) => ({ storeId })) : [] }
        : {}),
      updatedAt: new Date(),
    };
    memoryAnnouncements.set(id, updated);
    return updated;
  }
}

export async function findAdminAnnouncementById(prisma: PrismaClient, id: string) {
  try {
    return await prisma.adminAnnouncement.findUnique({
      where: { id },
      include: announcementInclude,
    });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    return memoryAnnouncements.get(id) || null;
  }
}

export async function deleteAdminAnnouncementById(prisma: PrismaClient, id: string) {
  try {
    return await prisma.adminAnnouncement.delete({ where: { id } });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    const existing = memoryAnnouncements.get(id);
    memoryAnnouncements.delete(id);
    return existing;
  }
}

export async function findAllBlogCategories(prisma: PrismaClient) {
  try {
    const rows = await prisma.blogCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    if (rows.length > 0) return rows;
    await prisma.blogCategory.createMany({
      data: DEFAULT_BLOG_CATEGORIES_SEED,
      skipDuplicates: true,
    });
    return await prisma.blogCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    return Array.from(memoryBlogCategories.values()).sort(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
    );
  }
}

export async function findDuplicateBlogCategory(
  prisma: PrismaClient,
  cleanName: string,
  excludeId?: string
) {
  try {
    return await prisma.blogCategory.findFirst({
      where: {
        name: { equals: cleanName, mode: 'insensitive' },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    const norm = cleanName.toLowerCase();
    return (
      Array.from(memoryBlogCategories.values()).find(
        (c) => c.name.toLowerCase() === norm && (!excludeId || c.id !== excludeId)
      ) || null
    );
  }
}

export async function upsertBlogCategoryRecord(
  prisma: PrismaClient,
  params: { id?: string; name: string; sortOrder?: number }
) {
  const cleanName = params.name.trim();
  const baseSlug = slugifyCategoryLabel(cleanName);
  const existingId = params.id?.trim() || '';
  try {
    if (existingId) {
      const existing = await prisma.blogCategory.findUnique({ where: { id: existingId } });
      if (existing) {
        return await prisma.blogCategory.update({
          where: { id: existingId },
          data: {
            name: cleanName,
            ...(params.sortOrder !== undefined ? { sortOrder: Number(params.sortOrder) || 0 } : {}),
          },
        });
      }
    }
    const slugConflict = await prisma.blogCategory.findUnique({ where: { slug: baseSlug } });
    const nextSlug = slugConflict ? `${baseSlug}-${Date.now().toString(36).slice(-4)}` : baseSlug;
    const count = await prisma.blogCategory.count();
    return await prisma.blogCategory.create({
      data: {
        id: nextSlug,
        slug: nextSlug,
        name: cleanName,
        sortOrder: params.sortOrder !== undefined ? Number(params.sortOrder) || 0 : count,
      },
    });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    if (existingId && memoryBlogCategories.has(existingId)) {
      const prev = memoryBlogCategories.get(existingId)!;
      const updated = {
        ...prev,
        name: cleanName,
        sortOrder: params.sortOrder !== undefined ? Number(params.sortOrder) || 0 : prev.sortOrder,
      };
      memoryBlogCategories.set(existingId, updated);
      return updated;
    }
    const slugConflict = Array.from(memoryBlogCategories.values()).some((c) => c.slug === baseSlug);
    const nextSlug = slugConflict ? `${baseSlug}-${Date.now().toString(36).slice(-4)}` : baseSlug;
    const created = {
      id: nextSlug,
      slug: nextSlug,
      name: cleanName,
      sortOrder: params.sortOrder !== undefined ? Number(params.sortOrder) || 0 : memoryBlogCategories.size,
    };
    memoryBlogCategories.set(created.id, created);
    return created;
  }
}

export async function countBlogPostsByCategoryId(prisma: PrismaClient, categoryId: string): Promise<number> {
  try {
    return await prisma.blogPost.count({ where: { categoryId } });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    return Array.from(memoryBlogPosts.values()).filter((p) => p.categoryId === categoryId).length;
  }
}

export async function deleteBlogCategoryById(prisma: PrismaClient, id: string) {
  try {
    return await prisma.blogCategory.delete({ where: { id } });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    const existing = memoryBlogCategories.get(id) || null;
    memoryBlogCategories.delete(id);
    return existing;
  }
}

export async function ensureBlogCategoryId(
  prisma: PrismaClient,
  input: { categoryId?: string | null; category?: string | null }
): Promise<{ id: string; name: string; slug: string }> {
  const cleanId = typeof input.categoryId === 'string' ? input.categoryId.trim() : '';
  const cleanName = typeof input.category === 'string' ? input.category.trim() : '';
  try {
    if (cleanId) {
      const byId = await prisma.blogCategory.findUnique({ where: { id: cleanId } });
      if (byId) return byId;
    }
    const targetName = cleanName || 'General';
    const targetSlug = slugifyCategoryLabel(targetName);
    const existing = await prisma.blogCategory.findFirst({
      where: {
        OR: [
          { name: { equals: targetName, mode: 'insensitive' } },
          { slug: targetSlug },
        ],
      },
    });
    if (existing) return existing;
    return await prisma.blogCategory.create({
      data: {
        id: targetSlug,
        slug: targetSlug,
        name: targetName,
      },
    });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    if (cleanId && memoryBlogCategories.has(cleanId)) {
      return memoryBlogCategories.get(cleanId)!;
    }
    const targetName = cleanName || 'General';
    const targetSlug = slugifyCategoryLabel(targetName);
    const existing = Array.from(memoryBlogCategories.values()).find(
      (c) => c.name.toLowerCase() === targetName.toLowerCase() || c.slug === targetSlug
    );
    if (existing) return existing;
    const created = {
      id: targetSlug,
      slug: targetSlug,
      name: targetName,
      sortOrder: memoryBlogCategories.size,
    };
    memoryBlogCategories.set(created.id, created);
    return created;
  }
}

const blogPostInclude = {
  categoryRef: { select: { id: true, slug: true, name: true } },
} as const;

export async function findPublicBlogPosts(prisma: PrismaClient) {
  try {
    return await prisma.blogPost.findMany({
      where: { isPublished: true },
      include: blogPostInclude,
      orderBy: [{ createdAt: 'desc' }],
    });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    return Array.from(memoryBlogPosts.values())
      .filter((p) => p.isPublished)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
}

export async function findPublicBlogPostBySlug(prisma: PrismaClient, slug: string) {
  try {
    return await prisma.blogPost.findFirst({
      where: { slug, isPublished: true },
      include: blogPostInclude,
    });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    return Array.from(memoryBlogPosts.values()).find((p) => p.slug === slug && p.isPublished) || null;
  }
}

export async function findAllAdminBlogPosts(prisma: PrismaClient) {
  try {
    return await prisma.blogPost.findMany({
      include: blogPostInclude,
      orderBy: [{ createdAt: 'desc' }],
    });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    return Array.from(memoryBlogPosts.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }
}

export async function createBlogPostRecord(prisma: PrismaClient, data: any) {
  try {
    return await prisma.blogPost.create({ data, include: blogPostInclude });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    const now = new Date();
    const cats = await findAllBlogCategories(prisma).catch(() => []);
    const matchedCat = cats.find((c: any) => c.id === data.categoryId) || null;
    const record = {
      id: generateMemId('blog'),
      ...data,
      categoryRef: matchedCat,
      createdAt: now,
      updatedAt: now,
    };
    memoryBlogPosts.set(record.id, record);
    return record;
  }
}

export async function updateBlogPostRecord(prisma: PrismaClient, id: string, data: any) {
  try {
    return await prisma.blogPost.update({ where: { id }, data, include: blogPostInclude });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    const existing = memoryBlogPosts.get(id);
    if (!existing) throw err;
    const cats = await findAllBlogCategories(prisma).catch(() => []);
    const matchedCat = data.categoryId ? cats.find((c: any) => c.id === data.categoryId) || null : existing.categoryRef;
    const updated = { ...existing, ...data, categoryRef: matchedCat, updatedAt: new Date() };
    memoryBlogPosts.set(id, updated);
    return updated;
  }
}

export async function findBlogPostById(prisma: PrismaClient, id: string) {
  try {
    return await prisma.blogPost.findUnique({ where: { id }, include: blogPostInclude });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    return memoryBlogPosts.get(id) || null;
  }
}

export async function findBlogPostBySlug(prisma: PrismaClient, slug: string) {
  try {
    return await prisma.blogPost.findUnique({ where: { slug }, include: blogPostInclude });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    return Array.from(memoryBlogPosts.values()).find((p) => p.slug === slug) || null;
  }
}

export async function deleteBlogPostById(prisma: PrismaClient, id: string) {
  try {
    return await prisma.blogPost.delete({ where: { id } });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    const existing = memoryBlogPosts.get(id);
    memoryBlogPosts.delete(id);
    return existing;
  }
}

export async function findAllTutorialCategories(prisma: PrismaClient) {
  try {
    const rows = await prisma.tutorialCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    if (rows.length > 0) return rows;
    await prisma.tutorialCategory.createMany({
      data: DEFAULT_TUTORIAL_CATEGORIES_SEED,
      skipDuplicates: true,
    });
    return await prisma.tutorialCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    return Array.from(memoryTutorialCategories.values()).sort(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
    );
  }
}

export async function findDuplicateTutorialCategory(
  prisma: PrismaClient,
  cleanName: string,
  excludeId?: string
) {
  try {
    return await prisma.tutorialCategory.findFirst({
      where: {
        name: { equals: cleanName, mode: 'insensitive' },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    const norm = cleanName.toLowerCase();
    return (
      Array.from(memoryTutorialCategories.values()).find(
        (c) => c.name.toLowerCase() === norm && (!excludeId || c.id !== excludeId)
      ) || null
    );
  }
}

export async function upsertTutorialCategoryRecord(
  prisma: PrismaClient,
  params: { id?: string; name: string; sortOrder?: number }
) {
  const cleanName = params.name.trim();
  const baseSlug = slugifyCategoryLabel(cleanName);
  const existingId = params.id?.trim() || '';
  try {
    if (existingId) {
      const existing = await prisma.tutorialCategory.findUnique({ where: { id: existingId } });
      if (existing) {
        return await prisma.tutorialCategory.update({
          where: { id: existingId },
          data: {
            name: cleanName,
            ...(params.sortOrder !== undefined ? { sortOrder: Number(params.sortOrder) || 0 } : {}),
          },
        });
      }
    }
    const slugConflict = await prisma.tutorialCategory.findUnique({ where: { slug: baseSlug } });
    const nextSlug = slugConflict ? `${baseSlug}-${Date.now().toString(36).slice(-4)}` : baseSlug;
    const count = await prisma.tutorialCategory.count();
    return await prisma.tutorialCategory.create({
      data: {
        id: nextSlug,
        slug: nextSlug,
        name: cleanName,
        sortOrder: params.sortOrder !== undefined ? Number(params.sortOrder) || 0 : count,
      },
    });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    if (existingId && memoryTutorialCategories.has(existingId)) {
      const prev = memoryTutorialCategories.get(existingId)!;
      const updated = {
        ...prev,
        name: cleanName,
        sortOrder: params.sortOrder !== undefined ? Number(params.sortOrder) || 0 : prev.sortOrder,
      };
      memoryTutorialCategories.set(existingId, updated);
      return updated;
    }
    const slugConflict = Array.from(memoryTutorialCategories.values()).some((c) => c.slug === baseSlug);
    const nextSlug = slugConflict ? `${baseSlug}-${Date.now().toString(36).slice(-4)}` : baseSlug;
    const created = {
      id: nextSlug,
      slug: nextSlug,
      name: cleanName,
      sortOrder: params.sortOrder !== undefined ? Number(params.sortOrder) || 0 : memoryTutorialCategories.size,
    };
    memoryTutorialCategories.set(created.id, created);
    return created;
  }
}

export async function countTutorialsByCategoryId(prisma: PrismaClient, categoryId: string): Promise<number> {
  try {
    return await prisma.tutorialItem.count({ where: { categoryId } });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    return Array.from(memoryTutorials.values()).filter((t) => t.categoryId === categoryId).length;
  }
}

export async function deleteTutorialCategoryById(prisma: PrismaClient, id: string) {
  try {
    return await prisma.tutorialCategory.delete({ where: { id } });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    const existing = memoryTutorialCategories.get(id) || null;
    memoryTutorialCategories.delete(id);
    return existing;
  }
}

export async function ensureTutorialCategoryId(
  prisma: PrismaClient,
  input: { categoryId?: string | null; category?: string | null }
): Promise<{ id: string; name: string; slug: string }> {
  const cleanId = typeof input.categoryId === 'string' ? input.categoryId.trim() : '';
  const cleanName = typeof input.category === 'string' ? input.category.trim() : '';
  try {
    if (cleanId) {
      const byId = await prisma.tutorialCategory.findUnique({ where: { id: cleanId } });
      if (byId) return byId;
    }
    const targetName = cleanName || 'Primeros pasos';
    const targetSlug = slugifyCategoryLabel(targetName);
    const existing = await prisma.tutorialCategory.findFirst({
      where: {
        OR: [
          { name: { equals: targetName, mode: 'insensitive' } },
          { slug: targetSlug },
        ],
      },
    });
    if (existing) return existing;
    return await prisma.tutorialCategory.create({
      data: {
        id: targetSlug,
        slug: targetSlug,
        name: targetName,
      },
    });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    if (cleanId && memoryTutorialCategories.has(cleanId)) {
      return memoryTutorialCategories.get(cleanId)!;
    }
    const targetName = cleanName || 'Primeros pasos';
    const targetSlug = slugifyCategoryLabel(targetName);
    const existing = Array.from(memoryTutorialCategories.values()).find(
      (c) => c.name.toLowerCase() === targetName.toLowerCase() || c.slug === targetSlug
    );
    if (existing) return existing;
    const created = {
      id: targetSlug,
      slug: targetSlug,
      name: targetName,
      sortOrder: memoryTutorialCategories.size,
    };
    memoryTutorialCategories.set(created.id, created);
    return created;
  }
}

const tutorialInclude = {
  categoryRef: { select: { id: true, slug: true, name: true } },
} as const;

export async function findPublicTutorials(prisma: PrismaClient) {
  try {
    return await prisma.tutorialItem.findMany({
      where: { isPublished: true },
      include: tutorialInclude,
      orderBy: [{ createdAt: 'desc' }],
    });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    return Array.from(memoryTutorials.values())
      .filter((t) => t.isPublished)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
}

export async function findAllAdminTutorials(prisma: PrismaClient) {
  try {
    return await prisma.tutorialItem.findMany({
      include: tutorialInclude,
      orderBy: [{ createdAt: 'desc' }],
    });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    return Array.from(memoryTutorials.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }
}

export async function createTutorialRecord(prisma: PrismaClient, data: any) {
  try {
    return await prisma.tutorialItem.create({ data, include: tutorialInclude });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    const now = new Date();
    const cats = await findAllTutorialCategories(prisma).catch(() => []);
    const matchedCat = cats.find((c: any) => c.id === data.categoryId) || null;
    const record = {
      id: generateMemId('tut'),
      ...data,
      categoryRef: matchedCat,
      createdAt: now,
      updatedAt: now,
    };
    memoryTutorials.set(record.id, record);
    return record;
  }
}

export async function updateTutorialRecord(prisma: PrismaClient, id: string, data: any) {
  try {
    return await prisma.tutorialItem.update({ where: { id }, data, include: tutorialInclude });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    const existing = memoryTutorials.get(id);
    if (!existing) throw err;
    const cats = await findAllTutorialCategories(prisma).catch(() => []);
    const matchedCat = data.categoryId ? cats.find((c: any) => c.id === data.categoryId) || null : existing.categoryRef;
    const updated = { ...existing, ...data, categoryRef: matchedCat, updatedAt: new Date() };
    memoryTutorials.set(id, updated);
    return updated;
  }
}

export async function findTutorialById(prisma: PrismaClient, id: string) {
  try {
    return await prisma.tutorialItem.findUnique({ where: { id }, include: tutorialInclude });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    return memoryTutorials.get(id) || null;
  }
}

export async function deleteTutorialById(prisma: PrismaClient, id: string) {
  try {
    return await prisma.tutorialItem.delete({ where: { id } });
  } catch (err) {
    if (!isTableOrDbUnavailable(err)) throw err;
    const existing = memoryTutorials.get(id);
    memoryTutorials.delete(id);
    return existing;
  }
}



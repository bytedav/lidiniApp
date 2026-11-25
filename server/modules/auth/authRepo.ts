import type { PrismaClient } from '@prisma/client';
import { measureDb } from '../../core';
import { ALL_DB_DAYS } from '../shipping_payments';

export async function findDbUserByIdOrEmail(
  prisma: PrismaClient,
  userId: string,
  cleanEmail: string
) {
  const byId = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, role: true, isActive: true },
  });
  if (byId || !cleanEmail) return byId;
  return prisma.user.findFirst({
    where: { email: { equals: cleanEmail.trim().toLowerCase(), mode: 'insensitive' as const } },
    select: { id: true, email: true, role: true, isActive: true },
  });
}

export async function upsertDbUserSafe(
  prisma: PrismaClient,
  userId: string,
  cleanEmail: string
) {
  return prisma.user
    .upsert({
      where: { id: userId },
      update: { email: cleanEmail, isActive: true },
      create: { id: userId, email: cleanEmail, role: 'user', isActive: true },
      select: { id: true, email: true, role: true, isActive: true },
    })
    .catch(async () => findDbUserByIdOrEmail(prisma, userId, cleanEmail));
}

export async function findStoreUsernameByUserId(prisma: PrismaClient, userId: string) {
  return prisma.store.findFirst({
    where: { userId },
    select: { username: true },
  });
}

export async function executeRegisterStoreRpc(
  prisma: PrismaClient,
  params: {
    cleanUsername: string;
    businessName: string;
    category: string;
    country: string;
    whatsapp: string;
    phone: string;
    userId: string;
  }
) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `SELECT set_config('request.jwt.claim.sub', $1, true)`,
      params.userId
    );
    const rows = await tx.$queryRawUnsafe<Array<{ result: any }>>(
      `SELECT public.register_store($1::text, $2::text, $3::text, $4::text, $5::text, $6::text) AS result`,
      params.cleanUsername,
      params.businessName,
      params.category,
      params.country,
      params.whatsapp,
      params.phone
    );
    return rows?.[0]?.result ?? null;
  });
}

export async function checkRegisterPreconditions(
  prisma: PrismaClient,
  cleanUsername: string,
  cleanEmail: string
): Promise<{
  existingStore: any;
  existingStoreForEmail: any;
  userAlreadyExists: boolean;
  saasWelcomeBonus: number | null;
  freePlanId: string | null;
}> {
  if (process.env.DATABASE_URL) {
    try {
      const precheckRows = await prisma.$queryRawUnsafe<any[]>(
        `SELECT
           (SELECT row_to_json(s) FROM (
             SELECT "id", "username", "email", "businessName", "description", "category", "whatsappNumber",
                    "personalPhone", "country", "balance", "primaryColor", "highlightMessage", "createdAt"
             FROM "stores"
             WHERE "username" = $1 AND "deletedAt" IS NULL
             LIMIT 1
           ) s) AS "existingStore",
           (SELECT row_to_json(s2) FROM (
             SELECT "id", "username", "businessName", "description", "category", "whatsappNumber",
                    "personalPhone", "country", "email", "balance", "primaryColor", "highlightMessage", "createdAt"
             FROM "stores"
             WHERE "emailNormalized" = $2 AND "deletedAt" IS NULL
             LIMIT 1
           ) s2) AS "existingStoreForEmail",
           (
             EXISTS(SELECT 1 FROM "users" WHERE LOWER("email") = $2)
             OR EXISTS(SELECT 1 FROM auth.users WHERE LOWER(email) = $2)
           ) AS "userExists",
           (SELECT "welcomeBonusPEN" FROM "saas_settings" WHERE "id" = 'default' LIMIT 1) AS "welcomeBonusPEN",
           (SELECT "id" FROM "plans" WHERE "planKey" = 'gratuito' LIMIT 1) AS "freePlanId"`,
        cleanUsername,
        cleanEmail
      );
      const row = precheckRows?.[0];
      return {
        existingStore: row?.existingStore || null,
        existingStoreForEmail: row?.existingStoreForEmail || null,
        userAlreadyExists: Boolean(row?.userExists),
        saasWelcomeBonus: row?.welcomeBonusPEN != null ? Number(row.welcomeBonusPEN) : null,
        freePlanId: row?.freePlanId || null,
      };
    } catch {
      // Fallback below
    }
  }

  const normalizedEmail = cleanEmail.trim().toLowerCase();
  const [es, ese, epu, scfg, fp] = await Promise.all([
    prisma.store.findFirst({ where: { username: cleanUsername, deletedAt: null } }),
    normalizedEmail
      ? prisma.store.findFirst({
          where: { emailNormalized: normalizedEmail, deletedAt: null },
        })
      : Promise.resolve(null),
    prisma.user.findFirst({
      where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
      select: { id: true },
    }),
    prisma.saasSetting.findUnique({ where: { id: 'default' } }).catch(() => null),
    prisma.planConfig
      .findFirst({ where: { planKey: 'gratuito' }, select: { id: true } })
      .catch(() => null),
  ]);

  return {
    existingStore: es,
    existingStoreForEmail: ese,
    userAlreadyExists: Boolean(epu),
    saasWelcomeBonus: scfg ? Number(scfg.welcomeBonusPEN) : null,
    freePlanId: fp?.id || null,
  };
}

export async function findRecoveryStoreForUser(
  prisma: PrismaClient,
  userId: string,
  cleanEmail: string
) {
  const selectFields = {
    id: true,
    username: true,
    businessName: true,
    description: true,
    category: true,
    whatsappNumber: true,
    personalPhone: true,
    country: true,
    email: true,
    balance: true,
    primaryColor: true,
    highlightMessage: true,
  } as const;

  const byUserId = await prisma.store.findFirst({
    where: { userId, deletedAt: null },
    select: selectFields,
  });
  if (byUserId || !cleanEmail) return byUserId;

  return prisma.store.findFirst({
    where: { emailNormalized: cleanEmail.trim().toLowerCase(), deletedAt: null },
    select: selectFields,
  });
}

export async function confirmAuthUserEmailByEmail(prisma: PrismaClient, cleanEmail: string) {
  return prisma
    .$executeRawUnsafe(
      `UPDATE auth.users SET email_confirmed_at = COALESCE(email_confirmed_at, NOW()) WHERE LOWER(email) = $1;`,
      cleanEmail
    )
    .catch(() => {});
}

export async function confirmAuthUserEmailById(prisma: PrismaClient, userId: string) {
  return prisma
    .$executeRawUnsafe(
      `UPDATE auth.users 
       SET email_confirmed_at = NOW(), last_sign_in_at = NOW() 
       WHERE id = $1::uuid;`,
      userId
    )
    .catch((e: any) => console.warn('Could not auto-confirm user in auth.users:', e?.message));
}

export async function findConcurrentStoreByUserId(prisma: PrismaClient, userId: string) {
  return prisma.store.findFirst({
    where: { userId, deletedAt: null },
  });
}

export async function createStoreAtomicOnRegister(
  prisma: PrismaClient,
  params: {
    userId: string;
    cleanEmail: string;
    cleanUsername: string;
    cleanBusinessName: string;
    cleanCategory: string;
    cleanCountry: string;
    cleanWhatsapp: string;
    cleanPhone: string;
    bonusAmount: number;
    resolvedFreePlanId: string;
  }
) {
  const {
    userId,
    cleanEmail,
    cleanUsername,
    cleanBusinessName,
    cleanCategory,
    cleanCountry,
    cleanWhatsapp,
    cleanPhone,
    bonusAmount,
    resolvedFreePlanId,
  } = params;

  if (process.env.DATABASE_URL) {
    const createdRows = await prisma.$queryRawUnsafe<any[]>(
      `WITH cfg AS (
         SELECT set_config('app.allow_balance_update', 'true', true) AS ok
       ),
       u AS (
         INSERT INTO "users" ("id", "email", "role", "isActive", "updatedAt")
         SELECT $1, $2, 'user'::"Role", true, NOW()
         FROM cfg
         ON CONFLICT ("id") DO UPDATE SET
           "email" = EXCLUDED."email",
           "isActive" = true,
           "updatedAt" = NOW()
         RETURNING "id"
       ),
       s AS (
         INSERT INTO "stores" (
           "id", "userId", "username", "businessName", "description", "category", "businessCategoryId", "keywords",
           "country", "whatsappNumber", "isWhatsappVerified", "personalPhone", "isPersonalPhoneVerified",
           "email", "emailNormalized", "highlightMessage", "primaryColor", "groupingMode", "layoutBlock", "balance", "updatedAt"
         )
         SELECT
           u.id, u.id, $3, $4, $5, $6,
           (SELECT bc.id FROM "business_categories" bc WHERE LOWER(TRIM(bc."name")) = LOWER(TRIM($6)) LIMIT 1),
           $6,
           $7, $8, true, $9, true,
           $2, LOWER(BTRIM($2)), '¡Bienvenido a nuestra tienda online!', '#1e5144', 'fluida'::"GroupingMode", 'horizontal'::"LayoutBlock", $10::numeric(10,2), NOW()
         FROM u
         RETURNING "id", "username", "businessName", "description", "category", "businessCategoryId", "whatsappNumber", "personalPhone", "country", "email", "balance", "primaryColor", "highlightMessage", "groupingMode", "layoutBlock"
       ),
       sub AS (
         INSERT INTO "subscriptions" ("id", "storeId", "billingCycle", "planExpiryDate", "planIsActive", "isCancelled", "planConfigId")
         SELECT 'sub_' || s.id, s.id, 'mensual'::"BillingCycle", NULL, true, false, $11
         FROM s
         ON CONFLICT ("storeId") DO NOTHING
       ),
       tx AS (
         INSERT INTO "balance_transactions" ("id", "storeId", "type", "title", "amount", "bonusAmount", "status", "approvedAt", "adminNotes")
         SELECT 'tx_bono_' || substr(s.id, 1, 8), s.id, 'recarga_manual_admin'::"BalanceTransactionType", 'Bono promocional de bienvenida', $10::numeric(10,2), NULL, 'completado'::"BalanceTransactionStatus", $12::timestamptz, 'Acreditación automática por registro de tienda en plataforma.'
         FROM s
         WHERE $10::numeric > 0
         ON CONFLICT ("id") DO NOTHING
       ),
       sched AS (
         INSERT INTO "day_schedules" ("storeId", "day", "mode")
         SELECT s.id, d.day::"DayOfWeek", 'abierto_24h'::"DayScheduleMode"
         FROM s
         CROSS JOIN unnest($13::text[]) AS d(day)
         ON CONFLICT ("storeId", "day") DO NOTHING
       ),
       cat AS (
         INSERT INTO "categories" ("id", "storeId", "name", "sortOrder")
         SELECT $14, s.id, $6, 0
         FROM s
         WHERE $6 <> ''
         ON CONFLICT ("storeId", "name") DO NOTHING
       )
       SELECT * FROM s`,
      userId,
      cleanEmail,
      cleanUsername,
      cleanBusinessName,
      `Bienvenido a ${cleanBusinessName}. Explora nuestro catálogo y haz pedidos por WhatsApp.`,
      cleanCategory,
      cleanCountry,
      cleanWhatsapp,
      cleanPhone,
      bonusAmount,
      resolvedFreePlanId,
      new Date().toISOString(),
      ALL_DB_DAYS,
      `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    );
    return createdRows?.[0];
  }

  return prisma.$transaction(async (txPrisma) => {
    await Promise.all([
      txPrisma.user.upsert({
        where: { id: userId },
        update: { email: cleanEmail, isActive: true },
        create: { id: userId, email: cleanEmail, role: 'user', isActive: true },
      }),
      txPrisma.$executeRawUnsafe(`SET LOCAL app.allow_balance_update = 'true';`),
    ]);

    const matchedBizCategory = cleanCategory
      ? await txPrisma.businessCategory
          .findFirst({
            where: { name: { equals: cleanCategory, mode: 'insensitive' } },
            select: { id: true },
          })
          .catch(() => null)
      : null;

    const store = await txPrisma.store.create({
      data: {
        id: userId,
        userId,
        username: cleanUsername,
        businessName: cleanBusinessName,
        description: `Bienvenido a ${cleanBusinessName}. Explora nuestro catálogo y haz pedidos por WhatsApp.`,
        category: cleanCategory,
        businessCategoryId: matchedBizCategory?.id || null,
        keywords: cleanCategory,
        country: cleanCountry,
        whatsappNumber: cleanWhatsapp,
        isWhatsappVerified: true,
        personalPhone: cleanPhone,
        isPersonalPhoneVerified: true,
        email: cleanEmail,
        emailNormalized: cleanEmail.trim().toLowerCase(),
        highlightMessage: '¡Bienvenido a nuestra tienda online!',
        primaryColor: '#1e5144',
        balance: bonusAmount,
      },
    });

    const postCreateOps: Promise<any>[] = [
      txPrisma.subscription.create({
        data: {
          id: `sub_${store.id}`,
          storeId: store.id,
          billingCycle: 'mensual',
          planExpiryDate: null,
          planIsActive: true,
          isCancelled: false,
          planConfigId: resolvedFreePlanId,
        },
      }),
      txPrisma.daySchedule.createMany({
        data: ALL_DB_DAYS.map((day) => ({
          storeId: store.id,
          day,
          mode: 'abierto_24h',
        })),
        skipDuplicates: true,
      }),
    ];

    if (bonusAmount > 0) {
      postCreateOps.push(
        txPrisma.balanceTransaction.create({
          data: {
            id: `tx_bono_${store.id.substring(0, 8)}`,
            storeId: store.id,
            type: 'recarga_manual_admin',
            title: 'Bono promocional de bienvenida',
            amount: bonusAmount,
            bonusAmount: null,
            status: 'completado',
            approvedAt: new Date(),
            adminNotes: 'Acreditación automática por registro de tienda en plataforma.',
          },
        })
      );
    }

    if (cleanCategory) {
      postCreateOps.push(
        txPrisma.category.create({
          data: {
            id: `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            storeId: store.id,
            name: cleanCategory,
            sortOrder: 0,
          },
        })
      );
    }

    await Promise.all(postCreateOps);
    return store;
  });
}

export async function fetchPendingStoreAndSaasMetaForUser(prisma: PrismaClient, userId: string) {
  return prisma
    .$queryRawUnsafe<any[]>(
      `SELECT
         (SELECT raw_user_meta_data FROM auth.users WHERE id = $1::uuid) AS "rawMeta",
         (SELECT "welcomeBonusPEN" FROM "saas_settings" WHERE "id" = 'default' LIMIT 1) AS "welcomeBonusPEN",
         (SELECT "id" FROM "plans" WHERE "planKey" = 'gratuito' LIMIT 1) AS "freePlanId"`,
      userId
    )
    .catch(() => []);
}

export async function createPendingStoreOnLogin(
  prisma: PrismaClient,
  params: {
    userId: string;
    cleanEmail: string;
    pUsername: string;
    pBusiness: string;
    pCategory: string;
    pCountry: string;
    pWhatsapp: string;
    pPhone: string;
    bonusAmount: number;
    freePlanId: string;
  }
) {
  const {
    userId,
    cleanEmail,
    pUsername,
    pBusiness,
    pCategory,
    pCountry,
    pWhatsapp,
    pPhone,
    bonusAmount,
    freePlanId,
  } = params;

  const createdRows = await prisma.$queryRawUnsafe<
    Array<{ id: string; username: string; businessName: string }>
  >(
    `WITH cfg AS (
       SELECT set_config('app.allow_balance_update', 'true', true) AS ok
     ),
     s AS (
       INSERT INTO "stores" (
         "id", "userId", "username", "businessName", "description", "category", "businessCategoryId", "keywords",
         "country", "whatsappNumber", "isWhatsappVerified", "personalPhone", "isPersonalPhoneVerified",
         "email", "emailNormalized", "highlightMessage", "primaryColor", "balance", "updatedAt"
       )
       SELECT
         $1, $1, $3, $4, $5, $6,
         (SELECT bc.id FROM "business_categories" bc WHERE LOWER(TRIM(bc."name")) = LOWER(TRIM($6)) LIMIT 1),
         $6,
         $7, $8, true, $9, true,
         $2, LOWER(BTRIM($2)), '¡Bienvenido a nuestra tienda online!', '#1e5144', $10::numeric(10,2), NOW()
       FROM cfg
       RETURNING "id", "username", "businessName"
     ),
     sub AS (
       INSERT INTO "subscriptions" ("id", "storeId", "billingCycle", "planExpiryDate", "planIsActive", "isCancelled", "planConfigId")
       SELECT 'sub_' || s.id, s.id, 'mensual'::"BillingCycle", NULL, true, false, $11
       FROM s
       ON CONFLICT ("storeId") DO NOTHING
     ),
     tx AS (
       INSERT INTO "balance_transactions" ("id", "storeId", "type", "title", "amount", "bonusAmount", "status", "approvedAt", "adminNotes")
       SELECT 'tx_bono_' || substr(s.id, 1, 8), s.id, 'recarga_manual_admin'::"BalanceTransactionType", 'Bono promocional de bienvenida', $10::numeric(10,2), NULL, 'completado'::"BalanceTransactionStatus", $12::timestamptz, 'Acreditación automática por registro de tienda en plataforma.'
       FROM s
       WHERE $10::numeric > 0
       ON CONFLICT ("id") DO NOTHING
     ),
     sched AS (
       INSERT INTO "day_schedules" ("storeId", "day", "mode")
       SELECT s.id, d.day::"DayOfWeek", 'abierto_24h'::"DayScheduleMode"
       FROM s
       CROSS JOIN unnest($13::text[]) AS d(day)
       ON CONFLICT ("storeId", "day") DO NOTHING
     ),
     cat AS (
       INSERT INTO "categories" ("id", "storeId", "name", "sortOrder")
       SELECT $14, s.id, $6, 0
       FROM s
       WHERE $6 <> ''
       ON CONFLICT ("storeId", "name") DO NOTHING
     )
     SELECT * FROM s`,
    userId,
    cleanEmail,
    pUsername,
    pBusiness,
    `Bienvenido a ${pBusiness}. Explora nuestro catálogo y haz pedidos por WhatsApp.`,
    pCategory,
    pCountry,
    pWhatsapp,
    pPhone,
    bonusAmount,
    freePlanId,
    new Date().toISOString(),
    ALL_DB_DAYS,
    `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );

  return createdRows?.[0] || null;
}

const LITE_BOOTSTRAP_STORE_SELECT = {
  id: true,
  userId: true,
  username: true,
  businessName: true,
  description: true,
  category: true,
  whatsappNumber: true,
  personalPhone: true,
  country: true,
  email: true,
  address: true,
  highlightMessage: true,
  keywords: true,
  hasBusinessHours: true,
  businessHoursTimezone: true,
  facebookPage: true,
  instagramUser: true,
  twitterUser: true,
  tiktokUser: true,
  primaryColor: true,
  isDarkMode: true,
  hideDecimals: true,
  groupingMode: true,
  layoutBlock: true,
  logoUrl: true,
  bannerUrl: true,
  mobileBannerUrl: true,
  balance: true,
  minOrderGeneral: true,
  minOrderPickup: true,
  minOrderDelivery: true,
  isDisabled: true,
  isPersonalPhoneVerified: true,
  isWhatsappVerified: true,
  disabledReason: true,
  suspensionReason: true,
  cajaAskName: true,
  cajaAskEmail: true,
  cajaAskNote: true,
  targetAudience: true,
  websiteUrl: true,
  lastPublishedAt: true,
  currency: true,
  showMiWebModule: true,
  moduleMayoristas: true,
  moduleAsesores: true,
  notifySoundEnabled: true,
  notifyEmailNewOrder: true,
  notifyEmailLowStock: true,
  notifyEmailDailySummary: true,
  notifyRecipientEmails: true,
  metricsConfigJson: true,
  lastSeenNewsAt: true,
  subscription: {
    include: {
      planConfig: true,
    },
  },
} as const;

export async function findLiteStoreForAuthMe(
  prisma: PrismaClient,
  userId: string,
  cleanEmail: string,
  opts?: { includeBootstrap?: boolean }
) {
  const select = opts?.includeBootstrap
    ? LITE_BOOTSTRAP_STORE_SELECT
    : { id: true, username: true, businessName: true };

  return measureDb('authRepo.findLiteStoreForAuthMe', async () => {
    const byUserId = await prisma.store.findFirst({
      where: { userId },
      select,
    });
    if (byUserId || !cleanEmail) return byUserId;
    return prisma.store.findFirst({
      where: { emailNormalized: cleanEmail.trim().toLowerCase() },
      select,
    });
  });
}

export async function findLiteStoreByUserId(
  prisma: PrismaClient,
  userId: string,
  opts?: { includeBootstrap?: boolean }
) {
  return prisma.store.findFirst({
    where: { userId },
    select: opts?.includeBootstrap
      ? LITE_BOOTSTRAP_STORE_SELECT
      : { id: true, username: true, businessName: true },
  });
}

export async function findStoreAccessSummary(prisma: PrismaClient, storeId: string) {
  return prisma.store.findUnique({
    where: { id: storeId },
    select: {
      id: true,
      username: true,
      businessName: true,
      userId: true,
      isDisabled: true,
      disabledReason: true,
      suspensionReason: true,
      user: {
        select: {
          id: true,
          email: true,
          role: true,
          isActive: true,
        },
      },
    },
  });
}

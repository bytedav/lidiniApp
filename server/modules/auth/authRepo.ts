import type { PrismaClient } from '@prisma/client';
import { LIDINI_ROOT_DOMAIN, sanitizeSlugCandidate, validarNombre } from '../../../lib/reserved';
import { measureDb } from '../../core';
import { ALL_DB_DAYS } from '../shipping_payments';

const FREE_PLAN_CACHE_TTL_MS = 60_000;
let freePlanLimitCache: { value: { storeLimit: number | null } | null; expiresAt: number } | null = null;
let freePlanLimitInFlight: Promise<{ storeLimit: number | null } | null> | null = null;

async function getCachedFreePlanConfig(
  prisma: PrismaClient
): Promise<{ storeLimit: number | null } | null> {
  if (freePlanLimitCache && freePlanLimitCache.expiresAt > Date.now()) {
    return freePlanLimitCache.value;
  }
  if (freePlanLimitInFlight) return freePlanLimitInFlight;
  freePlanLimitInFlight = prisma.planConfig
    .findFirst({
      where: { planKey: 'gratuito' },
      select: { storeLimit: true },
    })
    .then((row) => {
      freePlanLimitCache = { value: row ?? null, expiresAt: Date.now() + FREE_PLAN_CACHE_TTL_MS };
      return freePlanLimitCache.value;
    })
    .catch(() => null)
    .finally(() => {
      freePlanLimitInFlight = null;
    });
  return freePlanLimitInFlight;
}

const COUNTRY_DEFAULT_CURRENCY_MAP: Record<string, string> = {
  argentina: 'ARS',
  bolivia: 'BOB',
  brasil: 'BRL',
  chile: 'CLP',
  colombia: 'COP',
  'costa rica': 'CRC',
  ecuador: 'USD',
  españa: 'EUR',
  guatemala: 'GTQ',
  méxico: 'MXN',
  mexico: 'MXN',
  panamá: 'PAB',
  panama: 'PAB',
  paraguay: 'PYG',
  perú: 'PEN',
  peru: 'PEN',
  uruguay: 'UYU',
  venezuela: 'VES',
};

const COUNTRY_DEFAULT_TIMEZONE_MAP: Record<string, string> = {
  argentina: 'America/Argentina/Buenos_Aires',
  bolivia: 'America/La_Paz',
  brasil: 'America/Sao_Paulo',
  chile: 'America/Santiago',
  colombia: 'America/Bogota',
  'costa rica': 'America/Costa_Rica',
  ecuador: 'America/Guayaquil',
  españa: 'Europe/Madrid',
  guatemala: 'America/Guatemala',
  méxico: 'America/Mexico_City',
  mexico: 'America/Mexico_City',
  panamá: 'America/Panama',
  panama: 'America/Panama',
  paraguay: 'America/Asuncion',
  perú: 'America/Lima',
  peru: 'America/Lima',
  uruguay: 'America/Montevideo',
  venezuela: 'America/Caracas',
};

function resolveDefaultCurrencyForCountry(country?: string): string {
  const key = String(country || '').trim().toLowerCase();
  return COUNTRY_DEFAULT_CURRENCY_MAP[key] || 'PEN';
}

function resolveDefaultTimezoneForCountry(country?: string): string {
  const key = String(country || '').trim().toLowerCase();
  return COUNTRY_DEFAULT_TIMEZONE_MAP[key] || 'America/Lima';
}

export async function hasStoreIdConflict(prisma: PrismaClient, candidateId: string): Promise<boolean> {
  const cleanId = String(candidateId || '').trim();
  if (!cleanId) return false;
  const existing = await prisma.store
    .findUnique({
      where: { id: cleanId },
      select: { id: true },
    })
    .catch(() => null);
  return Boolean(existing);
}


const USER_PROFILE_SELECT = {
  id: true,
  email: true,
  role: true,
  isActive: true,
  fullName: true,
  phone: true,
  phoneCountryCode: true,
  onboardingCompletedAt: true,
} as const;

export async function findDbUserByIdOrEmail(
  prisma: PrismaClient,
  userId: string,
  cleanEmail: string
) {
  const byId = await prisma.user.findUnique({
    where: { id: userId },
    select: USER_PROFILE_SELECT,
  });
  if (byId || !cleanEmail) return byId;
  return prisma.user.findFirst({
    where: { email: { equals: cleanEmail.trim().toLowerCase(), mode: 'insensitive' as const } },
    select: USER_PROFILE_SELECT,
  });
}

export async function upsertDbUserSafe(
  prisma: PrismaClient,
  userId: string,
  cleanEmail: string,
  fullName?: string | null
) {
  const cleanName = String(fullName || '').trim();
  return prisma.user
    .upsert({
      where: { id: userId },
      update: {
        email: cleanEmail,
        isActive: true,
      },
      create: {
        id: userId,
        email: cleanEmail,
        ...(cleanName ? { fullName: cleanName } : {}),
        role: 'user',
        isActive: true,
      },
      select: USER_PROFILE_SELECT,
    })
    .then(async (row) => {
      if (cleanName && !String(row.fullName || '').trim()) {
        return prisma.user
          .update({
            where: { id: row.id },
            data: { fullName: cleanName },
            select: USER_PROFILE_SELECT,
          })
          .catch(() => row);
      }
      return row;
    })
    .catch(async () => findDbUserByIdOrEmail(prisma, userId, cleanEmail));
}

export async function upsertUserProfileOnSignup(
  prisma: PrismaClient,
  params: {
    userId: string;
    cleanEmail: string;
    fullName: string;
    phone: string;
    countryCode: string;
  }
) {
  const { userId, cleanEmail, fullName, phone, countryCode } = params;
  return prisma.user
    .upsert({
      where: { id: userId },
      update: {
        email: cleanEmail,
        fullName,
        phone,
        phoneCountryCode: countryCode || '+51',
        isActive: true,
      },
      create: {
        id: userId,
        email: cleanEmail,
        fullName,
        phone,
        phoneCountryCode: countryCode || '+51',
        role: 'user',
        isActive: true,
      },
      select: USER_PROFILE_SELECT,
    })
    .catch(async () => findDbUserByIdOrEmail(prisma, userId, cleanEmail));
}

export async function updateUserPhoneInDb(
  prisma: PrismaClient,
  params: {
    userId: string;
    cleanEmail: string;
    phone: string;
    countryCode: string;
  }
) {
  const { userId, cleanEmail, phone, countryCode } = params;
  return prisma.user.upsert({
    where: { id: userId },
    update: {
      phone,
      phoneCountryCode: countryCode || '+51',
      isActive: true,
    },
    create: {
      id: userId,
      email: cleanEmail,
      phone,
      phoneCountryCode: countryCode || '+51',
      role: 'user',
      isActive: true,
    },
    select: USER_PROFILE_SELECT,
  });
}

export async function findOnboardingProfileByUserId(prisma: PrismaClient, userId: string) {
  return prisma.userOnboardingProfile.findUnique({
    where: { userId },
  });
}

export async function upsertOnboardingProfileInDb(
  prisma: PrismaClient,
  params: {
    userId: string;
    salesChannels?: string[];
    dailyOrdersRange?: string;
    businessModel?: string;
    catalogSizeRange?: string;
    monthlyAdSpendRange?: string;
    acquisitionSource?: string;
    acquisitionOtherDetail?: string | null;
    whatsappOnboardingOptIn?: boolean;
    completedSteps?: number;
    markCompleted?: boolean;
  }
) {
  const {
    userId,
    salesChannels,
    dailyOrdersRange,
    businessModel,
    catalogSizeRange,
    monthlyAdSpendRange,
    acquisitionSource,
    acquisitionOtherDetail,
    whatsappOnboardingOptIn,
    completedSteps,
    markCompleted,
  } = params;

  const updateData: Record<string, any> = {};
  if (salesChannels !== undefined) updateData.salesChannels = salesChannels;
  if (dailyOrdersRange !== undefined) updateData.dailyOrdersRange = dailyOrdersRange;
  if (businessModel !== undefined) updateData.businessModel = businessModel;
  if (catalogSizeRange !== undefined) updateData.catalogSizeRange = catalogSizeRange;
  if (monthlyAdSpendRange !== undefined) updateData.monthlyAdSpendRange = monthlyAdSpendRange;
  if (acquisitionSource !== undefined) updateData.acquisitionSource = acquisitionSource;
  if (acquisitionOtherDetail !== undefined) updateData.acquisitionOtherDetail = acquisitionOtherDetail;
  if (whatsappOnboardingOptIn !== undefined) updateData.whatsappOnboardingOptIn = whatsappOnboardingOptIn;
  if (completedSteps !== undefined) updateData.completedSteps = completedSteps;
  if (markCompleted) updateData.completedAt = new Date();

  const profile = await prisma.userOnboardingProfile.upsert({
    where: { userId },
    update: updateData,
    create: {
      userId,
      salesChannels: salesChannels ?? [],
      dailyOrdersRange: dailyOrdersRange ?? '',
      businessModel: businessModel ?? '',
      catalogSizeRange: catalogSizeRange ?? '',
      monthlyAdSpendRange: monthlyAdSpendRange ?? '',
      acquisitionSource: acquisitionSource ?? '',
      acquisitionOtherDetail: acquisitionOtherDetail ?? null,
      whatsappOnboardingOptIn: whatsappOnboardingOptIn ?? true,
      completedSteps: completedSteps ?? 0,
      completedAt: markCompleted ? new Date() : null,
    },
  });

  if (markCompleted) {
    await prisma.user
      .update({
        where: { id: userId },
        data: { onboardingCompletedAt: profile.completedAt || new Date() },
      })
      .catch(() => {});
  }

  return profile;
}

const INDUSTRY_CATEGORY_ALIASES: Record<string, string[]> = {
  'moda y accesorios': ['Moda y accesorios', 'Ropa y Calzado'],
  'belleza y cuidado personal': ['Belleza y cuidado personal', 'Estética y Salud'],
  'suplementos y bienestar': ['Suplementos y Bienestar', 'Salud y nutrición'],
  'hogar y decoración': ['Hogar y decoración'],
  'tecnología y electrónica': ['Tecnología y electrónica'],
  'mascotas': ['Mascotas y Veterinaria', 'Mascotas'],
  'tienda de productos variados': ['Tienda de productos variados'],
  'mayorista': ['Mayorista'],
  'cursos y productos digitales': ['Cursos y productos digitales', 'Educación y cursos'],
  'restaurantes, inmobiliarias, consultorías y servicios': [
    'Restaurantes, inmobiliarias, consultorías y servicios',
    'Servicios',
    'Restaurantes y gastronomía',
  ],
  'otro': ['Otro rubro', 'Otro'],
};

export async function resolveBusinessCategoryForIndustry(
  prisma: PrismaClient,
  industryName: string
): Promise<string | null> {
  const clean = String(industryName || '').trim();
  if (!clean) return null;

  const exact = await prisma.businessCategory
    .findFirst({
      where: { name: { equals: clean, mode: 'insensitive' } },
      select: { id: true },
    })
    .catch(() => null);
  if (exact?.id) return exact.id;

  const aliases = INDUSTRY_CATEGORY_ALIASES[clean.toLowerCase()] || [];
  for (const alias of aliases) {
    const matched = await prisma.businessCategory
      .findFirst({
        where: { name: { equals: alias, mode: 'insensitive' } },
        select: { id: true },
      })
      .catch(() => null);
    if (matched?.id) return matched.id;
  }

  for (const fallbackAlias of INDUSTRY_CATEGORY_ALIASES['otro'] || []) {
    const fallback = await prisma.businessCategory
      .findFirst({
        where: { name: { equals: fallbackAlias, mode: 'insensitive' } },
        select: { id: true },
      })
      .catch(() => null);
    if (fallback?.id) return fallback.id;
  }

  return null;
}

export async function generateUniqueStoreSlug(
  prisma: PrismaClient,
  businessName: string
): Promise<string> {
  const base = sanitizeSlugCandidate(businessName, 'tienda').slice(0, 24);

  for (let attempt = 0; attempt < 8; attempt++) {
    const rawCandidate =
      attempt === 0
        ? base
        : attempt <= 4
          ? `${base}-${attempt + 1}`
          : `${base}-${Math.random().toString(36).slice(2, 6)}`;
    const check = validarNombre(rawCandidate);
    if (!check.valid) continue;
    const candidate = check.normalized;
    const existing = await prisma.store
      .findUnique({
        where: { username: candidate },
        select: { id: true },
      })
      .catch(() => null);
    if (!existing) return candidate;
  }

  return `${base.slice(0, 22)}-${Date.now().toString(36).slice(-5)}`;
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
             WHERE "username" = $1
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
    prisma.store.findFirst({ where: { username: cleanUsername } }),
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

export async function checkUserEmailExists(
  prisma: PrismaClient,
  cleanEmail: string
): Promise<boolean> {
  const normalizedEmail = cleanEmail.trim().toLowerCase();
  if (!normalizedEmail) return false;

  if (process.env.DATABASE_URL) {
    try {
      const rows = await prisma.$queryRawUnsafe<Array<{ exists: boolean }>>(
        `SELECT (
           EXISTS(SELECT 1 FROM "users" WHERE LOWER("email") = $1)
           OR EXISTS(SELECT 1 FROM auth.users WHERE LOWER(email) = $1)
         ) AS "exists"`,
        normalizedEmail
      );
      return Boolean(rows?.[0]?.exists);
    } catch {
      // Fallback below
    }
  }

  const existing = await prisma.user.findFirst({
    where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
    select: { id: true },
  });
  return Boolean(existing);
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
    storeId?: string;
    userId: string;
    cleanEmail: string;
    cleanUsername: string;
    cleanBusinessName: string;
    cleanCategory: string;
    cleanCountry: string;
    cleanCurrency?: string;
    cleanTimezone?: string;
    cleanWhatsapp: string;
    cleanPhone: string;
    bonusAmount: number;
    resolvedFreePlanId: string;
    businessCategoryId?: string | null;
    moduleMayoristas?: boolean;
    groupingMode?: 'fluida' | 'colapsada';
    layoutBlock?: 'vertical' | 'horizontal';
    targetAudience?: string;
    whatsappOnboardingOptIn?: boolean | null;
  }
) {
  const {
    storeId,
    userId,
    cleanEmail,
    cleanUsername,
    cleanBusinessName,
    cleanCategory,
    cleanCountry,
    cleanCurrency,
    cleanTimezone,
    cleanWhatsapp,
    cleanPhone,
    bonusAmount,
    resolvedFreePlanId,
    businessCategoryId = null,
    moduleMayoristas = false,
    groupingMode = 'fluida',
    layoutBlock = 'horizontal',
    targetAudience = '',
    whatsappOnboardingOptIn = null,
  } = params;
  const resolvedStoreId = (storeId || userId).trim();
  const resolvedCurrency =
    (cleanCurrency || '').trim().toUpperCase() || resolveDefaultCurrencyForCountry(cleanCountry);
  const resolvedTimezone =
    (cleanTimezone || '').trim() || resolveDefaultTimezoneForCountry(cleanCountry);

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
           "country", "currency", "businessHoursTimezone", "whatsappNumber", "isWhatsappVerified", "personalPhone", "isPersonalPhoneVerified",
           "email", "emailNormalized", "highlightMessage", "primaryColor", "groupingMode", "layoutBlock",
           "moduleMayoristas", "targetAudience", "balance", "updatedAt"
         )
         SELECT
           $15, u.id, $3, $4, '', $5,
           COALESCE(
             NULLIF($16::text, ''),
             (SELECT bc.id FROM "business_categories" bc WHERE LOWER(TRIM(bc."name")) = LOWER(TRIM($5)) LIMIT 1)
           ),
           $5,
           $6, $7, $8, $9, (BTRIM($9) <> ''), $10, (BTRIM($10) <> ''),
           $2, LOWER(BTRIM($2)), '', '#1e5144',
           $18::"GroupingMode", $19::"LayoutBlock",
           $17::boolean, $20, $11::numeric(10,2), NOW()
         FROM u
         RETURNING "id", "username", "businessName", "description", "category", "businessCategoryId", "whatsappNumber", "personalPhone", "country", "currency", "businessHoursTimezone", "email", "balance", "primaryColor", "highlightMessage", "groupingMode", "layoutBlock", "moduleMayoristas", "targetAudience"
       ),
       sub AS (
         INSERT INTO "subscriptions" ("id", "storeId", "billingCycle", "planExpiryDate", "planIsActive", "isCancelled", "planConfigId")
         SELECT 'sub_' || s.id, s.id, 'mensual'::"BillingCycle", NULL, true, false, $12
         FROM s
         ON CONFLICT ("storeId") DO NOTHING
       ),
       tx AS (
         INSERT INTO "balance_transactions" ("id", "storeId", "type", "title", "amount", "bonusAmount", "status", "approvedAt", "adminNotes")
         SELECT 'tx_bono_' || substr(s.id, 1, 8), s.id, 'recarga_manual_admin'::"BalanceTransactionType", 'Bono promocional de bienvenida', $11::numeric(10,2), NULL, 'completado'::"BalanceTransactionStatus", $13::timestamptz, 'Acreditación automática por registro de tienda en plataforma.'
         FROM s
         WHERE $11::numeric > 0
         ON CONFLICT ("id") DO NOTHING
       ),
       sched AS (
         INSERT INTO "day_schedules" ("storeId", "day", "mode")
         SELECT s.id, d.day::"DayOfWeek", 'abierto_24h'::"DayScheduleMode"
         FROM s
         CROSS JOIN unnest($14::text[]) AS d(day)
         ON CONFLICT ("storeId", "day") DO NOTHING
       ),
       dom AS (
         INSERT INTO "store_domains" ("id", "storeId", "tipo", "hostname", "estado", "sslEstado", "verificadoEn", "updatedAt")
         SELECT (gen_random_uuid())::text, s.id, 'subdominio'::"StoreDomainType", LOWER(s."username") || '.' || $22, 'activo'::"StoreDomainStatus", 'activo'::"StoreDomainSslStatus", NOW(), NOW()
         FROM s
         ON CONFLICT DO NOTHING
       ),
       owner_member AS (
         INSERT INTO "store_members" (
           "id", "storeId", "userId", "name", "email", "phone", "role", "status", "isOwner", "acceptedAt", "updatedAt"
         )
         SELECT
           'mem_owner_' || s.id,
           s.id,
           u.id,
           COALESCE(NULLIF(BTRIM((SELECT "fullName" FROM "users" WHERE id = u.id LIMIT 1)), ''), $4),
           LOWER(BTRIM($2)),
           COALESCE(NULLIF(BTRIM($10), ''), ''),
           'Admin',
           'active',
           true,
           NOW(),
           NOW()
         FROM s, u
         ON CONFLICT ("storeId", "email") DO UPDATE SET
           "userId" = EXCLUDED."userId",
           "role" = 'Admin',
           "status" = 'active',
           "isOwner" = true,
           "acceptedAt" = COALESCE("store_members"."acceptedAt", NOW()),
           "updatedAt" = NOW()
       ),
       onb AS (
         INSERT INTO "user_onboarding_profiles" (
           "id", "userId", "storeId", "whatsappOnboardingOptIn", "updatedAt"
         )
         SELECT
           (gen_random_uuid())::text,
           $1,
           s.id,
           COALESCE($21::boolean, true),
           NOW()
         FROM s
         ON CONFLICT ("userId") DO UPDATE SET
           "storeId" = COALESCE("user_onboarding_profiles"."storeId", EXCLUDED."storeId"),
           "whatsappOnboardingOptIn" = COALESCE($21::boolean, "user_onboarding_profiles"."whatsappOnboardingOptIn"),
           "updatedAt" = NOW()
       )
       SELECT * FROM s`,
      userId,
      cleanEmail,
      cleanUsername,
      cleanBusinessName,
      cleanCategory,
      cleanCountry,
      resolvedCurrency,
      resolvedTimezone,
      cleanWhatsapp,
      cleanPhone,
      bonusAmount,
      resolvedFreePlanId,
      new Date().toISOString(),
      ALL_DB_DAYS,
      resolvedStoreId,
      businessCategoryId || '',
      moduleMayoristas,
      groupingMode,
      layoutBlock,
      targetAudience,
      whatsappOnboardingOptIn,
      LIDINI_ROOT_DOMAIN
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

    const resolvedBizCategoryId =
      businessCategoryId ||
      (cleanCategory
        ? (
            await txPrisma.businessCategory
              .findFirst({
                where: { name: { equals: cleanCategory, mode: 'insensitive' } },
                select: { id: true },
              })
              .catch(() => null)
          )?.id || null
        : null);

    const store = await txPrisma.store.create({
      data: {
        id: resolvedStoreId,
        userId,
        username: cleanUsername,
        businessName: cleanBusinessName,
        description: '',
        category: cleanCategory,
        businessCategoryId: resolvedBizCategoryId,
        keywords: cleanCategory,
        country: cleanCountry,
        currency: resolvedCurrency,
        businessHoursTimezone: resolvedTimezone,
        whatsappNumber: cleanWhatsapp,
        isWhatsappVerified: Boolean(cleanWhatsapp.trim()),
        personalPhone: cleanPhone,
        isPersonalPhoneVerified: Boolean(cleanPhone.trim()),
        email: cleanEmail,
        emailNormalized: cleanEmail.trim().toLowerCase(),
        highlightMessage: '',
        primaryColor: '#1e5144',
        groupingMode,
        layoutBlock,
        moduleMayoristas,
        targetAudience,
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
      txPrisma.storeDomain.create({
        data: {
          storeId: store.id,
          tipo: 'subdominio',
          hostname: `${cleanUsername}.${LIDINI_ROOT_DOMAIN}`,
          estado: 'activo',
          sslEstado: 'activo',
          verificadoEn: new Date(),
        },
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

    postCreateOps.push(
      txPrisma.storeMember
        .upsert({
          where: {
            storeId_email: {
              storeId: store.id,
              email: cleanEmail.trim().toLowerCase(),
            },
          },
          update: {
            userId,
            role: 'Admin',
            status: 'active',
            isOwner: true,
            acceptedAt: new Date(),
          },
          create: {
            id: `mem_owner_${store.id}`,
            storeId: store.id,
            userId,
            name: cleanBusinessName,
            email: cleanEmail.trim().toLowerCase(),
            phone: cleanPhone || '',
            role: 'Admin',
            status: 'active',
            isOwner: true,
            acceptedAt: new Date(),
          },
        })
        .catch(() => null),
      txPrisma.userOnboardingProfile
        .upsert({
          where: { userId },
          update: {
            storeId: store.id,
            ...(whatsappOnboardingOptIn !== null
              ? { whatsappOnboardingOptIn }
              : {}),
          },
          create: {
            userId,
            storeId: store.id,
            whatsappOnboardingOptIn: whatsappOnboardingOptIn ?? true,
          },
        })
        .catch(() => null)
    );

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
    storeId?: string;
    userId: string;
    cleanEmail: string;
    pUsername: string;
    pBusiness: string;
    pCategory: string;
    pCountry: string;
    pCurrency?: string;
    pTimezone?: string;
    pWhatsapp: string;
    pPhone: string;
    bonusAmount: number;
    freePlanId: string;
  }
) {
  const {
    storeId,
    userId,
    cleanEmail,
    pUsername,
    pBusiness,
    pCategory,
    pCountry,
    pCurrency,
    pTimezone,
    pWhatsapp,
    pPhone,
    bonusAmount,
    freePlanId,
  } = params;
  const resolvedStoreId = (storeId || userId).trim();
  const resolvedCurrency =
    (pCurrency || '').trim().toUpperCase() || resolveDefaultCurrencyForCountry(pCountry);
  const resolvedTimezone =
    (pTimezone || '').trim() || resolveDefaultTimezoneForCountry(pCountry);

  const createdRows = await prisma.$queryRawUnsafe<
    Array<{ id: string; username: string; businessName: string }>
  >(
    `WITH cfg AS (
       SELECT set_config('app.allow_balance_update', 'true', true) AS ok
     ),
     s AS (
       INSERT INTO "stores" (
         "id", "userId", "username", "businessName", "description", "category", "businessCategoryId", "keywords",
         "country", "currency", "businessHoursTimezone", "whatsappNumber", "isWhatsappVerified", "personalPhone", "isPersonalPhoneVerified",
         "email", "emailNormalized", "highlightMessage", "primaryColor", "balance", "updatedAt"
       )
       SELECT
         $15, $1, $3, $4, '', $5,
         (SELECT bc.id FROM "business_categories" bc WHERE LOWER(TRIM(bc."name")) = LOWER(TRIM($5)) LIMIT 1),
         $5,
         $6, $7, $8, $9, (BTRIM($9) <> ''), $10, (BTRIM($10) <> ''),
         $2, LOWER(BTRIM($2)), '', '#1e5144', $11::numeric(10,2), NOW()
       FROM cfg
       RETURNING "id", "username", "businessName"
     ),
     sub AS (
       INSERT INTO "subscriptions" ("id", "storeId", "billingCycle", "planExpiryDate", "planIsActive", "isCancelled", "planConfigId")
       SELECT 'sub_' || s.id, s.id, 'mensual'::"BillingCycle", NULL, true, false, $12
       FROM s
       ON CONFLICT ("storeId") DO NOTHING
     ),
     tx AS (
       INSERT INTO "balance_transactions" ("id", "storeId", "type", "title", "amount", "bonusAmount", "status", "approvedAt", "adminNotes")
       SELECT 'tx_bono_' || substr(s.id, 1, 8), s.id, 'recarga_manual_admin'::"BalanceTransactionType", 'Bono promocional de bienvenida', $11::numeric(10,2), NULL, 'completado'::"BalanceTransactionStatus", $13::timestamptz, 'Acreditación automática por registro de tienda en plataforma.'
       FROM s
       WHERE $11::numeric > 0
       ON CONFLICT ("id") DO NOTHING
     ),
     sched AS (
       INSERT INTO "day_schedules" ("storeId", "day", "mode")
       SELECT s.id, d.day::"DayOfWeek", 'abierto_24h'::"DayScheduleMode"
       FROM s
       CROSS JOIN unnest($14::text[]) AS d(day)
       ON CONFLICT ("storeId", "day") DO NOTHING
     ),
     dom AS (
       INSERT INTO "store_domains" ("id", "storeId", "tipo", "hostname", "estado", "sslEstado", "verificadoEn", "updatedAt")
       SELECT (gen_random_uuid())::text, s.id, 'subdominio'::"StoreDomainType", LOWER(s."username") || '.' || $16, 'activo'::"StoreDomainStatus", 'activo'::"StoreDomainSslStatus", NOW(), NOW()
       FROM s
       ON CONFLICT DO NOTHING
     ),
     owner_member AS (
       INSERT INTO "store_members" (
         "id", "storeId", "userId", "name", "email", "phone", "role", "status", "isOwner", "acceptedAt", "updatedAt"
       )
       SELECT
         'mem_owner_' || s.id,
         s.id,
         $1,
         COALESCE(NULLIF(BTRIM((SELECT "fullName" FROM "users" WHERE id = $1 LIMIT 1)), ''), $4),
         LOWER(BTRIM($2)),
         COALESCE(NULLIF(BTRIM($10), ''), ''),
         'Admin',
         'active',
         true,
         NOW(),
         NOW()
       FROM s
       ON CONFLICT ("storeId", "email") DO UPDATE SET
         "userId" = EXCLUDED."userId",
         "role" = 'Admin',
         "status" = 'active',
         "isOwner" = true,
         "acceptedAt" = COALESCE("store_members"."acceptedAt", NOW()),
         "updatedAt" = NOW()
     )
     SELECT * FROM s`,
    userId,
    cleanEmail,
    pUsername,
    pBusiness,
    pCategory,
    pCountry,
    resolvedCurrency,
    resolvedTimezone,
    pWhatsapp,
    pPhone,
    bonusAmount,
    freePlanId,
    new Date().toISOString(),
    ALL_DB_DAYS,
    resolvedStoreId,
    LIDINI_ROOT_DOMAIN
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

function buildUserIdentityOrConditions(
  userId: string,
  cleanEmail: string,
  dbUserId?: string,
  emailField: 'emailNormalized' | 'email' = 'email'
) {
  const normalizedEmail = String(cleanEmail || '').trim().toLowerCase();
  const conditions: any[] = [{ userId }];
  if (dbUserId && dbUserId !== userId) {
    conditions.push({ userId: dbUserId });
  }
  if (normalizedEmail) {
    conditions.push(
      emailField === 'emailNormalized'
        ? { emailNormalized: normalizedEmail }
        : { email: { equals: normalizedEmail, mode: 'insensitive' as const } }
    );
  }
  return conditions;
}

export async function findActiveUserStoreMemberRoles(
  prisma: PrismaClient,
  userId: string,
  cleanEmail: string,
  dbUserId?: string
): Promise<Record<string, 'Admin' | 'Usuario'>> {
  const memberOr = buildUserIdentityOrConditions(userId, cleanEmail, dbUserId, 'email');
  const rows = await prisma.storeMember
    .findMany({
      where: {
        status: { equals: 'active', mode: 'insensitive' },
        store: { deletedAt: null },
        OR: memberOr,
      },
      select: {
        storeId: true,
        role: true,
      },
    })
    .catch(() => []);

  const roles: Record<string, 'Admin' | 'Usuario'> = {};
  for (const row of rows) {
    const normalizedRole: 'Admin' | 'Usuario' =
      String(row.role || '').trim().toLowerCase() === 'admin' ? 'Admin' : 'Usuario';
    if (roles[row.storeId] !== 'Admin') {
      roles[row.storeId] = normalizedRole;
    }
  }
  return roles;
}

export interface StoreCreationQuotaInfo {
  canCreateStore: boolean;
  ownedStoreCount: number;
  maxStores: number | null;
  activePlanKey: string;
  reason: 'FREE_PLAN_LIMIT' | null;
}

function computeStoreQuotaFromOwnedRows(
  ownedStores: Array<{
    subscription?: {
      planIsActive: boolean;
      planExpiryDate: Date | string | null;
      planConfig?: { planKey: string; storeLimit: number | null } | null;
    } | null;
  }>,
  freePlan: { storeLimit: number | null } | null
): StoreCreationQuotaInfo {
  const ownedStoreCount = ownedStores.length;
  const now = new Date();

  const activePaidPlans = ownedStores
    .map((s) => s.subscription)
    .filter((sub): sub is NonNullable<typeof sub> => {
      if (!sub?.planConfig) return false;
      const key = String(sub.planConfig.planKey || 'gratuito').toLowerCase();
      if (key === 'gratuito') return false;
      if (sub.planIsActive === false) return false;
      if (sub.planExpiryDate && new Date(sub.planExpiryDate) <= now) return false;
      return true;
    });

  let activePlanKey = 'gratuito';
  let maxStores: number | null;

  if (activePaidPlans.length > 0) {
    const unlimitedSub = activePaidPlans.find((sub) => sub.planConfig?.storeLimit == null);
    if (unlimitedSub) {
      activePlanKey = String(unlimitedSub.planConfig?.planKey || 'crecimiento').toLowerCase();
      maxStores = null;
    } else {
      let best = activePaidPlans[0];
      for (const candidate of activePaidPlans) {
        if (
          Number(candidate.planConfig?.storeLimit ?? 0) > Number(best.planConfig?.storeLimit ?? 0)
        ) {
          best = candidate;
        }
      }
      activePlanKey = String(best.planConfig?.planKey || 'crecimiento').toLowerCase();
      maxStores = best.planConfig?.storeLimit ?? null;
    }
  } else {
    activePlanKey = 'gratuito';
    maxStores = freePlan === null || freePlan === undefined ? 1 : freePlan.storeLimit;
  }

  const canCreateStore = maxStores === null || ownedStoreCount < maxStores;
  return {
    canCreateStore,
    ownedStoreCount,
    maxStores,
    activePlanKey,
    reason: canCreateStore ? null : 'FREE_PLAN_LIMIT',
  };
}

export async function computeUserStoreCreationQuota(
  prisma: PrismaClient,
  userId: string,
  cleanEmail: string,
  dbUserId?: string
): Promise<StoreCreationQuotaInfo> {
  const ownerOr = buildUserIdentityOrConditions(userId, cleanEmail, dbUserId, 'emailNormalized');

  const [ownedStores, freePlan] = await Promise.all([
    prisma.store.findMany({
      where: {
        deletedAt: null,
        OR: ownerOr,
      },
      select: {
        id: true,
        subscription: {
          select: {
            planIsActive: true,
            planExpiryDate: true,
            planConfig: {
              select: {
                planKey: true,
                storeLimit: true,
              },
            },
          },
        },
      },
    }),
    getCachedFreePlanConfig(prisma),
  ]);

  return computeStoreQuotaFromOwnedRows(ownedStores, freePlan);
}

export async function findLiteStoreForAuthMe(
  prisma: PrismaClient,
  userId: string,
  cleanEmail: string,
  opts?: { includeBootstrap?: boolean; preferredSlug?: string; dbUserId?: string }
) {
  const select = opts?.includeBootstrap
    ? LITE_BOOTSTRAP_STORE_SELECT
    : { id: true, userId: true, username: true, businessName: true };

  const ownerOr = buildUserIdentityOrConditions(userId, cleanEmail, opts?.dbUserId, 'emailNormalized');
  const memberOr = buildUserIdentityOrConditions(userId, cleanEmail, opts?.dbUserId, 'email');

  return measureDb('authRepo.findLiteStoreForAuthMe', async () => {
    const cleanPreferred = (opts?.preferredSlug || '').trim().toLowerCase();
    if (cleanPreferred) {
      const preferred = await prisma.store.findFirst({
        where: {
          username: cleanPreferred,
          deletedAt: null,
          OR: [
            ...ownerOr,
            {
              members: {
                some: {
                  status: { equals: 'active', mode: 'insensitive' },
                  OR: memberOr,
                },
              },
            },
          ],
        },
        select,
      });
      if (preferred) return preferred;
    }

    const ownedFirst = await prisma.store.findFirst({
      where: {
        deletedAt: null,
        OR: ownerOr,
      },
      orderBy: { createdAt: 'asc' },
      select,
    });
    if (ownedFirst) return ownedFirst;

    return prisma.store.findFirst({
      where: {
        deletedAt: null,
        members: {
          some: {
            status: { equals: 'active', mode: 'insensitive' },
            OR: memberOr,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
      select,
    });
  });
}

export async function findUserStoresAndQuota(
  prisma: PrismaClient,
  userId: string,
  cleanEmail: string,
  dbUserId?: string
) {
  const ownerOr = buildUserIdentityOrConditions(userId, cleanEmail, dbUserId, 'emailNormalized');
  const memberOr = buildUserIdentityOrConditions(userId, cleanEmail, dbUserId, 'email');

  return measureDb('authRepo.findUserStoresAndQuota', async () => {
    const [ownedRows, memberRows, freePlan] = await Promise.all([
      prisma.store.findMany({
        where: {
          deletedAt: null,
          OR: ownerOr,
        },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          username: true,
          businessName: true,
          category: true,
          logoUrl: true,
          isDisabled: true,
          suspensionReason: true,
          subscription: {
            select: {
              planIsActive: true,
              planExpiryDate: true,
              planConfig: {
                select: {
                  planKey: true,
                  storeLimit: true,
                },
              },
            },
          },
        },
      }),
      prisma.storeMember.findMany({
        where: {
          store: { deletedAt: null },
          AND: [
            {
              OR: [
                { status: { equals: 'active', mode: 'insensitive' } },
                { status: { equals: 'pending', mode: 'insensitive' } },
              ],
            },
            { OR: memberOr },
          ],
        },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          role: true,
          status: true,
          store: {
            select: {
              id: true,
              username: true,
              businessName: true,
              category: true,
              logoUrl: true,
              isDisabled: true,
              suspensionReason: true,
            },
          },
        },
      }),
      getCachedFreePlanConfig(prisma),
    ]);

    const byStoreId = new Map<
      string,
      {
        id: string;
        username: string;
        businessName: string;
        category: string;
        logoUrl: string | null;
        isDisabled: boolean;
        suspensionReason: string | null;
        accessType: 'owner' | 'member';
        accessRole: 'Propietario' | 'Admin' | 'Usuario';
        membershipStatus: 'active' | 'pending';
        memberId?: string;
      }
    >();

    for (const r of ownedRows) {
      byStoreId.set(r.id, {
        id: r.id,
        username: r.username,
        businessName: r.businessName,
        category: r.category || '',
        logoUrl: r.logoUrl || null,
        isDisabled: Boolean(r.isDisabled),
        suspensionReason: r.suspensionReason || null,
        accessType: 'owner',
        accessRole: 'Propietario',
        membershipStatus: 'active',
      });
    }

    const memberStoreRoles: Record<string, 'Admin' | 'Usuario'> = {};

    for (const m of memberRows) {
      const s = m.store;
      if (!s) continue;
      const role: 'Admin' | 'Usuario' =
        String(m.role || '').trim().toLowerCase() === 'admin' ? 'Admin' : 'Usuario';
      const status: 'active' | 'pending' =
        String(m.status || '').trim().toLowerCase() === 'pending' ? 'pending' : 'active';
      if (status === 'active' && memberStoreRoles[s.id] !== 'Admin') {
        memberStoreRoles[s.id] = role;
      }
      const existing = byStoreId.get(s.id);
      if (existing) {
        if (existing.accessType === 'owner') continue;
        if (existing.membershipStatus === 'pending' && status === 'active') {
          existing.membershipStatus = 'active';
          existing.memberId = m.id;
        }
        if (existing.accessRole !== 'Admin' && role === 'Admin') {
          existing.accessRole = 'Admin';
        }
        continue;
      }
      byStoreId.set(s.id, {
        id: s.id,
        username: s.username,
        businessName: s.businessName,
        category: s.category || '',
        logoUrl: s.logoUrl || null,
        isDisabled: Boolean(s.isDisabled),
        suspensionReason: s.suspensionReason || null,
        accessType: 'member',
        accessRole: role,
        membershipStatus: status,
        memberId: m.id,
      });
    }

    return {
      stores: Array.from(byStoreId.values()),
      storeCreationQuota: computeStoreQuotaFromOwnedRows(ownedRows, freePlan),
      memberStoreRoles,
    };
  });
}

export async function findAllUserStoresForSelector(
  prisma: PrismaClient,
  userId: string,
  cleanEmail: string,
  dbUserId?: string
) {
  const { stores } = await findUserStoresAndQuota(prisma, userId, cleanEmail, dbUserId);
  return stores;
}

export async function respondToStoreInvitationInRepo(
  prisma: PrismaClient,
  params: {
    memberId: string;
    userId: string;
    cleanEmail: string;
    dbUserId?: string;
    action: 'accept' | 'reject';
  }
): Promise<
  | { ok: true; storeId: string; storeUsername: string }
  | { ok: false; status: number; error: string }
> {
  const { memberId, userId, cleanEmail, dbUserId, action } = params;
  const member = await prisma.storeMember.findUnique({
    where: { id: memberId },
    include: {
      store: {
        select: { id: true, username: true, deletedAt: true },
      },
    },
  });

  if (!member || !member.store || member.store.deletedAt) {
    return { ok: false, status: 404, error: 'Invitación no encontrada.' };
  }

  const normalizedEmail = String(cleanEmail || '').trim().toLowerCase();
  const isOwnerOfInvite =
    member.userId === userId ||
    (dbUserId ? member.userId === dbUserId : false) ||
    (normalizedEmail ? member.email.trim().toLowerCase() === normalizedEmail : false);

  if (!isOwnerOfInvite) {
    return { ok: false, status: 403, error: 'No tienes permiso para responder a esta invitación.' };
  }

  if (String(member.status || '').trim().toLowerCase() !== 'pending') {
    return { ok: false, status: 400, error: 'Esta invitación ya fue respondida.' };
  }

  if (action === 'accept') {
    await prisma.storeMember.update({
      where: { id: memberId },
      data: {
        status: 'active',
        userId: dbUserId || userId,
        acceptedAt: new Date(),
      },
    });
  } else {
    await prisma.storeMember.delete({
      where: { id: memberId },
    });
  }

  return {
    ok: true,
    storeId: member.store.id,
    storeUsername: member.store.username,
  };
}

export async function findStoreInvitationByMemberIdInRepo(
  prisma: PrismaClient,
  memberId: string
) {
  return prisma.storeMember.findUnique({
    where: { id: memberId },
    include: {
      store: {
        select: {
          id: true,
          username: true,
          businessName: true,
          logoUrl: true,
          deletedAt: true,
          isDisabled: true,
        },
      },
    },
  });
}

export async function acceptStoreInvitationByIdInRepo(
  prisma: PrismaClient,
  params: {
    memberId: string;
    userId: string;
  }
) {
  return prisma.storeMember.update({
    where: { id: params.memberId },
    data: {
      status: 'active',
      userId: params.userId,
      acceptedAt: new Date(),
    },
    select: {
      id: true,
      role: true,
      status: true,
    },
  });
}

export async function findLiteStoreByUserId(
  prisma: PrismaClient,
  userId: string,
  opts?: { includeBootstrap?: boolean; preferredSlug?: string }
) {
  const select = opts?.includeBootstrap
    ? LITE_BOOTSTRAP_STORE_SELECT
    : { id: true, username: true, businessName: true };
  const cleanPreferred = (opts?.preferredSlug || '').trim().toLowerCase();
  if (cleanPreferred) {
    const preferred = await prisma.store.findFirst({
      where: { userId, username: cleanPreferred, deletedAt: null },
      select,
    });
    if (preferred) return preferred;
  }
  return prisma.store.findFirst({
    where: { userId, deletedAt: null },
    orderBy: { createdAt: 'asc' },
    select,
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

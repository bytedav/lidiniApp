import { PrismaClient } from '@prisma/client';
import { GoogleGenAI, Type } from '@google/genai';

export interface MiWebServiceDeps {
  prisma: PrismaClient;
  invalidateStoreLookupCache: (keyOrId?: string) => void;
  fetchFullStoreBySlug?: (cleanSlug: string) => Promise<any>;
  selfPauseReason?: string;
}

export function sanitizeMiWebMediaUrl(val: any): string {
  const s = String(val || '').trim();
  return s.startsWith('blob:') || s.startsWith('data:') ? '' : s;
}

/**
 * Sanitiza el objeto completo de tienda para exposición pública (sin PII ni borradores).
 */
export function serializePublicStorefront(store: any) {
  const {
    userId: _omitUserId,
    email: _omitEmail,
    balance: _omitBalance,
    personalPhone: _omitPersonalPhone,
    adminNotes: _omitAdminNotes,
    lastPublishedAt: _omitLastPublishedAt,
    isPersonalPhoneVerified: _omitPersonalVerified,
    isWhatsappVerified: _omitWhatsappVerified,
    webBuilderDraft: _omitDraft,
    webBuilderPublished: rawPublishedBuilder,
    promotions: rawPromotions,
    shippingZones: rawShippingZones,
    paymentConfig: rawPaymentConfig,
    ...publicStoreFields
  } = store as any;

  const activePublicPromotions = Array.isArray(rawPromotions)
    ? rawPromotions.filter((p: any) => p && p.isActive !== false)
    : [];
  const activePublicZones = Array.isArray(rawShippingZones)
    ? rawShippingZones.filter((z: any) => z && z.isActive !== false)
    : [];
  const sanitizedPublicPaymentConfig = rawPaymentConfig
    ? {
        onlinePaymentEnabled: Boolean(rawPaymentConfig.onlinePaymentEnabled),
        mercadoPagoConnected: Boolean(rawPaymentConfig.mercadoPagoConnected),
        paymentTiming: rawPaymentConfig.paymentTiming || 'al_confirmar',
        qrAttachmentEnabled: Boolean(rawPaymentConfig.qrAttachmentEnabled),
        qrImages: Array.isArray(rawPaymentConfig.qrImages) ? rawPaymentConfig.qrImages : [],
        manualMethods: Array.isArray(rawPaymentConfig.manualMethods)
          ? rawPaymentConfig.manualMethods.filter((m: any) => m && m.isActive !== false)
          : [],
      }
    : null;

  return {
    ...publicStoreFields,
    webBuilderPublished: rawPublishedBuilder || null,
    promotions: activePublicPromotions,
    shippingZones: activePublicZones,
    paymentConfig: sanitizedPublicPaymentConfig,
    transactions: [],
    orders: [],
    visits: [],
    customers: [],
  };
}

export async function publishMiWebStorefront(
  deps: MiWebServiceDeps,
  params: {
    store: { id: string; username: string };
    cleanSlug: string;
    isAdmin: boolean;
    config: Record<string, any>;
    storePatch?: Record<string, any>;
    categories?: any[];
  }
) {
  const { prisma, invalidateStoreLookupCache } = deps;
  const selfPauseReason = deps.selfPauseReason || 'Tienda pausada temporalmente';
  const { store, cleanSlug, isAdmin, config, storePatch, categories: incomingCategories } = params;

  let targetUsername = store.username;
  if (storePatch?.username !== undefined && String(storePatch.username).trim() !== '') {
    const cleanNew = String(storePatch.username).toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
    if (cleanNew && cleanNew !== store.username) {
      targetUsername = cleanNew;
    }
  }

  const publishedAtStr = new Date().toISOString();
  const storeUpdate: any = {
    webBuilderDraft: config,
    webBuilderPublished: config,
    lastPublishedAt: publishedAtStr,
  };

  if (targetUsername !== store.username) storeUpdate.username = targetUsername;
  const cleanBusinessName =
    storePatch?.businessName !== undefined ? String(storePatch.businessName || '').trim() : '';
  if (cleanBusinessName) storeUpdate.businessName = cleanBusinessName;
  if (storePatch?.whatsappNumber !== undefined) {
    storeUpdate.whatsappNumber = String(storePatch.whatsappNumber || '').trim();
  }
  if (storePatch?.country !== undefined) {
    storeUpdate.country = String(storePatch.country || '').trim();
  }
  if (storePatch?.instagramUser !== undefined) {
    storeUpdate.instagramUser = String(storePatch.instagramUser || '').trim();
  }
  if (storePatch?.tiktokUser !== undefined) {
    storeUpdate.tiktokUser = String(storePatch.tiktokUser || '').trim();
  }
  if (storePatch?.primaryColor !== undefined) {
    storeUpdate.primaryColor = String(storePatch.primaryColor || '#164e43').trim();
  }
  if (storePatch?.isDarkMode !== undefined) storeUpdate.isDarkMode = Boolean(storePatch.isDarkMode);
  if (storePatch?.hideDecimals !== undefined) {
    storeUpdate.hideDecimals = Boolean(storePatch.hideDecimals);
  }
  if (storePatch?.highlightMessage !== undefined) {
    storeUpdate.highlightMessage = String(storePatch.highlightMessage || '').trim();
  }
  if (storePatch?.groupingMode !== undefined) {
    storeUpdate.groupingMode = String(storePatch.groupingMode);
  }
  if (storePatch?.layoutBlock !== undefined) {
    storeUpdate.layoutBlock = String(storePatch.layoutBlock);
  }
  if (storePatch?.logoUrl !== undefined) {
    storeUpdate.logoUrl = sanitizeMiWebMediaUrl(storePatch.logoUrl);
  }
  if (storePatch?.bannerUrl !== undefined) {
    storeUpdate.bannerUrl = sanitizeMiWebMediaUrl(storePatch.bannerUrl);
  }
  if (storePatch?.mobileBannerUrl !== undefined) {
    storeUpdate.mobileBannerUrl = sanitizeMiWebMediaUrl(storePatch.mobileBannerUrl);
  }
  if (storePatch?.minOrderDelivery !== undefined) {
    storeUpdate.minOrderDelivery =
      storePatch.minOrderDelivery !== null && storePatch.minOrderDelivery !== ''
        ? Number(storePatch.minOrderDelivery)
        : null;
  }
  if (storePatch?.isDisabled !== undefined) {
    const nextDisabled = Boolean(storePatch.isDisabled);
    storeUpdate.isDisabled = nextDisabled;
    if (!isAdmin) {
      storeUpdate.disabledReason = nextDisabled ? selfPauseReason : null;
    } else {
      storeUpdate.disabledReason = nextDisabled
        ? String(storePatch.disabledReason || selfPauseReason)
        : null;
    }
  }

  const updatedStore = await prisma.store
    .update({
      where: { id: store.id },
      data: storeUpdate,
    })
    .catch((e: any) => {
      if (e?.code === 'P2002') {
        const dupErr: any = new Error(`El enlace "${targetUsername}" ya está en uso por otra tienda.`);
        dupErr.statusCode = 400;
        throw dupErr;
      }
      throw e;
    });

  if (Array.isArray(incomingCategories) && incomingCategories.length > 0) {
    await Promise.all(
      incomingCategories.map((cat: any, idx: number) =>
        cat?.id
          ? prisma.category
              .updateMany({
                where: { id: String(cat.id), storeId: store.id },
                data: {
                  sortOrder: typeof cat.sortOrder === 'number' ? cat.sortOrder : idx,
                  isVisible: cat.isVisible !== false,
                  imageUrl: cat.imageUrl ? sanitizeMiWebMediaUrl(cat.imageUrl) || null : null,
                },
              })
              .catch(() => null)
          : Promise.resolve(null)
      )
    );
  }

  invalidateStoreLookupCache(cleanSlug);
  invalidateStoreLookupCache(store.id);
  if (targetUsername) invalidateStoreLookupCache(targetUsername);

  return {
    newUsername: updatedStore.username,
    lastPublishedAt: updatedStore.lastPublishedAt,
    webBuilderDraft: updatedStore.webBuilderDraft,
    webBuilderPublished: updatedStore.webBuilderPublished,
  };
}

export async function updateMiWebCategories(
  deps: MiWebServiceDeps,
  params: { storeId: string; cleanSlug: string; categories: any[] }
) {
  const { prisma, invalidateStoreLookupCache } = deps;
  const { storeId, cleanSlug, categories } = params;

  await Promise.all(
    categories.map((cat: any, idx: number) =>
      cat?.id
        ? prisma.category.updateMany({
            where: { id: String(cat.id), storeId },
            data: {
              sortOrder: typeof cat.sortOrder === 'number' ? cat.sortOrder : idx,
              isVisible: cat.isVisible !== false,
              imageUrl:
                cat.imageUrl && !String(cat.imageUrl).startsWith('blob:')
                  ? String(cat.imageUrl).trim()
                  : null,
            },
          })
        : Promise.resolve(null)
    )
  );

  const updatedCats = await prisma.category.findMany({
    where: { storeId },
    orderBy: { sortOrder: 'asc' },
  });
  invalidateStoreLookupCache(cleanSlug);
  invalidateStoreLookupCache(storeId);
  return updatedCats;
}

export async function getMiWebLiveContext(prisma: PrismaClient, storeId: string) {
  const store = await prisma.store.findUnique({
    where: { id: storeId },
    select: {
      id: true,
      username: true,
      userId: true,
      hasBusinessHours: true,
      whatsappNumber: true,
      instagramUser: true,
      tiktokUser: true,
    },
  });
  if (!store) return null;

  const [
    productsList,
    categoriesList,
    promotionsList,
    shippingZonesList,
    manualPaymentMethodsList,
    paymentConfigRow,
    schedulesList,
  ] = await Promise.all([
    prisma.product.findMany({
      where: { storeId: store.id, isArchived: false },
      select: {
        id: true,
        isAvailable: true,
        isFeatured: true,
        price: true,
        previousPrice: true,
        productType: true,
      },
    }),
    prisma.category.findMany({
      where: { storeId: store.id },
      select: { id: true, isVisible: true },
    }),
    prisma.promotion.findMany({
      where: { storeId: store.id, isActive: true },
      select: { id: true, name: true, code: true, discountMode: true, discountValue: true },
    }),
    prisma.shippingZone.findMany({
      where: { storeId: store.id, isActive: true },
      include: { deliveryTypes: { where: { isReady: true }, select: { id: true } } },
    }),
    prisma.storeManualPaymentMethod.findMany({
      where: { storeId: store.id, isActive: true },
      select: { id: true, name: true },
    }),
    prisma.storePaymentConfig.findUnique({
      where: { storeId: store.id },
      select: { onlinePaymentEnabled: true, mercadoPagoConnected: true },
    }),
    prisma.daySchedule.findMany({
      where: { storeId: store.id },
      include: { ranges: true },
    }),
  ]);

  const visibleProds = productsList.filter((p) => p.productType !== 'Oculto:');
  const featuredCount = visibleProds.filter((p) => p.isFeatured).length;
  const discountedCount = visibleProds.filter(
    (p) => p.previousPrice !== null && Number(p.previousPrice) > Number(p.price)
  ).length;
  const outOfStockCount = visibleProds.filter((p) => p.productType === 'Sin stock:').length;
  const consultCount = visibleProds.filter((p) => p.productType === 'A consultar:').length;

  const deliveryTypesCount = shippingZonesList.reduce(
    (sum, z) => sum + (z.deliveryTypes?.length || 0),
    0
  );

  const promoCodes = promotionsList
    .map((pr) => (pr.code ? String(pr.code).trim().toUpperCase() : ''))
    .filter(Boolean);

  const anyOpen24h = schedulesList.some((d) => d.mode === 'abierto_24h');
  const allClosed = schedulesList.length > 0 && schedulesList.every((d) => d.mode === 'cerrado');
  const statusLabel = !store.hasBusinessHours
    ? 'Abierto 24 horas'
    : allClosed
      ? 'Cerrado temporalmente'
      : anyOpen24h
        ? 'Abierto 24 horas'
        : 'Abierto ahora';

  const onlinePayActive = Boolean(
    paymentConfigRow?.onlinePaymentEnabled && paymentConfigRow?.mercadoPagoConnected
  );

  return {
    storeId: store.id,
    username: store.username,
    products: {
      total: visibleProds.length,
      available: visibleProds.filter((p) => p.isAvailable !== false && p.productType !== 'Sin stock:').length,
      featured: featuredCount,
      discounted: discountedCount,
      outOfStock: outOfStockCount,
      consult: consultCount,
    },
    categories: {
      total: categoriesList.length,
      visible: categoriesList.filter((c) => c.isVisible !== false).length,
    },
    promotions: {
      activeCount: promotionsList.length,
      codes: promoCodes,
      items: promotionsList.map((pr) => ({
        id: pr.id,
        name: pr.name,
        code: pr.code || undefined,
        discountType: pr.discountMode || undefined,
        discountValue: pr.discountValue != null ? Number(pr.discountValue) : undefined,
      })),
    },
    shipping: {
      zonesCount: shippingZonesList.length,
      deliveryTypesCount,
    },
    payments: {
      manualCount: manualPaymentMethodsList.length,
      activeMethodsCount: manualPaymentMethodsList.length + (onlinePayActive ? 1 : 0),
      mercadoPagoConnected: Boolean(paymentConfigRow?.mercadoPagoConnected),
    },
    schedules: {
      hasBusinessHours: Boolean(store.hasBusinessHours),
      isOpenNow: !allClosed,
      statusLabel,
    },
    channels: {
      hasWhatsapp: Boolean((store.whatsappNumber || '').trim()),
      hasInstagram: Boolean((store.instagramUser || '').trim()),
      hasTiktok: Boolean((store.tiktokUser || '').trim()),
    },
  };
}

export async function generateMiWebAiFill(
  deps: MiWebServiceDeps,
  store: { id: string; username: string; businessName?: string },
  cleanSlug: string
): Promise<
  | { ok: true; generated: any }
  | { ok: false; statusCode: number; error: string }
> {
  const apiKey =
    (process.env.GEMINI_API_KEY || '').trim() ||
    ((process.env.AI_PROVIDER || '').trim().toLowerCase() === 'gemini'
      ? (process.env.AI_API_KEY || '').trim()
      : '');
  if (!apiKey) {
    return {
      ok: false,
      statusCode: 503,
      error: 'La clave GEMINI_API_KEY no está configurada en el servidor.',
    };
  }

  let fullStore: any = null;
  if (deps.fetchFullStoreBySlug) {
    fullStore = await deps.fetchFullStoreBySlug(cleanSlug);
  } else {
    const [storeRow, prods] = await Promise.all([
      deps.prisma.store.findUnique({
        where: { id: store.id },
        select: { businessName: true, category: true, description: true, targetAudience: true },
      }),
      deps.prisma.product.findMany({
        where: { storeId: store.id, isArchived: false, isAvailable: true },
        take: 12,
        include: { category: { select: { name: true } } },
      }),
    ]);
    fullStore = storeRow
      ? {
          ...storeRow,
          products: prods.map((p) => ({
            ...p,
            categoryName: p.category?.name || 'General',
          })),
        }
      : null;
  }

  const sampleProducts = (fullStore?.products || [])
    .filter((p: any) => !p.isArchived && p.isAvailable !== false)
    .slice(0, 12)
    .map((p: any) => `${p.name} (${p.categoryName || 'General'})`)
    .join(', ');

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const prompt = [
    'Eres copywriter especialista en ecommerce latinoamericano.',
    `Negocio: "${fullStore?.businessName || store.businessName || store.username}"`,
    `Rubro: "${fullStore?.category || 'General'}"`,
    fullStore?.description ? `Descripción: "${fullStore.description}"` : '',
    fullStore?.targetAudience ? `Público objetivo: "${fullStore.targetAudience}"` : '',
    sampleProducts ? `Productos destacados: ${sampleProducts}` : '',
    '',
    'Genera textos claros, atractivos, naturales y breves en español neutro/latinoamericano para las secciones de la tienda online (sin emojis excesivos y sin mencionar ninguna otra marca externa).',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          announcementText: {
            type: Type.STRING,
            description: 'Texto corto (máx 65 caracteres) para la barra superior de avisos.',
          },
          coverTitle: {
            type: Type.STRING,
            description: 'Título principal de portada (máx 45 caracteres).',
          },
          coverSubtitle: {
            type: Type.STRING,
            description: 'Subtítulo persuasivo de portada (máx 110 caracteres).',
          },
          coverCtaText: {
            type: Type.STRING,
            description: 'Texto corto de botón CTA (máx 24 caracteres).',
          },
          catalogTitle: {
            type: Type.STRING,
            description: 'Título para la sección de catálogo (máx 32 caracteres).',
          },
          promises: {
            type: Type.ARRAY,
            description: 'Exactamente 3 promesas de valor de compra para el cliente.',
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                description: { type: Type.STRING },
                icon: { type: Type.STRING, description: 'Uno de: shipping, whatsapp, shield, sparkles' },
              },
              required: ['title', 'description', 'icon'],
            },
          },
        },
        required: [
          'announcementText',
          'coverTitle',
          'coverSubtitle',
          'coverCtaText',
          'catalogTitle',
          'promises',
        ],
      },
    },
  });

  const rawText = (response.text || '').trim();
  if (!rawText) {
    return { ok: false, statusCode: 502, error: 'Gemini no devolvió contenido.' };
  }
  const generated = JSON.parse(rawText);
  return { ok: true, generated };
}

// ---------------------------------------------------------------------------
// Helpers orientados al agente IA (ModuleTools)
// ---------------------------------------------------------------------------

export async function getMiWebSummaryForAgent(prisma: PrismaClient, storeId: string) {
  const [storeRow, liveContext] = await Promise.all([
    prisma.store.findUnique({
      where: { id: storeId },
      select: {
        id: true,
        username: true,
        businessName: true,
        websiteUrl: true,
        primaryColor: true,
        isDarkMode: true,
        hideDecimals: true,
        highlightMessage: true,
        groupingMode: true,
        layoutBlock: true,
        lastPublishedAt: true,
        isDisabled: true,
        disabledReason: true,
      },
    }),
    getMiWebLiveContext(prisma, storeId),
  ]);

  if (!storeRow) return null;

  return {
    storefront: {
      slug: storeRow.username,
      businessName: storeRow.businessName,
      websiteUrl: storeRow.websiteUrl || null,
      isDisabled: Boolean(storeRow.isDisabled),
      disabledReason: storeRow.disabledReason || null,
      lastPublishedAt: storeRow.lastPublishedAt || null,
      theme: {
        primaryColor: storeRow.primaryColor,
        isDarkMode: storeRow.isDarkMode,
        hideDecimals: storeRow.hideDecimals,
        highlightMessage: storeRow.highlightMessage,
        groupingMode: storeRow.groupingMode,
        layoutBlock: storeRow.layoutBlock,
      },
    },
    liveContext,
  };
}

export async function updateMiWebAppearanceForAgent(
  deps: MiWebServiceDeps,
  params: {
    storeId: string;
    primaryColor?: string;
    isDarkMode?: boolean;
    hideDecimals?: boolean;
    highlightMessage?: string;
    isDisabled?: boolean;
  }
) {
  const { prisma, invalidateStoreLookupCache } = deps;
  const selfPauseReason = deps.selfPauseReason || 'Tienda pausada temporalmente';

  const existing = await prisma.store.findUnique({
    where: { id: params.storeId },
    select: { id: true, username: true },
  });
  if (!existing) return null;

  const updateData: Record<string, any> = {};
  if (typeof params.primaryColor === 'string' && params.primaryColor.trim()) {
    updateData.primaryColor = params.primaryColor.trim();
  }
  if (typeof params.isDarkMode === 'boolean') {
    updateData.isDarkMode = params.isDarkMode;
  }
  if (typeof params.hideDecimals === 'boolean') {
    updateData.hideDecimals = params.hideDecimals;
  }
  if (typeof params.highlightMessage === 'string') {
    updateData.highlightMessage = params.highlightMessage.trim();
  }
  if (typeof params.isDisabled === 'boolean') {
    updateData.isDisabled = params.isDisabled;
    updateData.disabledReason = params.isDisabled ? selfPauseReason : null;
  }

  if (Object.keys(updateData).length === 0) {
    return null;
  }

  const updated = await prisma.store.update({
    where: { id: params.storeId },
    data: updateData,
    select: {
      id: true,
      username: true,
      primaryColor: true,
      isDarkMode: true,
      hideDecimals: true,
      highlightMessage: true,
      isDisabled: true,
    },
  });

  invalidateStoreLookupCache(existing.id);
  invalidateStoreLookupCache(existing.username);

  return {
    ...updated,
    updatedFields: Object.keys(updateData),
  };
}

export async function toggleMiWebCategoryVisibilityForAgent(
  deps: MiWebServiceDeps,
  params: {
    storeId: string;
    categoryIdentifier: string;
    isVisible: boolean;
  }
) {
  const { prisma, invalidateStoreLookupCache } = deps;
  const identifier = String(params.categoryIdentifier || '').trim();
  if (!identifier) return null;

  const existing =
    (await prisma.category.findFirst({
      where: { id: identifier, storeId: params.storeId },
    })) ||
    (await prisma.category.findFirst({
      where: {
        storeId: params.storeId,
        name: { equals: identifier, mode: 'insensitive' },
      },
    }));

  if (!existing) return null;

  const updated = await prisma.category.update({
    where: { id: existing.id },
    data: { isVisible: params.isVisible },
  });

  const store = await prisma.store.findUnique({
    where: { id: params.storeId },
    select: { username: true },
  });
  invalidateStoreLookupCache(params.storeId);
  if (store?.username) invalidateStoreLookupCache(store.username);

  return updated;
}

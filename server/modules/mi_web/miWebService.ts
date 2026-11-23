import { PrismaClient } from '@prisma/client';
import { getAiProvider, getAiRequestOptions } from '../../chatbot/aiProvider';
import { extractFirstJsonObject } from '../../chatbot/aiEngine';
import { invalidateStoreContextCache } from '../../chatbot/storeContext';
import { saveStoreBusinessHoursSchedule } from '../shipping_payments/shippingPaymentsService';
import {
  fetchMiWebLiveContextSnapshot,
  findCategoriesOrderedByStoreId,
  findCategoryByIdentifierForMiWeb,
  findStoreAndSampleProductsForAiFill,
  findStoreBasicForLiveContext,
  findStoreThemeSummaryById,
  findStoreUsernameById,
  updateCategoriesBatchForMiWeb,
  updateCategoryVisibilityById,
  updateStoreAppearanceById,
  updateStoreForMiWebPublish,
} from './miWebRepo';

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

const LEGACY_MI_WEB_DESIGN_KEYS = [
  'storefrontStyle',
  'colorPresetId',
  'surfaceTint',
  'titleFont',
  'bodyFont',
  'borders',
  'longLogoUrl',
  'logoPosition',
] as const;

const LEGACY_MI_WEB_SECTION_KEYS = [
  'cover',
  'about',
  'reseller',
  'howToBuy',
  'contact',
  'promises',
  'categoriesVisible',
  'bestSellersVisible',
] as const;

export function stripLegacyMiWebConfig(rawConfig: any): any {
  if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
    return rawConfig;
  }
  const cloned: Record<string, any> = { ...rawConfig };
  delete cloned.sectionOrder;
  delete cloned.customDomain;
  delete cloned.changeHistory;

  const legacyCoverDesktop =
    typeof cloned.sections?.cover?.desktopBannerUrl === 'string'
      ? cloned.sections.cover.desktopBannerUrl
      : undefined;
  const legacyCoverMobile =
    typeof cloned.sections?.cover?.mobileBannerUrl === 'string'
      ? cloned.sections.cover.mobileBannerUrl
      : undefined;

  if (cloned.design && typeof cloned.design === 'object' && !Array.isArray(cloned.design)) {
    const nextDesign = { ...cloned.design };
    if (nextDesign.bannerUrl === undefined && legacyCoverDesktop !== undefined) {
      nextDesign.bannerUrl = legacyCoverDesktop;
    }
    if (nextDesign.mobileBannerUrl === undefined && legacyCoverMobile !== undefined) {
      nextDesign.mobileBannerUrl = legacyCoverMobile;
    }
    for (const key of LEGACY_MI_WEB_DESIGN_KEYS) {
      delete nextDesign[key];
    }
    cloned.design = nextDesign;
  }

  if (cloned.sections && typeof cloned.sections === 'object' && !Array.isArray(cloned.sections)) {
    const nextSections = { ...cloned.sections };
    for (const key of LEGACY_MI_WEB_SECTION_KEYS) {
      delete nextSections[key];
    }
    cloned.sections = nextSections;
  }

  if (
    cloned.checkout &&
    typeof cloned.checkout === 'object' &&
    !Array.isArray(cloned.checkout)
  ) {
    const {
      enabled: _removedCheckoutEnabled,
      coordinatePayment: _removedCoordinatePayment,
      additionalFields: _removedAdditionalFields,
      ...restCheckout
    } = cloned.checkout;
    cloned.checkout = restCheckout;
  }

  if (
    cloned.storefrontFields &&
    typeof cloned.storefrontFields === 'object' &&
    !Array.isArray(cloned.storefrontFields) &&
    'showBanner' in cloned.storefrontFields
  ) {
    const { showBanner: _removedShowBanner, ...restFields } = cloned.storefrontFields;
    cloned.storefrontFields = restFields;
  }

  if (Array.isArray(cloned.blocks)) {
    cloned.blocks = cloned.blocks
      .filter((b: any) => b?.type !== 'promises_grid')
      .map((b: any) => {
        if (b?.props && typeof b.props === 'object' && 'showBanner' in b.props) {
          const { showBanner: _removedBlkBanner, ...restProps } = b.props;
          return { ...b, props: restProps };
        }
        return b;
      });
  }

  delete cloned.savedTemplates;
  delete cloned.activeTemplateId;

  return cloned;
}

export const stripLegacyStorefrontStyle = stripLegacyMiWebConfig;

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
    lastSeenNewsAt: _omitLastSeenNewsAt,
    isPersonalPhoneVerified: _omitPersonalVerified,
    isWhatsappVerified: _omitWhatsappVerified,
    notifySoundEnabled: _omitNotifySound,
    notifyEmailNewOrder: _omitNotifyEmailNewOrder,
    notifyEmailLowStock: _omitNotifyEmailLowStock,
    notifyEmailDailySummary: _omitNotifyEmailDailySummary,
    notifyRecipientEmails: _omitNotifyRecipientEmails,
    metricsConfigJson: _omitMetricsConfigJson,
    members: _omitMembers,
    mayaNumbers: _omitMayaNumbers,
    billingCards: _omitBillingCards,
    apiKeys: _omitApiKeys,
    integrations: _omitIntegrations,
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
    webBuilderPublished: stripLegacyStorefrontStyle(rawPublishedBuilder) || null,
    promotions: activePublicPromotions,
    shippingZones: activePublicZones,
    paymentConfig: sanitizedPublicPaymentConfig,
    transactions: [],
    orders: [],
    visits: [],
    customers: [],
    members: [],
    mayaNumbers: [],
    billingCards: [],
    apiKeys: [],
    integrations: [],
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

  const sanitizedConfig = stripLegacyStorefrontStyle(config);
  const publishedAtDate = new Date();
  const storeUpdate: any = {
    webBuilderDraft: sanitizedConfig,
    webBuilderPublished: sanitizedConfig,
    lastPublishedAt: publishedAtDate,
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
  if (storePatch?.facebookPage !== undefined) {
    storeUpdate.facebookPage = String(storePatch.facebookPage || '').trim();
  }
  if (storePatch?.twitterUser !== undefined) {
    storeUpdate.twitterUser = String(storePatch.twitterUser || '').trim();
  }
  if (storePatch?.hasBusinessHours !== undefined) {
    storeUpdate.hasBusinessHours = Boolean(storePatch.hasBusinessHours);
  }
  if (storePatch?.businessHoursTimezone !== undefined) {
    storeUpdate.businessHoursTimezone =
      String(storePatch.businessHoursTimezone || 'America/Lima').trim() || 'America/Lima';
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
  if (storePatch?.minOrderGeneral !== undefined) {
    storeUpdate.minOrderGeneral =
      storePatch.minOrderGeneral !== null && storePatch.minOrderGeneral !== ''
        ? Math.max(0, Number(storePatch.minOrderGeneral) || 0)
        : 0;
  }
  if (storePatch?.minOrderPickup !== undefined) {
    storeUpdate.minOrderPickup =
      storePatch.minOrderPickup !== null && storePatch.minOrderPickup !== ''
        ? Math.max(0, Number(storePatch.minOrderPickup))
        : null;
  }
  if (storePatch?.minOrderDelivery !== undefined) {
    storeUpdate.minOrderDelivery =
      storePatch.minOrderDelivery !== null && storePatch.minOrderDelivery !== ''
        ? Math.max(0, Number(storePatch.minOrderDelivery))
        : null;
  }
  if (storePatch?.isDisabled !== undefined) {
    const nextDisabled = Boolean(storePatch.isDisabled);
    storeUpdate.isDisabled = nextDisabled;
    if (!isAdmin) {
      storeUpdate.disabledReason = nextDisabled ? selfPauseReason : null;
      storeUpdate.suspensionReason = nextDisabled ? 'owner_pause' : null;
    } else {
      const resolvedReason = nextDisabled
        ? String(storePatch.disabledReason || selfPauseReason)
        : null;
      storeUpdate.disabledReason = resolvedReason;
      storeUpdate.suspensionReason = nextDisabled
        ? resolvedReason && resolvedReason.toLowerCase() === selfPauseReason.toLowerCase()
          ? 'owner_pause'
          : 'admin_suspension'
        : null;
    }
  }

  const updatedStore = await updateStoreForMiWebPublish(prisma, store.id, storeUpdate).catch((e: any) => {
    if (e?.code === 'P2002') {
      const dupErr: any = new Error(`El enlace "${targetUsername}" ya está en uso por otra tienda.`);
      dupErr.statusCode = 400;
      throw dupErr;
    }
    throw e;
  });

  if (Array.isArray(incomingCategories) && incomingCategories.length > 0) {
    const validUpdates = incomingCategories
      .map((cat: any, idx: number) =>
        cat?.id || cat?.name
          ? {
              id: String(cat.id || ''),
              ...(typeof cat?.name === 'string' && cat.name.trim() ? { name: cat.name.trim() } : {}),
              sortOrder: typeof cat.sortOrder === 'number' ? cat.sortOrder : idx,
              isVisible: cat.isVisible !== false,
              imageUrl: cat.imageUrl ? sanitizeMiWebMediaUrl(cat.imageUrl) || null : null,
            }
          : null
      )
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    if (validUpdates.length > 0) {
      await updateCategoriesBatchForMiWeb(prisma, store.id, validUpdates, false);
    }
  }

  if (Array.isArray(storePatch?.businessHoursSchedule) && Boolean(process.env.DATABASE_URL)) {
    await saveStoreBusinessHoursSchedule(prisma, store.id, storePatch.businessHoursSchedule);
  }

  invalidateStoreLookupCache(cleanSlug);
  invalidateStoreLookupCache(store.id);
  invalidateStoreContextCache(store.id);
  if (targetUsername) invalidateStoreLookupCache(targetUsername);

  return {
    newUsername: updatedStore.username,
    lastPublishedAt: updatedStore.lastPublishedAt
      ? new Date(updatedStore.lastPublishedAt).toISOString()
      : null,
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

  const validUpdates = categories
    .map((cat: any, idx: number) =>
      cat?.id || cat?.name
        ? {
            id: String(cat.id || ''),
            ...(typeof cat?.name === 'string' && cat.name.trim() ? { name: cat.name.trim() } : {}),
            sortOrder: typeof cat.sortOrder === 'number' ? cat.sortOrder : idx,
            isVisible: cat.isVisible !== false,
            imageUrl:
              cat.imageUrl && !String(cat.imageUrl).startsWith('blob:')
                ? String(cat.imageUrl).trim()
                : null,
          }
        : null
    )
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  if (validUpdates.length > 0) {
    await updateCategoriesBatchForMiWeb(prisma, storeId, validUpdates, false);
  }

  const updatedCats = await findCategoriesOrderedByStoreId(prisma, storeId);
  invalidateStoreLookupCache(cleanSlug);
  invalidateStoreLookupCache(storeId);
  return updatedCats;
}

export async function getMiWebLiveContext(prisma: PrismaClient, storeId: string) {
  const store = await findStoreBasicForLiveContext(prisma, storeId);
  if (!store) return null;

  const [
    productsList,
    categoriesList,
    promotionsList,
    shippingZonesList,
    manualPaymentMethodsList,
    paymentConfigRow,
    schedulesList,
  ] = await fetchMiWebLiveContextSnapshot(prisma, store.id);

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
      hasFacebook: Boolean((store.facebookPage || '').trim()),
      hasTwitter: Boolean((store.twitterUser || '').trim()),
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
  const provider = getAiProvider();
  if (!provider) {
    return {
      ok: false,
      statusCode: 503,
      error: 'La IA no está configurada en el servidor (falta AI_API_KEY o AI_MODEL).',
    };
  }

  let fullStore: any = null;
  if (deps.fetchFullStoreBySlug) {
    fullStore = await deps.fetchFullStoreBySlug(cleanSlug);
  } else {
    const [storeRow, prods] = await findStoreAndSampleProductsForAiFill(deps.prisma, store.id);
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

  const miWebSchema = {
    type: 'object',
    properties: {
      announcementText: {
        type: 'string',
        description: 'Texto corto (máx 65 caracteres) para la barra superior de avisos.',
      },
      catalogTitle: {
        type: 'string',
        description: 'Título para la sección de catálogo (máx 32 caracteres).',
      },
    },
    required: ['announcementText', 'catalogTitle'],
  };

  const systemPrompt =
    'Eres copywriter especialista en ecommerce. Responde únicamente con un objeto JSON válido que cumpla el esquema solicitado.';

  const prompt = [
    `Negocio: "${fullStore?.businessName || store.businessName || store.username}"`,
    `Rubro: "${fullStore?.category || 'General'}"`,
    fullStore?.description ? `Descripción: "${fullStore.description}"` : '',
    fullStore?.targetAudience ? `Público objetivo: "${fullStore.targetAudience}"` : '',
    sampleProducts ? `Productos destacados: ${sampleProducts}` : '',
    '',
    'Genera textos claros, atractivos, naturales y breves en el idioma de la tienda para las secciones de la tienda online (sin emojis excesivos y sin mencionar ninguna marca externa).',
    `Esquema JSON requerido: ${JSON.stringify(miWebSchema)}`,
  ]
    .filter(Boolean)
    .join('\n');

  const rawText = (
    await provider.completeJson(
      {
        system: systemPrompt,
        user: prompt,
        jsonSchema: miWebSchema,
      },
      getAiRequestOptions()
    )
  ).trim();

  if (!rawText) {
    return {
      ok: false,
      statusCode: 502,
      error: 'El proveedor de IA no devolvió contenido.',
    };
  }
  const generated = extractFirstJsonObject(rawText) ?? JSON.parse(rawText);
  return { ok: true, generated };
}

// ---------------------------------------------------------------------------
// Helpers orientados al agente IA (ModuleTools)
// ---------------------------------------------------------------------------

export async function getMiWebSummaryForAgent(prisma: PrismaClient, storeId: string) {
  const [storeRow, liveContext] = await Promise.all([
    findStoreThemeSummaryById(prisma, storeId),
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
      lastPublishedAt: storeRow.lastPublishedAt
        ? new Date(storeRow.lastPublishedAt).toISOString()
        : null,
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

  const existing = await findStoreUsernameById(prisma, params.storeId);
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
    updateData.suspensionReason = params.isDisabled ? 'owner_pause' : null;
  }

  if (Object.keys(updateData).length === 0) {
    return null;
  }

  const updated = await updateStoreAppearanceById(prisma, params.storeId, updateData);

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

  const existing = await findCategoryByIdentifierForMiWeb(prisma, params.storeId, identifier);
  if (!existing) return null;

  const updated = await updateCategoryVisibilityById(prisma, existing.id, params.isVisible);
  const store = await findStoreUsernameById(prisma, params.storeId);

  invalidateStoreLookupCache(params.storeId);
  if (store?.username) invalidateStoreLookupCache(store.username);

  return updated;
}

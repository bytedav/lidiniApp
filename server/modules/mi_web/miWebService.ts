import { PrismaClient } from '@prisma/client';
import { LIDINI_ROOT_DOMAIN, validarNombre } from '../../../lib/reserved';
import { invalidateStoreContextCache } from '../../chatbot/storeContext';
import { publishStoreInvalidate, type StoreInvalidateScope } from '../../chatbot/chatbotRealtime';
import { SELF_PAUSE_REASON, isStoreAdminSuspended } from '../auth/authService';
import {
  findAnyStoreByUsernameInRepo,
  findStoreDomainByHostnameInRepo,
  listStoreDomainsInRepo,
  upsertStoreSubdomainInRepo,
} from '../domains/domainsRepo';
import { invalidateDomainHostCache } from '../domains/domainsService';
import {
  normalizeShippingZonesForRead,
  saveStoreBusinessHoursSchedule,
} from '../shipping_payments/shippingPaymentsService';
import {
  fetchMiWebLiveContextSnapshot,
  findCategoriesOrderedByStoreId,
  findCategoryByIdentifierForMiWeb,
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
  invalidateStoreLookupCache: (
    keyOrId?: string,
    scopes?: StoreInvalidateScope[],
    extraAliases?: string[]
  ) => void;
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
      askDeliveryInStore: _removedAskDeliveryInStore,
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

  if (
    cloned.display &&
    typeof cloned.display === 'object' &&
    !Array.isArray(cloned.display) &&
    'productSort' in cloned.display
  ) {
    const { productSort: _removedProductSort, ...restDisplay } = cloned.display;
    cloned.display = restDisplay;
  }

  delete cloned.webStatus;
  if ('marketplaceEnabled' in cloned) {
    cloned.marketplaceEnabled = Boolean(cloned.marketplaceEnabled);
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
  const activePublicZones = normalizeShippingZonesForRead(
    Array.isArray(rawShippingZones)
      ? rawShippingZones.filter((z: any) => z && z.isActive !== false)
      : []
  );
  const sanitizedPublicPaymentConfig = rawPaymentConfig
    ? {
        onlinePaymentEnabled: Boolean(rawPaymentConfig.onlinePaymentEnabled),
        mercadoPagoConnected: Boolean(rawPaymentConfig.mercadoPagoConnected),
        qrAttachmentEnabled: Boolean(rawPaymentConfig.qrAttachmentEnabled),
        qrImages: Array.isArray(rawPaymentConfig.qrImages) ? rawPaymentConfig.qrImages : [],
        manualMethods: Array.isArray(rawPaymentConfig.manualMethods)
          ? rawPaymentConfig.manualMethods
              .filter((m: any) => m && m.isActive !== false)
              .map((m: any) => ({
                ...m,
                qrAttachmentEnabled: Boolean(m.qrAttachmentEnabled),
                qrImages: Array.isArray(m.qrImages) ? m.qrImages : [],
              }))
          : [],
      }
    : null;

  const publishedBuilder = stripLegacyStorefrontStyle(rawPublishedBuilder) || null;
  const isStoreUnavailable = Boolean((store as any).isDisabled);

  return {
    ...publicStoreFields,
    ...(isStoreUnavailable ? { products: [], categories: [], brands: [] } : {}),
    webBuilderPublished: publishedBuilder,
    promotions: isStoreUnavailable ? [] : activePublicPromotions,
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
    store: {
      id: string;
      username: string;
      isDisabled?: boolean | null;
      disabledReason?: string | null;
      suspensionReason?: string | null;
    };
    cleanSlug: string;
    config: Record<string, any>;
    storePatch?: Record<string, any>;
    categories?: any[];
    isOwnerOrPlatformAdmin?: boolean;
    originClientId?: string | null;
  }
) {
  const { prisma, invalidateStoreLookupCache } = deps;
  const resolvedSelfPauseReason = deps.selfPauseReason || SELF_PAUSE_REASON;
  const { store, cleanSlug, config, storePatch, categories: incomingCategories } = params;

  let targetUsername = store.username;
  if (storePatch?.username !== undefined && String(storePatch.username).trim() !== '') {
    const slugCheck = validarNombre(String(storePatch.username));
    if (slugCheck.normalized !== store.username) {
      if (params.isOwnerOrPlatformAdmin === false) {
        const permErr: any = new Error(
          'Solo el propietario puede modificar el enlace o subdominio de la tienda.'
        );
        permErr.statusCode = 403;
        throw permErr;
      }
      if (!slugCheck.valid) {
        const valErr: any = new Error(slugCheck.error || 'El enlace de la tienda no es válido.');
        valErr.statusCode = 400;
        throw valErr;
      }
      if (process.env.DATABASE_URL) {
        const [conflictingStore, conflictingDomain] = await Promise.all([
          findAnyStoreByUsernameInRepo(prisma, slugCheck.normalized, store.id),
          findStoreDomainByHostnameInRepo(
            prisma,
            `${slugCheck.normalized}.${LIDINI_ROOT_DOMAIN}`
          ),
        ]);
        if (conflictingStore) {
          const dupErr: any = new Error(
            `El enlace "${slugCheck.normalized}" ya está en uso por otra tienda.`
          );
          dupErr.statusCode = 409;
          throw dupErr;
        }
        if (conflictingDomain && conflictingDomain.storeId !== store.id) {
          const dupErr: any = new Error(
            `El subdominio ${slugCheck.normalized}.${LIDINI_ROOT_DOMAIN} ya está en uso por otra tienda.`
          );
          dupErr.statusCode = 409;
          throw dupErr;
        }
      }
      targetUsername = slugCheck.normalized;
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
    const cleanReason =
      typeof storePatch.disabledReason === 'string' ? storePatch.disabledReason.trim() : '';
    storeUpdate.disabledReason = nextDisabled ? cleanReason || resolvedSelfPauseReason : null;
    storeUpdate.suspensionReason = nextDisabled ? 'owner_pause' : null;
  } else if (
    storePatch?.disabledReason !== undefined &&
    store.isDisabled &&
    !isStoreAdminSuspended(store)
  ) {
    const cleanReason = String(storePatch.disabledReason || '').trim();
    storeUpdate.disabledReason = cleanReason || resolvedSelfPauseReason;
  }

  const isUsernameRenamed = targetUsername !== store.username;
  const existingSubHosts =
    isUsernameRenamed && process.env.DATABASE_URL
      ? (await listStoreDomainsInRepo(prisma, store.id))
          .filter((r) => r.tipo === 'subdominio')
          .map((r) => r.hostname)
      : [];

  const updatedStore = await (isUsernameRenamed && process.env.DATABASE_URL
    ? prisma.$transaction(async (tx) => {
        const updated = await updateStoreForMiWebPublish(tx, store.id, storeUpdate);
        await upsertStoreSubdomainInRepo(tx, {
          storeId: store.id,
          hostname: `${targetUsername}.${LIDINI_ROOT_DOMAIN}`,
          enabled: true,
        });
        return updated;
      })
    : updateStoreForMiWebPublish(prisma, store.id, storeUpdate)
  ).catch((e: any) => {
    if (e?.code === 'P2002') {
      const dupErr: any = new Error(`El enlace "${targetUsername}" ya está en uso por otra tienda.`);
      dupErr.statusCode = 409;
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

  if (isUsernameRenamed) {
    for (const prevHost of existingSubHosts) {
      invalidateDomainHostCache(prevHost);
    }
    invalidateDomainHostCache(`${store.username}.${LIDINI_ROOT_DOMAIN}`);
    invalidateDomainHostCache(`${targetUsername}.${LIDINI_ROOT_DOMAIN}`);
  }

  invalidateStoreContextCache(store.id);
  invalidateStoreLookupCache(store.id, ['catalog', 'core', 'settings'], [
    cleanSlug,
    store.username,
    targetUsername,
  ]);
  publishStoreInvalidate(
    store.id,
    ['catalog', 'core', 'settings'],
    null,
    params.originClientId || null
  );

  return {
    newUsername: updatedStore.username,
    lastPublishedAt: updatedStore.lastPublishedAt
      ? new Date(updatedStore.lastPublishedAt).toISOString()
      : null,
    isDisabled: Boolean(updatedStore.isDisabled),
    disabledReason: updatedStore.disabledReason || '',
    suspensionReason: (updatedStore as any).suspensionReason || null,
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
  publishStoreInvalidate(storeId, ['catalog']);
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

// ---------------------------------------------------------------------------
// Helpers orientados al agente IA (ModuleTools)
// ---------------------------------------------------------------------------

export async function getMiWebSummaryForAgent(prisma: PrismaClient, storeId: string) {
  const [storeRow, liveContext] = await Promise.all([
    findStoreThemeSummaryById(prisma, storeId),
    getMiWebLiveContext(prisma, storeId),
  ]);

  if (!storeRow) return null;

  const isAdminSuspended = isStoreAdminSuspended(storeRow);
  const isOwnerPaused = Boolean(storeRow.isDisabled && !isAdminSuspended);

  return {
    storefront: {
      slug: storeRow.username,
      businessName: storeRow.businessName,
      websiteUrl: storeRow.websiteUrl || null,
      isDisabled: Boolean(storeRow.isDisabled),
      disabledReason: storeRow.disabledReason || null,
      suspensionReason: (storeRow as any).suspensionReason || null,
      isOwnerPaused,
      isAdminSuspended,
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
    disabledReason?: string;
  }
) {
  const { prisma, invalidateStoreLookupCache } = deps;
  const resolvedSelfPauseReason = deps.selfPauseReason || SELF_PAUSE_REASON;

  const existing = await findStoreThemeSummaryById(prisma, params.storeId);
  if (!existing) return null;

  const updateData: Record<string, any> = {};
  const updatedFields: string[] = [];

  if (typeof params.primaryColor === 'string' && params.primaryColor.trim()) {
    updateData.primaryColor = params.primaryColor.trim();
    updatedFields.push('primaryColor');
  }
  if (typeof params.isDarkMode === 'boolean') {
    updateData.isDarkMode = params.isDarkMode;
    updatedFields.push('isDarkMode');
  }
  if (typeof params.hideDecimals === 'boolean') {
    updateData.hideDecimals = params.hideDecimals;
    updatedFields.push('hideDecimals');
  }
  if (typeof params.highlightMessage === 'string') {
    updateData.highlightMessage = params.highlightMessage.trim();
    updatedFields.push('highlightMessage');
  }

  if (typeof params.isDisabled === 'boolean') {
    if (isStoreAdminSuspended(existing)) {
      return null;
    }
    updateData.isDisabled = params.isDisabled;
    const cleanReason =
      typeof params.disabledReason === 'string' ? params.disabledReason.trim() : '';
    updateData.disabledReason = params.isDisabled ? cleanReason || resolvedSelfPauseReason : null;
    updateData.suspensionReason = params.isDisabled ? 'owner_pause' : null;
    updatedFields.push('isDisabled');
    if (typeof params.disabledReason === 'string') {
      updatedFields.push('disabledReason');
    }
  } else if (
    typeof params.disabledReason === 'string' &&
    existing.isDisabled &&
    !isStoreAdminSuspended(existing)
  ) {
    updateData.disabledReason = params.disabledReason.trim() || resolvedSelfPauseReason;
    updatedFields.push('disabledReason');
  }

  if (Object.keys(updateData).length === 0) {
    return null;
  }

  const updated = await updateStoreAppearanceById(prisma, params.storeId, updateData);

  invalidateStoreLookupCache(existing.id);
  invalidateStoreLookupCache(existing.username);
  publishStoreInvalidate(params.storeId, ['core', 'settings']);

  return {
    id: updated.id,
    username: updated.username,
    primaryColor: updated.primaryColor,
    isDarkMode: updated.isDarkMode,
    hideDecimals: updated.hideDecimals,
    highlightMessage: updated.highlightMessage,
    isDisabled: Boolean(updated.isDisabled),
    disabledReason: updated.disabledReason || null,
    suspensionReason: (updated as any).suspensionReason || null,
    updatedFields,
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
  publishStoreInvalidate(params.storeId, ['catalog']);

  return updated;
}

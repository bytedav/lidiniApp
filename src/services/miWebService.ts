import { DaySchedule, MiWebConfig, MiWebLiveDbContext, StoreCategoryItem } from '../types';
import { fetchWithAuthRetry, invalidateResolvedStoreCache } from './storeService';
import { CLIENT_TAB_ID } from '../utils/clientTabId';

export interface PublishMiWebPayload {
  storeSlug: string;
  config: MiWebConfig;
  storePatch: {
    username?: string;
    businessName?: string;
    whatsappNumber?: string;
    country?: string;
    instagramUser?: string;
    tiktokUser?: string;
    facebookPage?: string;
    twitterUser?: string;
    hasBusinessHours?: boolean;
    businessHoursTimezone?: string;
    businessHoursSchedule?: DaySchedule[];
    primaryColor?: string;
    isDarkMode?: boolean;
    hideDecimals?: boolean;
    highlightMessage?: string;
    groupingMode?: string;
    layoutBlock?: string;
    logoUrl?: string;
    bannerUrl?: string;
    mobileBannerUrl?: string;
    minOrderGeneral?: number;
    minOrderPickup?: number | null;
    minOrderDelivery?: number | null;
    isDisabled?: boolean;
    disabledReason?: string;
  };
  categories?: StoreCategoryItem[];
  originClientId?: string;
}

export async function publishMiWebApi(payload: PublishMiWebPayload): Promise<{
  success: boolean;
  newUsername?: string;
  lastPublishedAt?: string;
  isDisabled?: boolean;
  disabledReason?: string;
  suspensionReason?: string | null;
  webBuilderDraft?: MiWebConfig;
  webBuilderPublished?: MiWebConfig;
  error?: string;
}> {
  try {
    const clientId = payload.originClientId || CLIENT_TAB_ID;
    const res = await fetchWithAuthRetry('/api/mi-web/publish', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Lidini-Client-Id': clientId,
      },
      body: JSON.stringify({ ...payload, originClientId: clientId }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) {
      return { success: false, error: data?.error || 'No se pudo publicar la web.' };
    }
    if (data.newUsername && data.newUsername !== payload.storeSlug) {
      invalidateResolvedStoreCache(payload.storeSlug);
      invalidateResolvedStoreCache(data.newUsername);
    }
    return {
      success: true,
      newUsername: data.newUsername,
      lastPublishedAt: data.lastPublishedAt,
      isDisabled: data.isDisabled !== undefined ? Boolean(data.isDisabled) : undefined,
      disabledReason: data.disabledReason !== undefined ? String(data.disabledReason || '') : undefined,
      suspensionReason: data.suspensionReason !== undefined ? (data.suspensionReason || null) : undefined,
      webBuilderDraft: data.webBuilderDraft,
      webBuilderPublished: data.webBuilderPublished,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de conexión al publicar.' };
  }
}

export async function saveMiWebCategoriesApi(
  storeSlug: string,
  categories: StoreCategoryItem[]
): Promise<{ success: boolean; categories?: StoreCategoryItem[]; error?: string }> {
  try {
    const res = await fetchWithAuthRetry('/api/mi-web/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug, categories }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) {
      return { success: false, error: data?.error || 'No se pudieron actualizar las categorías.' };
    }
    return { success: true, categories: data.categories };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de red al guardar categorías.' };
  }
}

export async function fetchMiWebLiveContextApi(storeSlug: string): Promise<{
  success: boolean;
  context?: MiWebLiveDbContext;
  error?: string;
}> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/mi-web/live-context?storeSlug=${encodeURIComponent(storeSlug)}`,
      { method: 'GET' }
    );
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success || !data?.context) {
      return { success: false, error: data?.error || 'No se pudo consultar la base de datos.' };
    }
    return { success: true, context: data.context };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de conexión.' };
  }
}

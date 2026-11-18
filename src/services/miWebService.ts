import { MiWebConfig, MiWebLiveDbContext, StoreCategoryItem } from '../types';
import { fetchWithAuthRetry } from './storeService';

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
    primaryColor?: string;
    isDarkMode?: boolean;
    hideDecimals?: boolean;
    highlightMessage?: string;
    groupingMode?: string;
    layoutBlock?: string;
    logoUrl?: string;
    bannerUrl?: string;
    mobileBannerUrl?: string;
    minOrderDelivery?: number | null;
    isDisabled?: boolean;
    disabledReason?: string | null;
  };
  categories?: StoreCategoryItem[];
}

export async function publishMiWebApi(payload: PublishMiWebPayload): Promise<{
  success: boolean;
  newUsername?: string;
  lastPublishedAt?: string;
  webBuilderDraft?: MiWebConfig;
  webBuilderPublished?: MiWebConfig;
  error?: string;
}> {
  try {
    const res = await fetchWithAuthRetry('/api/mi-web/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) {
      return { success: false, error: data?.error || 'No se pudo publicar la web.' };
    }
    return {
      success: true,
      newUsername: data.newUsername,
      lastPublishedAt: data.lastPublishedAt,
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

export async function updateMiWebOrderFieldApi(payload: {
  storeSlug: string;
  fieldId: string;
  isActive?: boolean;
  isRequired?: boolean;
}): Promise<{
  success: boolean;
  orderFields?: MiWebLiveDbContext['orderFields'];
  error?: string;
}> {
  try {
    const res = await fetchWithAuthRetry('/api/mi-web/order-fields', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) {
      return { success: false, error: data?.error || 'No se pudo actualizar el campo.' };
    }
    return { success: true, orderFields: data.orderFields };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de red al actualizar campo.' };
  }
}

export interface MiWebAiFillResult {
  announcementText: string;
  coverTitle: string;
  coverSubtitle: string;
  coverCtaText: string;
  catalogTitle: string;
  promises: Array<{
    title: string;
    description: string;
    icon: 'shipping' | 'whatsapp' | 'shield' | 'sparkles';
  }>;
}

export async function generateMiWebAiFillApi(storeSlug: string): Promise<{
  success: boolean;
  generated?: MiWebAiFillResult;
  error?: string;
}> {
  try {
    const res = await fetchWithAuthRetry('/api/mi-web/ai-fill', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success || !data?.generated) {
      return { success: false, error: data?.error || 'No se pudo generar el contenido con IA.' };
    }
    return { success: true, generated: data.generated };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de conexión con la IA.' };
  }
}

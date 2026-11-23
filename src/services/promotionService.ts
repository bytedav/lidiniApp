import { Promotion, PromotionHistoryEntry } from '../types';
import { fetchWithAuthRetry } from './storeService';

const PROMOTIONS_CACHE_PREFIX = 'lidini_promotions_cache_';
const HISTORY_CACHE_PREFIX = 'lidini_promotions_history_';

function readCache<T>(prefix: string, storeSlug: string): T | null {
  if (typeof window === 'undefined' || !storeSlug) return null;
  try {
    const raw = window.sessionStorage?.getItem(`${prefix}${storeSlug}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeCache<T>(prefix: string, storeSlug: string, value: T): void {
  if (typeof window === 'undefined' || !storeSlug) return;
  try {
    window.sessionStorage?.setItem(`${prefix}${storeSlug}`, JSON.stringify(value));
  } catch {
    // ignore
  }
}

const inFlightPromotionsFetch = new Map<
  string,
  Promise<{ promotions: Promotion[]; history: PromotionHistoryEntry[] }>
>();

export async function fetchPromotions(storeSlug: string): Promise<{
  promotions: Promotion[];
  history: PromotionHistoryEntry[];
}> {
  const cleanSlug = (storeSlug || '').toLowerCase().trim();
  if (!cleanSlug) return { promotions: [], history: [] };

  const existing = inFlightPromotionsFetch.get(cleanSlug);
  if (existing) return existing;

  const task = (async () => {
    try {
      const res = await fetchWithAuthRetry(
        `/api/promotions?storeSlug=${encodeURIComponent(cleanSlug)}`
      );
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        const promotions = Array.isArray(data.promotions) ? (data.promotions as Promotion[]) : [];
        const history = Array.isArray(data.history) ? (data.history as PromotionHistoryEntry[]) : [];
        writeCache(PROMOTIONS_CACHE_PREFIX, cleanSlug, promotions);
        writeCache(HISTORY_CACHE_PREFIX, cleanSlug, history);
        return { promotions, history };
      }
    } catch {
      // fallback to session cache
    }

    return {
      promotions: readCache<Promotion[]>(PROMOTIONS_CACHE_PREFIX, cleanSlug) || [],
      history: readCache<PromotionHistoryEntry[]>(HISTORY_CACHE_PREFIX, cleanSlug) || [],
    };
  })().finally(() => {
    if (inFlightPromotionsFetch.get(cleanSlug) === task) {
      inFlightPromotionsFetch.delete(cleanSlug);
    }
  });

  inFlightPromotionsFetch.set(cleanSlug, task);
  return task;
}

export async function savePromotion(
  storeSlug: string,
  promotion: Promotion,
  historySummary: string,
  action: 'create' | 'update' | 'duplicate'
): Promise<{
  success: boolean;
  promotions?: Promotion[];
  history?: PromotionHistoryEntry[];
  error?: string;
}> {
  const cleanSlug = (storeSlug || '').toLowerCase().trim();
  if (!cleanSlug) return { success: false, error: 'Tienda no identificada' };

  try {
    const res = await fetchWithAuthRetry('/api/promotions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeSlug: cleanSlug,
        promotion,
        historySummary,
        action,
      }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.success) {
      const promotions = Array.isArray(data.promotions) ? data.promotions : undefined;
      const history = Array.isArray(data.history) ? data.history : undefined;
      if (promotions) writeCache(PROMOTIONS_CACHE_PREFIX, cleanSlug, promotions);
      if (history) writeCache(HISTORY_CACHE_PREFIX, cleanSlug, history);
      return { success: true, promotions, history };
    }
    return { success: false, error: data?.error || 'No se pudo guardar la promoción' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de conexión al guardar' };
  }
}

export async function togglePromotionStatus(
  storeSlug: string,
  promotionId: string,
  isActive: boolean,
  historySummary: string
): Promise<{
  success: boolean;
  promotions?: Promotion[];
  history?: PromotionHistoryEntry[];
  error?: string;
}> {
  const cleanSlug = (storeSlug || '').toLowerCase().trim();
  if (!cleanSlug) return { success: false, error: 'Tienda no identificada' };

  try {
    const res = await fetchWithAuthRetry(`/api/promotions/${encodeURIComponent(promotionId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug: cleanSlug, isActive, historySummary }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.success) {
      const promotions = Array.isArray(data.promotions) ? data.promotions : undefined;
      const history = Array.isArray(data.history) ? data.history : undefined;
      if (promotions) writeCache(PROMOTIONS_CACHE_PREFIX, cleanSlug, promotions);
      if (history) writeCache(HISTORY_CACHE_PREFIX, cleanSlug, history);
      return { success: true, promotions, history };
    }
    return { success: false, error: data?.error || 'No se pudo actualizar el estado' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de conexión' };
  }
}

export async function deletePromotion(
  storeSlug: string,
  promotionId: string,
  historySummary: string
): Promise<{
  success: boolean;
  promotions?: Promotion[];
  history?: PromotionHistoryEntry[];
  error?: string;
}> {
  const cleanSlug = (storeSlug || '').toLowerCase().trim();
  if (!cleanSlug) return { success: false, error: 'Tienda no identificada' };

  try {
    const res = await fetchWithAuthRetry(
      `/api/promotions/${encodeURIComponent(promotionId)}?storeSlug=${encodeURIComponent(cleanSlug)}`,
      {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug: cleanSlug, historySummary }),
      }
    );
    const data = await res.json().catch(() => null);
    if (res.ok && data?.success) {
      const promotions = Array.isArray(data.promotions) ? data.promotions : undefined;
      const history = Array.isArray(data.history) ? data.history : undefined;
      if (promotions) writeCache(PROMOTIONS_CACHE_PREFIX, cleanSlug, promotions);
      if (history) writeCache(HISTORY_CACHE_PREFIX, cleanSlug, history);
      return { success: true, promotions, history };
    }
    return { success: false, error: data?.error || 'No se pudo eliminar la promoción' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de conexión' };
  }
}

export async function undoPromotionChange(
  storeSlug: string,
  historyId: string
): Promise<{
  success: boolean;
  promotions?: Promotion[];
  history?: PromotionHistoryEntry[];
  error?: string;
}> {
  const cleanSlug = (storeSlug || '').toLowerCase().trim();
  if (!cleanSlug) return { success: false, error: 'Tienda no identificada' };

  try {
    const res = await fetchWithAuthRetry('/api/promotions/undo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug: cleanSlug, historyId }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.success) {
      const promotions = Array.isArray(data.promotions) ? data.promotions : undefined;
      const history = Array.isArray(data.history) ? data.history : undefined;
      if (promotions) writeCache(PROMOTIONS_CACHE_PREFIX, cleanSlug, promotions);
      if (history) writeCache(HISTORY_CACHE_PREFIX, cleanSlug, history);
      return { success: true, promotions, history };
    }
    return { success: false, error: data?.error || 'No se pudo deshacer el cambio' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de conexión' };
  }
}

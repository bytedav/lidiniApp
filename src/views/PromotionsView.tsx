import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Product,
  Promotion,
  PromotionDiscountMode,
  PromotionHistoryEntry,
  PromotionScope,
  PromotionTagFilter,
  PromotionType,
  StoreSettings,
} from '../types';
import {
  IoCalendarOutline,
  IoCheckmarkOutline,
  IoChevronBackOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoCopyOutline,
  IoCubeOutline,
  IoGiftOutline,
  IoLayersOutline,
  IoPencilOutline,
  IoSearchOutline,
  IoTrashOutline,
  MenuPreguntasIcon,
  MenuPromocionesIcon,
} from '../components/Icons';
import { notifyAction } from '../components/ActionToast';
import { AnchoredPopover } from '../components/AnchoredPopover';
import {
  deletePromotion,
  fetchPromotions,
  savePromotion,
  togglePromotionStatus,
  undoPromotionChange,
} from '../services/promotionService';

import {
  isPlainLeftClick,
  pathFromState,
  PromotionsStatusTab,
} from '../routing/dashboardRoutes';

export interface PromotionsViewProps {
  settings: StoreSettings;
  products: Product[];
  categories: string[];
  statusTab?: PromotionsStatusTab;
  onStatusTabChange?: (tab: PromotionsStatusTab) => void;
  routeAction?: 'new' | 'edit' | null;
  routePromoId?: string | null;
  onRouteActionChange?: (action: 'new' | 'edit' | null, promoId?: string | null) => void;
}

type ViewStep = 'list' | 'step1' | 'step2' | 'review';
type StatusFilterTab = PromotionsStatusTab;
type SortMode = 'recent' | 'name_asc' | 'name_desc';

const promotionsSwrCache = new Map<
  string,
  { promotions: Promotion[]; history: PromotionHistoryEntry[] }
>();

/** Precarga en segundo plano: deja lista la caché para que la primera visita no muestre esqueleto. */
export async function prefetchPromotionsData(storeSlug: string): Promise<void> {
  if (!storeSlug || promotionsSwrCache.has(storeSlug)) return;
  const res = await fetchPromotions(storeSlug);
  promotionsSwrCache.set(storeSlug, { promotions: res.promotions, history: res.history });
}

interface PromoDraft {
  id?: string;
  name: string;
  type: PromotionType;
  discountMode: PromotionDiscountMode;
  discountValue: string;
  showMinPurchase: boolean;
  minPurchase: string;
  showMaxCap: boolean;
  maxDiscountCap: string;
  buyQuantity: string;
  payQuantity: string;
  giftDescription: string;
  scope: PromotionScope;
  productIds: string[];
  tagFilterMode: PromotionTagFilter;
  categoryNames: string[];
  excludedProductIds: string[];
  firstPurchaseOnly: boolean;
  code: string;
  startDate: string;
  endDate: string;
  maxTotalUses: string;
  maxUsesPerCustomer: string;
  isActive: boolean;
}

const createEmptyDraft = (type: PromotionType = 'descuento'): PromoDraft => ({
  name: '',
  type,
  discountMode: 'porcentaje',
  discountValue: type === 'descuento' ? '15' : '',
  showMinPurchase: type === 'regalo_compra',
  minPurchase: type === 'regalo_compra' ? '150' : '',
  showMaxCap: false,
  maxDiscountCap: '',
  buyQuantity: '2',
  payQuantity: '1',
  giftDescription: type === 'regalo_compra' ? 'Regalo sorpresa en tu pedido' : '',
  scope: 'todo_catalogo',
  productIds: [],
  tagFilterMode: 'todos',
  categoryNames: [],
  excludedProductIds: [],
  firstPurchaseOnly: false,
  code: '',
  startDate: '',
  endDate: '',
  maxTotalUses: '',
  maxUsesPerCustomer: '',
  isActive: true,
});

const TYPE_LABELS: Record<PromotionType, string> = {
  descuento: 'Descuento',
  por_cantidad: 'Por cantidad',
  regalo_compra: 'Regalo con compra',
  pack: 'Pack',
  envio_gratis: 'Envío gratis',
};

const VerticalDotsIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <circle cx="12" cy="5.5" r="1.6" />
    <circle cx="12" cy="12" r="1.6" />
    <circle cx="12" cy="18.5" r="1.6" />
  </svg>
);

const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  disabled?: boolean;
}> = ({ checked, onChange, ariaLabel, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none disabled:opacity-50 ${
      checked ? 'bg-[#164e43]' : 'bg-slate-200'
    }`}
  >
    <span
      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ${
        checked ? 'translate-x-5' : 'translate-x-0'
      }`}
    />
  </button>
);

function getPromotionComputedStatus(promo: Promotion): 'activas' | 'programadas' | 'pausadas' {
  if (!promo.isActive) return 'pausadas';
  if (promo.startDate) {
    const todayStr = new Date().toISOString().slice(0, 10);
    if (promo.startDate > todayStr) return 'programadas';
  }
  return 'activas';
}

function formatDateShort(dateStr?: string | null): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatHistoryTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('es-PE', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return iso;
  }
}

export const PromotionsView: React.FC<PromotionsViewProps> = ({
  settings,
  products,
  categories,
  statusTab: controlledStatusTab,
  onStatusTabChange,
  routeAction,
  routePromoId,
  onRouteActionChange,
}) => {
  const storeSlug = settings.username || '';
  const storeInitials = (settings.businessName || settings.username || 'LD')
    .trim()
    .slice(0, 2)
    .toUpperCase();

  const activeCatalogProducts = useMemo(
    () => products.filter((p) => !p.isArchived),
    [products]
  );

  const cachedPromos = storeSlug ? promotionsSwrCache.get(storeSlug) : undefined;
  const [promotions, setPromotions] = useState<Promotion[]>(() => cachedPromos?.promotions ?? []);
  const [history, setHistory] = useState<PromotionHistoryEntry[]>(() => cachedPromos?.history ?? []);
  const [isLoading, setIsLoading] = useState<boolean>(() => !cachedPromos);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const [step, setStep] = useState<ViewStep>('list');
  const [draft, setDraft] = useState<PromoDraft>(() => createEmptyDraft('descuento'));
  const [editingPromoId, setEditingPromoId] = useState<string | null>(null);
  const [isGuideOpen, setIsGuideOpen] = useState<boolean>(false);

  // List filters
  const [internalStatusTab, setInternalStatusTab] = useState<StatusFilterTab>(
    controlledStatusTab ?? 'todas'
  );
  const statusTab = controlledStatusTab ?? internalStatusTab;
  const setStatusTab = (next: StatusFilterTab) => {
    setInternalStatusTab(next);
    onStatusTabChange?.(next);
  };
  useEffect(() => {
    if (controlledStatusTab) setInternalStatusTab(controlledStatusTab);
  }, [controlledStatusTab]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<PromotionType | 'todos'>('todos');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [isTypeDropdownOpen, setIsTypeDropdownOpen] = useState<boolean>(false);
  const [isSortDropdownOpen, setIsSortDropdownOpen] = useState<boolean>(false);
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);
  const [rowMenuAnchorEl, setRowMenuAnchorEl] = useState<HTMLElement | null>(null);

  // Step 2 collapsible states (all collapsed by default, matching screenshot)
  const [showTagsSection, setShowTagsSection] = useState<boolean>(false);
  const [showMoreOptions, setShowMoreOptions] = useState<boolean>(false);
  const [showPreviewSection, setShowPreviewSection] = useState<boolean>(false);
  const [productPickerQuery, setProductPickerQuery] = useState<string>('');

  const typeDropdownRef = useRef<HTMLDivElement>(null);
  const sortDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const hasCached = Boolean(storeSlug && promotionsSwrCache.has(storeSlug));
    if (!hasCached) setIsLoading(true);
    const refresh = () =>
      fetchPromotions(storeSlug)
        .then((res) => {
          if (!active) return;
          setPromotions(res.promotions);
          setHistory(res.history);
          if (storeSlug) {
            promotionsSwrCache.set(storeSlug, {
              promotions: res.promotions,
              history: res.history,
            });
          }
        })
        .finally(() => {
          if (active) setIsLoading(false);
        });

    void refresh();

    const onStoreInvalidate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ scopes?: string[] }>)?.detail;
      const scopes = detail?.scopes || [];
      if (scopes.includes('promotions') || scopes.includes('all')) {
        void refresh();
      }
    };
    window.addEventListener('lidini:store-invalidate', onStoreInvalidate);
    return () => {
      active = false;
      window.removeEventListener('lidini:store-invalidate', onStoreInvalidate);
    };
  }, [storeSlug]);

  useEffect(() => {
    if (storeSlug && !isLoading) {
      promotionsSwrCache.set(storeSlug, { promotions, history });
    }
  }, [storeSlug, promotions, history, isLoading]);

  const computedAutoName = useMemo(() => {
    if (draft.type === 'descuento') {
      const val = Number(draft.discountValue) || 0;
      if (draft.discountMode === 'porcentaje') {
        return val > 0 ? `${val}% de descuento` : 'Descuento en productos';
      }
      return val > 0 ? `S/ ${val.toFixed(2)} de descuento` : 'Descuento fijo';
    }
    if (draft.type === 'por_cantidad') {
      const buy = Math.max(2, Number(draft.buyQuantity) || 2);
      const pay = Math.max(1, Number(draft.payQuantity) || 1);
      return `${buy}x${pay}`;
    }
    if (draft.type === 'regalo_compra') {
      const min = Number(draft.minPurchase) || 0;
      return min > 0 ? `Regalo en pedidos desde S/ ${min}` : 'Regalo con compra';
    }
    return 'Promoción especial';
  }, [draft]);

  const resolvedPromoName = draft.name.trim() || computedAutoName;

  const affectedProducts = useMemo(() => {
    let base = activeCatalogProducts;
    if (draft.scope === 'productos_especificos') {
      const chosen = new Set(draft.productIds);
      base = base.filter((p) => chosen.has(p.id));
    }
    if (draft.tagFilterMode === 'por_categoria' && draft.categoryNames.length > 0) {
      const cats = new Set(draft.categoryNames.map((c) => c.toLowerCase().trim()));
      base = base.filter((p) => cats.has((p.category || '').toLowerCase().trim()));
    } else if (draft.tagFilterMode === 'excluir_productos' && draft.excludedProductIds.length > 0) {
      const excluded = new Set(draft.excludedProductIds);
      base = base.filter((p) => !excluded.has(p.id));
    }
    return base;
  }, [activeCatalogProducts, draft]);

  const affectedCount = affectedProducts.length;
  const sampleProduct = affectedProducts[0] || activeCatalogProducts[0] || null;

  const scopeSummaryLabel = useMemo(() => {
    const prodLabel = `${affectedCount} ${affectedCount === 1 ? 'producto' : 'productos'}`;
    if (draft.scope === 'todo_catalogo' && draft.tagFilterMode === 'todos') {
      return `Toda la tienda · ${prodLabel}`;
    }
    if (draft.tagFilterMode === 'por_categoria' && draft.categoryNames.length > 0) {
      return `Categorías (${draft.categoryNames.join(', ')}) · ${prodLabel}`;
    }
    return `Selección · ${prodLabel}`;
  }, [affectedCount, draft.categoryNames, draft.scope, draft.tagFilterMode]);

  const reviewHeadline = useMemo(() => {
    const prodLabel = `${affectedCount} ${affectedCount === 1 ? 'producto' : 'productos'}`;
    if (draft.scope === 'todo_catalogo' && draft.tagFilterMode === 'todos') {
      return `${resolvedPromoName} en toda la tienda (${prodLabel})`;
    }
    return `${resolvedPromoName} (${prodLabel})`;
  }, [affectedCount, draft.scope, draft.tagFilterMode, resolvedPromoName]);

  const previewMessageText = useMemo(() => {
    const scopeText =
      draft.scope === 'todo_catalogo' && draft.tagFilterMode === 'todos'
        ? 'en todos los productos'
        : draft.tagFilterMode === 'por_categoria' && draft.categoryNames.length > 0
          ? `en ${draft.categoryNames.join(', ')}`
          : 'en productos seleccionados';

    let mainLine = '';
    if (draft.type === 'descuento') {
      const val = Number(draft.discountValue) || 0;
      mainLine =
        draft.discountMode === 'porcentaje'
          ? `¡Aprovecha ${val}% de descuento ${scopeText}!`
          : `¡Aprovecha S/ ${val.toFixed(2)} de descuento ${scopeText}!`;
    } else if (draft.type === 'por_cantidad') {
      const buy = Math.max(2, Number(draft.buyQuantity) || 2);
      const pay = Math.max(1, Number(draft.payQuantity) || 1);
      mainLine = `¡Aprovecha ${buy}x${pay} ${scopeText}! Llevas ${buy} y pagas solo ${pay}.`;
    } else {
      const min = Number(draft.minPurchase) || 0;
      const gift = draft.giftDescription.trim() || 'un regalo sorpresa';
      mainLine =
        min > 0
          ? `¡Llévate ${gift} gratis en pedidos desde S/ ${min}!`
          : `¡Llévate ${gift} gratis con tu pedido!`;
    }

    const extras: string[] = [];
    if (draft.showMinPurchase && Number(draft.minPurchase) > 0 && draft.type !== 'regalo_compra') {
      extras.push(`Válido en compras desde S/ ${Number(draft.minPurchase).toFixed(2)}.`);
    }
    if (draft.code.trim()) {
      extras.push(`Usa el código ${draft.code.trim().toUpperCase()}.`);
    }
    if (draft.firstPurchaseOnly) {
      extras.push('Exclusivo para tu primera compra.');
    }
    extras.push('No acumulable con otras promociones.');
    return `${mainLine}\n\n${extras.join(' ')}`;
  }, [draft]);

  const closeToList = (opts?: { skipRouteSync?: boolean }) => {
    setEditingPromoId(null);
    setStep('list');
    if (!opts?.skipRouteSync) {
      onRouteActionChange?.(null, null);
    }
  };

  const resetFormState = (
    nextDraft: PromoDraft,
    nextStep: ViewStep,
    editId: string | null = null,
    opts?: { skipRouteSync?: boolean }
  ) => {
    setDraft(nextDraft);
    setEditingPromoId(editId);
    setShowTagsSection(nextDraft.tagFilterMode !== 'todos');
    setShowMoreOptions(
      Boolean(
        nextDraft.startDate ||
          nextDraft.endDate ||
          nextDraft.maxTotalUses ||
          nextDraft.maxUsesPerCustomer
      )
    );
    setShowPreviewSection(false);
    setProductPickerQuery('');
    setStep(nextStep);
    if (!opts?.skipRouteSync) {
      if (nextStep === 'list') {
        onRouteActionChange?.(null, null);
      } else if (editId) {
        onRouteActionChange?.('edit', editId);
      } else {
        onRouteActionChange?.('new', null);
      }
    }
  };

  const openTemplate = (templateKey: 'first_10' | 'two_for_one' | 'gift_150') => {
    if (templateKey === 'first_10') {
      resetFormState(
        {
          ...createEmptyDraft('descuento'),
          name: '10% de descuento una vez por cliente',
          discountMode: 'porcentaje',
          discountValue: '10',
          maxUsesPerCustomer: '1',
          firstPurchaseOnly: true,
        },
        'step2'
      );
      return;
    }
    if (templateKey === 'two_for_one') {
      resetFormState(
        {
          ...createEmptyDraft('por_cantidad'),
          name: '2x1 en producto',
          buyQuantity: '2',
          payQuantity: '1',
          scope: 'productos_especificos',
        },
        'step2'
      );
      return;
    }
    resetFormState(
      {
        ...createEmptyDraft('regalo_compra'),
        name: 'Regalo en pedidos desde S/ 150',
        showMinPurchase: true,
        minPurchase: '150',
        giftDescription: 'Producto de regalo',
      },
      'step2'
    );
  };

  const openEditPromotion = (promo: Promotion, opts?: { skipRouteSync?: boolean }) => {
    setOpenRowMenuId(null);
    resetFormState(
      {
        id: promo.id,
        name: promo.name,
        type: promo.type,
        discountMode: promo.discountMode || 'porcentaje',
        discountValue: promo.discountValue != null ? String(promo.discountValue) : '15',
        showMinPurchase: promo.minPurchase != null && promo.minPurchase > 0,
        minPurchase: promo.minPurchase != null ? String(promo.minPurchase) : '',
        showMaxCap: promo.maxDiscountCap != null && promo.maxDiscountCap > 0,
        maxDiscountCap: promo.maxDiscountCap != null ? String(promo.maxDiscountCap) : '',
        buyQuantity: promo.buyQuantity != null ? String(promo.buyQuantity) : '2',
        payQuantity: promo.payQuantity != null ? String(promo.payQuantity) : '1',
        giftDescription: promo.giftDescription || '',
        scope: promo.scope || 'todo_catalogo',
        productIds: promo.productIds || [],
        tagFilterMode: promo.tagFilterMode || 'todos',
        categoryNames: promo.categoryNames || [],
        excludedProductIds: promo.excludedProductIds || [],
        firstPurchaseOnly: Boolean(promo.firstPurchaseOnly),
        code: promo.code || '',
        startDate: promo.startDate || '',
        endDate: promo.endDate || '',
        maxTotalUses: promo.maxTotalUses != null ? String(promo.maxTotalUses) : '',
        maxUsesPerCustomer: promo.maxUsesPerCustomer != null ? String(promo.maxUsesPerCustomer) : '',
        isActive: promo.isActive !== false,
      },
      'step2',
      promo.id,
      opts
    );
  };

  useEffect(() => {
    if (routeAction === 'new') {
      if (step === 'list' || editingPromoId !== null) {
        resetFormState(createEmptyDraft('descuento'), 'step1', null, { skipRouteSync: true });
      }
      return;
    }
    if (routeAction === 'edit' && routePromoId) {
      if (isLoading) return;
      const match = promotions.find((p) => p.id === routePromoId);
      if (match) {
        if (step === 'list' || editingPromoId !== match.id) {
          openEditPromotion(match, { skipRouteSync: true });
        }
      } else {
        onRouteActionChange?.(null, null);
      }
      return;
    }
    if (!routeAction && step !== 'list') {
      closeToList({ skipRouteSync: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeAction, routePromoId, isLoading, promotions]);

  const validateStep2 = (): boolean => {
    if (draft.type === 'descuento') {
      const val = Number(draft.discountValue);
      if (!Number.isFinite(val) || val <= 0) {
        notifyAction('Ingresa un valor de descuento mayor a 0.', 'error');
        return false;
      }
      if (draft.discountMode === 'porcentaje' && val > 100) {
        notifyAction('El porcentaje no puede ser mayor a 100%.', 'error');
        return false;
      }
    }
    if (draft.type === 'por_cantidad') {
      const buy = Number(draft.buyQuantity);
      const pay = Number(draft.payQuantity);
      if (!Number.isFinite(buy) || buy < 2 || !Number.isFinite(pay) || pay < 1 || pay >= buy) {
        notifyAction('En "Por cantidad", la cantidad que lleva debe ser mayor a la que paga.', 'error');
        return false;
      }
    }
    if (draft.type === 'regalo_compra') {
      if (!draft.giftDescription.trim()) {
        notifyAction('Describe el regalo incluido con la compra.', 'error');
        return false;
      }
    }
    if (draft.scope === 'productos_especificos' && draft.productIds.length === 0) {
      notifyAction('Selecciona al menos un producto o cambia a "Todo el catálogo".', 'error');
      return false;
    }
    if (draft.startDate && draft.endDate && draft.endDate < draft.startDate) {
      notifyAction('La fecha de fin no puede ser anterior a la fecha de inicio.', 'error');
      return false;
    }
    return true;
  };

  const handleGoToReview = () => {
    if (!validateStep2()) return;
    setStep('review');
  };

  const handleConfirmSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    const nowIso = new Date().toISOString();
    const isEditing = Boolean(editingPromoId);
    const existing = isEditing ? promotions.find((p) => p.id === editingPromoId) : undefined;

    const payload: Promotion = {
      id: editingPromoId || `promo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: resolvedPromoName,
      type: draft.type,
      discountMode: draft.discountMode,
      discountValue: draft.type === 'descuento' ? Number(draft.discountValue) || 0 : 0,
      minPurchase:
        (draft.showMinPurchase || draft.type === 'regalo_compra') && Number(draft.minPurchase) > 0
          ? Number(draft.minPurchase)
          : null,
      maxDiscountCap:
        draft.showMaxCap && draft.discountMode === 'porcentaje' && Number(draft.maxDiscountCap) > 0
          ? Number(draft.maxDiscountCap)
          : null,
      buyQuantity: draft.type === 'por_cantidad' ? Number(draft.buyQuantity) || 2 : undefined,
      payQuantity: draft.type === 'por_cantidad' ? Number(draft.payQuantity) || 1 : undefined,
      giftDescription: draft.type === 'regalo_compra' ? draft.giftDescription.trim() : undefined,
      scope: draft.scope,
      productIds: draft.scope === 'productos_especificos' ? draft.productIds : [],
      tagFilterMode: draft.tagFilterMode,
      categoryNames: draft.tagFilterMode === 'por_categoria' ? draft.categoryNames : [],
      excludedProductIds: draft.tagFilterMode === 'excluir_productos' ? draft.excludedProductIds : [],
      firstPurchaseOnly: draft.firstPurchaseOnly,
      code: draft.code.trim() ? draft.code.trim().toUpperCase() : null,
      startDate: draft.startDate || null,
      endDate: draft.endDate || null,
      maxTotalUses: draft.maxTotalUses ? Number(draft.maxTotalUses) : null,
      maxUsesPerCustomer: draft.maxUsesPerCustomer ? Number(draft.maxUsesPerCustomer) : null,
      isActive: existing ? existing.isActive : true,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const res = await savePromotion(
      storeSlug,
      payload,
      reviewHeadline,
      isEditing ? 'update' : 'create'
    );
    setIsSaving(false);

    if (!res.success) {
      notifyAction(res.error || 'No se pudo guardar la promoción.', 'error');
      return;
    }

    if (res.promotions) setPromotions(res.promotions);
    if (res.history) setHistory(res.history);
    closeToList();
    notifyAction(
      isEditing ? 'Promoción actualizada correctamente.' : 'Promoción creada correctamente.',
      'success'
    );
  };

  const handleToggleActive = async (promo: Promotion, nextActive: boolean) => {
    const prevPromotions = promotions;
    setPromotions((prev) =>
      prev.map((item) => (item.id === promo.id ? { ...item, isActive: nextActive } : item))
    );
    const summary = `${nextActive ? 'Activada' : 'Pausada'}: ${promo.name}`;
    const res = await togglePromotionStatus(storeSlug, promo.id, nextActive, summary);
    if (!res.success) {
      setPromotions(prevPromotions);
      notifyAction(res.error || 'No se pudo cambiar el estado.', 'error');
      return;
    }
    if (res.promotions) setPromotions(res.promotions);
    if (res.history) setHistory(res.history);
    notifyAction(nextActive ? 'Promoción activada.' : 'Promoción pausada.', 'success');
  };

  const handleDuplicate = async (promo: Promotion) => {
    setOpenRowMenuId(null);
    const nowIso = new Date().toISOString();
    const duplicated: Promotion = {
      ...promo,
      id: `promo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${promo.name} (copia)`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const res = await savePromotion(
      storeSlug,
      duplicated,
      `Duplicada: ${duplicated.name}`,
      'duplicate'
    );
    if (!res.success) {
      notifyAction(res.error || 'No se pudo duplicar la promoción.', 'error');
      return;
    }
    if (res.promotions) setPromotions(res.promotions);
    if (res.history) setHistory(res.history);
    notifyAction('Promoción duplicada correctamente.', 'success');
  };

  const handleDelete = async (promo: Promotion) => {
    setOpenRowMenuId(null);
    const res = await deletePromotion(storeSlug, promo.id, `Eliminada: ${promo.name}`);
    if (!res.success) {
      notifyAction(res.error || 'No se pudo eliminar la promoción.', 'error');
      return;
    }
    if (res.promotions) setPromotions(res.promotions);
    if (res.history) setHistory(res.history);
    notifyAction('Promoción eliminada.', 'success');
  };

  const handleUndoHistory = async (entry: PromotionHistoryEntry) => {
    const res = await undoPromotionChange(storeSlug, entry.id);
    if (!res.success) {
      notifyAction(res.error || 'No se pudo deshacer el cambio.', 'error');
      return;
    }
    if (res.promotions) setPromotions(res.promotions);
    if (res.history) setHistory(res.history);
    notifyAction('Cambio deshecho correctamente.', 'success');
  };

  const counts = useMemo(() => {
    let activas = 0;
    let programadas = 0;
    let pausadas = 0;
    for (const p of promotions) {
      const st = getPromotionComputedStatus(p);
      if (st === 'activas') activas++;
      else if (st === 'programadas') programadas++;
      else pausadas++;
    }
    return {
      todas: promotions.length,
      activas,
      programadas,
      pausadas,
    };
  }, [promotions]);

  const filteredPromotions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = promotions.filter((p) => {
      if (statusTab !== 'todas' && getPromotionComputedStatus(p) !== statusTab) {
        return false;
      }
      if (typeFilter !== 'todos' && p.type !== typeFilter) {
        return false;
      }
      if (q) {
        const nameMatch = p.name.toLowerCase().includes(q);
        const codeMatch = (p.code || '').toLowerCase().includes(q);
        if (!nameMatch && !codeMatch) return false;
      }
      return true;
    });

    if (sortMode === 'name_asc') {
      return [...list].sort((a, b) => a.name.localeCompare(b.name, 'es'));
    }
    if (sortMode === 'name_desc') {
      return [...list].sort((a, b) => b.name.localeCompare(a.name, 'es'));
    }
    return [...list].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [promotions, searchQuery, sortMode, statusTab, typeFilter]);

  const getRowScopeLabel = (p: Promotion) => {
    if (p.scope === 'todo_catalogo' && p.tagFilterMode === 'todos') {
      return 'todos los productos';
    }
    if (p.tagFilterMode === 'por_categoria' && p.categoryNames.length > 0) {
      return `${p.categoryNames.length} ${p.categoryNames.length === 1 ? 'categoría' : 'categorías'}`;
    }
    const n = p.productIds?.length || 0;
    return `${n} ${n === 1 ? 'producto' : 'productos'}`;
  };

  const getRowValidityLabel = (p: Promotion) => {
    if (!p.startDate && !p.endDate) return 'Sin fecha límite';
    if (p.startDate && p.endDate) {
      return `${formatDateShort(p.startDate)} - ${formatDateShort(p.endDate)}`;
    }
    if (p.startDate) return `Desde ${formatDateShort(p.startDate)}`;
    return `Hasta ${formatDateShort(p.endDate)}`;
  };

  const renderTypeIcon = (type: PromotionType, className = 'w-[18px] h-[18px]') => {
    if (type === 'por_cantidad') return <IoLayersOutline className={className} />;
    if (type === 'regalo_compra') return <IoGiftOutline className={className} />;
    if (type === 'pack') return <IoCubeOutline className={className} />;
    return <MenuPromocionesIcon className={className} />;
  };

  const renderWizardTopBar = (subtitleText: string, showSaveBtn = false) => (
    <div className="sticky top-12 z-20 bg-white/95 backdrop-blur-xs border-b border-slate-100 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => {
            if (step === 'review') setStep('step2');
            else if (step === 'step2' && !editingPromoId) setStep('step1');
            else {
              closeToList();
            }
          }}
          className="inline-flex items-center gap-1 text-sm font-medium text-slate-600 hover:text-slate-950 transition-colors cursor-pointer shrink-0"
        >
          <IoChevronBackOutline className="w-4 h-4" />
          <span>Volver</span>
        </button>

        <span className="h-4 w-px bg-slate-200 shrink-0" />

        <div className="flex items-center gap-2 min-w-0 text-sm">
          <span className="font-bold text-slate-900 truncate">
            {editingPromoId ? 'Editar promoción' : 'Nueva promoción'}
          </span>
          <span className="text-slate-400 hidden sm:inline truncate">{subtitleText}</span>
        </div>
      </div>

      {showSaveBtn && (
        <button
          type="button"
          onClick={handleGoToReview}
          className="px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#113d34] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer shrink-0 shadow-2xs"
        >
          Guardar promoción
        </button>
      )}
    </div>
  );

  // =========================================================================
  // STEP 1: TIPO DE PROMOCIÓN
  // =========================================================================
  if (step === 'step1') {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-12 animate-fade-in">
        {renderWizardTopBar('Paso 1 de 2 · Tipo de promoción')}

        <div className="max-w-3xl mx-auto mt-8 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-2xs">
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-[#f0fdf4] text-[#164e43] border border-emerald-200/80">
            Paso 1 de 2
          </span>

          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mt-3.5 tracking-tight">
            ¿Qué tipo de promoción quieres crear?
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Cada tipo funciona distinto: elige cómo se aplica el beneficio en los pedidos de tus clientes.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 mt-6">
            <button
              type="button"
              onClick={() => resetFormState(createEmptyDraft('descuento'), 'step2')}
              className="group text-left rounded-2xl border border-slate-200 hover:border-[#164e43] hover:bg-[#f0fdf4]/35 p-4 transition-all cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-[#f0fdf4] text-[#164e43] flex items-center justify-center shrink-0">
                  <MenuPromocionesIcon className="w-4 h-4" />
                </span>
                <span className="font-bold text-sm text-slate-900">Descuento</span>
              </div>
              <p className="text-xs text-slate-500 mt-2.5 leading-relaxed">
                Rebaja un % o un monto fijo del precio
              </p>
            </button>

            <button
              type="button"
              onClick={() => resetFormState(createEmptyDraft('por_cantidad'), 'step2')}
              className="group text-left rounded-2xl border border-slate-200 hover:border-[#164e43] hover:bg-[#f0fdf4]/35 p-4 transition-all cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-slate-100 text-slate-600 group-hover:bg-[#f0fdf4] group-hover:text-[#164e43] flex items-center justify-center shrink-0 transition-colors">
                  <IoLayersOutline className="w-4 h-4" />
                </span>
                <span className="font-bold text-sm text-slate-900">Por cantidad</span>
              </div>
              <p className="text-xs text-slate-500 mt-2.5 leading-relaxed">
                2x1, 3x2 o precio por cantidad
              </p>
            </button>

            <button
              type="button"
              onClick={() => resetFormState(createEmptyDraft('regalo_compra'), 'step2')}
              className="group text-left rounded-2xl border border-slate-200 hover:border-[#164e43] hover:bg-[#f0fdf4]/35 p-4 transition-all cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                  <IoGiftOutline className="w-4 h-4" />
                </span>
                <span className="font-bold text-sm text-slate-900">Regalo con compra</span>
              </div>
              <p className="text-xs text-slate-500 mt-2.5 leading-relaxed">
                Un regalo si el pedido supera un monto
              </p>
            </button>

            <button
              type="button"
              onClick={() => notifyAction('"Pack / Combo" estará disponible pronto', 'pronto')}
              className="text-left rounded-2xl border border-dashed border-slate-200 bg-slate-50/40 hover:bg-slate-50 p-4 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-[#f0fdf4]/80 text-[#164e43]/70 flex items-center justify-center shrink-0">
                    <IoCubeOutline className="w-4 h-4" />
                  </span>
                  <span className="font-bold text-sm text-slate-500 leading-tight">
                    Pack / Combo
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#f0fdf4] text-[#164e43] border border-emerald-200/80 shrink-0">
                  Pronto
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-2.5 leading-relaxed">
                Combina productos con un precio especial
              </p>
            </button>
          </div>

          <div className="mt-7 pt-5 border-t border-slate-100">
            <button
              type="button"
              onClick={() => closeToList()}
              className="text-sm font-semibold text-slate-700 hover:text-slate-950 cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STEP 2: CONFIGURAR PROMOCIÓN
  // =========================================================================
  if (step === 'step2') {
    const pickerProducts = activeCatalogProducts.filter((p) => {
      const q = productPickerQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
      );
    });

    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 animate-fade-in">
        {renderWizardTopBar('Paso 2 de 2 · Configurar promoción', true)}

        <div className="max-w-2xl mx-auto mt-6 rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-2xs space-y-5">
          {/* Type pill + switch link */}
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#f0fdf4] text-[#164e43] border border-emerald-200/80">
              {renderTypeIcon(draft.type, 'w-3.5 h-3.5')}
              <span>{TYPE_LABELS[draft.type]}</span>
            </span>
            {!editingPromoId && (
              <button
                type="button"
                onClick={() => setStep('step1')}
                className="text-xs font-semibold text-[#164e43] hover:underline cursor-pointer"
              >
                Elegir otro tipo de promoción
              </button>
            )}
          </div>

          <div className="border-t border-slate-100" />

          {/* Name */}
          <div>
            <label className="block text-sm font-semibold text-slate-900 mb-2">
              Nombre de la promoción{' '}
              <span className="font-normal text-slate-400">(opcional)</span>
            </label>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder={computedAutoName}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-[#164e43] text-sm text-slate-900 outline-none transition-colors"
            />
            <p className="text-xs text-slate-400 mt-1.5">
              Se guardará como “{resolvedPromoName}” — escribe si prefieres otro nombre.
            </p>
          </div>

          <div className="border-t border-slate-100" />

          {/* Configuración */}
          <div className="space-y-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#164e43]">
              Configuración
            </div>

            {draft.type === 'descuento' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, discountMode: 'porcentaje' })}
                    className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border text-sm font-medium transition-all cursor-pointer ${
                      draft.discountMode === 'porcentaje'
                        ? 'border-[#164e43] bg-[#f0fdf4]/45 text-slate-950 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        draft.discountMode === 'porcentaje'
                          ? 'border-[#164e43] bg-[#164e43]'
                          : 'border-slate-300'
                      }`}
                    >
                      {draft.discountMode === 'porcentaje' && (
                        <span className="w-1.5 h-1.5 rounded-full bg-white" />
                      )}
                    </span>
                    <span>Porcentaje</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, discountMode: 'monto_fijo' })}
                    className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border text-sm font-medium transition-all cursor-pointer ${
                      draft.discountMode === 'monto_fijo'
                        ? 'border-[#164e43] bg-[#f0fdf4]/45 text-slate-950 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        draft.discountMode === 'monto_fijo'
                          ? 'border-[#164e43] bg-[#164e43]'
                          : 'border-slate-300'
                      }`}
                    >
                      {draft.discountMode === 'monto_fijo' && (
                        <span className="w-1.5 h-1.5 rounded-full bg-white" />
                      )}
                    </span>
                    <span>Monto fijo</span>
                  </button>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-900 mb-1.5">
                    {draft.discountMode === 'porcentaje'
                      ? 'Porcentaje del descuento'
                      : 'Monto del descuento (S/)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step={draft.discountMode === 'porcentaje' ? '1' : '0.5'}
                    max={draft.discountMode === 'porcentaje' ? '100' : undefined}
                    value={draft.discountValue}
                    onChange={(e) => setDraft({ ...draft, discountValue: e.target.value })}
                    placeholder={draft.discountMode === 'porcentaje' ? '15' : '20'}
                    className="w-full sm:w-64 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-[#164e43] text-sm text-slate-900 outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        showMinPurchase: !prev.showMinPurchase,
                        minPurchase: prev.showMinPurchase ? '' : prev.minPurchase,
                      }))
                    }
                    className="text-xs font-semibold text-[#164e43] hover:underline cursor-pointer"
                  >
                    {draft.showMinPurchase ? '− Quitar compra mínima' : '+ Compra mínima'}
                  </button>

                  {draft.discountMode === 'porcentaje' && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          showMaxCap: !prev.showMaxCap,
                          maxDiscountCap: prev.showMaxCap ? '' : prev.maxDiscountCap,
                        }))
                      }
                      className="text-xs font-semibold text-[#164e43] hover:underline cursor-pointer"
                    >
                      {draft.showMaxCap ? '− Quitar tope del descuento' : '+ Tope del descuento'}
                    </button>
                  )}
                </div>

                {(draft.showMinPurchase || (draft.showMaxCap && draft.discountMode === 'porcentaje')) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    {draft.showMinPurchase && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Compra mínima (S/)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={draft.minPurchase}
                          onChange={(e) => setDraft({ ...draft, minPurchase: e.target.value })}
                          placeholder="Ej: 100"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-[#164e43] text-sm text-slate-900 outline-none"
                        />
                      </div>
                    )}
                    {draft.showMaxCap && draft.discountMode === 'porcentaje' && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Tope máximo de descuento (S/)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={draft.maxDiscountCap}
                          onChange={(e) => setDraft({ ...draft, maxDiscountCap: e.target.value })}
                          placeholder="Ej: 50"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-[#164e43] text-sm text-slate-900 outline-none"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {draft.type === 'por_cantidad' && (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {[
                    { label: '2x1', buy: '2', pay: '1' },
                    { label: '3x2', buy: '3', pay: '2' },
                    { label: '4x3', buy: '4', pay: '3' },
                  ].map((preset) => {
                    const isMatch =
                      draft.buyQuantity === preset.buy && draft.payQuantity === preset.pay;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          setDraft({ ...draft, buyQuantity: preset.buy, payQuantity: preset.pay })
                        }
                        className={`px-3.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                          isMatch
                            ? 'border-[#164e43] bg-[#f0fdf4] text-[#164e43]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                      Llevas (unidades)
                    </label>
                    <input
                      type="number"
                      min="2"
                      value={draft.buyQuantity}
                      onChange={(e) => setDraft({ ...draft, buyQuantity: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-[#164e43] text-sm text-slate-900 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                      Pagas (unidades)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={draft.payQuantity}
                      onChange={(e) => setDraft({ ...draft, payQuantity: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-[#164e43] text-sm text-slate-900 outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {draft.type === 'regalo_compra' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-slate-900 mb-1.5">
                    Pedido mínimo (S/)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={draft.minPurchase}
                    onChange={(e) => setDraft({ ...draft, minPurchase: e.target.value })}
                    placeholder="150"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-[#164e43] text-sm text-slate-900 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-900 mb-1.5">
                    Regalo incluido
                  </label>
                  <input
                    type="text"
                    value={draft.giftDescription}
                    onChange={(e) => setDraft({ ...draft, giftDescription: e.target.value })}
                    placeholder="Ej: Tote bag o accesorio de regalo"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-[#164e43] text-sm text-slate-900 outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* ¿A qué aplica? */}
          <div className="space-y-3">
            <label className="block text-sm font-semibold text-slate-900">
              ¿A qué aplica?
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setDraft({ ...draft, scope: 'todo_catalogo' })}
                className={`px-4 py-3 rounded-xl border text-sm text-left transition-all cursor-pointer ${
                  draft.scope === 'todo_catalogo'
                    ? 'border-[#164e43] bg-[#f0fdf4]/45 text-slate-950 font-semibold'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-medium'
                }`}
              >
                Todo el catálogo
              </button>
              <button
                type="button"
                onClick={() => setDraft({ ...draft, scope: 'productos_especificos' })}
                className={`px-4 py-3 rounded-xl border text-sm text-left transition-all cursor-pointer ${
                  draft.scope === 'productos_especificos'
                    ? 'border-[#164e43] bg-[#f0fdf4]/45 text-slate-950 font-semibold'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-medium'
                }`}
              >
                Elegir productos
              </button>
            </div>

            {draft.scope === 'productos_especificos' && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="relative flex-1">
                    <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={productPickerQuery}
                      onChange={(e) => setProductPickerQuery(e.target.value)}
                      placeholder="Buscar producto..."
                      className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-[#164e43]"
                    />
                  </div>
                  <span className="text-xs font-semibold text-[#164e43] shrink-0">
                    {draft.productIds.length} seleccionados
                  </span>
                </div>

                {pickerProducts.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3 text-center">
                    No hay productos disponibles para seleccionar.
                  </p>
                ) : (
                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                    {pickerProducts.map((prod) => {
                      const checked = draft.productIds.includes(prod.id);
                      return (
                        <label
                          key={prod.id}
                          className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50 cursor-pointer text-xs"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const nextIds = e.target.checked
                                  ? [...draft.productIds, prod.id]
                                  : draft.productIds.filter((id) => id !== prod.id);
                                setDraft({ ...draft, productIds: nextIds });
                              }}
                              className="w-4 h-4 rounded accent-[#164e43] cursor-pointer"
                            />
                            <span className="font-medium text-slate-800 truncate">
                              {prod.name}
                            </span>
                            {prod.category && (
                              <span className="text-[11px] text-slate-400 truncate hidden sm:inline">
                                · {prod.category}
                              </span>
                            )}
                          </span>
                          <span className="font-semibold text-slate-600 shrink-0 tabular-nums">
                            S/ {Number(prod.price || 0).toFixed(2)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Etiquetas y exclusiones */}
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => setShowTagsSection((v) => !v)}
                className="w-full px-4 py-3 flex items-center gap-2 text-sm font-medium text-slate-800 hover:bg-slate-50/70 transition-colors cursor-pointer text-left"
              >
                {showTagsSection ? (
                  <IoChevronDownOutline className="w-4 h-4 text-slate-500 shrink-0" />
                ) : (
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-500 shrink-0" />
                )}
                <span>Etiquetas y exclusiones</span>
              </button>

              {showTagsSection && (
                <div className="px-4 pb-4 pt-1 space-y-3 border-t border-slate-100">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      Aplicar promoción a
                    </label>
                    <select
                      value={draft.tagFilterMode}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          tagFilterMode: e.target.value as PromotionTagFilter,
                        })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-[#164e43] text-sm text-slate-900 outline-none cursor-pointer"
                    >
                      <option value="todos">Todos los productos</option>
                      <option value="por_categoria">Por categoría</option>
                      <option value="excluir_productos">Excluir productos</option>
                    </select>
                  </div>

                  {draft.tagFilterMode === 'por_categoria' && (
                    <div className="flex flex-wrap gap-2">
                      {categories.length === 0 ? (
                        <p className="text-xs text-slate-400">No hay categorías creadas aún.</p>
                      ) : (
                        categories.map((cat) => {
                          const selected = draft.categoryNames.includes(cat);
                          return (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => {
                                const next = selected
                                  ? draft.categoryNames.filter((c) => c !== cat)
                                  : [...draft.categoryNames, cat];
                                setDraft({ ...draft, categoryNames: next });
                              }}
                              className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                                selected
                                  ? 'border-[#164e43] bg-[#f0fdf4] text-[#164e43] font-semibold'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              {cat}
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}

                  {draft.tagFilterMode === 'excluir_productos' && (
                    <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                      {activeCatalogProducts.map((prod) => {
                        const excluded = draft.excludedProductIds.includes(prod.id);
                        return (
                          <label
                            key={prod.id}
                            className="flex items-center justify-between px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={excluded}
                                onChange={(e) => {
                                  const next = e.target.checked
                                    ? [...draft.excludedProductIds, prod.id]
                                    : draft.excludedProductIds.filter((id) => id !== prod.id);
                                  setDraft({ ...draft, excludedProductIds: next });
                                }}
                                className="w-4 h-4 accent-[#164e43]"
                              />
                              <span className="truncate text-slate-800">{prod.name}</span>
                            </span>
                            <span className="text-slate-400 shrink-0">Excluir</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Solo para la primera compra */}
          <div className="flex items-center justify-between gap-4 pt-1">
            <div>
              <div className="text-sm font-semibold text-slate-900">
                Solo para la primera compra
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Solo la ve y la usa quien nunca te compró.
              </p>
            </div>
            <ToggleSwitch
              checked={draft.firstPurchaseOnly}
              onChange={(next) => setDraft({ ...draft, firstPurchaseOnly: next })}
              ariaLabel="Solo para la primera compra"
            />
          </div>

          {/* Código de descuento */}
          <div>
            <label className="block text-sm font-semibold text-slate-900 mb-1.5">
              Código de descuento{' '}
              <span className="font-normal text-slate-400">(opcional)</span>
            </label>
            <input
              type="text"
              value={draft.code}
              onChange={(e) => setDraft({ ...draft, code: e.target.value.toUpperCase() })}
              placeholder="Ej: VERANO20"
              className="w-full sm:w-64 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-[#164e43] text-sm text-slate-900 outline-none uppercase"
            />
            <p className="text-xs text-slate-400 mt-1.5">
              Aplica solo cuando el cliente ingresa o menciona el código.
            </p>
          </div>

          <div className="border-t border-slate-100" />

          {/* Más opciones */}
          <div>
            <button
              type="button"
              onClick={() => setShowMoreOptions((v) => !v)}
              className="w-full flex items-center justify-between gap-3 py-1 text-left cursor-pointer"
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                {showMoreOptions ? (
                  <IoChevronDownOutline className="w-4 h-4 text-slate-500" />
                ) : (
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-500" />
                )}
                <span>Más opciones</span>
              </span>
              <span className="text-xs text-slate-400 truncate">
                {draft.startDate || draft.endDate ? 'con fechas' : 'sin fecha límite'} ·{' '}
                {draft.maxTotalUses || draft.maxUsesPerCustomer ? 'con límite de usos' : 'límite de usos'}
              </span>
            </button>

            {showMoreOptions && (
              <div className="mt-4 space-y-4 animate-fade-in">
                <div>
                  <div className="text-sm font-semibold text-slate-900 mb-2">
                    Vigencia <span className="font-normal text-slate-400">(opcional)</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        Fecha de inicio
                      </label>
                      <div className="relative">
                        <IoCalendarOutline className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="date"
                          value={draft.startDate}
                          onChange={(e) => setDraft({ ...draft, startDate: e.target.value })}
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white focus:border-[#164e43] text-sm text-slate-800 outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        Fecha de fin
                      </label>
                      <div className="relative">
                        <IoCalendarOutline className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="date"
                          value={draft.endDate}
                          onChange={(e) => setDraft({ ...draft, endDate: e.target.value })}
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white focus:border-[#164e43] text-sm text-slate-800 outline-none"
                        />
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-slate-400 mt-2">
                    Al elegir fechas, el inicio es a las 00:00 y el fin a las 23:59, según la zona horaria de tu dispositivo.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-semibold text-slate-900 mb-1.5">
                      Usos máximos totales
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={draft.maxTotalUses}
                      onChange={(e) => setDraft({ ...draft, maxTotalUses: e.target.value })}
                      placeholder="Ilimitados"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus:border-[#164e43] text-sm text-slate-900 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-900 mb-1.5">
                      Usos máximos por cliente
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={draft.maxUsesPerCustomer}
                      onChange={(e) => setDraft({ ...draft, maxUsesPerCustomer: e.target.value })}
                      placeholder="Ilimitados"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus:border-[#164e43] text-sm text-slate-900 outline-none"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-slate-100" />

          {/* Vista previa del mensaje */}
          <div>
            <button
              type="button"
              onClick={() => setShowPreviewSection((v) => !v)}
              className="w-full flex items-center justify-between gap-3 py-1 text-left cursor-pointer"
            >
              <span
                className={`flex items-center gap-2 text-sm font-semibold ${
                  showPreviewSection ? 'text-[#164e43]' : 'text-slate-900'
                }`}
              >
                {showPreviewSection ? (
                  <IoChevronDownOutline className="w-4 h-4" />
                ) : (
                  <IoChevronForwardOutline className="w-4 h-4" />
                )}
                <span>Ver cómo se presentará la promoción</span>
              </span>
              {!showPreviewSection && (
                <span className="text-xs text-slate-400">vista previa del mensaje</span>
              )}
            </button>

            {showPreviewSection && (
              <div className="mt-3 rounded-2xl bg-[#efeae2]/65 border border-slate-200/80 p-4 space-y-3 animate-fade-in">
                <div className="flex items-center gap-2.5 pb-2.5 border-b border-slate-300/40">
                  <span className="w-8 h-8 rounded-full bg-[#164e43] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {storeInitials}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">
                      {settings.businessName || 'Tu tienda'}
                    </div>
                    <div className="text-[11px] font-semibold text-[#10b981]">en línea</div>
                  </div>
                </div>

                <div className="ml-auto max-w-md rounded-2xl bg-[#dcf8c6] px-4 py-3 text-[13.5px] text-slate-900 shadow-2xs whitespace-pre-line leading-relaxed">
                  {previewMessageText}
                  <div className="text-[10px] text-slate-500 text-right mt-1">11:03 ✓✓</div>
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-slate-100 pt-4 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => closeToList()}
              className="text-sm font-semibold text-slate-700 hover:text-slate-950 cursor-pointer"
            >
              Cancelar
            </button>

            <button
              type="button"
              onClick={handleGoToReview}
              className="px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#113d34] text-white text-sm font-semibold transition-colors cursor-pointer shadow-2xs"
            >
              Guardar promoción
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STEP 3 (REVIEW): REVISA ANTES DE GUARDAR
  // =========================================================================
  if (step === 'review') {
    const samplePrice = sampleProduct ? Number(sampleProduct.price || 45) : 45;
    let discountedSamplePrice = samplePrice;
    let badgeText = '';
    if (draft.type === 'descuento') {
      const val = Number(draft.discountValue) || 0;
      if (draft.discountMode === 'porcentaje') {
        let off = (samplePrice * val) / 100;
        if (draft.showMaxCap && Number(draft.maxDiscountCap) > 0) {
          off = Math.min(off, Number(draft.maxDiscountCap));
        }
        discountedSamplePrice = Math.max(0, samplePrice - off);
        badgeText = `-${val} %`;
      } else {
        discountedSamplePrice = Math.max(0, samplePrice - val);
        badgeText = `-S/ ${val.toFixed(2)}`;
      }
    } else if (draft.type === 'por_cantidad') {
      const buy = Math.max(2, Number(draft.buyQuantity) || 2);
      const pay = Math.max(1, Number(draft.payQuantity) || 1);
      badgeText = `${buy}x${pay}`;
    } else if (draft.type === 'regalo_compra') {
      badgeText = '+ Regalo';
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const isScheduled = Boolean(draft.startDate && draft.startDate > todayStr);

    const whenText = (() => {
      if (!draft.startDate && !draft.endDate) return 'Ya, sin fecha de fin';
      if (draft.startDate && draft.endDate) {
        return `Del ${formatDateShort(draft.startDate)} al ${formatDateShort(draft.endDate)}`;
      }
      if (draft.startDate) return `Desde el ${formatDateShort(draft.startDate)}`;
      return `Hasta el ${formatDateShort(draft.endDate)}`;
    })();

    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 animate-fade-in">
        {renderWizardTopBar('Paso 2 de 2 · Configurar promoción')}

        <div className="max-w-3xl mx-auto mt-8 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-2xs space-y-5">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#164e43]">
              Revisa antes de guardar
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 mt-1">
              {reviewHeadline}
            </h2>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="text-sm">
              <span className="font-bold text-slate-900">{resolvedPromoName}</span>
              <span className="text-slate-400"> · {editingPromoId ? 'editada' : 'nueva'}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-y-2.5 text-sm">
              <div className="text-slate-400">A qué productos</div>
              <div className="sm:col-span-2 font-medium text-slate-900">{scopeSummaryLabel}</div>

              <div className="text-slate-400">Cuándo</div>
              <div className="sm:col-span-2 flex items-center gap-2 font-medium text-slate-900">
                <IoCalendarOutline className="w-4 h-4 text-slate-400 shrink-0" />
                <span>{whenText}</span>
              </div>

              {(draft.maxUsesPerCustomer.trim() || draft.firstPurchaseOnly) && (
                <>
                  <div className="text-slate-400">Usos por cliente</div>
                  <div className="sm:col-span-2 font-medium text-slate-900">
                    {draft.maxUsesPerCustomer.trim() || (draft.firstPurchaseOnly ? '1' : 'Ilimitado')}
                  </div>
                </>
              )}

              {draft.code.trim() && (
                <>
                  <div className="text-slate-400">Código</div>
                  <div className="sm:col-span-2 font-semibold text-[#164e43]">
                    {draft.code.trim().toUpperCase()}
                  </div>
                </>
              )}
            </div>

            {sampleProduct && (
              <div className="rounded-xl bg-slate-50/90 border border-slate-200/70 px-4 py-3 space-y-1.5">
                <div className="text-sm font-semibold text-slate-800">{sampleProduct.name}</div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">Precio en la promoción</span>
                  {draft.type === 'descuento' ? (
                    <div className="flex items-center gap-2 tabular-nums">
                      <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 line-through font-medium">
                        S/ {samplePrice.toFixed(2)}
                      </span>
                      <span className="text-slate-400">→</span>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 font-bold">
                        S/ {discountedSamplePrice.toFixed(2)}
                      </span>
                      <span className="text-slate-500 font-semibold">{badgeText}</span>
                    </div>
                  ) : draft.type === 'por_cantidad' ? (
                    <div className="flex items-center gap-2 tabular-nums">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 font-bold">
                        S/ {(samplePrice * (Number(draft.payQuantity) || 1)).toFixed(2)}
                      </span>
                      <span className="text-slate-500 font-semibold">
                        ({badgeText} · c/u S/ {samplePrice.toFixed(2)})
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 font-bold">
                        {draft.giftDescription || 'Regalo incluido'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="text-xs text-slate-500 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
            <span>
              {isScheduled
                ? `Queda programada para iniciar el ${formatDateShort(draft.startDate)}.`
                : 'Queda activa desde que la creas.'}
            </span>
          </div>

          <div className="border-t border-slate-100 pt-5 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => closeToList()}
              className="text-sm font-semibold text-slate-700 hover:text-slate-950 cursor-pointer"
            >
              Cancelar
            </button>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setStep('step2')}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors cursor-pointer"
              >
                Volver a editar
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleConfirmSave}
                className="px-5 py-2 rounded-xl bg-[#164e43] hover:bg-[#113d34] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60 shadow-2xs"
              >
                {isSaving ? 'Guardando...' : 'Confirmar y guardar'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // MAIN LIST / EMPTY STATE
  // =========================================================================
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-12 animate-fade-in">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">
            Promociones
          </h1>
          <p className="text-sm text-slate-500 mt-1 max-w-xl">
            Define las promociones que tu negocio ofrece para cerrar más ventas y lograr pedidos más grandes.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsGuideOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
          >
            <MenuPreguntasIcon className="w-4 h-4 text-slate-500" />
            <span>Ver guía</span>
          </button>
          <button
            type="button"
            onClick={() => resetFormState(createEmptyDraft('descuento'), 'step1')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#113d34] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer shadow-2xs"
          >
            <span>Nueva promoción</span>
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="py-16 flex items-center justify-center">
          <div className="w-8 h-8 rounded-full border-3 border-[#164e43]/20 border-t-[#164e43] animate-spin" />
        </div>
      ) : promotions.length === 0 ? (
        /* Empty state matching screenshot */
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 sm:px-8 py-12 text-center">
          <h2 className="text-base sm:text-lg font-semibold text-slate-900">
            Empieza con una que ya funciona
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Elige una plantilla y ajústala, o crea la tuya desde cero.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 max-w-4xl mx-auto mt-7 text-left">
            <button
              type="button"
              onClick={() => openTemplate('first_10')}
              className="rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-[#f0fdf4]/65 hover:border-[#10b981]/60 p-4 transition-all cursor-pointer"
            >
              <div className="font-bold text-sm text-slate-900 leading-snug">
                10% de descuento una vez por cliente
              </div>
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                Un descuento que cada cliente usa una sola vez.
              </p>
            </button>

            <button
              type="button"
              onClick={() => openTemplate('two_for_one')}
              className="rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-[#f0fdf4]/65 hover:border-[#10b981]/60 p-4 transition-all cursor-pointer"
            >
              <div className="font-bold text-sm text-slate-900 leading-snug">
                2x1 en un producto
              </div>
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                Lleva dos, paga uno. Eliges a qué productos aplica.
              </p>
            </button>

            <button
              type="button"
              onClick={() => openTemplate('gift_150')}
              className="rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-[#f0fdf4]/65 hover:border-[#10b981]/60 p-4 transition-all cursor-pointer"
            >
              <div className="font-bold text-sm text-slate-900 leading-snug">
                Regalo en pedidos desde S/ 150
              </div>
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                Suma un regalo en pedidos desde ese monto.
              </p>
            </button>
          </div>

          <button
            type="button"
            onClick={() => resetFormState(createEmptyDraft('descuento'), 'step1')}
            className="mt-7 text-sm font-semibold text-slate-900 hover:text-[#164e43] cursor-pointer"
          >
            Crear desde cero
          </button>
        </div>
      ) : (
        /* Populated Management View matching screenshots */
        <div className="space-y-4">
          {/* Segmented filter tabs */}
          <div className="inline-flex flex-wrap items-center bg-slate-100/90 p-1 rounded-xl gap-1">
            {(
              [
                { id: 'todas', label: 'Todas', count: counts.todas },
                { id: 'activas', label: 'Activas', count: counts.activas },
                { id: 'programadas', label: 'Programadas', count: counts.programadas },
                { id: 'pausadas', label: 'Pausadas', count: counts.pausadas },
              ] as const
            ).map((t) => {
              const active = statusTab === t.id;
              return (
                <a
                  key={t.id}
                  href={pathFromState({ tab: 'promociones', promoFilter: t.id })}
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    setStatusTab(t.id);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs sm:text-[13px] transition-all cursor-pointer flex items-center gap-1.5 ${
                    active
                      ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800 font-medium'
                  }`}
                >
                  <span>{t.label}</span>
                  <span className="text-[11px] text-slate-400 tabular-nums">{t.count}</span>
                </a>
              );
            })}
          </div>

          {/* Search + Tipo + Ordenar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar promociones por nombre..."
                className="w-full pl-10 pr-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-[#164e43] text-sm text-slate-900 outline-none transition-colors"
              />
            </div>

            {/* Tipo dropdown */}
            <div ref={typeDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsSortDropdownOpen(false);
                  setIsTypeDropdownOpen((v) => !v);
                }}
                className={`px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                  typeFilter !== 'todos'
                    ? 'border-[#164e43] bg-[#f0fdf4] text-[#164e43]'
                    : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                }`}
              >
                <span>{typeFilter === 'todos' ? 'Tipo' : TYPE_LABELS[typeFilter]}</span>
              </button>

              <AnchoredPopover
                open={isTypeDropdownOpen}
                anchorRef={typeDropdownRef}
                onClose={() => setIsTypeDropdownOpen(false)}
                placement="bottom-end"
                zIndex={130}
                className="w-48 bg-white rounded-2xl border border-slate-200/90 shadow-xl p-1.5 animate-scale-in"
              >
                {(
                  [
                    { id: 'todos', label: 'Todos los tipos' },
                    { id: 'descuento', label: 'Descuento' },
                    { id: 'por_cantidad', label: 'Por cantidad' },
                    { id: 'regalo_compra', label: 'Regalo con compra' },
                    { id: 'pack', label: 'Pack' },
                    { id: 'envio_gratis', label: 'Envío gratis' },
                  ] as const
                ).map((opt) => {
                  const selected = typeFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setTypeFilter(opt.id);
                        setIsTypeDropdownOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs sm:text-[13px] text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#f0fdf4] text-[#164e43] font-semibold'
                          : 'text-slate-700 hover:bg-slate-50 font-medium'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {selected && <IoCheckmarkOutline className="w-4 h-4 text-[#164e43]" />}
                    </button>
                  );
                })}
              </AnchoredPopover>
            </div>

            {/* Ordenar dropdown */}
            <div ref={sortDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsTypeDropdownOpen(false);
                  setIsSortDropdownOpen((v) => !v);
                }}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-medium transition-colors cursor-pointer flex items-center gap-2"
              >
                <span className="text-slate-400">Ordenar:</span>
                <span className="font-semibold text-slate-900">
                  {sortMode === 'recent'
                    ? 'Más recientes'
                    : sortMode === 'name_asc'
                      ? 'Nombre: A a Z'
                      : 'Nombre: Z a A'}
                </span>
                <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-400" />
              </button>

              <AnchoredPopover
                open={isSortDropdownOpen}
                anchorRef={sortDropdownRef}
                onClose={() => setIsSortDropdownOpen(false)}
                placement="bottom-end"
                zIndex={130}
                className="w-48 bg-white rounded-2xl border border-slate-200/90 shadow-xl p-1.5 animate-scale-in"
              >
                {(
                  [
                    { id: 'recent', label: 'Más recientes' },
                    { id: 'name_asc', label: 'Nombre: A a Z' },
                    { id: 'name_desc', label: 'Nombre: Z a A' },
                  ] as const
                ).map((opt) => {
                  const selected = sortMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setSortMode(opt.id);
                        setIsSortDropdownOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs sm:text-[13px] text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#f0fdf4] text-[#164e43] font-semibold'
                          : 'text-slate-700 hover:bg-slate-50 font-medium'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {selected && <IoCheckmarkOutline className="w-4 h-4 text-[#164e43]" />}
                    </button>
                  );
                })}
              </AnchoredPopover>
            </div>
          </div>

          {/* Promotion cards */}
          {filteredPromotions.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white py-10 px-4 text-center text-sm text-slate-500">
              No se encontraron promociones con los filtros seleccionados.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredPromotions.map((promo) => {
                const status = getPromotionComputedStatus(promo);
                const statusBadge =
                  status === 'activas'
                    ? { label: 'Activa', cls: 'bg-[#f0fdf4] text-[#164e43]' }
                    : status === 'programadas'
                      ? { label: 'Programada', cls: 'bg-amber-50 text-amber-700' }
                      : { label: 'Pausada', cls: 'bg-slate-100 text-slate-600' };

                return (
                  <div
                    key={promo.id}
                    className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:border-slate-300 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => openEditPromotion(promo)}
                      className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <span className="w-10 h-10 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
                        {renderTypeIcon(promo.type, 'w-5 h-5')}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {promo.name}
                          </span>
                          {promo.code && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold">
                              {promo.code}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5 truncate">
                          {getRowScopeLabel(promo)}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-4 sm:gap-6 shrink-0 ml-auto">
                      <span className="text-xs text-slate-400 hidden sm:inline">
                        {getRowValidityLabel(promo)}
                      </span>

                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusBadge.cls}`}
                      >
                        {statusBadge.label}
                      </span>

                      <ToggleSwitch
                        checked={promo.isActive}
                        onChange={(next) => handleToggleActive(promo, next)}
                        ariaLabel={`Activar o pausar ${promo.name}`}
                      />

                      <div className="relative">
                        <button
                          type="button"
                          onClick={(e) => {
                            setRowMenuAnchorEl(e.currentTarget);
                            setOpenRowMenuId((prev) => (prev === promo.id ? null : promo.id));
                          }}
                          aria-label="Más acciones"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <VerticalDotsIcon className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
              {(() => {
                const activeRowPromo = openRowMenuId
                  ? filteredPromotions.find((p) => p.id === openRowMenuId) || null
                  : null;
                return (
                  <AnchoredPopover
                    open={Boolean(activeRowPromo)}
                    anchorEl={rowMenuAnchorEl}
                    onClose={() => setOpenRowMenuId(null)}
                    placement="bottom-end"
                    zIndex={130}
                    className="w-40 bg-white rounded-2xl border border-slate-200/90 shadow-xl p-1.5 animate-scale-in"
                  >
                    {activeRowPromo && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditPromotion(activeRowPromo)}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left"
                        >
                          <IoPencilOutline className="w-3.5 h-3.5 text-slate-500" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicate(activeRowPromo)}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer text-left"
                        >
                          <IoCopyOutline className="w-3.5 h-3.5 text-slate-500" />
                          <span>Duplicar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(activeRowPromo)}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-rose-600 hover:bg-rose-50 cursor-pointer text-left"
                        >
                          <IoTrashOutline className="w-3.5 h-3.5" />
                          <span>Eliminar</span>
                        </button>
                      </>
                    )}
                  </AnchoredPopover>
                );
              })()}
            </div>
          )}

          {/* Cambios recientes */}
          {history.length > 0 && (
            <div className="pt-4 space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900">Cambios recientes</h3>
              <div className="space-y-2">
                {history.slice(0, 3).map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {entry.summary}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {entry.actorLabel} · {formatHistoryTimestamp(entry.createdAt)}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleUndoHistory(entry)}
                      className="px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 transition-colors cursor-pointer shrink-0"
                    >
                      Deshacer
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Guía modal */}
      {isGuideOpen && createPortal(
        <div className="fixed inset-0 z-[110] bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90dvh] overflow-y-auto p-6 shadow-2xl border border-slate-200 relative space-y-4 animate-scale-in">
            <button
              type="button"
              onClick={() => setIsGuideOpen(false)}
              aria-label="Cerrar guía"
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 p-1.5 rounded-xl hover:bg-slate-100 cursor-pointer"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-[#f0fdf4] text-[#164e43] flex items-center justify-center">
                <MenuPreguntasIcon className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-base font-bold text-slate-900">Guía rápida de Promociones</h3>
                <p className="text-xs text-slate-500">
                  Elige el formato ideal para aumentar tu ticket promedio
                </p>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                <div className="font-bold text-slate-900">Descuento (% o monto fijo)</div>
                <p className="text-slate-600 mt-0.5">
                  Ideal para campañas rápidas, liquidaciones o primera compra con código promocional.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                <div className="font-bold text-slate-900">Por cantidad (2x1, 3x2)</div>
                <p className="text-slate-600 mt-0.5">
                  Incentiva a que tus clientes lleven más unidades de tus productos clave.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                <div className="font-bold text-slate-900">Regalo con compra</div>
                <p className="text-slate-600 mt-0.5">
                  Premia los pedidos que superan un monto mínimo para elevar el valor por compra.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setIsGuideOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsGuideOpen(false);
                  resetFormState(createEmptyDraft('descuento'), 'step1');
                }}
                className="px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#113d34] text-white text-xs font-semibold cursor-pointer"
              >
                Crear promoción
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

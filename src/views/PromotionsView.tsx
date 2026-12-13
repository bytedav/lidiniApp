import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer, useWindowVirtualizer } from '@tanstack/react-virtual';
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
import { StepRail, StepRailItem } from '../components/dashboardblocks/checklist';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../components/ui/collapsible';
import { Input } from '../components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
} from '../components/ui/input-group';
import { Label } from '../components/ui/label';
import { RadioGroup, RadioGroupItem } from '../components/ui/radio-group';
import { Switch } from '../components/ui/switch';
import { Checkbox } from '../components/ui/checkbox';
import { Spinner } from '../components/ui/spinner';
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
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
import { createSessionSwrStore } from '../lib/swrStorage';
import { resolveStorePermissions } from '../utils/rolePermissions';
import { formatPriceNumber } from '../utils/formatMoney';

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

const promotionsSwrCache = createSessionSwrStore<{
  promotions: Promotion[];
  history: PromotionHistoryEntry[];
}>('promotions', { maxChars: 600_000 });

/** Precarga en segundo plano: deja lista la caché para que la primera visita no muestre esqueleto. */
export async function prefetchPromotionsData(storeSlug: string): Promise<void> {
  if (!storeSlug || promotionsSwrCache.has(storeSlug)) return;
  const res = await fetchPromotions(storeSlug);
  promotionsSwrCache.set(storeSlug, { promotions: res.promotions, history: res.history });
}

type PackPricingMode = 'precio_pack' | 'porcentaje' | 'monto_fijo';

interface PromoDraft {
  id?: string;
  name: string;
  type: PromotionType;
  discountMode: PromotionDiscountMode;
  discountValue: string;
  packPricingMode: PackPricingMode;
  packSpecialPrice: string;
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
  discountMode: type === 'pack' ? 'monto_fijo' : 'porcentaje',
  discountValue: type === 'descuento' ? '15' : type === 'pack' ? '15' : '',
  packPricingMode: 'precio_pack',
  packSpecialPrice: '',
  showMinPurchase: type === 'regalo_compra',
  minPurchase: type === 'regalo_compra' ? '150' : '',
  showMaxCap: false,
  maxDiscountCap: '',
  buyQuantity: '2',
  payQuantity: '1',
  giftDescription: type === 'regalo_compra' ? 'Regalo sorpresa en tu pedido' : '',
  scope: type === 'pack' ? 'productos_especificos' : 'todo_catalogo',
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
  pack: 'Pack / Combo',
  envio_gratis: 'Envío gratis',
};

const VerticalDotsIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <circle cx="12" cy="5.5" r="1.6" />
    <circle cx="12" cy="12" r="1.6" />
    <circle cx="12" cy="18.5" r="1.6" />
  </svg>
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
  const { canManagePromotions } = resolveStorePermissions(settings);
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

  // Step 2 collapsible states (all collapsed by default, matching screenshot)
  const [showTagsSection, setShowTagsSection] = useState<boolean>(false);
  const [showMoreOptions, setShowMoreOptions] = useState<boolean>(false);
  const [showPreviewSection, setShowPreviewSection] = useState<boolean>(false);
  const [productPickerQuery, setProductPickerQuery] = useState<string>('');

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

  const selectedPackProducts = useMemo(() => {
    const byId = new Map(activeCatalogProducts.map((p) => [p.id, p]));
    return draft.productIds
      .map((id) => byId.get(id))
      .filter((p): p is Product => Boolean(p));
  }, [activeCatalogProducts, draft.productIds]);

  const packRegularTotal = useMemo(
    () =>
      +selectedPackProducts
        .reduce((sum, p) => sum + Math.max(0, Number(p.price) || 0), 0)
        .toFixed(2),
    [selectedPackProducts]
  );

  const packComputedPricing = useMemo(() => {
    const regular = packRegularTotal;
    if (draft.packPricingMode === 'precio_pack') {
      const special = Math.max(0, Number(draft.packSpecialPrice) || 0);
      const discount = regular > 0 && special > 0 ? Math.max(0, +(regular - special).toFixed(2)) : 0;
      const pct = regular > 0 && discount > 0 ? Math.round((discount / regular) * 100) : 0;
      return { regular, finalPrice: special, discount, pct };
    }
    if (draft.packPricingMode === 'porcentaje') {
      const pct = Math.min(100, Math.max(0, Number(draft.discountValue) || 0));
      let discount = regular > 0 ? +((regular * pct) / 100).toFixed(2) : 0;
      if (draft.showMaxCap && Number(draft.maxDiscountCap) > 0) {
        discount = Math.min(discount, Number(draft.maxDiscountCap));
      }
      const finalPrice = Math.max(0, +(regular - discount).toFixed(2));
      return { regular, finalPrice, discount, pct };
    }
    const val = Math.max(0, Number(draft.discountValue) || 0);
    const discount = regular > 0 ? Math.min(regular, val) : val;
    const finalPrice = Math.max(0, +(regular - discount).toFixed(2));
    const pct = regular > 0 && discount > 0 ? Math.round((discount / regular) * 100) : 0;
    return { regular, finalPrice, discount, pct };
  }, [
    draft.discountValue,
    draft.maxDiscountCap,
    draft.packPricingMode,
    draft.packSpecialPrice,
    draft.showMaxCap,
    packRegularTotal,
  ]);

  const computedAutoName = useMemo(() => {
    if (draft.type === 'descuento') {
      const val = Number(draft.discountValue) || 0;
      if (draft.discountMode === 'porcentaje') {
        return val > 0 ? `${val}% de descuento` : 'Descuento en productos';
      }
      return val > 0 ? `S/ ${formatPriceNumber(val)} de descuento` : 'Descuento fijo';
    }
    if (draft.type === 'por_cantidad') {
      const buy = Math.max(2, Number(draft.buyQuantity) || 2);
      const pay = Math.max(1, Number(draft.payQuantity) || 1);
      return `${buy}x${pay}`;
    }
    if (draft.type === 'regalo_compra') {
      const min = Number(draft.minPurchase) || 0;
      return min > 0 ? `Regalo en pedidos desde S/ ${formatPriceNumber(min, { trimZeroDecimals: true })}` : 'Regalo con compra';
    }
    if (draft.type === 'pack') {
      const count = selectedPackProducts.length;
      if (draft.packPricingMode === 'precio_pack' && packComputedPricing.finalPrice > 0) {
        return count >= 2
          ? `Combo ${count} productos a S/ ${formatPriceNumber(packComputedPricing.finalPrice)}`
          : `Pack / Combo a S/ ${formatPriceNumber(packComputedPricing.finalPrice)}`;
      }
      const val = Number(draft.discountValue) || 0;
      if (draft.packPricingMode === 'porcentaje' && val > 0) {
        return count >= 2 ? `Combo ${count} productos (${val}% dto.)` : `Pack con ${val}% de descuento`;
      }
      if (draft.packPricingMode === 'monto_fijo' && val > 0) {
        return count >= 2
          ? `Combo ${count} productos (-S/ ${formatPriceNumber(val)})`
          : `Pack con S/ ${formatPriceNumber(val)} de descuento`;
      }
      return count >= 2 ? `Pack / Combo (${count} productos)` : 'Pack / Combo';
    }
    return 'Promoción especial';
  }, [draft, packComputedPricing.finalPrice, selectedPackProducts.length]);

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
    if (draft.type === 'pack') {
      return `Combo de ${prodLabel}`;
    }
    if (draft.scope === 'todo_catalogo' && draft.tagFilterMode === 'todos') {
      return `Toda la tienda · ${prodLabel}`;
    }
    if (draft.tagFilterMode === 'por_categoria' && draft.categoryNames.length > 0) {
      return `Categorías (${draft.categoryNames.join(', ')}) · ${prodLabel}`;
    }
    return `Selección · ${prodLabel}`;
  }, [affectedCount, draft.categoryNames, draft.scope, draft.tagFilterMode, draft.type]);

  const reviewHeadline = useMemo(() => {
    const prodLabel = `${affectedCount} ${affectedCount === 1 ? 'producto' : 'productos'}`;
    if (draft.scope === 'todo_catalogo' && draft.tagFilterMode === 'todos' && draft.type !== 'pack') {
      return `${resolvedPromoName} en toda la tienda (${prodLabel})`;
    }
    return `${resolvedPromoName} (${prodLabel})`;
  }, [affectedCount, draft.scope, draft.tagFilterMode, draft.type, resolvedPromoName]);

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
          : `¡Aprovecha S/ ${formatPriceNumber(val)} de descuento ${scopeText}!`;
    } else if (draft.type === 'por_cantidad') {
      const buy = Math.max(2, Number(draft.buyQuantity) || 2);
      const pay = Math.max(1, Number(draft.payQuantity) || 1);
      mainLine = `¡Aprovecha ${buy}x${pay} ${scopeText}! Llevas ${buy} y pagas solo ${pay}.`;
    } else if (draft.type === 'pack') {
      const names = selectedPackProducts.slice(0, 4).map((p) => p.name);
      const extraCount = selectedPackProducts.length > 4 ? ` y ${selectedPackProducts.length - 4} más` : '';
      const comboLabel = names.length > 0 ? `${names.join(' + ')}${extraCount}` : 'los productos del combo';
      if (draft.packPricingMode === 'precio_pack' && packComputedPricing.finalPrice > 0) {
        const regularNote =
          packComputedPricing.regular > packComputedPricing.finalPrice
            ? ` (antes S/ ${formatPriceNumber(packComputedPricing.regular)})`
            : '';
        mainLine = `¡Llévate el combo ${comboLabel} por solo S/ ${formatPriceNumber(packComputedPricing.finalPrice)}${regularNote}!`;
      } else if (draft.packPricingMode === 'porcentaje') {
        const val = Number(draft.discountValue) || 0;
        mainLine = `¡Llévate el pack ${comboLabel} con ${val}% de descuento!`;
      } else {
        const val = Number(draft.discountValue) || 0;
        mainLine = `¡Llévate el pack ${comboLabel} con S/ ${formatPriceNumber(val)} de descuento!`;
      }
    } else {
      const min = Number(draft.minPurchase) || 0;
      const gift = draft.giftDescription.trim() || 'un regalo sorpresa';
      mainLine =
        min > 0
          ? `¡Llévate ${gift} gratis en pedidos desde S/ ${formatPriceNumber(min, { trimZeroDecimals: true })}!`
          : `¡Llévate ${gift} gratis con tu pedido!`;
    }

    const extras: string[] = [];
    if (draft.showMinPurchase && Number(draft.minPurchase) > 0 && draft.type !== 'regalo_compra') {
      extras.push(`Válido en compras desde S/ ${formatPriceNumber(Number(draft.minPurchase))}.`);
    }
    if (draft.code.trim()) {
      extras.push(`Usa el código ${draft.code.trim().toUpperCase()}.`);
    }
    if (draft.firstPurchaseOnly) {
      extras.push('Exclusivo para tu primera compra.');
    }
    extras.push('No acumulable con otras promociones.');
    return `${mainLine}\n\n${extras.join(' ')}`;
  }, [draft, packComputedPricing.finalPrice, packComputedPricing.regular, selectedPackProducts]);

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

  const openTemplate = (templateKey: 'first_10' | 'two_for_one' | 'gift_150' | 'pack_combo') => {
    if (!canManagePromotions) {
      notifyAction('Solo los administradores pueden crear promociones.', 'error');
      return;
    }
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
    if (templateKey === 'pack_combo') {
      resetFormState(
        {
          ...createEmptyDraft('pack'),
          packPricingMode: 'porcentaje',
          discountMode: 'porcentaje',
          discountValue: '15',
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
    if (!canManagePromotions) {
      notifyAction('Solo los administradores pueden editar promociones.', 'error');
      return;
    }
    const promoProductIds = promo.productIds || [];
    const regularSum = promoProductIds.reduce((sum, pid) => {
      const prod = products.find((p) => p.id === pid);
      return sum + Math.max(0, Number(prod?.price) || 0);
    }, 0);
    const promoMode = promo.discountMode || 'porcentaje';
    const promoVal = promo.discountValue != null ? Number(promo.discountValue) : 0;
    const isPackSpecialPrice =
      promo.type === 'pack' &&
      promoMode === 'monto_fijo' &&
      regularSum > 0 &&
      promoVal > 0 &&
      promoVal < regularSum;
    const packPricingMode: PackPricingMode =
      promo.type === 'pack'
        ? promoMode === 'porcentaje'
          ? 'porcentaje'
          : isPackSpecialPrice
            ? 'precio_pack'
            : 'monto_fijo'
        : 'precio_pack';
    const packSpecialPrice = isPackSpecialPrice
      ? String(+(regularSum - promoVal).toFixed(2))
      : '';

    resetFormState(
      {
        id: promo.id,
        name: promo.name,
        type: promo.type,
        discountMode: promoMode,
        discountValue: promo.discountValue != null ? String(promo.discountValue) : '15',
        packPricingMode,
        packSpecialPrice,
        showMinPurchase: promo.minPurchase != null && promo.minPurchase > 0,
        minPurchase: promo.minPurchase != null ? String(promo.minPurchase) : '',
        showMaxCap: promo.maxDiscountCap != null && promo.maxDiscountCap > 0,
        maxDiscountCap: promo.maxDiscountCap != null ? String(promo.maxDiscountCap) : '',
        buyQuantity: promo.buyQuantity != null ? String(promo.buyQuantity) : '2',
        payQuantity: promo.payQuantity != null ? String(promo.payQuantity) : '1',
        giftDescription: promo.giftDescription || '',
        scope: promo.type === 'pack' ? 'productos_especificos' : promo.scope || 'todo_catalogo',
        productIds: promoProductIds,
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
    if ((routeAction === 'new' || routeAction === 'edit') && !canManagePromotions) {
      closeToList({ skipRouteSync: true });
      onRouteActionChange?.(null, null);
      return;
    }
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
  }, [routeAction, routePromoId, isLoading, promotions, canManagePromotions]);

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
    if (draft.type === 'pack') {
      if (draft.productIds.length < 2) {
        notifyAction('Selecciona al menos 2 productos para armar el Pack / Combo.', 'error');
        return false;
      }
      if (draft.packPricingMode === 'precio_pack') {
        const specialPrice = Number(draft.packSpecialPrice);
        if (!Number.isFinite(specialPrice) || specialPrice <= 0) {
          notifyAction('Ingresa un precio especial válido para el Pack / Combo.', 'error');
          return false;
        }
        if (packRegularTotal > 0 && specialPrice >= packRegularTotal) {
          notifyAction(
            `El precio especial debe ser menor al precio regular combinado (S/ ${formatPriceNumber(packRegularTotal)}).`,
            'error'
          );
          return false;
        }
      } else {
        const val = Number(draft.discountValue);
        if (!Number.isFinite(val) || val <= 0) {
          notifyAction('Ingresa un valor de descuento mayor a 0 para el Pack / Combo.', 'error');
          return false;
        }
        if (draft.packPricingMode === 'porcentaje' && val > 100) {
          notifyAction('El porcentaje no puede ser mayor a 100%.', 'error');
          return false;
        }
        if (draft.packPricingMode === 'monto_fijo' && packRegularTotal > 0 && val >= packRegularTotal) {
          notifyAction(
            `El descuento fijo debe ser menor al precio regular combinado (S/ ${formatPriceNumber(packRegularTotal)}).`,
            'error'
          );
          return false;
        }
      }
    }
    if (draft.type !== 'pack' && draft.scope === 'productos_especificos' && draft.productIds.length === 0) {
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
    if (!canManagePromotions) {
      notifyAction('Solo los administradores pueden guardar promociones.', 'error');
      return;
    }
    if (isSaving) return;
    setIsSaving(true);
    const nowIso = new Date().toISOString();
    const isEditing = Boolean(editingPromoId);
    const existing = isEditing ? promotions.find((p) => p.id === editingPromoId) : undefined;

    const resolvedDiscountMode: PromotionDiscountMode =
      draft.type === 'pack'
        ? draft.packPricingMode === 'porcentaje'
          ? 'porcentaje'
          : 'monto_fijo'
        : draft.discountMode;

    const resolvedDiscountValue =
      draft.type === 'descuento'
        ? Number(draft.discountValue) || 0
        : draft.type === 'pack'
          ? draft.packPricingMode === 'precio_pack'
            ? Math.max(0, +(packRegularTotal - (Number(draft.packSpecialPrice) || 0)).toFixed(2))
            : Number(draft.discountValue) || 0
          : 0;

    const resolvedScope: PromotionScope =
      draft.type === 'pack' ? 'productos_especificos' : draft.scope;

    const payload: Promotion = {
      id: editingPromoId || `promo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: resolvedPromoName,
      type: draft.type,
      discountMode: resolvedDiscountMode,
      discountValue: resolvedDiscountValue,
      minPurchase:
        (draft.showMinPurchase || draft.type === 'regalo_compra') && Number(draft.minPurchase) > 0
          ? Number(draft.minPurchase)
          : null,
      maxDiscountCap:
        draft.showMaxCap && resolvedDiscountMode === 'porcentaje' && Number(draft.maxDiscountCap) > 0
          ? Number(draft.maxDiscountCap)
          : null,
      buyQuantity: draft.type === 'por_cantidad' ? Number(draft.buyQuantity) || 2 : undefined,
      payQuantity: draft.type === 'por_cantidad' ? Number(draft.payQuantity) || 1 : undefined,
      giftDescription: draft.type === 'regalo_compra' ? draft.giftDescription.trim() : undefined,
      scope: resolvedScope,
      productIds: resolvedScope === 'productos_especificos' ? draft.productIds : [],
      tagFilterMode: draft.type === 'pack' ? 'todos' : draft.tagFilterMode,
      categoryNames: draft.type !== 'pack' && draft.tagFilterMode === 'por_categoria' ? draft.categoryNames : [],
      excludedProductIds:
        draft.type !== 'pack' && draft.tagFilterMode === 'excluir_productos' ? draft.excludedProductIds : [],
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
    if (!canManagePromotions) return;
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
    if (!canManagePromotions) return;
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
    if (!canManagePromotions) return;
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
    if (!canManagePromotions) return;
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

  const pickerProducts = useMemo(() => {
    const q = productPickerQuery.trim().toLowerCase();
    return activeCatalogProducts.filter((p) => {
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
      );
    });
  }, [activeCatalogProducts, productPickerQuery]);

  const pickerScrollRef = useRef<HTMLDivElement | null>(null);
  const isPickerActive = step === 'step2' && draft.scope === 'productos_especificos';
  const pickerVirtualizer = useVirtualizer({
    count: isPickerActive ? pickerProducts.length : 0,
    getScrollElement: () => pickerScrollRef.current,
    estimateSize: () => 34,
    overscan: 8,
    getItemKey: (idx) => pickerProducts[idx]?.id ?? idx,
  });
  const pickerVirtualItems = isPickerActive ? pickerVirtualizer.getVirtualItems() : [];

  useEffect(() => {
    if (!isPickerActive) return;
    const raf = window.requestAnimationFrame(() => pickerVirtualizer.measure());
    return () => window.cancelAnimationFrame(raf);
  }, [isPickerActive, pickerProducts.length, pickerVirtualizer]);

  const excludePickerScrollRef = useRef<HTMLDivElement | null>(null);
  const isExcludePickerActive =
    step === 'step2' && showTagsSection && draft.tagFilterMode === 'excluir_productos';
  const excludePickerVirtualizer = useVirtualizer({
    count: isExcludePickerActive ? activeCatalogProducts.length : 0,
    getScrollElement: () => excludePickerScrollRef.current,
    estimateSize: () => 36,
    overscan: 8,
    getItemKey: (idx) => activeCatalogProducts[idx]?.id ?? idx,
  });
  const excludePickerVirtualItems = isExcludePickerActive
    ? excludePickerVirtualizer.getVirtualItems()
    : [];

  useEffect(() => {
    if (!isExcludePickerActive) return;
    const raf = window.requestAnimationFrame(() => excludePickerVirtualizer.measure());
    return () => window.cancelAnimationFrame(raf);
  }, [isExcludePickerActive, activeCatalogProducts.length, excludePickerVirtualizer]);

  const promoListRef = useRef<HTMLDivElement | null>(null);
  const [promoListOffsetTop, setPromoListOffsetTop] = useState(0);
  const shouldVirtualizePromos = step === 'list' && filteredPromotions.length > 20;
  const promoListVirtualizer = useWindowVirtualizer({
    count: shouldVirtualizePromos ? filteredPromotions.length : 0,
    estimateSize: () => 68,
    gap: 8,
    overscan: 6,
    scrollMargin: promoListOffsetTop,
  });
  const promoVirtualItems = shouldVirtualizePromos ? promoListVirtualizer.getVirtualItems() : [];

  useEffect(() => {
    if (!shouldVirtualizePromos) return;
    const el = promoListRef.current;
    if (el) {
      setPromoListOffsetTop(el.offsetTop);
    }
  }, [shouldVirtualizePromos, filteredPromotions.length, statusTab, typeFilter, sortMode]);

  const getRowScopeLabel = (p: Promotion) => {
    if (p.type === 'pack') {
      const n = p.productIds?.length || 0;
      return n > 0 ? `Combo · ${n} ${n === 1 ? 'producto' : 'productos'}` : 'Pack / Combo';
    }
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

  const renderTypeIcon = (type: PromotionType, className = 'w-[1.125rem] h-[1.125rem]') => {
    if (type === 'por_cantidad') return <IoLayersOutline className={className} />;
    if (type === 'regalo_compra') return <IoGiftOutline className={className} />;
    if (type === 'pack') return <IoCubeOutline className={className} />;
    return <MenuPromocionesIcon className={className} />;
  };

  const renderWizardTopBar = (subtitleText: string, showSaveBtn = false) => {
    const stepOrder: Record<'step1' | 'step2' | 'review', number> = {
      step1: 1,
      step2: 2,
      review: 3,
    };
    const activeNum = step === 'list' ? 1 : stepOrder[step];
    const getState = (idx: number) =>
      activeNum > idx ? 'done' : activeNum === idx ? 'current' : 'todo';

    return (
      <div className="space-y-2.5">
        <div className="sticky top-12 z-20 bg-white border-b border-slate-100 -mx-3 sm:-mx-4 px-3 sm:px-4 py-2 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                if (step === 'review') setStep('step2');
                else if (step === 'step2' && !editingPromoId) setStep('step1');
                else {
                  closeToList();
                }
              }}
              className="px-2 h-10 md:h-8 text-slate-600 hover:text-slate-950 shrink-0"
            >
              <IoChevronBackOutline className="w-4 h-4" />
              <span>Volver</span>
            </Button>

            <span className="h-4 w-px bg-slate-200 shrink-0" />

            <div className="flex items-center gap-2 min-w-0 text-sm">
              <span className="font-bold text-slate-900 truncate">
                {editingPromoId ? 'Editar promoción' : 'Nueva promoción'}
              </span>
              <span className="text-slate-400 hidden sm:inline truncate">{subtitleText}</span>
            </div>
          </div>

          {showSaveBtn && (
            <Button
              type="button"
              size="sm"
              onClick={handleGoToReview}
              className="shrink-0 h-10 md:h-8"
            >
              Guardar promoción
            </Button>
          )}
        </div>

        <div className="@container max-w-4xl mx-auto pt-1">
          <StepRail row="md">
            <StepRailItem index={1} state={getState(1)} title="Tipo de promoción" />
            <StepRailItem index={2} state={getState(2)} title="Configuración" />
            <StepRailItem index={3} state={getState(3)} title="Revisar y guardar" />
          </StepRail>
        </div>
      </div>
    );
  };

  // =========================================================================
  // STEP 1: TIPO DE PROMOCIÓN
  // =========================================================================
  if (step === 'step1') {
    return (
      <div className="w-full max-w-[92.5rem] mx-auto px-3 sm:px-4 pt-1.5 pb-4 animate-fade-in">
        {renderWizardTopBar('Paso 1 de 2 · Tipo de promoción')}

        <Card className="max-w-4xl mx-auto mt-2.5 rounded-xl py-3.5 px-4 sm:px-5 shadow-2xs">
          <Badge variant="success" className="w-fit px-2.5 py-0.5">
            Paso 1 de 2
          </Badge>

          <h2 className="text-lg sm:text-xl font-bold text-slate-900 mt-2 tracking-tight">
            ¿Qué tipo de promoción quieres crear?
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Cada tipo funciona distinto: elige cómo se aplica el beneficio en los pedidos de tus clientes.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-3">
            <button
              type="button"
              onClick={() => resetFormState(createEmptyDraft('descuento'), 'step2')}
              className="group text-left rounded-xl border border-slate-200 hover:border-[#164e43] hover:bg-[#f0fdf4]/35 p-3 transition-all cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-[#f0fdf4] text-[#164e43] flex items-center justify-center shrink-0">
                  <MenuPromocionesIcon className="w-4 h-4" />
                </span>
                <span className="font-bold text-sm text-slate-900">Descuento</span>
              </div>
              <p className="text-xs text-slate-500 mt-1.5 leading-snug">
                Rebaja un % o un monto fijo del precio
              </p>
            </button>

            <button
              type="button"
              onClick={() => resetFormState(createEmptyDraft('por_cantidad'), 'step2')}
              className="group text-left rounded-xl border border-slate-200 hover:border-[#164e43] hover:bg-[#f0fdf4]/35 p-3 transition-all cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 group-hover:bg-[#f0fdf4] group-hover:text-[#164e43] flex items-center justify-center shrink-0 transition-colors">
                  <IoLayersOutline className="w-4 h-4" />
                </span>
                <span className="font-bold text-sm text-slate-900">Por cantidad</span>
              </div>
              <p className="text-xs text-slate-500 mt-1.5 leading-snug">
                2x1, 3x2 o precio por cantidad
              </p>
            </button>

            <button
              type="button"
              onClick={() => resetFormState(createEmptyDraft('regalo_compra'), 'step2')}
              className="group text-left rounded-xl border border-slate-200 hover:border-[#164e43] hover:bg-[#f0fdf4]/35 p-3 transition-all cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                  <IoGiftOutline className="w-4 h-4" />
                </span>
                <span className="font-bold text-sm text-slate-900">Regalo con compra</span>
              </div>
              <p className="text-xs text-slate-500 mt-1.5 leading-snug">
                Un regalo si el pedido supera un monto
              </p>
            </button>

            <button
              type="button"
              onClick={() => resetFormState(createEmptyDraft('pack'), 'step2')}
              className="group text-left rounded-xl border border-slate-200 hover:border-[#164e43] hover:bg-[#f0fdf4]/35 p-3 transition-all cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-[#f0fdf4] text-[#164e43] flex items-center justify-center shrink-0">
                  <IoCubeOutline className="w-4 h-4" />
                </span>
                <span className="font-bold text-sm text-slate-900">
                  Pack / Combo
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1.5 leading-snug">
                Combina productos con un precio especial
              </p>
            </button>
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => closeToList()}
            >
              Cancelar
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  // =========================================================================
  // STEP 2: CONFIGURAR PROMOCIÓN
  // =========================================================================
  if (step === 'step2') {

    return (
      <div className="w-full max-w-[92.5rem] mx-auto px-3 sm:px-4 pt-1.5 pb-4 animate-fade-in">
        {renderWizardTopBar('Paso 2 de 2 · Configurar promoción', true)}

        <Card className="max-w-4xl mx-auto mt-2.5 rounded-xl py-3.5 px-4 sm:px-5 shadow-2xs space-y-3">
          {/* Type pill + switch link */}
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge variant="success" className="gap-1.5 px-2.5 py-0.5 text-xs">
              {renderTypeIcon(draft.type, 'w-3.5 h-3.5')}
              <span>{TYPE_LABELS[draft.type]}</span>
            </Badge>
            {!editingPromoId && (
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={() => setStep('step1')}
                className="px-0 h-auto"
              >
                Elegir otro tipo de promoción
              </Button>
            )}
          </div>

          <div className="border-t border-slate-100" />

          {/* Name */}
          <div>
            <Label htmlFor="promo-draft-name" className="block text-sm font-semibold text-slate-900 mb-1.5">
              Nombre de la promoción{' '}
              <span className="font-normal text-slate-400">(opcional)</span>
            </Label>
            <Input
              id="promo-draft-name"
              type="text"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder={computedAutoName}
              className="bg-slate-50/60 focus:bg-white"
            />
            <p className="text-xs text-slate-400 mt-1">
              Se guardará como “{resolvedPromoName}” — escribe si prefieres otro nombre.
            </p>
          </div>

          <div className="border-t border-slate-100" />

          {/* Configuración */}
          <div className="space-y-3">
            <div className="text-xs md:text-[0.6875rem] font-bold uppercase tracking-wider text-[#164e43]">
              Configuración
            </div>

            {draft.type === 'descuento' && (
              <div className="space-y-3">
                <RadioGroup
                  value={draft.discountMode}
                  onValueChange={(val) =>
                    setDraft({ ...draft, discountMode: val as PromotionDiscountMode })
                  }
                  className="grid grid-cols-2 gap-2.5"
                >
                  <label
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-sm font-medium transition-all cursor-pointer ${
                      draft.discountMode === 'porcentaje'
                        ? 'border-[#164e43] bg-[#f0fdf4]/45 text-slate-950 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <RadioGroupItem value="porcentaje" />
                    <span>Porcentaje</span>
                  </label>

                  <label
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-sm font-medium transition-all cursor-pointer ${
                      draft.discountMode === 'monto_fijo'
                        ? 'border-[#164e43] bg-[#f0fdf4]/45 text-slate-950 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <RadioGroupItem value="monto_fijo" />
                    <span>Monto fijo</span>
                  </label>
                </RadioGroup>

                <div>
                  <Label className="block text-sm font-semibold text-slate-900 mb-1.5">
                    {draft.discountMode === 'porcentaje'
                      ? 'Porcentaje del descuento'
                      : 'Monto del descuento'}
                  </Label>
                  <InputGroup className="w-full sm:w-64 bg-slate-50/60 focus-within:bg-white">
                    {draft.discountMode === 'monto_fijo' && (
                      <InputGroupAddon align="inline-start">
                        <InputGroupText className="font-mono text-xs">S/</InputGroupText>
                      </InputGroupAddon>
                    )}
                    <InputGroupInput
                      type="number"
                      min="0"
                      step={draft.discountMode === 'porcentaje' ? '1' : '0.5'}
                      max={draft.discountMode === 'porcentaje' ? '100' : undefined}
                      value={draft.discountValue}
                      onChange={(e) => setDraft({ ...draft, discountValue: e.target.value })}
                      placeholder={draft.discountMode === 'porcentaje' ? '15' : '20'}
                    />
                    {draft.discountMode === 'porcentaje' && (
                      <InputGroupAddon align="inline-end">
                        <InputGroupText className="font-mono text-xs">%</InputGroupText>
                      </InputGroupAddon>
                    )}
                  </InputGroup>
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
                        <Label className="block text-xs font-semibold text-slate-700 mb-1">
                          Compra mínima (S/)
                        </Label>
                        <Input
                          type="number"
                          min="0"
                          step="1"
                          value={draft.minPurchase}
                          onChange={(e) => setDraft({ ...draft, minPurchase: e.target.value })}
                          placeholder="Ej: 100"
                          className="h-9 bg-slate-50/60 focus:bg-white"
                        />
                      </div>
                    )}
                    {draft.showMaxCap && draft.discountMode === 'porcentaje' && (
                      <div>
                        <Label className="block text-xs font-semibold text-slate-700 mb-1">
                          Tope máximo de descuento (S/)
                        </Label>
                        <Input
                          type="number"
                          min="0"
                          step="1"
                          value={draft.maxDiscountCap}
                          onChange={(e) => setDraft({ ...draft, maxDiscountCap: e.target.value })}
                          placeholder="Ej: 50"
                          className="h-9 bg-slate-50/60 focus:bg-white"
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
                      <Button
                        key={preset.label}
                        type="button"
                        variant={isMatch ? 'default' : 'outline'}
                        size="sm"
                        onClick={() =>
                          setDraft({ ...draft, buyQuantity: preset.buy, payQuantity: preset.pay })
                        }
                        className={isMatch ? 'bg-[#f0fdf4] text-[#164e43] border border-[#164e43] hover:bg-[#f0fdf4]' : ''}
                      >
                        {preset.label}
                      </Button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="block text-xs font-semibold text-slate-800 mb-1.5">
                      Llevas (unidades)
                    </Label>
                    <Input
                      type="number"
                      min="2"
                      value={draft.buyQuantity}
                      onChange={(e) => setDraft({ ...draft, buyQuantity: e.target.value })}
                      className="bg-slate-50/60 focus:bg-white"
                    />
                  </div>
                  <div>
                    <Label className="block text-xs font-semibold text-slate-800 mb-1.5">
                      Pagas (unidades)
                    </Label>
                    <Input
                      type="number"
                      min="1"
                      value={draft.payQuantity}
                      onChange={(e) => setDraft({ ...draft, payQuantity: e.target.value })}
                      className="bg-slate-50/60 focus:bg-white"
                    />
                  </div>
                </div>
              </div>
            )}

            {draft.type === 'regalo_compra' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label className="block text-sm font-semibold text-slate-900 mb-1.5">
                    Pedido mínimo (S/)
                  </Label>
                  <Input
                    type="number"
                    min="0"
                    value={draft.minPurchase}
                    onChange={(e) => setDraft({ ...draft, minPurchase: e.target.value })}
                    placeholder="150"
                    className="bg-slate-50/60 focus:bg-white"
                  />
                </div>
                <div>
                  <Label className="block text-sm font-semibold text-slate-900 mb-1.5">
                    Regalo incluido
                  </Label>
                  <Input
                    type="text"
                    value={draft.giftDescription}
                    onChange={(e) => setDraft({ ...draft, giftDescription: e.target.value })}
                    placeholder="Ej: Tote bag o accesorio de regalo"
                    className="bg-slate-50/60 focus:bg-white"
                  />
                </div>
              </div>
            )}
            {draft.type === 'pack' && (
              <div className="space-y-3">
                <RadioGroup
                  value={draft.packPricingMode}
                  onValueChange={(val) => {
                    const nextMode = val as PackPricingMode;
                    setDraft((prev) => ({
                      ...prev,
                      packPricingMode: nextMode,
                      discountMode: nextMode === 'porcentaje' ? 'porcentaje' : 'monto_fijo',
                      discountValue:
                        nextMode === 'porcentaje'
                          ? prev.discountValue && Number(prev.discountValue) <= 100
                            ? prev.discountValue
                            : '15'
                          : prev.discountValue || '10',
                    }));
                  }}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
                >
                  <label
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-sm font-medium transition-all cursor-pointer ${
                      draft.packPricingMode === 'precio_pack'
                        ? 'border-[#164e43] bg-[#f0fdf4]/45 text-slate-950 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <RadioGroupItem value="precio_pack" />
                    <span>Precio especial del pack</span>
                  </label>

                  <label
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-sm font-medium transition-all cursor-pointer ${
                      draft.packPricingMode === 'porcentaje'
                        ? 'border-[#164e43] bg-[#f0fdf4]/45 text-slate-950 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <RadioGroupItem value="porcentaje" />
                    <span>Porcentaje (%)</span>
                  </label>

                  <label
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-sm font-medium transition-all cursor-pointer ${
                      draft.packPricingMode === 'monto_fijo'
                        ? 'border-[#164e43] bg-[#f0fdf4]/45 text-slate-950 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <RadioGroupItem value="monto_fijo" />
                    <span>Descuento fijo (S/)</span>
                  </label>
                </RadioGroup>

                <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                  <div>
                    <Label className="block text-sm font-semibold text-slate-900 mb-1.5">
                      {draft.packPricingMode === 'precio_pack'
                        ? 'Precio final del Pack / Combo'
                        : draft.packPricingMode === 'porcentaje'
                          ? 'Porcentaje de descuento del combo'
                          : 'Monto de descuento del combo'}
                    </Label>
                    {draft.packPricingMode === 'precio_pack' ? (
                      <InputGroup className="w-full sm:w-64 bg-slate-50/60 focus-within:bg-white">
                        <InputGroupAddon align="inline-start">
                          <InputGroupText className="font-mono text-xs">S/</InputGroupText>
                        </InputGroupAddon>
                        <InputGroupInput
                          type="number"
                          min="0"
                          step="0.5"
                          value={draft.packSpecialPrice}
                          onChange={(e) => setDraft({ ...draft, packSpecialPrice: e.target.value })}
                          placeholder={
                            packRegularTotal > 0
                              ? String(Math.max(1, +(packRegularTotal * 0.85).toFixed(2)))
                              : '49.00'
                          }
                        />
                      </InputGroup>
                    ) : (
                      <InputGroup className="w-full sm:w-64 bg-slate-50/60 focus-within:bg-white">
                        {draft.packPricingMode === 'monto_fijo' && (
                          <InputGroupAddon align="inline-start">
                            <InputGroupText className="font-mono text-xs">S/</InputGroupText>
                          </InputGroupAddon>
                        )}
                        <InputGroupInput
                          type="number"
                          min="0"
                          step={draft.packPricingMode === 'porcentaje' ? '1' : '0.5'}
                          max={draft.packPricingMode === 'porcentaje' ? '100' : undefined}
                          value={draft.discountValue}
                          onChange={(e) => setDraft({ ...draft, discountValue: e.target.value })}
                          placeholder={draft.packPricingMode === 'porcentaje' ? '15' : '10'}
                        />
                        {draft.packPricingMode === 'porcentaje' && (
                          <InputGroupAddon align="inline-end">
                            <InputGroupText className="font-mono text-xs">%</InputGroupText>
                          </InputGroupAddon>
                        )}
                      </InputGroup>
                    )}
                  </div>

                  {selectedPackProducts.length >= 2 && packRegularTotal > 0 && (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs tabular-nums">
                      <span className="text-slate-500">
                        Regular: <strong className="text-slate-800">S/ {formatPriceNumber(packRegularTotal)}</strong>
                      </span>
                      {packComputedPricing.discount > 0 && packComputedPricing.finalPrice < packRegularTotal && (
                        <>
                          <span className="text-slate-300">→</span>
                          <span className="text-[#164e43] font-bold">
                            Combo: S/ {formatPriceNumber(packComputedPricing.finalPrice)}
                          </span>
                          <Badge variant="success" className="text-[0.6875rem] px-1.5 py-0">
                            Ahorra S/ {formatPriceNumber(packComputedPricing.discount)} ({packComputedPricing.pct}%)
                          </Badge>
                        </>
                      )}
                    </div>
                  )}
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

                  {draft.packPricingMode === 'porcentaje' && (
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

                {(draft.showMinPurchase || (draft.showMaxCap && draft.packPricingMode === 'porcentaje')) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    {draft.showMinPurchase && (
                      <div>
                        <Label className="block text-xs font-semibold text-slate-700 mb-1">
                          Compra mínima (S/)
                        </Label>
                        <Input
                          type="number"
                          min="0"
                          step="1"
                          value={draft.minPurchase}
                          onChange={(e) => setDraft({ ...draft, minPurchase: e.target.value })}
                          placeholder="Ej: 100"
                          className="h-9 bg-slate-50/60 focus:bg-white"
                        />
                      </div>
                    )}
                    {draft.showMaxCap && draft.packPricingMode === 'porcentaje' && (
                      <div>
                        <Label className="block text-xs font-semibold text-slate-700 mb-1">
                          Tope máximo de descuento (S/)
                        </Label>
                        <Input
                          type="number"
                          min="0"
                          step="1"
                          value={draft.maxDiscountCap}
                          onChange={(e) => setDraft({ ...draft, maxDiscountCap: e.target.value })}
                          placeholder="Ej: 50"
                          className="h-9 bg-slate-50/60 focus:bg-white"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ¿A qué aplica? */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-sm font-semibold text-slate-900">
                {draft.type === 'pack'
                  ? 'Productos incluidos en el Pack / Combo'
                  : '¿A qué aplica?'}
              </label>
              {draft.type === 'pack' && (
                <span className="text-xs text-slate-500">Mínimo 2 productos</span>
              )}
            </div>

            {draft.type !== 'pack' ? (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, scope: 'todo_catalogo' })}
                  className={`px-3 py-2 rounded-xl border text-sm text-left transition-all cursor-pointer ${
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
                  className={`px-3 py-2 rounded-xl border text-sm text-left transition-all cursor-pointer ${
                    draft.scope === 'productos_especificos'
                      ? 'border-[#164e43] bg-[#f0fdf4]/45 text-slate-950 font-semibold'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-medium'
                  }`}
                >
                  Elegir productos
                </button>
              </div>
            ) : selectedPackProducts.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {selectedPackProducts.map((prod) => (
                  <span
                    key={prod.id}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#164e43]/30 bg-[#f0fdf4]/70 px-2.5 py-1 text-xs font-medium text-slate-800"
                  >
                    <span className="truncate max-w-[12rem]">{prod.name}</span>
                    <span className="text-slate-500 tabular-nums">
                      S/ {formatPriceNumber(prod.price || 0)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          productIds: prev.productIds.filter((id) => id !== prod.id),
                        }))
                      }
                      aria-label={`Quitar ${prod.name}`}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <IoCloseOutline className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            ) : null}

            {draft.scope === 'productos_especificos' && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <InputGroup className="flex-1 h-11 md:h-8 bg-white">
                    <InputGroupAddon align="inline-start">
                      <IoSearchOutline className="w-4 h-4 text-slate-400" />
                    </InputGroupAddon>
                    <InputGroupInput
                      type="text"
                      value={productPickerQuery}
                      onChange={(e) => setProductPickerQuery(e.target.value)}
                      placeholder="Buscar producto..."
                      className="h-11 md:h-8 text-base md:text-xs"
                    />
                  </InputGroup>
                  <span className="text-xs font-semibold text-[#164e43] shrink-0">
                    {draft.productIds.length} seleccionados
                  </span>
                </div>

                {pickerProducts.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3 text-center">
                    No hay productos disponibles para seleccionar.
                  </p>
                ) : (
                  <div ref={pickerScrollRef} className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                    {pickerVirtualItems.length > 0 ? (
                      <div
                        style={{
                          height: `${pickerVirtualizer.getTotalSize()}px`,
                          width: '100%',
                          position: 'relative',
                        }}
                      >
                        {pickerVirtualItems.map((vi) => {
                          const prod = pickerProducts[vi.index];
                          if (!prod) return null;
                          const checked = draft.productIds.includes(prod.id);
                          return (
                            <label
                              key={prod.id}
                              data-index={vi.index}
                              ref={pickerVirtualizer.measureElement}
                              style={{
                                position: 'absolute',
                                top: 0,
                                left: 0,
                                width: '100%',
                                transform: `translateY(${vi.start}px)`,
                              }}
                              className="flex items-center justify-between gap-3 px-3 py-1.5 hover:bg-slate-50 cursor-pointer text-xs border-b border-slate-100"
                            >
                              <span className="flex items-center gap-2.5 min-w-0">
                                <Checkbox
                                  checked={checked}
                                  onCheckedChange={(val) => {
                                    const isChecked = Boolean(val);
                                    const nextIds = isChecked
                                      ? [...draft.productIds, prod.id]
                                      : draft.productIds.filter((id) => id !== prod.id);
                                    setDraft({ ...draft, productIds: nextIds });
                                  }}
                                />
                                <span className="font-medium text-slate-800 truncate">
                                  {prod.name}
                                </span>
                                {prod.category && (
                                  <span className="text-xs md:text-[0.6875rem] text-slate-400 truncate hidden sm:inline">
                                    · {prod.category}
                                  </span>
                                )}
                              </span>
                              <span className="font-semibold text-slate-600 shrink-0 tabular-nums">
                                S/ {formatPriceNumber(prod.price || 0)}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {pickerProducts.slice(0, 20).map((prod) => {
                          const checked = draft.productIds.includes(prod.id);
                          return (
                            <label
                              key={prod.id}
                              className="flex items-center justify-between gap-3 px-3 py-1.5 hover:bg-slate-50 cursor-pointer text-xs"
                            >
                              <span className="flex items-center gap-2.5 min-w-0">
                                <Checkbox
                                  checked={checked}
                                  onCheckedChange={(val) => {
                                    const isChecked = Boolean(val);
                                    const nextIds = isChecked
                                      ? [...draft.productIds, prod.id]
                                      : draft.productIds.filter((id) => id !== prod.id);
                                    setDraft({ ...draft, productIds: nextIds });
                                  }}
                                />
                                <span className="font-medium text-slate-800 truncate">
                                  {prod.name}
                                </span>
                                {prod.category && (
                                  <span className="text-xs md:text-[0.6875rem] text-slate-400 truncate hidden sm:inline">
                                    · {prod.category}
                                  </span>
                                )}
                              </span>
                              <span className="font-semibold text-slate-600 shrink-0 tabular-nums">
                                S/ {formatPriceNumber(prod.price || 0)}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Etiquetas y exclusiones */}
            {draft.type !== 'pack' && (
            <Collapsible
              open={showTagsSection}
              onOpenChange={setShowTagsSection}
              className="rounded-xl border border-slate-200 bg-white overflow-hidden"
            >
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="w-full px-3.5 py-2.5 flex items-center gap-2 text-sm font-medium text-slate-800 hover:bg-slate-50/70 transition-colors cursor-pointer text-left"
                >
                  {showTagsSection ? (
                    <IoChevronDownOutline className="w-4 h-4 text-slate-500 shrink-0" />
                  ) : (
                    <IoChevronForwardOutline className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                  <span>Etiquetas y exclusiones</span>
                </button>
              </CollapsibleTrigger>

              <CollapsibleContent className="px-3.5 pb-3 pt-1 space-y-2.5 border-t border-slate-100">
                  <div>
                    <Label className="block text-xs font-medium text-slate-600 mb-1.5">
                      Aplicar promoción a
                    </Label>
                    <Select
                      value={draft.tagFilterMode}
                      onValueChange={(value) =>
                        setDraft({
                          ...draft,
                          tagFilterMode: value as PromotionTagFilter,
                        })
                      }
                    >
                      <SelectTrigger className="w-full bg-slate-50/60 focus:bg-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="todos">Todos los productos</SelectItem>
                        <SelectItem value="por_categoria">Por categoría</SelectItem>
                        <SelectItem value="excluir_productos">Excluir productos</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {draft.tagFilterMode === 'por_categoria' && (
                    <div className="flex flex-wrap gap-2">
                      {categories.length === 0 ? (
                        <p className="text-xs text-slate-400">No hay categorías creadas aún.</p>
                      ) : (
                        categories.map((cat) => {
                          const selected = draft.categoryNames.includes(cat);
                          return (
                            <Button
                              key={cat}
                              type="button"
                              variant={selected ? 'default' : 'outline'}
                              size="sm"
                              onClick={() => {
                                const next = selected
                                  ? draft.categoryNames.filter((c) => c !== cat)
                                  : [...draft.categoryNames, cat];
                                setDraft({ ...draft, categoryNames: next });
                              }}
                              className={
                                selected
                                  ? 'border border-[#164e43] bg-[#f0fdf4] text-[#164e43] hover:bg-[#dcfce7] font-semibold'
                                  : 'text-slate-600'
                              }
                            >
                              {cat}
                            </Button>
                          );
                        })
                      )}
                    </div>
                  )}

                  {draft.tagFilterMode === 'excluir_productos' && (
                    <div ref={excludePickerScrollRef} className="max-h-36 overflow-y-auto rounded-xl border border-slate-200">
                      {excludePickerVirtualItems.length > 0 ? (
                        <div
                          style={{
                            height: `${excludePickerVirtualizer.getTotalSize()}px`,
                            width: '100%',
                            position: 'relative',
                          }}
                        >
                          {excludePickerVirtualItems.map((vi) => {
                            const prod = activeCatalogProducts[vi.index];
                            if (!prod) return null;
                            const excluded = draft.excludedProductIds.includes(prod.id);
                            return (
                              <label
                                key={prod.id}
                                data-index={vi.index}
                                ref={excludePickerVirtualizer.measureElement}
                                style={{
                                  position: 'absolute',
                                  top: 0,
                                  left: 0,
                                  width: '100%',
                                  transform: `translateY(${vi.start}px)`,
                                }}
                                className="flex items-center justify-between px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer border-b border-slate-100"
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <Checkbox
                                    checked={excluded}
                                    onCheckedChange={(val) => {
                                      const isChecked = Boolean(val);
                                      const next = isChecked
                                        ? [...draft.excludedProductIds, prod.id]
                                        : draft.excludedProductIds.filter((id) => id !== prod.id);
                                      setDraft({ ...draft, excludedProductIds: next });
                                    }}
                                  />
                                  <span className="truncate text-slate-800">{prod.name}</span>
                                </span>
                                <span className="text-slate-400 shrink-0">Excluir</span>
                              </label>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {activeCatalogProducts.slice(0, 20).map((prod) => {
                            const excluded = draft.excludedProductIds.includes(prod.id);
                            return (
                              <label
                                key={prod.id}
                                className="flex items-center justify-between px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <Checkbox
                                    checked={excluded}
                                    onCheckedChange={(val) => {
                                      const isChecked = Boolean(val);
                                      const next = isChecked
                                        ? [...draft.excludedProductIds, prod.id]
                                        : draft.excludedProductIds.filter((id) => id !== prod.id);
                                      setDraft({ ...draft, excludedProductIds: next });
                                    }}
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
                </CollapsibleContent>
              </Collapsible>
            )}
          </div>

          <div className="border-t border-slate-100" />

          {/* Más opciones (código, primera compra, vigencia y límite de usos) */}
          <Collapsible open={showMoreOptions} onOpenChange={setShowMoreOptions}>
            <CollapsibleTrigger asChild>
              <button
                type="button"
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
                  {[
                    draft.code.trim() ? `código ${draft.code.trim()}` : 'código',
                    draft.firstPurchaseOnly ? 'primera compra' : null,
                    draft.startDate || draft.endDate ? 'con fechas' : 'vigencia',
                    draft.maxTotalUses || draft.maxUsesPerCustomer ? 'con límite' : 'límites',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </button>
            </CollapsibleTrigger>

            <CollapsibleContent className="mt-2.5 space-y-3 animate-fade-in">
              {/* Solo para la primera compra */}
              <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50/70 border border-slate-200/70 px-3 py-2">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    Solo para la primera compra
                  </div>
                  <p className="hidden md:block text-xs text-slate-400 mt-0.5">
                    Solo la ve y la usa quien nunca te compró.
                  </p>
                </div>
                <Switch
                  checked={draft.firstPurchaseOnly}
                  onCheckedChange={(next) => setDraft({ ...draft, firstPurchaseOnly: next })}
                  aria-label="Solo para la primera compra"
                />
              </div>

              {/* Código de descuento */}
              <div>
                <Label className="block text-sm font-semibold text-slate-900 mb-1">
                  Código de descuento{' '}
                  <span className="font-normal text-slate-400">(opcional)</span>
                </Label>
                <Input
                  type="text"
                  value={draft.code}
                  onChange={(e) => setDraft({ ...draft, code: e.target.value.toUpperCase() })}
                  placeholder="Ej: VERANO20"
                  className="w-full sm:w-64 bg-white uppercase"
                />
                <p className="hidden md:block text-xs text-slate-400 mt-1">
                  Aplica solo cuando el cliente ingresa o menciona el código.
                </p>
              </div>

              <div>
                <div className="text-sm font-semibold text-slate-900 mb-1.5">
                  Vigencia <span className="font-normal text-slate-400">(opcional)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <Label className="block text-xs font-medium text-slate-500 mb-1">
                      Fecha de inicio
                    </Label>
                    <div className="relative">
                      <IoCalendarOutline className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
                      <Input
                        type="date"
                        value={draft.startDate}
                        onChange={(e) => setDraft({ ...draft, startDate: e.target.value })}
                        className="pl-9 bg-white"
                      />
                    </div>
                  </div>
                  <div>
                    <Label className="block text-xs font-medium text-slate-500 mb-1">
                      Fecha de fin
                    </Label>
                    <div className="relative">
                      <IoCalendarOutline className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
                      <Input
                        type="date"
                        value={draft.endDate}
                        onChange={(e) => setDraft({ ...draft, endDate: e.target.value })}
                        className="pl-9 bg-white"
                      />
                    </div>
                  </div>
                </div>
                <p className="hidden md:block text-xs text-slate-400 mt-1.5">
                  Al elegir fechas, el inicio es a las 00:00 y el fin a las 23:59, según la zona horaria de tu dispositivo.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <Label className="block text-sm font-semibold text-slate-900 mb-1">
                    Usos máximos totales
                  </Label>
                  <Input
                    type="number"
                    min="1"
                    value={draft.maxTotalUses}
                    onChange={(e) => setDraft({ ...draft, maxTotalUses: e.target.value })}
                    placeholder="Ilimitados"
                    className="bg-white"
                  />
                </div>
                <div>
                  <Label className="block text-sm font-semibold text-slate-900 mb-1">
                    Usos máximos por cliente
                  </Label>
                  <Input
                    type="number"
                    min="1"
                    value={draft.maxUsesPerCustomer}
                    onChange={(e) => setDraft({ ...draft, maxUsesPerCustomer: e.target.value })}
                    placeholder="Ilimitados"
                    className="bg-white"
                  />
                </div>
              </div>
            </CollapsibleContent>
          </Collapsible>

          <div className="border-t border-slate-100" />

          {/* Vista previa del mensaje */}
          <Collapsible open={showPreviewSection} onOpenChange={setShowPreviewSection}>
            <CollapsibleTrigger asChild>
              <button
                type="button"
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
            </CollapsibleTrigger>

            <CollapsibleContent className="mt-2.5 rounded-xl bg-[#efeae2]/65 border border-slate-200/80 p-3 space-y-2.5 animate-fade-in">
              <div className="flex items-center gap-2 pb-2 border-b border-slate-300/40">
                <span className="w-7 h-7 rounded-full bg-[#164e43] text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {storeInitials}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">
                    {settings.businessName || 'Tu tienda'}
                  </div>
                  <div className="text-xs md:text-[0.6875rem] font-semibold text-[#10b981]">en línea</div>
                </div>
              </div>

              <div className="ml-auto max-w-md rounded-xl bg-[#dcf8c6] px-3.5 py-2.5 text-[0.875rem] md:text-[0.8125rem] text-slate-900 shadow-2xs whitespace-pre-line leading-snug">
                {previewMessageText}
                <div className="text-xs md:text-[0.625rem] text-slate-500 text-right mt-1">11:03 ✓✓</div>
              </div>
            </CollapsibleContent>
          </Collapsible>

          <div className="border-t border-slate-100 pt-3 flex items-center justify-between gap-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => closeToList()}
            >
              Cancelar
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={handleGoToReview}
              className="px-4"
            >
              Guardar promoción
            </Button>
          </div>
        </Card>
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
        badgeText = `-S/ ${formatPriceNumber(val)}`;
      }
    } else if (draft.type === 'por_cantidad') {
      const buy = Math.max(2, Number(draft.buyQuantity) || 2);
      const pay = Math.max(1, Number(draft.payQuantity) || 1);
      badgeText = `${buy}x${pay}`;
    } else if (draft.type === 'regalo_compra') {
      badgeText = '+ Regalo';
    } else if (draft.type === 'pack') {
      badgeText =
        packComputedPricing.pct > 0
          ? `-${packComputedPricing.pct}%`
          : `S/ ${formatPriceNumber(packComputedPricing.finalPrice)}`;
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
      <div className="w-full max-w-[92.5rem] mx-auto px-3 sm:px-4 pt-1.5 pb-8 animate-fade-in">
        {renderWizardTopBar('Paso 2 de 2 · Configurar promoción')}

        <Card className="max-w-4xl mx-auto mt-2.5 rounded-xl border-slate-200/90 p-4 sm:p-5 shadow-2xs space-y-3.5">
          <div>
            <div className="text-xs md:text-[0.6875rem] font-bold uppercase tracking-wider text-[#164e43]">
              Revisa antes de guardar
            </div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 mt-0.5">
              {reviewHeadline}
            </h2>
          </div>

          <Card className="rounded-xl border-slate-200 p-3.5 space-y-3 shadow-none">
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

            {draft.type === 'pack' && selectedPackProducts.length > 0 ? (
              <div className="rounded-xl bg-slate-50/90 border border-slate-200/70 px-4 py-3 space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Productos del Pack / Combo
                </div>
                <div className="space-y-1">
                  {selectedPackProducts.map((prod) => (
                    <div key={prod.id} className="flex items-center justify-between text-xs text-slate-700">
                      <span className="truncate pr-2">{prod.name}</span>
                      <span className="font-medium tabular-nums shrink-0">
                        S/ {formatPriceNumber(prod.price || 0)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="border-t border-slate-200/80 pt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">Precio total del combo</span>
                  <div className="flex items-center gap-2 tabular-nums">
                    <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 line-through font-medium">
                      S/ {formatPriceNumber(packComputedPricing.regular)}
                    </span>
                    <span className="text-slate-400">→</span>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 font-bold">
                      S/ {formatPriceNumber(packComputedPricing.finalPrice)}
                    </span>
                    <span className="text-slate-500 font-semibold">{badgeText}</span>
                  </div>
                </div>
              </div>
            ) : sampleProduct && (
              <div className="rounded-xl bg-slate-50/90 border border-slate-200/70 px-4 py-3 space-y-1.5">
                <div className="text-sm font-semibold text-slate-800">{sampleProduct.name}</div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">Precio en la promoción</span>
                  {draft.type === 'descuento' ? (
                    <div className="flex items-center gap-2 tabular-nums">
                      <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 line-through font-medium">
                        S/ {formatPriceNumber(samplePrice)}
                      </span>
                      <span className="text-slate-400">→</span>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 font-bold">
                        S/ {formatPriceNumber(discountedSamplePrice)}
                      </span>
                      <span className="text-slate-500 font-semibold">{badgeText}</span>
                    </div>
                  ) : draft.type === 'por_cantidad' ? (
                    <div className="flex items-center gap-2 tabular-nums">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 font-bold">
                        S/ {formatPriceNumber(samplePrice * (Number(draft.payQuantity) || 1))}
                      </span>
                      <span className="text-slate-500 font-semibold">
                        ({badgeText} · c/u S/ {formatPriceNumber(samplePrice)})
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
          </Card>

          <div className="text-xs text-slate-500 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
            <span>
              {isScheduled
                ? `Queda programada para iniciar el ${formatDateShort(draft.startDate)}.`
                : 'Queda activa desde que la creas.'}
            </span>
          </div>

          <div className="border-t border-slate-100 pt-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => closeToList()}
            >
              Cancelar
            </Button>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setStep('step2')}
              >
                Volver a editar
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isSaving}
                onClick={handleConfirmSave}
                className="px-4"
              >
                {isSaving ? 'Guardando...' : 'Confirmar y guardar'}
              </Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  // =========================================================================
  // MAIN LIST / EMPTY STATE
  // =========================================================================
  return (
    <div className="w-full max-w-[92.5rem] mx-auto px-3 sm:px-4 pt-1.5 pb-8 animate-fade-in">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 mb-3.5">
        <div>
          <h1 className="text-[1.375rem] md:text-2xl font-bold text-slate-900 tracking-tight leading-[1.25]">
            Promociones
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!canManagePromotions && (
            <Badge variant="outline" className="rounded-full bg-slate-50 text-slate-600 px-3 py-1 text-xs">
              Solo lectura · Rol Usuario
            </Badge>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsGuideOpen(true)}
            className="text-xs"
          >
            <MenuPreguntasIcon className="w-4 h-4 text-slate-500" />
            <span>Ver guía</span>
          </Button>
          {canManagePromotions && (
            <Button
              type="button"
              size="sm"
              onClick={() => resetFormState(createEmptyDraft('descuento'), 'step1')}
              className="text-xs"
            >
              <span>Nueva promoción</span>
            </Button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="py-12 flex items-center justify-center">
          <Spinner className="size-8 text-[#164e43]" />
        </div>
      ) : promotions.length === 0 ? (
        /* Empty state matching screenshot */
        <Card className="rounded-xl border-dashed border-slate-300 px-4 sm:px-6 py-7 text-center shadow-none">
          <h2 className="text-base sm:text-lg font-semibold text-slate-900">
            {canManagePromotions ? 'Empieza con una que ya funciona' : 'No hay promociones activas'}
          </h2>
          {!canManagePromotions && (
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Solo un administrador o propietario puede crear o modificar promociones.
            </p>
          )}

          {canManagePromotions && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 max-w-5xl mx-auto mt-4 text-left">
                <button
                  type="button"
                  onClick={() => openTemplate('first_10')}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-[#f0fdf4]/65 hover:border-[#10b981]/60 p-3 transition-all cursor-pointer"
                >
                  <div className="font-bold text-sm text-slate-900 leading-snug">
                    10% de descuento una vez por cliente
                  </div>
                  <p className="hidden md:block text-xs text-slate-500 mt-1.5 leading-snug">
                    Un descuento que cada cliente usa una sola vez.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => openTemplate('two_for_one')}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-[#f0fdf4]/65 hover:border-[#10b981]/60 p-3 transition-all cursor-pointer"
                >
                  <div className="font-bold text-sm text-slate-900 leading-snug">
                    2x1 en un producto
                  </div>
                  <p className="hidden md:block text-xs text-slate-500 mt-1.5 leading-snug">
                    Lleva dos, paga uno. Eliges a qué productos aplica.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => openTemplate('pack_combo')}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-[#f0fdf4]/65 hover:border-[#10b981]/60 p-3 transition-all cursor-pointer"
                >
                  <div className="font-bold text-sm text-slate-900 leading-snug">
                    Pack / Combo de productos
                  </div>
                  <p className="hidden md:block text-xs text-slate-500 mt-1.5 leading-snug">
                    Combina 2 o más productos con un precio especial.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => openTemplate('gift_150')}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-[#f0fdf4]/65 hover:border-[#10b981]/60 p-3 transition-all cursor-pointer"
                >
                  <div className="font-bold text-sm text-slate-900 leading-snug">
                    Regalo en pedidos desde S/ 150
                  </div>
                  <p className="hidden md:block text-xs text-slate-500 mt-1.5 leading-snug">
                    Suma un regalo en pedidos desde ese monto.
                  </p>
                </button>
              </div>

              <Button
                type="button"
                variant="link"
                onClick={() => resetFormState(createEmptyDraft('descuento'), 'step1')}
                className="mt-4 text-sm font-semibold text-slate-900 hover:text-[#164e43]"
              >
                Crear desde cero
              </Button>
            </>
          )}
        </Card>
      ) : (
        /* Populated Management View matching screenshots */
        <div className="space-y-3">
          {/* Segmented filter tabs */}
          <Tabs
            value={statusTab}
            onValueChange={(val) => setStatusTab(val as StatusFilterTab)}
          >
            <TabsList className="inline-flex flex-wrap items-center bg-slate-100/90 p-0.5 rounded-xl gap-0.5 h-auto">
              {(
                [
                  { id: 'todas', label: 'Todas', count: counts.todas },
                  { id: 'activas', label: 'Activas', count: counts.activas },
                  { id: 'programadas', label: 'Programadas', count: counts.programadas },
                  { id: 'pausadas', label: 'Pausadas', count: counts.pausadas },
                ] as const
              ).map((t) => (
                <TabsTrigger
                  key={t.id}
                  value={t.id}
                  asChild
                  className="px-2.5 py-1 rounded-lg text-xs gap-1.5 data-[state=active]:text-slate-900 data-[state=active]:font-semibold"
                >
                  <a
                    href={pathFromState({ tab: 'promociones', promoFilter: t.id })}
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      setStatusTab(t.id);
                    }}
                  >
                    <span>{t.label}</span>
                    <span className="text-xs md:text-[0.6875rem] text-slate-400 tabular-nums">{t.count}</span>
                  </a>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          {/* Search + Tipo + Ordenar */}
          <div className="flex flex-wrap items-center gap-2">
            <InputGroup className="flex-1 min-w-[12.5rem] bg-slate-50/60 focus-within:bg-white">
              <InputGroupAddon align="inline-start">
                <IoSearchOutline className="w-4 h-4 text-slate-400" />
              </InputGroupAddon>
              <InputGroupInput
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar promociones por nombre..."
              />
            </InputGroup>

            {/* Tipo dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className={
                    typeFilter !== 'todos'
                      ? 'border-[#164e43] bg-[#f0fdf4] text-[#164e43] hover:bg-[#dcfce7] hover:text-[#164e43] text-xs sm:text-sm'
                      : 'text-slate-700 text-xs sm:text-sm'
                  }
                >
                  <span>{typeFilter === 'todos' ? 'Tipo' : TYPE_LABELS[typeFilter]}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                {(
                  [
                    { id: 'todos', label: 'Todos los tipos' },
                    { id: 'descuento', label: 'Descuento' },
                    { id: 'por_cantidad', label: 'Por cantidad' },
                    { id: 'regalo_compra', label: 'Regalo con compra' },
                    { id: 'pack', label: 'Pack / Combo' },
                    { id: 'envio_gratis', label: 'Envío gratis' },
                  ] as const
                ).map((opt) => {
                  const selected = typeFilter === opt.id;
                  return (
                    <DropdownMenuItem
                      key={opt.id}
                      onSelect={() => setTypeFilter(opt.id)}
                      className={
                        selected
                          ? 'justify-between bg-[#f0fdf4] text-[#164e43] font-semibold'
                          : 'justify-between'
                      }
                    >
                      <span>{opt.label}</span>
                      {selected && <IoCheckmarkOutline className="w-4 h-4 text-[#164e43]" />}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Ordenar dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="text-slate-700 text-xs sm:text-sm font-medium gap-2"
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
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                {(
                  [
                    { id: 'recent', label: 'Más recientes' },
                    { id: 'name_asc', label: 'Nombre: A a Z' },
                    { id: 'name_desc', label: 'Nombre: Z a A' },
                  ] as const
                ).map((opt) => {
                  const selected = sortMode === opt.id;
                  return (
                    <DropdownMenuItem
                      key={opt.id}
                      onSelect={() => setSortMode(opt.id)}
                      className={
                        selected
                          ? 'justify-between bg-[#f0fdf4] text-[#164e43] font-semibold'
                          : 'justify-between'
                      }
                    >
                      <span>{opt.label}</span>
                      {selected && <IoCheckmarkOutline className="w-4 h-4 text-[#164e43]" />}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Promotion cards */}
          {filteredPromotions.length === 0 ? (
            <Card className="rounded-xl border-slate-200 py-7 px-4 text-center text-sm text-slate-500 shadow-none">
              No se encontraron promociones con los filtros seleccionados.
            </Card>
          ) : (
            <div ref={promoListRef}>
              {(() => {
                const renderPromoCard = (
                  promo: Promotion,
                  virtualOpts?: { index: number; start: number }
                ) => {
                  const status = getPromotionComputedStatus(promo);
                  const statusBadge =
                    status === 'activas'
                      ? { label: 'Activa', cls: 'bg-[#f0fdf4] text-[#164e43] border-emerald-200/70' }
                      : status === 'programadas'
                        ? { label: 'Programada', cls: 'bg-amber-50 text-amber-700 border-amber-200/70' }
                        : { label: 'Pausada', cls: 'bg-slate-100 text-slate-600 border-slate-200' };

                  const cardNode = (
                    <Card
                      key={promo.id}
                      className="rounded-xl border-slate-200 px-3 py-2.5 flex flex-row flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 hover:border-slate-300 transition-colors shadow-none"
                    >
                      {canManagePromotions ? (
                        <button
                          type="button"
                          onClick={() => openEditPromotion(promo)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <span className="w-9 h-9 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
                            {renderTypeIcon(promo.type, 'w-4 h-4')}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-semibold text-slate-900 truncate">
                                {promo.name}
                              </span>
                              {promo.code && (
                                <Badge variant="secondary" className="rounded-md text-xs md:text-[0.6875rem]">
                                  {promo.code}
                                </Badge>
                              )}
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5 truncate">
                              {getRowScopeLabel(promo)}
                            </div>
                          </div>
                        </button>
                      ) : (
                        <div className="flex items-center gap-3 min-w-0 flex-1 text-left">
                          <span className="w-9 h-9 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
                            {renderTypeIcon(promo.type, 'w-4 h-4')}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-semibold text-slate-900 truncate">
                                {promo.name}
                              </span>
                              {promo.code && (
                                <Badge variant="secondary" className="rounded-md text-xs md:text-[0.6875rem]">
                                  {promo.code}
                                </Badge>
                              )}
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5 truncate">
                              {getRowScopeLabel(promo)}
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="flex items-center gap-3 sm:gap-4 shrink-0 ml-auto">
                        <span className="text-xs text-slate-400 hidden sm:inline">
                          {getRowValidityLabel(promo)}
                        </span>

                        <Badge variant="outline" className={`text-xs md:text-[0.6875rem] font-semibold ${statusBadge.cls}`}>
                          {statusBadge.label}
                        </Badge>

                        {canManagePromotions && (
                          <>
                            <Switch
                              checked={promo.isActive}
                              onCheckedChange={(next) => handleToggleActive(promo, next)}
                              aria-label={`Activar o pausar ${promo.name}`}
                            />

                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label="Más acciones"
                                  className="text-slate-400 hover:text-slate-700"
                                >
                                  <VerticalDotsIcon className="w-4 h-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-40">
                                <DropdownMenuItem onSelect={() => openEditPromotion(promo)}>
                                  <IoPencilOutline className="w-3.5 h-3.5 text-slate-500" />
                                  <span>Editar</span>
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => handleDuplicate(promo)}>
                                  <IoCopyOutline className="w-3.5 h-3.5 text-slate-500" />
                                  <span>Duplicar</span>
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  className="text-rose-600 focus:text-rose-600 focus:bg-rose-50"
                                  onSelect={() => handleDelete(promo)}
                                >
                                  <IoTrashOutline className="w-3.5 h-3.5" />
                                  <span>Eliminar</span>
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </>
                        )}
                      </div>
                    </Card>
                  );

                  if (virtualOpts) {
                    return (
                      <div
                        key={promo.id}
                        data-index={virtualOpts.index}
                        ref={promoListVirtualizer.measureElement}
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: '100%',
                          transform: `translateY(${virtualOpts.start - promoListOffsetTop}px)`,
                        }}
                      >
                        {cardNode}
                      </div>
                    );
                  }
                  return cardNode;
                };

                if (shouldVirtualizePromos && promoVirtualItems.length > 0) {
                  return (
                    <div
                      style={{
                        height: `${promoListVirtualizer.getTotalSize()}px`,
                        position: 'relative',
                        width: '100%',
                      }}
                    >
                      {promoVirtualItems.map((vi) => {
                        const promo = filteredPromotions[vi.index];
                        if (!promo) return null;
                        return renderPromoCard(promo, { index: vi.index, start: vi.start });
                      })}
                    </div>
                  );
                }

                const fallbackPromos = shouldVirtualizePromos
                  ? filteredPromotions.slice(0, 20)
                  : filteredPromotions;
                return (
                  <div className="space-y-2">
                    {fallbackPromos.map((promo) => renderPromoCard(promo))}
                  </div>
                );
              })()}
            </div>
          )}

          {/* Cambios recientes (Collapsible) */}
          {history.length > 0 && (
            <Collapsible defaultOpen={false} className="pt-1.5">
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer py-1"
                >
                  <IoChevronForwardOutline className="w-3.5 h-3.5 text-slate-400 transition-transform [[data-state=open]_&]:rotate-90" />
                  <span>Cambios recientes ({Math.min(history.length, 3)})</span>
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent className="pt-2 space-y-1.5 animate-fade-in">
                {history.slice(0, 3).map((entry) => (
                  <Card
                    key={entry.id}
                    className="rounded-xl border-slate-200/85 px-3 py-2 flex flex-row items-center justify-between gap-2.5 shadow-none"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {entry.summary}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {entry.actorLabel} · {formatHistoryTimestamp(entry.createdAt)}
                      </div>
                    </div>

                    {canManagePromotions && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleUndoHistory(entry)}
                        className="shrink-0"
                      >
                        Deshacer
                      </Button>
                    )}
                  </Card>
                ))}
              </CollapsibleContent>
            </Collapsible>
          )}
        </div>
      )}

      {/* Guía modal */}
      <Dialog open={isGuideOpen} onOpenChange={setIsGuideOpen}>
        <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto p-4 sm:p-5 space-y-3">
          <DialogHeader>
            <div className="flex items-center gap-2.5 pr-6">
              <span className="w-8 h-8 rounded-lg bg-[#f0fdf4] text-[#164e43] flex items-center justify-center shrink-0">
                <MenuPreguntasIcon className="w-4 h-4" />
              </span>
              <div>
                <DialogTitle className="text-base font-bold text-slate-900">
                  Guía rápida de Promociones
                </DialogTitle>
                <DialogDescription className="sr-only">
                  Elige el formato ideal para aumentar tu ticket promedio
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-2 text-xs">
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="font-bold text-slate-900">Descuento (% o monto fijo)</div>
              <p className="hidden md:block text-slate-600 mt-0.5">
                Ideal para campañas rápidas, liquidaciones o primera compra con código promocional.
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="font-bold text-slate-900">Por cantidad (2x1, 3x2)</div>
              <p className="hidden md:block text-slate-600 mt-0.5">
                Incentiva a que tus clientes lleven más unidades de tus productos clave.
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="font-bold text-slate-900">Regalo con compra</div>
              <p className="hidden md:block text-slate-600 mt-0.5">
                Premia los pedidos que superan un monto mínimo para elevar el valor por compra.
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="font-bold text-slate-900">Pack / Combo</div>
              <p className="hidden md:block text-slate-600 mt-0.5">
                Agrupa 2 o más productos con un precio especial o descuento al llevarlos juntos.
              </p>
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsGuideOpen(false)}
            >
              Cerrar
            </Button>
            {canManagePromotions && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setIsGuideOpen(false);
                  resetFormState(createEmptyDraft('descuento'), 'step1');
                }}
              >
                Crear promoción
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

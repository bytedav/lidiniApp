import {
  Order,
  OrderItem,
  OrderPaymentCondition,
  OrderStatus,
  OrderWorkflowStage,
  Product,
  Promotion,
  ShippingDeliveryTemplate,
  StoreSettings,
} from '../../types';
import { formatPriceNumber } from '../../utils/formatMoney';
import {
  resolveProductCoverImage,
  resolveSelectedVariantOptionCoverImage,
} from '../../../lib/variantImages';
import { resolveHybridCoverImage, resolveSkuImages } from '../../../lib/variantCombinations';

export type OrderTableTab = 'por-confirmar' | 'pagos-por-validar' | 'en-curso' | 'terminados';
export type OrderBoardTab = 'por-confirmar' | 'en-curso' | 'completados' | 'cancelados';

export interface StageMetadata {
  stage: OrderWorkflowStage;
  label: string;
  shortLabel: string;
  description: string;
  legacyStatus: OrderStatus;
  badgeClass: string;
  dotClass: string;
  boardColumnBgClass: string;
  tab: OrderTableTab;
  boardTab: OrderBoardTab;
}

export const WORKFLOW_STAGE_ORDER: OrderWorkflowStage[] = [
  'en_validacion',
  'en_preparacion',
  'listo_para_envio',
  'enviado',
  'entregado',
  'finalizado',
  'rechazado',
  'cancelado',
];

export const ACTIVE_PROGRESS_STAGES: OrderWorkflowStage[] = [
  'en_validacion',
  'en_preparacion',
  'listo_para_envio',
  'enviado',
  'entregado',
];

export const STAGE_META: Record<OrderWorkflowStage, StageMetadata> = {
  en_validacion: {
    stage: 'en_validacion',
    label: 'En validación',
    shortLabel: 'Nuevo',
    description: 'Requiere la aprobación de la tienda antes de descontar stock.',
    legacyStatus: 'Pendiente',
    badgeClass: 'bg-[#fef5e4] text-[#92400e] border-[#fde68a]',
    dotClass: 'bg-amber-500',
    boardColumnBgClass: 'bg-amber-50/40',
    tab: 'por-confirmar',
    boardTab: 'por-confirmar',
  },
  en_preparacion: {
    stage: 'en_preparacion',
    label: 'En preparación',
    shortLabel: 'En preparación',
    description: 'Pedido aceptado y en preparación. Descuenta stock.',
    legacyStatus: 'Confirmado',
    badgeClass: 'bg-[#eef0ff] text-[#4b55a8] border-[#dfe3ff]',
    dotClass: 'bg-[#5c67c2]',
    boardColumnBgClass: 'bg-[#eef0ff]/45',
    tab: 'en-curso',
    boardTab: 'en-curso',
  },
  listo_para_envio: {
    stage: 'listo_para_envio',
    label: 'Listo para envío',
    shortLabel: 'Listo envío',
    description: 'Empaquetado y listo para ser despachado o entregado.',
    legacyStatus: 'Confirmado',
    badgeClass: 'bg-[#fdf0dc] text-[#9a5b25] border-[#f6dcb6]',
    dotClass: 'bg-[#c97a34]',
    boardColumnBgClass: 'bg-[#fdf0dc]/45',
    tab: 'en-curso',
    boardTab: 'en-curso',
  },
  enviado: {
    stage: 'enviado',
    label: 'Enviado',
    shortLabel: 'Enviado',
    description: 'Despachado en ruta o entregado al courier.',
    legacyStatus: 'Enviado',
    badgeClass: 'bg-[#e0f2fe] text-[#0369a1] border-[#bae6fd]',
    dotClass: 'bg-[#0284c7]',
    boardColumnBgClass: 'bg-[#e0f2fe]/45',
    tab: 'en-curso',
    boardTab: 'en-curso',
  },
  entregado: {
    stage: 'entregado',
    label: 'Entregado',
    shortLabel: 'Entregado',
    description: 'El cliente recibió el pedido satisfactoriamente.',
    legacyStatus: 'Entregado',
    badgeClass: 'bg-[#ebf5c8] text-[#4d6b1a] border-[#d9eb9b]',
    dotClass: 'bg-[#6b8e23]',
    boardColumnBgClass: 'bg-[#ebf5c8]/40',
    tab: 'terminados',
    boardTab: 'completados',
  },
  finalizado: {
    stage: 'finalizado',
    label: 'Finalizado',
    shortLabel: 'Finalizado',
    description: 'Ciclo de venta y postventa cerrado por completo.',
    legacyStatus: 'Entregado',
    badgeClass: 'bg-[#e2f7eb] text-[#166534] border-[#bbf0d0]',
    dotClass: 'bg-[#16a34a]',
    boardColumnBgClass: 'bg-[#e2f7eb]/45',
    tab: 'terminados',
    boardTab: 'completados',
  },
  rechazado: {
    stage: 'rechazado',
    label: 'Rechazado',
    shortLabel: 'Rechazado',
    description: 'Rechazado por la tienda. Devuelve el stock reservado.',
    legacyStatus: 'Rechazado',
    badgeClass: 'bg-[#fde8e8] text-[#9b1c1c] border-[#f8c4c4]',
    dotClass: 'bg-[#dc2626]',
    boardColumnBgClass: 'bg-rose-50/40',
    tab: 'terminados',
    boardTab: 'cancelados',
  },
  cancelado: {
    stage: 'cancelado',
    label: 'Cancelado',
    shortLabel: 'Cancelado',
    description: 'Pedido cancelado. Devuelve el stock descontado.',
    legacyStatus: 'Cancelado',
    badgeClass: 'bg-[#fdf0ef] text-[#a94438] border-[#f2c6c2]',
    dotClass: 'bg-[#b94a3e]',
    boardColumnBgClass: 'bg-[#fdf0ef]/45',
    tab: 'terminados',
    boardTab: 'cancelados',
  },
};

export interface PaymentConditionMeta {
  key: OrderPaymentCondition;
  label: string;
  badgeClass: string;
  dotClass: string;
}

export const FIXED_PAYMENT_CONDITIONS: OrderPaymentCondition[] = [
  'completo',
  'parcial',
  'contra_entrega',
];

export const PAYMENT_CONDITION_META: Record<OrderPaymentCondition, PaymentConditionMeta> = {
  pendiente: {
    key: 'pendiente',
    label: 'Pendiente',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200/80',
    dotClass: 'bg-amber-500',
  },
  parcial: {
    key: 'parcial',
    label: 'Parcial',
    badgeClass: 'bg-slate-100/90 text-slate-800 border-slate-200/80',
    dotClass: 'bg-amber-500',
  },
  completo: {
    key: 'completo',
    label: 'Completo',
    badgeClass: 'bg-slate-100/90 text-slate-800 border-slate-200/80',
    dotClass: 'bg-[#16a34a]',
  },
  por_validar: {
    key: 'por_validar',
    label: 'Pago por validar',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200/80',
    dotClass: 'bg-sky-500',
  },
  contra_entrega: {
    key: 'contra_entrega',
    label: 'Contra entrega',
    badgeClass: 'bg-zinc-100 text-zinc-700 border-zinc-200/90',
    dotClass: 'bg-zinc-400',
  },
};

export const SALES_CHANNELS = [
  'WhatsApp',
  'Tienda física',
  'Teléfono',
  'Instagram',
  'Otro canal',
  'Página web',
] as const;

export const ORDER_ORIGINS = [
  'Manual',
  'Atención de IA',
  'Comprobante',
  'Catálogo web',
  'Caja',
] as const;

const DELIVERY_TEMPLATE_LABELS: Record<ShippingDeliveryTemplate, string> = {
  motorizado: 'Motorizado',
  olva: 'Olva Courier',
  shalom: 'Shalom',
  recojo_tienda: 'Recojo en tienda',
  personalizado: 'Personalizado / Otro',
};

export interface ConfiguredShippingOption {
  label: string;
  cost?: number;
}

export function getConfiguredShippingOptions(settings?: StoreSettings): ConfiguredShippingOption[] {
  const zones = settings?.shippingZones;
  if (!Array.isArray(zones) || zones.length === 0) return [];
  const seen = new Set<string>();
  const out: ConfiguredShippingOption[] = [];

  for (const z of zones) {
    if (!z || z.isActive === false) continue;
    for (const dt of z.deliveryTypes || []) {
      if (!dt || dt.isReady === false) continue;
      const rawLabel = ((dt.customName || '').trim() || DELIVERY_TEMPLATE_LABELS[dt.template] || 'Envío')
        .replace(/\s+/g, ' ')
        .trim();
      const key = rawLabel.toLowerCase();
      if (!rawLabel || seen.has(key)) continue;
      seen.add(key);

      let cost: number | undefined;
      if (dt.costMode === 'gratis') {
        cost = 0;
      } else if (dt.costMode === 'fijo' && dt.fixedCost !== undefined && dt.fixedCost !== '') {
        const parsed = Number(dt.fixedCost);
        if (Number.isFinite(parsed) && parsed >= 0) cost = parsed;
      }
      out.push({ label: rawLabel, cost });
    }
  }
  return out;
}

export function getConfiguredPickupLabel(settings?: StoreSettings): string {
  const zones = settings?.shippingZones;
  if (Array.isArray(zones)) {
    for (const z of zones) {
      if (!z || z.isActive === false) continue;
      for (const dt of z.deliveryTypes || []) {
        if (!dt || dt.isReady === false) continue;
        if (dt.template === 'recojo_tienda') {
          return (dt.customName || '').trim() || DELIVERY_TEMPLATE_LABELS.recojo_tienda;
        }
      }
    }
  }
  return DELIVERY_TEMPLATE_LABELS.recojo_tienda;
}

export function getMergedShippingOptions(settings?: StoreSettings): string[] {
  const configured = getConfiguredShippingOptions(settings).map((c) => c.label);
  const seen = new Set<string>();
  const result: string[] = [];

  for (const label of configured) {
    const clean = label.trim();
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }

  return result;
}

export function getShippingOptionDefaultCost(
  settings: StoreSettings | undefined,
  carrierLabel: string
): number | undefined {
  const key = carrierLabel.trim().toLowerCase();
  if (!key) return undefined;
  const match = getConfiguredShippingOptions(settings).find(
    (c) => c.label.trim().toLowerCase() === key
  );
  return match?.cost;
}

export function getMergedPaymentOptions(settings?: StoreSettings): string[] {
  const candidates: string[] = [];
  const pc = settings?.paymentConfig;

  if (pc) {
    for (const m of pc.manualMethods || []) {
      if (m && m.isActive !== false && m.name?.trim()) {
        candidates.push(m.name.trim());
      }
    }
    if (pc.onlinePaymentEnabled && pc.mercadoPagoConnected) {
      candidates.push('Mercado Pago');
    }
  }

  const seen = new Set<string>();
  const result: string[] = [];
  for (const label of candidates) {
    const clean = label.trim();
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}

export function isMercadoPagoPaymentMethod(method?: string | null): boolean {
  const clean = String(method || '').trim();
  if (!clean) return false;
  return /mercado\s*pago|mercadopago|mercado_pago/i.test(clean);
}

export const REJECTION_REASONS = [
  'Producto agotado',
  'Dirección inválida',
  'Pago inválido',
  'Cliente no respondió',
  'Pedido incorrecto de IA',
  'Pedido duplicado',
  'Otro motivo',
] as const;

export function getOrderDisplayNumber(order: Pick<Order, 'id' | 'orderNumber'>): string {
  const num = (order.orderNumber || '').trim();
  if (num) return num.replace(/^#/, '');
  return String(order.id || '').replace(/^#/, '');
}

export function getEffectiveWorkflowStage(order: Order): OrderWorkflowStage {
  if (order.workflowStage && STAGE_META[order.workflowStage]) {
    return order.workflowStage;
  }
  const st = order.status;
  if (st === 'Pendiente') return 'en_validacion';
  if (st === 'Confirmado' || st === 'Cobrado') return 'en_preparacion';
  if (st === 'Enviado') return 'enviado';
  if (st === 'Entregado') return 'entregado';
  if (st === 'Rechazado') return 'rechazado';
  return 'cancelado';
}

export function getOrderMainTab(order: Order): OrderTableTab {
  return STAGE_META[getEffectiveWorkflowStage(order)].tab;
}

export function getOrderBoardTab(order: Order): OrderBoardTab {
  return STAGE_META[getEffectiveWorkflowStage(order)].boardTab;
}

export function getEffectivePaymentCondition(order: Order): OrderPaymentCondition {
  if (order.paymentCondition && PAYMENT_CONDITION_META[order.paymentCondition]) {
    return order.paymentCondition;
  }
  const lower = `${order.paymentMethod || ''} ${order.notes || ''}`.toLowerCase();
  if (lower.includes('contra entrega') || lower.includes('contraentrega')) return 'contra_entrega';
  if (lower.includes('parcial') || lower.includes('adelanto')) return 'parcial';
  if (lower.includes('validar') || lower.includes('comprobante')) return 'por_validar';
  if (order.status === 'Cobrado' || order.status === 'Entregado') return 'completo';
  return 'pendiente';
}

export function getEffectiveChannel(order: Order): string {
  if (order.salesChannel && order.salesChannel.trim()) return order.salesChannel.trim();
  const raw = `${order.additionalFieldValues?.['Canal'] || ''} ${order.additionalFieldValues?.['Origen'] || ''} ${order.notes || ''}`.toLowerCase();
  if (raw.includes('whatsapp')) return 'WhatsApp';
  if (raw.includes('instagram')) return 'Instagram';
  if (raw.includes('física') || raw.includes('fisica') || raw.includes('caja')) return 'Tienda física';
  if (raw.includes('teléfono') || raw.includes('telefono')) return 'Teléfono';
  if (raw.includes('otro')) return 'Otro canal';
  return 'Página web';
}

export function getEffectiveOrigin(order: Order): string {
  if (order.orderOrigin && order.orderOrigin.trim()) return order.orderOrigin.trim();
  const raw = `${order.additionalFieldValues?.['Origen'] || ''} ${order.notes || ''}`.toLowerCase();
  if (raw.includes('ia') || raw.includes('bot')) return 'Atención de IA';
  if (raw.includes('caja')) return 'Caja';
  if (raw.includes('comprobante')) return 'Comprobante';
  if (raw.includes('manual') || raw.includes('canal:')) return 'Manual';
  return 'Catálogo web';
}

export function getEffectiveCarrier(order: Order): string {
  return (order.shippingCarrier || order.deliveryMethod || '').trim();
}

export function getCurrencySymbol(currency?: string): string {
  if (!currency || currency === 'PEN') return 'S/';
  if (currency === 'USD') return 'US$';
  return currency;
}

export function formatMoney(amount: number | string | null | undefined, currency = 'PEN'): string {
  const num = Number(amount || 0);
  const sym = getCurrencySymbol(currency);
  return `${sym} ${formatPriceNumber(num)}`;
}

export function toOrderYMD(raw?: string | Date | null): string {
  if (!raw) return '';
  const d = raw instanceof Date ? raw : new Date(raw);
  if (!isNaN(d.getTime())) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  const m = String(raw).trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}

export function formatOrderDateShort(order: Pick<Order, 'createdAt' | 'dateStr'>): string {
  const ymd = toOrderYMD(order.createdAt || order.dateStr);
  if (ymd) {
    const [y, m, d] = ymd.split('-');
    return `${d}-${m}-${y}`;
  }
  return order.dateStr ? String(order.dateStr) : '-';
}

export function formatOrderTime(order: Pick<Order, 'createdAt' | 'dateStr'>): string {
  if (order.createdAt) {
    const d = order.createdAt instanceof Date ? order.createdAt : new Date(order.createdAt);
    if (!isNaN(d.getTime())) {
      return d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });
    }
  }
  const m = String(order.dateStr || '').match(/(\d{1,2}:\d{2})/);
  return m ? m[1] : '';
}

export function formatRelativeOrderTime(order: Pick<Order, 'createdAt' | 'dateStr'>): string {
  const ymd = toOrderYMD(order.createdAt || order.dateStr);
  const t = formatOrderTime(order);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const yestDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterday = `${yestDate.getFullYear()}-${String(yestDate.getMonth() + 1).padStart(2, '0')}-${String(yestDate.getDate()).padStart(2, '0')}`;
  if (ymd === today) return `Hoy ${t || ''}`.trim();
  if (ymd === yesterday) return `Ayer ${t || ''}`.trim();
  return `${formatOrderDateShort(order).replace(/-/g, '/')} ${t || ''}`.trim();
}

export function getOrderUnitsCount(order: Pick<Order, 'items'>): number {
  return (order.items || []).reduce((acc, it) => acc + (Number(it.quantity) || 1), 0);
}

export function getPrimaryItemImage(order: Order, products: Product[] = []): string | null {
  for (const item of order.items || []) {
    if (item.imageUrl) return item.imageUrl;
    if (item.productId) {
      const match = products.find((p) => p.id === item.productId);
      if (match) {
        const directSku = item.skuId
          ? (match.skus || []).find((s) => s.id === item.skuId)
          : undefined;
        const directSkuImgs = directSku ? resolveSkuImages(directSku) : [];
        const resolved =
          directSkuImgs[0] ||
          resolveHybridCoverImage(match, item.variantOptionIds) ||
          resolveSelectedVariantOptionCoverImage(match.variants, item.variantOptionIds) ||
          resolveProductCoverImage(match);
        if (resolved) return resolved;
      }
    }
  }
  return null;
}

export function getItemImage(item: OrderItem, products: Product[] = []): string | null {
  if (item.imageUrl) return item.imageUrl;
  if (item.productId) {
    const match = products.find((p) => p.id === item.productId);
    if (match) {
      const directSku = item.skuId
        ? (match.skus || []).find((s) => s.id === item.skuId)
        : undefined;
      const directSkuImgs = directSku ? resolveSkuImages(directSku) : [];
      return (
        directSkuImgs[0] ||
        resolveHybridCoverImage(match, item.variantOptionIds) ||
        resolveSelectedVariantOptionCoverImage(match.variants, item.variantOptionIds) ||
        resolveProductCoverImage(match)
      );
    }
  }
  return null;
}

export function computeItemsSubtotal(items: Array<{ price: number; quantity: number }>): number {
  return items.reduce((acc, it) => acc + (Number(it.price) || 0) * (Number(it.quantity) || 1), 0);
}

export function computePromotionDiscount(
  items: Array<{ productId?: string | null; price: number; quantity: number }>,
  promo: Promotion | null | undefined,
  products: Product[] = []
): number {
  if (!promo || !promo.isActive) return 0;
  const prodCatMap = new Map(products.map((p) => [p.id, p.category]));

  const eligibleItems = items.filter((it) => {
    if (promo.excludedProductIds?.length && it.productId && promo.excludedProductIds.includes(it.productId)) {
      return false;
    }
    if (promo.scope === 'productos_especificos') {
      return Boolean(it.productId && promo.productIds?.includes(it.productId));
    }
    if (promo.tagFilterMode === 'por_categoria' && promo.categoryNames?.length) {
      const cat = it.productId ? prodCatMap.get(it.productId) : undefined;
      return Boolean(cat && promo.categoryNames.includes(cat));
    }
    return true;
  });

  const eligibleSubtotal = computeItemsSubtotal(eligibleItems);
  const eligibleUnits = eligibleItems.reduce((acc, it) => acc + (Number(it.quantity) || 1), 0);
  if (eligibleSubtotal <= 0) return 0;

  if (promo.minPurchase != null && computeItemsSubtotal(items) < promo.minPurchase) {
    return 0;
  }

  let discount = 0;
  if (promo.type === 'descuento') {
    const val = Number(promo.discountValue || 0);
    if (promo.discountMode === 'porcentaje') {
      discount = (eligibleSubtotal * Math.min(100, val)) / 100;
    } else {
      discount = Math.min(eligibleSubtotal, val);
    }
  } else if (promo.type === 'por_cantidad') {
    const buy = Number(promo.buyQuantity || 0);
    const pay = Number(promo.payQuantity || 0);
    if (buy > 0 && pay >= 0 && buy > pay && eligibleUnits >= buy) {
      const groups = Math.floor(eligibleUnits / buy);
      const freeUnits = groups * (buy - pay);
      const avgUnitPrice = eligibleSubtotal / eligibleUnits;
      discount = freeUnits * avgUnitPrice;
    }
  } else if (promo.type === 'pack') {
    const val = Number(promo.discountValue || 0);
    if (val > 0) {
      const requiredProductIds =
        promo.scope === 'productos_especificos' && Array.isArray(promo.productIds)
          ? promo.productIds.filter(Boolean)
          : [];
      if (requiredProductIds.length >= 2) {
        const qtyByProd = new Map<string, number>();
        const sumByProd = new Map<string, number>();
        for (const it of eligibleItems) {
          if (!it.productId) continue;
          const q = Math.max(1, Number(it.quantity) || 1);
          const p = Math.max(0, Number(it.price) || 0);
          qtyByProd.set(it.productId, (qtyByProd.get(it.productId) || 0) + q);
          sumByProd.set(it.productId, (sumByProd.get(it.productId) || 0) + p * q);
        }
        const comboCount = Math.min(
          ...requiredProductIds.map((pid) => qtyByProd.get(pid) || 0)
        );
        if (comboCount >= 1) {
          const comboUnitSum = requiredProductIds.reduce((acc, pid) => {
            const q = qtyByProd.get(pid) || 1;
            const total = sumByProd.get(pid) || 0;
            return acc + total / q;
          }, 0);
          const comboBase = comboUnitSum * comboCount;
          if (promo.discountMode === 'porcentaje') {
            discount = (comboBase * Math.min(100, val)) / 100;
          } else {
            discount = Math.min(comboBase, val * comboCount);
          }
        }
      } else if (eligibleUnits >= 2) {
        if (promo.discountMode === 'porcentaje') {
          discount = (eligibleSubtotal * Math.min(100, val)) / 100;
        } else {
          discount = Math.min(eligibleSubtotal, val);
        }
      }
    }
  }

  if (promo.maxDiscountCap != null && promo.maxDiscountCap > 0) {
    discount = Math.min(discount, Number(promo.maxDiscountCap));
  }

  return Math.max(0, +discount.toFixed(2));
}

export function getNextWorkflowAction(stage: OrderWorkflowStage): {
  nextStage: OrderWorkflowStage;
  buttonLabel: string;
} | null {
  switch (stage) {
    case 'en_validacion':
      return { nextStage: 'en_preparacion', buttonLabel: 'Aceptar pedido' };
    case 'en_preparacion':
      return { nextStage: 'listo_para_envio', buttonLabel: 'Listo para envío' };
    case 'listo_para_envio':
      return { nextStage: 'enviado', buttonLabel: 'Marcar enviado' };
    case 'enviado':
      return { nextStage: 'entregado', buttonLabel: 'Marcar entregado' };
    case 'entregado':
      return { nextStage: 'finalizado', buttonLabel: 'Finalizar' };
    default:
      return null;
  }
}

export function matchesOrderSearchQuery(order: Order, query: string): boolean {
  const q = query.trim().toLowerCase().replace(/^#/, '');
  if (!q) return true;
  const hay = [
    order.id,
    order.orderNumber,
    order.customerName,
    order.customerPhone,
    order.customerEmail,
    order.customerDocNumber,
    order.trackingCode,
    order.shippingCarrier,
    order.deliveryMethod,
    order.billingName,
    order.billingDocNumber,
    ...(order.items || []).map((i) => i.name),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return hay.includes(q);
}

function formatNativeOrderDate(d: Date): string {
  const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
  const day = String(d.getDate()).padStart(2, '0');
  const month = months[d.getMonth()] || 'Nov';
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${day} ${month} - ${hours}:${minutes}hs`;
}

export function formatOrderDate(dateInput: string | Date | undefined): string {
  if (!dateInput) {
    return formatNativeOrderDate(new Date());
  }

  const str = String(dateInput).trim();
  if (/^\d{2}\s+[A-Za-z]{3}\s+-\s+\d{2}:\d{2}hs$/i.test(str)) {
    return str;
  }

  const d = new Date(dateInput);
  if (!isNaN(d.getTime())) {
    return formatNativeOrderDate(d);
  }

  return str;
}


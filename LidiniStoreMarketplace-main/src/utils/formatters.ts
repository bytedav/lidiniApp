import type {
  Store,
  Product,
  ProductWholesaleTier,
  CartItem,
  DaySchedule,
  ShippingDeliveryType,
} from '../types/store.ts';
import { isStoreHostDomain } from './host.ts';

export function getCurrencyFromCountry(country?: string | null): { code: string; symbol: string } {
  const norm = (country || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (norm === 'peru' || norm === 'pe') return { code: 'PEN', symbol: 'S/' };
  if (norm === 'argentina' || norm === 'ar') return { code: 'ARS', symbol: '$' };
  if (norm === 'mexico' || norm === 'mx') return { code: 'MXN', symbol: '$' };
  if (norm === 'colombia' || norm === 'co') return { code: 'COP', symbol: '$' };
  if (norm === 'chile' || norm === 'cl') return { code: 'CLP', symbol: '$' };
  if (norm === 'espana' || norm === 'spain' || norm === 'es') return { code: 'EUR', symbol: '€' };
  if (norm === 'bolivia' || norm === 'bo') return { code: 'BOB', symbol: 'Bs' };
  if (norm === 'paraguay' || norm === 'py') return { code: 'PYG', symbol: '₲' };
  if (norm === 'uruguay' || norm === 'uy') return { code: 'UYU', symbol: '$U' };
  return { code: 'USD', symbol: '$' };
}

export function getCurrencyInfo(
  currency?: string | null,
  country?: string | null
): { code: string; symbol: string } {
  const code = (currency || '').trim().toUpperCase();
  switch (code) {
    case 'PEN':
      return { code: 'PEN', symbol: 'S/' };
    case 'ARS':
      return { code: 'ARS', symbol: '$' };
    case 'MXN':
      return { code: 'MXN', symbol: '$' };
    case 'COP':
      return { code: 'COP', symbol: '$' };
    case 'CLP':
      return { code: 'CLP', symbol: '$' };
    case 'EUR':
      return { code: 'EUR', symbol: '€' };
    case 'BOB':
      return { code: 'BOB', symbol: 'Bs' };
    case 'PYG':
      return { code: 'PYG', symbol: '₲' };
    case 'UYU':
      return { code: 'UYU', symbol: '$U' };
    case 'USD':
      return { code: 'USD', symbol: '$' };
    default:
      return getCurrencyFromCountry(country);
  }
}

export function formatMoney(
  amount: number | string | null | undefined,
  hideDecimals: boolean = false,
  currency: string = 'S/'
): string {
  const num = typeof amount === 'number' ? amount : parseFloat(String(amount || 0));
  if (isNaN(num)) return `${currency} 0`;

  if (currency === '$') {
    // Argentine / standard dollar format with dots for thousands: e.g. $ 75.000,00
    if (hideDecimals) {
      return `$ ${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(num)}`;
    }
    return `$ ${new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(num)}`;
  }

  // Soles or default
  if (hideDecimals) {
    return `${currency} ${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(num))}`;
  }
  return `${currency} ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(num)}`;
}

export interface BusinessStatus {
  isOpen: boolean;
  statusText: string;
  badgeClass: string;
  nextScheduleText?: string;
  todayScheduleText?: string;
  hoursNotice?: string;
}

export function getDiscountPercentage(
  price: number | string | null | undefined,
  previousPrice: number | string | null | undefined
): number | null {
  const p = typeof price === 'string' ? parseFloat(price) : Number(price) || 0;
  const prev = typeof previousPrice === 'string' ? parseFloat(previousPrice) : Number(previousPrice) || 0;
  if (prev > p && p > 0) {
    return Math.round(((prev - p) / prev) * 100);
  }
  return null;
}

export function getWholesaleMinQuantity(
  product?: Pick<Product, 'wholesaleMinQuantity'> | null,
  isWholesaleEnabled: boolean = true
): number {
  if (!isWholesaleEnabled || !product) return 1;
  const raw = Number(product.wholesaleMinQuantity);
  if (!Number.isFinite(raw) || raw <= 1) return 1;
  return Math.trunc(raw);
}

export interface NormalizedWholesaleTier extends Omit<ProductWholesaleTier, 'unitPrice'> {
  unitPrice: number;
}

export function getSortedWholesaleTiers(
  product?: Pick<Product, 'wholesaleTiers'> | null,
  isWholesaleEnabled: boolean = true
): NormalizedWholesaleTier[] {
  if (!isWholesaleEnabled || !product || !Array.isArray(product.wholesaleTiers)) {
    return [];
  }

  return product.wholesaleTiers
    .map((tier) => {
      const minQuantity = Math.trunc(Number(tier.minQuantity));
      const unitPrice =
        typeof tier.unitPrice === 'string' ? parseFloat(tier.unitPrice) : Number(tier.unitPrice);
      return {
        ...tier,
        minQuantity,
        unitPrice,
      };
    })
    .filter(
      (tier) =>
        Number.isFinite(tier.minQuantity) &&
        tier.minQuantity >= 1 &&
        Number.isFinite(tier.unitPrice) &&
        tier.unitPrice >= 0
    )
    .sort((a, b) => a.minQuantity - b.minQuantity || (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

export function getEffectiveProductBasePrice(
  product: Pick<Product, 'price' | 'wholesaleTiers'> | null | undefined,
  effectiveQuantity: number,
  isWholesaleEnabled: boolean = true
): {
  basePrice: number;
  retailPrice: number;
  activeTier: NormalizedWholesaleTier | null;
} {
  const rawRetail = product?.price;
  const parsedRetail =
    typeof rawRetail === 'string' ? parseFloat(rawRetail) : Number(rawRetail || 0);
  const retailPrice = Number.isFinite(parsedRetail) ? parsedRetail : 0;

  const tiers = getSortedWholesaleTiers(product, isWholesaleEnabled);
  if (tiers.length === 0) {
    return { basePrice: retailPrice, retailPrice, activeTier: null };
  }

  let matchedTier: NormalizedWholesaleTier | null = null;
  for (const tier of tiers) {
    if (effectiveQuantity >= tier.minQuantity) {
      matchedTier = tier;
    }
  }

  return {
    basePrice: matchedTier ? matchedTier.unitPrice : retailPrice,
    retailPrice,
    activeTier: matchedTier,
  };
}

export function checkBusinessHours(
  schedules?: DaySchedule[],
  hasBusinessHours: boolean = false,
  _timezone: string = 'America/Lima'
): BusinessStatus {
  if (!hasBusinessHours || !schedules || schedules.length === 0) {
    return {
      isOpen: true,
      statusText: 'Abierto ahora',
      badgeClass: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60',
    };
  }

  const daysOfWeekSpanish = [
    'Domingo',
    'Lunes',
    'Martes',
    'Miercoles',
    'Jueves',
    'Viernes',
    'Sabado',
  ];

  const now = new Date();
  let currentDayOfWeek = now.getDay();
  let dayName = daysOfWeekSpanish[currentDayOfWeek];
  let currentHours = now.getHours();
  let currentMinutes = now.getMinutes();

  try {
    const formatter = new Intl.DateTimeFormat('es-PE', {
      timeZone: _timezone || 'America/Lima',
      weekday: 'long',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(now);
    const weekdayPart = parts.find((p) => p.type === 'weekday');
    const hourPart = parts.find((p) => p.type === 'hour');
    const minutePart = parts.find((p) => p.type === 'minute');

    if (weekdayPart) {
      const normalized = weekdayPart.value
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      const map: Record<string, string> = {
        domingo: 'Domingo',
        lunes: 'Lunes',
        martes: 'Martes',
        miercoles: 'Miercoles',
        jueves: 'Jueves',
        viernes: 'Viernes',
        sabado: 'Sabado',
      };
      if (map[normalized]) {
        dayName = map[normalized];
        currentDayOfWeek = daysOfWeekSpanish.indexOf(dayName);
      }
    }
    if (hourPart) currentHours = parseInt(hourPart.value, 10) % 24;
    if (minutePart) currentMinutes = parseInt(minutePart.value, 10);
  } catch {
    // fallback to local time
  }

  const currentMinutesTotal = currentHours * 60 + currentMinutes;

  const findScheduleForDay = (targetIdx: number): DaySchedule | undefined => {
    const targetName = daysOfWeekSpanish[targetIdx]
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    return schedules.find((s) => {
      if (s.dayOfWeek !== undefined && s.dayOfWeek !== null) {
        if (Number(s.dayOfWeek) === targetIdx) return true;
      }
      if (s.day) {
        const sDayNorm = s.day.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (sDayNorm === targetName) return true;
      }
      return false;
    });
  };

  const parseMinutes = (timeStr: string): number => {
    const [h, m] = timeStr.split(':').map(Number);
    return (isNaN(h) ? 0 : h) * 60 + (isNaN(m) ? 0 : m);
  };

  const formatRangesList = (ranges?: DaySchedule['ranges']): string => {
    if (!ranges || ranges.length === 0) return '';
    return ranges
      .map((r) => `de ${r.open || r.openTime || '00:00'} a ${r.close || r.closeTime || '23:59'}`)
      .join(' y ');
  };

  const formatRangesCompact = (ranges?: DaySchedule['ranges']): string => {
    if (!ranges || ranges.length === 0) return '';
    return ranges
      .map((r) => `${r.open || r.openTime || '00:00'} - ${r.close || r.closeTime || '23:59'}`)
      .join(', ');
  };

  // 1. Check if we are still inside a cross-midnight shift from yesterday (e.g., 18:00 - 02:00)
  const yesterdayIdx = (currentDayOfWeek + 6) % 7;
  const yesterdaySchedule = findScheduleForDay(yesterdayIdx);
  if (
    yesterdaySchedule &&
    yesterdaySchedule.mode !== 'cerrado' &&
    yesterdaySchedule.isOpen !== false &&
    yesterdaySchedule.ranges &&
    yesterdaySchedule.ranges.length > 0
  ) {
    for (const range of yesterdaySchedule.ranges) {
      const openVal = range.open || range.openTime || '00:00';
      const closeVal = range.close || range.closeTime || '23:59';
      const openTotal = parseMinutes(openVal);
      const closeTotal = parseMinutes(closeVal);

      if (closeTotal < openTotal && currentMinutesTotal <= closeTotal) {
        return {
          isOpen: true,
          statusText: `Abierto hasta las ${closeVal}`,
          badgeClass: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60',
          todayScheduleText: `De ${openVal} a ${closeVal}`,
        };
      }
    }
  }

  const todaySchedule = findScheduleForDay(currentDayOfWeek);

  // If the day row does not exist in day_schedules, do not assume closed
  if (!todaySchedule) {
    return {
      isOpen: true,
      statusText: 'Abierto ahora',
      badgeClass: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60',
    };
  }

  if (todaySchedule.mode === 'cerrado' || todaySchedule.isOpen === false) {
    const rangesList = formatRangesList(todaySchedule.ranges);
    const hoursNotice = rangesList
      ? `Actualmente cerrado. Nuestro horario de hoy es ${rangesList}.`
      : 'Actualmente cerrado hoy.';

    return {
      isOpen: false,
      statusText: 'Cerrado hoy',
      badgeClass: 'text-rose-700 bg-rose-50 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60',
      nextScheduleText: 'Consulta nuestros horarios de atención regular.',
      hoursNotice,
      todayScheduleText: rangesList ? rangesList.charAt(0).toUpperCase() + rangesList.slice(1) : 'Cerrado',
    };
  }

  if (todaySchedule.mode === 'abierto_24h') {
    return {
      isOpen: true,
      statusText: 'Abierto 24 horas',
      badgeClass: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60',
      todayScheduleText: 'Abierto las 24 horas',
    };
  }

  if (todaySchedule.ranges && todaySchedule.ranges.length > 0) {
    for (const range of todaySchedule.ranges) {
      const openVal = range.open || range.openTime || '00:00';
      const closeVal = range.close || range.closeTime || '23:59';
      const openTotal = parseMinutes(openVal);
      const closeTotal = parseMinutes(closeVal);

      const isWithinRange =
        closeTotal < openTotal
          ? currentMinutesTotal >= openTotal || currentMinutesTotal <= closeTotal
          : currentMinutesTotal >= openTotal && currentMinutesTotal <= closeTotal;

      if (isWithinRange) {
        return {
          isOpen: true,
          statusText: `Abierto hoy hasta las ${closeVal}`,
          badgeClass: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60',
          todayScheduleText: `De ${openVal} a ${closeVal}`,
        };
      }
    }

    const rangesList = formatRangesList(todaySchedule.ranges);
    const rangesCompact = formatRangesCompact(todaySchedule.ranges);
    return {
      isOpen: false,
      statusText: 'Cerrado en este momento',
      badgeClass: 'text-amber-700 bg-amber-50 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60',
      nextScheduleText: `Horario: ${rangesCompact}`,
      todayScheduleText: rangesList ? rangesList.charAt(0).toUpperCase() + rangesList.slice(1) : 'Cerrado',
      hoursNotice: `Actualmente cerrado. Nuestro horario de hoy es ${rangesList}.`,
    };
  }

  return {
    isOpen: true,
    statusText: 'Abierto ahora',
    badgeClass: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60',
  };
}

export function cleanPhoneNumber(phone: string): string {
  // Cleans spaces, dashes, parentheses
  let cleaned = phone.replace(/[^0-9+]/g, '');
  if (!cleaned.startsWith('+') && !cleaned.startsWith('51') && cleaned.length === 9) {
    // Default Peru country code if standard 9-digit mobile
    cleaned = '51' + cleaned;
  }
  return cleaned.replace('+', '');
}

export function getDeliveryTypeLabel(dt?: Pick<ShippingDeliveryType, 'template' | 'customName'> | null): string {
  if (!dt) return '';
  if (dt.customName && dt.customName.trim()) return dt.customName.trim();
  switch (dt.template) {
    case 'motorizado':
      return 'Envío motorizado';
    case 'olva':
      return 'Olva Courier';
    case 'shalom':
      return 'Shalom';
    case 'recojo_tienda':
      return 'Recojo en tienda';
    case 'personalizado':
      return 'Envío personalizado';
    default:
      return '';
  }
}

export function getShippingCostDisplay(
  dt: ShippingDeliveryType | null | undefined,
  subtotal: number,
  hideDecimals: boolean = false,
  currencySymbol: string = 'S/'
): { numericCost: number; label: string } {
  if (!dt) return { numericCost: 0, label: '' };

  if (dt.costMode === 'gratis') {
    return { numericCost: 0, label: 'Sin cargo' };
  }

  if (dt.costMode === 'fijo') {
    const freeFrom = dt.freeShippingFrom ? parseFloat(String(dt.freeShippingFrom)) : NaN;
    if (!isNaN(freeFrom) && freeFrom > 0 && subtotal >= freeFrom) {
      return { numericCost: 0, label: 'Sin cargo' };
    }
    const fixed = dt.fixedCost ? parseFloat(String(dt.fixedCost)) : 0;
    const cost = isNaN(fixed) ? 0 : Math.max(0, fixed);
    return {
      numericCost: cost,
      label: cost === 0 ? 'Sin cargo' : formatMoney(cost, hideDecimals, currencySymbol),
    };
  }

  if (dt.costMode === 'rango') {
    const min = dt.minCost ? parseFloat(String(dt.minCost)) : NaN;
    const max = dt.maxCost ? parseFloat(String(dt.maxCost)) : NaN;
    if (!isNaN(min) && !isNaN(max)) {
      return {
        numericCost: 0,
        label: `${formatMoney(min, hideDecimals, currencySymbol)} - ${formatMoney(max, hideDecimals, currencySymbol)}`,
      };
    }
    if (!isNaN(min)) {
      return { numericCost: 0, label: `Desde ${formatMoney(min, hideDecimals, currencySymbol)}` };
    }
    return { numericCost: 0, label: 'A coordinar' };
  }

  // transportista
  return {
    numericCost: 0,
    label: dt.carrierReference?.trim() || 'A coordinar',
  };
}

export interface TicketParams {
  store: Store;
  orderId: string;
  customerName?: string | null;
  customerPhone?: string | null;
  customerEmail?: string | null;
  deliveryMethod?: string | null;
  shippingZoneName?: string | null;
  shippingAddress?: string | null;
  paymentMethod?: string | null;
  notes?: string | null;
  items: CartItem[];
  subtotal: number;
  deliveryCost: number;
  deliveryCostLabel?: string | null;
  discount: number;
  promotionName?: string | null;
  gifts?: string[];
  total: number;
  customFields?: Record<string, string>;
  trackingUrl?: string;
}

export function buildWhatsAppTicket(params: TicketParams): string {
  const {
    store,
    orderId,
    customerName,
    customerPhone,
    customerEmail,
    deliveryMethod,
    shippingZoneName,
    shippingAddress,
    paymentMethod,
    notes,
    items,
    subtotal,
    deliveryCost,
    deliveryCostLabel,
    discount,
    promotionName,
    gifts,
    total,
    customFields,
    trackingUrl,
  } = params;

  const { code: currency, symbol: currencySymbol } = getCurrencyInfo(store.currency, store.country);

  let msg = `*NUEVO PEDIDO #${orderId}*\n`;
  if (customerName && customerName.trim()) {
    msg += `*Cliente:* ${customerName.trim()}\n`;
  }
  if (customerPhone && customerPhone.trim()) {
    msg += `*Teléfono:* ${customerPhone.trim()}\n`;
  }
  if (customerEmail && customerEmail.trim()) {
    msg += `*Email:* ${customerEmail.trim()}\n`;
  }
  if (shippingZoneName && shippingZoneName.trim()) {
    msg += `*Zona:* ${shippingZoneName.trim()}\n`;
  }
  if (deliveryMethod && deliveryMethod.trim()) {
    msg += `*Método de entrega:* ${deliveryMethod.trim()}\n`;
  }
  if (shippingAddress && shippingAddress.trim()) {
    msg += `*Dirección:* ${shippingAddress.trim()}\n`;
  }
  if (paymentMethod && paymentMethod.trim()) {
    msg += `*Pago:* ${paymentMethod.trim()}\n`;
  }
  msg += '\n';

  // Custom fields if any
  if (customFields && Object.keys(customFields).length > 0) {
    Object.entries(customFields).forEach(([key, val]) => {
      if (val && String(val).trim()) {
        msg += `*${key}:* ${val}\n`;
      }
    });
    msg += '\n';
  }

  const fmtAmt = (val: number) =>
    new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number.isFinite(val) ? val : 0);

  msg += `*DETALLE DEL PEDIDO:*\n`;
  items.forEach((it) => {
    msg += `• ${it.quantity}x ${it.product.name} - ${currencySymbol} ${fmtAmt(it.totalPrice)}\n`;
    if (it.selectedOptions && it.selectedOptions.length > 0) {
      const opts = it.selectedOptions.map((o) => `${o.variantTitle}: ${o.optionName}`).join(', ');
      msg += `  _(Variantes: ${opts})_\n`;
    }
    if (it.notes && it.notes.trim()) {
      msg += `  _(Nota: ${it.notes.trim()})_\n`;
    }
  });

  if (gifts && gifts.length > 0) {
    gifts.forEach((gift) => {
      if (gift.trim()) {
        msg += `🎁 *Regalo incluido:* ${gift.trim()}\n`;
      }
    });
  }

  const showShippingLine = Boolean(deliveryMethod && deliveryMethod.trim()) && (deliveryCost > 0 || Boolean(deliveryCostLabel));

  if (showShippingLine || discount > 0) {
    msg += `\n*Subtotal:* ${currencySymbol} ${fmtAmt(subtotal)}\n`;
    if (showShippingLine) {
      msg += `*Costo de envío:* ${deliveryCost > 0 ? `${currencySymbol} ${fmtAmt(deliveryCost)}` : deliveryCostLabel}\n`;
    }
    if (discount > 0) {
      msg += `*Descuento${promotionName ? ` (${promotionName})` : ''}:* -${currencySymbol} ${fmtAmt(discount)}\n`;
    }
  }

  msg += `\n*TOTAL:* ${currencySymbol} ${fmtAmt(total)} ${currency}\n\n`;

  if (notes && notes.trim()) {
    msg += `*Notas:* ${notes.trim()}\n\n`;
  }

  const finalTrackingUrl = trackingUrl || `https://orders.lidini.com/?id=${orderId}`;
  msg += `*Rastreo en vivo:* ${finalTrackingUrl}`;

  return msg;
}

export function buildWhatsAppUrl(phone: string, text: string): string {
  const cleanPhone = cleanPhoneNumber(phone);
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
}

/**
 * Generates a unique random order ID with format ORD-XXXXXXXX
 */
export function generateOrderId(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(8);
      crypto.getRandomValues(bytes);
      for (let i = 0; i < bytes.length; i++) {
        suffix += alphabet[bytes[i] % alphabet.length];
      }
      return `ORD-${suffix}`;
    }
  } catch {
    // fallback to Math.random
  }
  for (let i = 0; i < 8; i++) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `ORD-${suffix}`;
}

/**
 * Converts text into URL-friendly slug
 */
export function slugify(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w-]+/g, '')
    .replace(/--+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Builds the canonical shareable URL for a product
 * Formats supported:
 * - Direct ID: lidini.com/[storeSlug]/[productId]
 * - Descriptive: lidini.com/[storeSlug]/[nombre-producto]-[productId]?category=[nombre categoria]
 */
export function getProductShareUrl(
  storeSlug: string,
  product: { id: string; name: string; categoryName?: string },
  _categoryName?: string,
  useDescriptive: boolean = false
): string {
  const origin = window.location.origin;
  const hostScoped = isStoreHostDomain(window.location.hostname);
  const basePath = hostScoped ? origin : `${origin}/${encodeURIComponent(storeSlug)}`;
  if (!useDescriptive) {
    return `${basePath}/${encodeURIComponent(product.id)}`;
  }
  const prodSlug = slugify(product.name);
  const itemSegment = prodSlug ? `${prodSlug}-${product.id}` : product.id;
  return `${basePath}/${itemSegment}`;
}

/**
 * Builds the canonical shareable URL for a category
 * e.g., lidini.com/[storeSlug]/[nombre categoria] or store.lidini.com/[nombre categoria]
 */
export function getCategoryShareUrl(storeSlug: string, categoryName: string): string {
  const origin = window.location.origin;
  const hostScoped = isStoreHostDomain(window.location.hostname);
  const basePath = hostScoped ? origin : `${origin}/${encodeURIComponent(storeSlug)}`;
  return `${basePath}/${encodeURIComponent(slugify(categoryName))}`;
}

/**
 * Safe clipboard copy with fallback
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (err) {
    console.warn('Clipboard write failed, attempting execCommand fallback:', err);
  }

  try {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.left = '-999999px';
    textArea.style.top = '-999999px';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    const successful = document.execCommand('copy');
    document.body.removeChild(textArea);
    return successful;
  } catch (err) {
    console.error('Fallback copy failed:', err);
    return false;
  }
}

/**
 * Normalizes the database 'productType' field into standard enum:
 * 'disponible' | 'sin_stock' | 'promocional' | 'a_consultar' | 'variante' | 'oculto'
 */
export type NormalizedProductType =
  | 'disponible'
  | 'sin_stock'
  | 'promocional'
  | 'a_consultar'
  | 'variante'
  | 'oculto';

export function normalizeProductType(type?: string | null): NormalizedProductType {
  if (!type) return 'disponible';
  const clean = type.trim().toLowerCase().replace(/:$/, '').replace(/[\s-]+/g, '_');
  if (clean.includes('oculto')) return 'oculto';
  if (clean.includes('sin_stock') || clean.includes('sinstock') || clean.includes('agotado')) return 'sin_stock';
  if (clean.includes('promocion') || clean.includes('promo')) return 'promocional';
  if (clean.includes('consultar')) return 'a_consultar';
  if (clean.includes('variante')) return 'variante';
  return 'disponible';
}

export function isProductHidden(type?: string | null): boolean {
  return normalizeProductType(type) === 'oculto';
}

export function isProductVariant(type?: string | null): boolean {
  return normalizeProductType(type) === 'variante';
}

export function isProductUnavailable(product: {
  productType?: string | null;
  isAvailable?: boolean;
  isArchived?: boolean | null;
}): boolean {
  if (product.isArchived) return true;
  const normalizedType = normalizeProductType(product.productType);
  if (normalizedType === 'variante' || normalizedType === 'a_consultar') {
    return false;
  }
  return product.isAvailable === false;
}

export function isOptionOutOfStock(option: {
  hasStock?: boolean;
  manageStock?: boolean;
  stockQuantity?: number | null;
}): boolean {
  if (option.manageStock === false) {
    return false;
  }
  if (option.manageStock === true) {
    if (option.hasStock === false) return true;
    if (option.stockQuantity !== null && option.stockQuantity !== undefined) {
      return option.stockQuantity <= 0;
    }
    return false;
  }
  if (option.stockQuantity !== null && option.stockQuantity !== undefined) {
    if (option.stockQuantity <= 0) return true;
    if (option.hasStock === false) return true;
  }
  return false;
}

export function isProductOutOfStock(product: {
  productType?: string | null;
  hasStock?: boolean;
  manageStock?: boolean | null;
  stockQuantity?: number | null;
  variants?: Array<{
    isRequired?: boolean;
    options?: Array<{
      visible?: boolean;
      hasStock?: boolean;
      manageStock?: boolean;
      stockQuantity?: number | null;
    }>;
  }>;
}): boolean {
  // 1. Explicit productType set to 'Sin stock:' in database
  if (normalizeProductType(product.productType) === 'sin_stock') {
    return true;
  }

  // 2. When stock tracking is explicitly enabled (manageStock === true)
  if (product.manageStock === true) {
    if (product.hasStock === false) {
      return true;
    }
    if (product.stockQuantity !== null && product.stockQuantity !== undefined) {
      return product.stockQuantity <= 0;
    }
  }

  // 3. Fallback when stockQuantity is explicitly tracked and depleted
  if (product.stockQuantity !== null && product.stockQuantity !== undefined && product.manageStock !== false) {
    return product.stockQuantity <= 0;
  }

  // 4. For products with required variants, if every visible option in a required variant is out of stock
  if (Array.isArray(product.variants) && product.variants.length > 0) {
    const allRequiredOptionsOut = product.variants.some((v) => {
      if (!v.isRequired) return false;
      const visibleOptions = (v.options || []).filter((o) => o.visible !== false);
      return visibleOptions.length > 0 && visibleOptions.every((o) => isOptionOutOfStock(o));
    });
    if (allRequiredOptionsOut) {
      return true;
    }
  }

  return false;
}

export function isProductConsultation(type?: string | null): boolean {
  return normalizeProductType(type) === 'a_consultar';
}

export function isProductPromotional(product: {
  productType?: string | null;
}): boolean {
  return normalizeProductType(product.productType) === 'promocional';
}

export function stripDescriptionLinks(text?: string | null): string {
  if (!text || typeof text !== 'string') return '';
  return text
    .replace(/(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"')\]\}]+/gi, '')
    .replace(
      /(^|\s)(?:youtu\.be|youtube\.com|m\.youtube\.com|bit\.ly|tinyurl\.com|wa\.me|t\.me|linktr\.ee|instagram\.com|tiktok\.com|facebook\.com|fb\.watch|drive\.google\.com|docs\.google\.com)\/[^\s<>"')\]\}]+/gi,
      '$1'
    )
    .replace(/\(\s*\)|\[\s*\]/g, '')
    .replace(/^[ \t]+|[ \t]+$/gm, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function getProductPrimaryImage(
  product?: Pick<Product, 'images' | 'variants'> | null
): string | null {
  if (!product) return null;
  if (Array.isArray(product.images)) {
    const firstMain = product.images.find((u) => typeof u === 'string' && u.trim().length > 0);
    if (firstMain) return firstMain;
  }
  if (Array.isArray(product.variants)) {
    for (const variant of product.variants) {
      for (const opt of variant.options || []) {
        if (opt.visible !== false && opt.imageUrl && opt.imageUrl.trim()) {
          return opt.imageUrl;
        }
      }
    }
  }
  return null;
}

export function getProductDisplayImages(
  product?: Pick<Product, 'images' | 'variants'> | null
): string[] {
  if (!product) return [];
  const base = Array.isArray(product.images)
    ? product.images.filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
    : [];
  const seen = new Set(base);
  for (const variant of product.variants || []) {
    for (const opt of variant.options || []) {
      if (opt.visible !== false && opt.imageUrl && opt.imageUrl.trim() && !seen.has(opt.imageUrl)) {
        seen.add(opt.imageUrl);
        base.push(opt.imageUrl);
      }
    }
  }
  return base;
}



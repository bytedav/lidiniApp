import React, { createContext, useContext, useEffect, useState, useMemo, useCallback } from 'react';
import {
  Product,
  CartItem,
  SelectedOptionDetail,
  Promotion,
  Store,
  StoreManualPaymentMethod,
  ShippingZone,
  ShippingDeliveryType,
} from '../types/store';
import {
  isProductOutOfStock,
  isOptionOutOfStock,
  isProductUnavailable,
  getCurrencyInfo,
  formatMoney,
  checkBusinessHours,
  getShippingCostDisplay,
  getWholesaleMinQuantity,
  getEffectiveProductBasePrice,
} from '../utils/formatters';
import {
  validateStorePromotion,
  calculatePromotionDiscount,
  evaluateAutomaticPromotions,
} from '../services/api';

export interface SelectedPaymentOption {
  id: string;
  name: string;
  instructions: string;
  category: string;
  isOnline?: boolean;
  manualMethod?: StoreManualPaymentMethod;
}

interface CartContextType {
  items: CartItem[];
  addItem: (
    product: Product,
    quantity: number,
    selectedOptions: SelectedOptionDetail[],
    notes?: string
  ) => void;
  updateQuantity: (cartItemId: string, delta: number) => void;
  removeItem: (cartItemId: string) => void;
  clearCart: () => void;
  shippingZones: ShippingZone[];
  selectedZoneId: string;
  setSelectedZoneId: (zoneId: string) => void;
  selectedZone: ShippingZone | null;
  selectedDeliveryTypeId: string;
  setSelectedDeliveryTypeId: (deliveryTypeId: string) => void;
  selectedDeliveryType: ShippingDeliveryType | null;
  paymentOptions: SelectedPaymentOption[];
  selectedPaymentOption: SelectedPaymentOption | null;
  setSelectedPaymentOption: (opt: SelectedPaymentOption | null) => void;
  promotion: Promotion | null;
  applyPromotionCode: (code: string) => Promise<{ success: boolean; message: string }>;
  removePromotion: () => void;
  appliedAutoPromotions: Promotion[];
  earnedGifts: Promotion[];
  autoDiscountAmount: number;
  codeDiscountAmount: number;
  subtotal: number;
  discountAmount: number;
  deliveryCost: number;
  deliveryCostLabel: string;
  freeShippingProgress: { threshold: number; remaining: number; reached: boolean } | null;
  totalAmount: number;
  itemCount: number;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  isCheckoutOpen: boolean;
  setIsCheckoutOpen: (open: boolean) => void;
  minGeneral: number;
  minPickup: number;
  minDelivery: number;
  minOrderWarning: string | null;
  isStoreClosed: boolean;
  closedNotice: string | null;
  canOpenCheckout: boolean;
  canCheckout: boolean;
  lastAddedTimestamp: number;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export const CartProvider: React.FC<{
  store?: Store;
  routeSlug?: string;
  children: React.ReactNode;
}> = ({ store, routeSlug, children }) => {
  const storeKeySlug = (store?.username || routeSlug || '').trim().toLowerCase() || null;
  const storageKey = storeKeySlug ? `lidini_cart_${storeKeySlug}` : null;
  const currencySymbol = getCurrencyInfo(store?.currency, store?.country).symbol;
  const hideDecimals = Boolean(store?.hideDecimals);
  const isWholesaleEnabled = store?.moduleMayoristas !== false;

  const [items, setItems] = useState<CartItem[]>([]);
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);

  const [selectedZoneId, setSelectedZoneId] = useState<string>('');
  const [selectedDeliveryTypeId, setSelectedDeliveryTypeId] = useState<string>('');
  const [selectedPaymentOption, setSelectedPaymentOption] = useState<SelectedPaymentOption | null>(null);
  const [promotion, setPromotion] = useState<Promotion | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [lastAddedTimestamp, setLastAddedTimestamp] = useState(0);

  // Active shipping zones from DB (already filtered for isActive and having at least one isReady deliveryType)
  const shippingZones = useMemo<ShippingZone[]>(() => {
    return (store?.shippingZones || []).filter(
      (z) => z.isActive && z.deliveryTypes && z.deliveryTypes.some((dt) => dt.isReady)
    );
  }, [store?.shippingZones]);

  // Reconcile selectedZoneId against live DB shippingZones
  useEffect(() => {
    if (shippingZones.length === 0) {
      if (selectedZoneId) setSelectedZoneId('');
      return;
    }
    const found = shippingZones.find((z) => z.id === selectedZoneId);
    if (!found) {
      // Con una sola zona se asigna sola; con varias, el cliente debe elegirla.
      if (shippingZones.length === 1) {
        setSelectedZoneId(shippingZones[0].id);
      } else if (selectedZoneId) {
        setSelectedZoneId('');
      }
    }
  }, [shippingZones, selectedZoneId]);

  const selectedZone = useMemo<ShippingZone | null>(() => {
    if (shippingZones.length === 0) return null;
    const found = shippingZones.find((z) => z.id === selectedZoneId);
    if (found) return found;
    return shippingZones.length === 1 ? shippingZones[0] : null;
  }, [shippingZones, selectedZoneId]);

  const availableDeliveryTypes = useMemo<ShippingDeliveryType[]>(() => {
    if (!selectedZone) return [];
    return (selectedZone.deliveryTypes || []).filter((dt) => dt.isReady);
  }, [selectedZone]);

  // Reconcile selectedDeliveryTypeId against selectedZone's ready deliveryTypes
  useEffect(() => {
    if (availableDeliveryTypes.length === 0) {
      if (selectedDeliveryTypeId) setSelectedDeliveryTypeId('');
      return;
    }
    const found = availableDeliveryTypes.find((dt) => dt.id === selectedDeliveryTypeId);
    if (!found) {
      setSelectedDeliveryTypeId(availableDeliveryTypes[0].id);
    }
  }, [availableDeliveryTypes, selectedDeliveryTypeId]);

  const selectedDeliveryType = useMemo<ShippingDeliveryType | null>(() => {
    if (availableDeliveryTypes.length === 0) return null;
    return (
      availableDeliveryTypes.find((dt) => dt.id === selectedDeliveryTypeId) ||
      availableDeliveryTypes[0] ||
      null
    );
  }, [availableDeliveryTypes, selectedDeliveryTypeId]);

  // Payment options strictly from DB (store_manual_payment_methods + store_payment_configs)
  const paymentOptions = useMemo<SelectedPaymentOption[]>(() => {
    const list: SelectedPaymentOption[] = [];
    if (store?.paymentConfig?.onlinePaymentEnabled && store.paymentConfig.mercadoPagoConnected) {
      list.push({
        id: 'online_mercadopago',
        name: 'Mercado Pago',
        instructions: '',
        category: 'Pago en línea',
        isOnline: true,
      });
    }
    for (const pm of store?.manualPaymentMethods || []) {
      if (!pm.isActive) continue;
      list.push({
        id: pm.id,
        name: pm.name,
        instructions: pm.instructions || '',
        category: pm.category || 'Otro',
        isOnline: false,
        manualMethod: pm,
      });
    }
    return list;
  }, [store?.paymentConfig, store?.manualPaymentMethods]);

  // Reconcile selectedPaymentOption against live DB paymentOptions
  useEffect(() => {
    if (paymentOptions.length === 0) {
      if (selectedPaymentOption) setSelectedPaymentOption(null);
      return;
    }
    if (selectedPaymentOption) {
      const liveOpt = paymentOptions.find((opt) => opt.id === selectedPaymentOption.id);
      if (!liveOpt) {
        setSelectedPaymentOption(paymentOptions[0]);
      } else if (JSON.stringify(liveOpt) !== JSON.stringify(selectedPaymentOption)) {
        setSelectedPaymentOption(liveOpt);
      }
    } else {
      setSelectedPaymentOption(paymentOptions[0]);
    }
  }, [paymentOptions, selectedPaymentOption]);

  // Hydrate cart items from localStorage once the store slug is known
  useEffect(() => {
    if (!storageKey) return;
    if (hydratedKey === storageKey) return;

    try {
      const raw =
        localStorage.getItem(storageKey) ??
        (store?.username ? localStorage.getItem(`lidini_cart_${store.username}`) : null);
      const parsed = raw ? JSON.parse(raw) : [];
      setItems(Array.isArray(parsed) ? parsed : []);
    } catch {
      setItems([]);
    }
    setHydratedKey(storageKey);
  }, [storageKey, hydratedKey, store?.username]);

  const getMaxAvailableStock = (prod: Product, optionIds: string[]): number => {
    let maxAllowed =
      prod.manageStock === true &&
      prod.stockQuantity !== null &&
      prod.stockQuantity !== undefined
        ? Math.max(0, prod.stockQuantity)
        : prod.manageStock !== false &&
          prod.stockQuantity !== null &&
          prod.stockQuantity !== undefined
        ? Math.max(0, prod.stockQuantity)
        : 999;

    if (optionIds.length > 0 && Array.isArray(prod.variants)) {
      const selectedSet = new Set(optionIds);
      for (const variant of prod.variants) {
        for (const opt of variant.options || []) {
          if (
            selectedSet.has(opt.id) &&
            opt.manageStock !== false &&
            opt.stockQuantity !== null &&
            opt.stockQuantity !== undefined
          ) {
            maxAllowed = Math.min(maxAllowed, Math.max(0, opt.stockQuantity));
          }
        }
      }
    }

    return maxAllowed;
  };

  const recalculateCartPrices = (
    list: CartItem[],
    wholesaleActive: boolean
  ): CartItem[] => {
    if (list.length === 0) return list;

    const productQtyTotals = new Map<string, number>();
    for (const it of list) {
      productQtyTotals.set(it.productId, (productQtyTotals.get(it.productId) || 0) + it.quantity);
    }

    return list.map((it) => {
      const effectiveQty =
        it.product.wholesaleSumVariants !== false
          ? productQtyTotals.get(it.productId) || it.quantity
          : it.quantity;
      const { basePrice } = getEffectiveProductBasePrice(
        it.product,
        effectiveQty,
        wholesaleActive
      );
      const optionsExtra = (it.selectedOptions || []).reduce((acc, o) => acc + (o.price || 0), 0);
      const nextUnitPrice = basePrice + optionsExtra;
      const nextTotalPrice = nextUnitPrice * it.quantity;

      if (nextUnitPrice === it.unitPrice && nextTotalPrice === it.totalPrice) {
        return it;
      }

      return {
        ...it,
        unitPrice: nextUnitPrice,
        totalPrice: nextTotalPrice,
      };
    });
  };

  // Reconcile cart items against live store catalog
  useEffect(() => {
    if (!store || !Array.isArray(store.products)) return;
    if (!storageKey || hydratedKey !== storageKey) return;

    setItems((prevItems) => {
      if (prevItems.length === 0) return prevItems;

      const productMap = new Map<string, Product>();
      store.products.forEach((p) => productMap.set(p.id, p));

      let changed = false;
      const draftItems: CartItem[] = [];

      for (const item of prevItems) {
        const liveProduct = productMap.get(item.productId);
        if (
          !liveProduct ||
          isProductUnavailable(liveProduct) ||
          isProductOutOfStock(liveProduct)
        ) {
          changed = true;
          continue;
        }

        let hasUnavailableOption = false;
        const liveOptions: SelectedOptionDetail[] = [];
        for (const selOpt of item.selectedOptions || []) {
          const liveVariant = (liveProduct.variants || []).find(
            (v) => v.id === selOpt.variantId
          );
          const liveOpt = liveVariant?.options.find(
            (o) => o.id === selOpt.optionId && o.visible !== false && !isOptionOutOfStock(o)
          );
          if (liveVariant && liveOpt) {
            const optPrice =
              typeof liveOpt.price === 'string' ? parseFloat(liveOpt.price) : liveOpt.price || 0;
            const optImg = liveOpt.imageUrl || null;
            if (
              optPrice !== selOpt.price ||
              liveOpt.name !== selOpt.optionName ||
              liveVariant.title !== selOpt.variantTitle ||
              optImg !== (selOpt.imageUrl || null)
            ) {
              changed = true;
            }
            liveOptions.push({
              variantId: liveVariant.id,
              variantTitle: liveVariant.title,
              optionId: liveOpt.id,
              optionName: liveOpt.name,
              price: optPrice,
              imageUrl: optImg,
            });
          } else {
            hasUnavailableOption = true;
            break;
          }
        }

        if (hasUnavailableOption) {
          changed = true;
          continue;
        }

        const availableStock = getMaxAvailableStock(
          liveProduct,
          liveOptions.map((o) => o.optionId)
        );

        if (availableStock <= 0) {
          changed = true;
          continue;
        }

        const clampedQty = Math.min(item.quantity, availableStock);

        if (
          clampedQty !== item.quantity ||
          liveProduct.name !== item.product.name ||
          (liveProduct.images?.[0] || '') !== (item.product.images?.[0] || '') ||
          liveProduct.stockQuantity !== item.product.stockQuantity ||
          liveProduct.price !== item.product.price ||
          liveProduct.wholesaleMinQuantity !== item.product.wholesaleMinQuantity ||
          liveProduct.wholesaleSumVariants !== item.product.wholesaleSumVariants ||
          JSON.stringify(liveProduct.wholesaleTiers || []) !==
            JSON.stringify(item.product.wholesaleTiers || [])
        ) {
          changed = true;
        }

        draftItems.push({
          ...item,
          product: liveProduct,
          quantity: clampedQty,
          selectedOptions: liveOptions,
        });
      }

      const nextItems = recalculateCartPrices(draftItems, isWholesaleEnabled);
      if (!changed) {
        const priceChanged =
          nextItems.length !== prevItems.length ||
          nextItems.some(
            (n, idx) =>
              n.unitPrice !== prevItems[idx].unitPrice ||
              n.totalPrice !== prevItems[idx].totalPrice
          );
        if (!priceChanged) return prevItems;
      }

      return nextItems;
    });
  }, [store?.products, storageKey, hydratedKey, isWholesaleEnabled]);

  // Sync with localStorage only after hydration for the active store key
  useEffect(() => {
    if (!storageKey || hydratedKey !== storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(items));
    } catch (e) {
      console.warn('Could not save cart to localStorage', e);
    }
  }, [items, storageKey, hydratedKey]);

  const generateLineId = (
    productId: string,
    options: SelectedOptionDetail[],
    notes?: string
  ): string => {
    const sortedOptionIds = options
      .map((o) => o.optionId)
      .sort()
      .join('-');
    const safeNote = (notes || '').trim().toLowerCase();
    return `${productId}_${sortedOptionIds}_${safeNote}`;
  };

  const addItem = useCallback((
    product: Product,
    quantity: number,
    selectedOptions: SelectedOptionDetail[] = [],
    notes?: string
  ) => {
    if (quantity <= 0) return;
    if (isProductUnavailable(product) || isProductOutOfStock(product)) {
      return;
    }

    const availableStock = getMaxAvailableStock(
      product,
      selectedOptions.map((o) => o.optionId)
    );
    if (availableStock <= 0) return;

    const basePrice =
      typeof product.price === 'string' ? parseFloat(product.price) : product.price || 0;
    const optionsExtra = selectedOptions.reduce((acc, opt) => acc + (opt.price || 0), 0);
    const unitPrice = basePrice + optionsExtra;

    const lineId = generateLineId(product.id, selectedOptions, notes);

    setItems((prev) => {
      const existingIndex = prev.findIndex((item) => item.id === lineId);
      let nextList: CartItem[];
      if (existingIndex > -1) {
        const updated = [...prev];
        const newQty = Math.min(updated[existingIndex].quantity + quantity, availableStock);
        updated[existingIndex] = {
          ...updated[existingIndex],
          product,
          quantity: newQty,
          unitPrice,
          totalPrice: newQty * unitPrice,
          selectedOptions,
        };
        nextList = updated;
      } else {
        const clampedQty = Math.min(quantity, availableStock);
        nextList = [
          ...prev,
          {
            id: lineId,
            productId: product.id,
            product,
            quantity: clampedQty,
            unitPrice,
            totalPrice: clampedQty * unitPrice,
            selectedOptions,
            notes,
          },
        ];
      }
      return recalculateCartPrices(nextList, isWholesaleEnabled);
    });

    setLastAddedTimestamp(Date.now());
  }, [isWholesaleEnabled]);

  const updateQuantity = useCallback((cartItemId: string, delta: number) => {
    setItems((prev) => {
      const mapped = prev
        .map((item) => {
          if (item.id === cartItemId) {
            const availableStock = getMaxAvailableStock(
              item.product,
              (item.selectedOptions || []).map((o) => o.optionId)
            );
            const newQty = item.quantity + delta;
            if (newQty <= 0) return null;
            const clampedQty = Math.min(newQty, availableStock);
            return {
              ...item,
              quantity: clampedQty,
              totalPrice: clampedQty * item.unitPrice,
            };
          }
          return item;
        })
        .filter(Boolean) as CartItem[];
      return recalculateCartPrices(mapped, isWholesaleEnabled);
    });
  }, [isWholesaleEnabled]);

  const removeItem = useCallback((cartItemId: string) => {
    setItems((prev) =>
      recalculateCartPrices(
        prev.filter((item) => item.id !== cartItemId),
        isWholesaleEnabled
      )
    );
  }, [isWholesaleEnabled]);

  const clearCart = useCallback(() => {
    setItems([]);
    setPromotion(null);
    try {
      if (storageKey) localStorage.setItem(storageKey, '[]');
      if (store?.username) localStorage.setItem(`lidini_cart_${store.username}`, '[]');
    } catch {
      // ignore
    }
  }, [storageKey, store?.username]);

  const subtotal = useMemo(() => {
    return items.reduce((sum, item) => sum + item.totalPrice, 0);
  }, [items]);

  const { numericCost: deliveryCost, label: deliveryCostLabel } = useMemo(() => {
    return getShippingCostDisplay(selectedDeliveryType, subtotal, hideDecimals, currencySymbol);
  }, [selectedDeliveryType, subtotal, hideDecimals, currencySymbol]);

  const freeShippingProgress = useMemo(() => {
    if (!selectedDeliveryType || selectedDeliveryType.costMode !== 'fijo') return null;
    const rawFrom = selectedDeliveryType.freeShippingFrom
      ? parseFloat(String(selectedDeliveryType.freeShippingFrom))
      : NaN;
    if (isNaN(rawFrom) || rawFrom <= 0) return null;
    const fixed = selectedDeliveryType.fixedCost
      ? parseFloat(String(selectedDeliveryType.fixedCost))
      : 0;
    if (!fixed || fixed <= 0) return null;
    return {
      threshold: rawFrom,
      remaining: Math.max(0, rawFrom - subtotal),
      reached: subtotal >= rawFrom,
    };
  }, [selectedDeliveryType, subtotal]);

  const { autoDiscountAmount, appliedAutoPromotions, earnedGifts } = useMemo(() => {
    return evaluateAutomaticPromotions(store?.promotions, subtotal, items);
  }, [store?.promotions, subtotal, items]);

  const codeDiscountAmount = useMemo(() => {
    if (!promotion) return 0;
    return calculatePromotionDiscount(promotion, subtotal, items);
  }, [promotion, subtotal, items]);

  const discountAmount = useMemo(() => {
    return Math.min(subtotal, autoDiscountAmount + codeDiscountAmount);
  }, [subtotal, autoDiscountAmount, codeDiscountAmount]);

  const totalAmount = useMemo(() => {
    return Math.max(0, subtotal + deliveryCost - discountAmount);
  }, [subtotal, deliveryCost, discountAmount]);

  const itemCount = useMemo(() => {
    return items.reduce((sum, item) => sum + item.quantity, 0);
  }, [items]);

  const businessStatus = useMemo(() => {
    return checkBusinessHours(
      store?.schedules,
      store?.hasBusinessHours,
      store?.businessHoursTimezone
    );
  }, [store?.schedules, store?.hasBusinessHours, store?.businessHoursTimezone]);

  const isStoreClosed = Boolean(store?.hasBusinessHours && !businessStatus.isOpen);
  const closedNotice = isStoreClosed
    ? businessStatus.hoursNotice || 'La tienda está cerrada en este momento.'
    : null;

  const { minGeneral, minPickup, minDelivery } = useMemo(() => {
    const parseMin = (val: unknown): number => {
      if (val === null || val === undefined || val === '') return 0;
      const n = typeof val === 'number' ? val : parseFloat(String(val));
      return !isNaN(n) && n > 0 ? n : 0;
    };
    const mg = parseMin(store?.minOrderGeneral);
    const mp = parseMin(store?.minOrderPickup);
    const builderShippingToggle = store?.webBuilderPublished?.checkout?.minShippingOrderEnabled;
    const rawMd =
      parseMin(store?.minOrderDelivery) ||
      parseMin(store?.webBuilderPublished?.checkout?.minShippingAmount);
    const md = builderShippingToggle === false ? 0 : rawMd;
    return { minGeneral: mg, minPickup: mp, minDelivery: md };
  }, [
    store?.minOrderGeneral,
    store?.minOrderPickup,
    store?.minOrderDelivery,
    store?.webBuilderPublished?.checkout?.minShippingOrderEnabled,
    store?.webBuilderPublished?.checkout?.minShippingAmount,
  ]);

  const hasAlternativeValidDeliveryType = useMemo(() => {
    if (shippingZones.length === 0) return false;
    return shippingZones.some((z) =>
      (z.deliveryTypes || []).some((dt) => {
        if (!dt.isReady) return false;
        const requiredMin = dt.template === 'recojo_tienda' ? minPickup : minDelivery;
        return subtotal >= Math.max(minGeneral, requiredMin);
      })
    );
  }, [shippingZones, minGeneral, minPickup, minDelivery, subtotal]);

  const wholesaleMinWarning = useMemo(() => {
    if (!isWholesaleEnabled || items.length === 0) return null;

    const productQtyTotals = new Map<string, number>();
    for (const it of items) {
      productQtyTotals.set(it.productId, (productQtyTotals.get(it.productId) || 0) + it.quantity);
    }

    for (const it of items) {
      const minQty = getWholesaleMinQuantity(it.product, isWholesaleEnabled);
      if (minQty <= 1) continue;
      const effectiveQty =
        it.product.wholesaleSumVariants !== false
          ? productQtyTotals.get(it.productId) || it.quantity
          : it.quantity;
      if (effectiveQty < minQty) {
        return (
          it.product.wholesaleMinMessage?.trim() ||
          `Pedido mínimo de ${minQty} unidades para "${it.product.name}".`
        );
      }
    }
    return null;
  }, [items, isWholesaleEnabled]);

  const minOrderWarning = useMemo(() => {
    if (items.length === 0) return null;

    if (wholesaleMinWarning) {
      return wholesaleMinWarning;
    }

    if (minGeneral > 0 && subtotal < minGeneral) {
      const faltante = formatMoney(minGeneral - subtotal, hideDecimals, currencySymbol);
      return `El pedido mínimo para esta tienda es de ${formatMoney(minGeneral, hideDecimals, currencySymbol)}. Te faltan ${faltante}.`;
    }

    if (selectedDeliveryType) {
      const isPickup = selectedDeliveryType.template === 'recojo_tienda';
      if (!isPickup && minDelivery > 0 && subtotal < minDelivery) {
        const faltante = formatMoney(minDelivery - subtotal, hideDecimals, currencySymbol);
        if (hasAlternativeValidDeliveryType) {
          return `El envío requiere un mínimo de ${formatMoney(minDelivery, hideDecimals, currencySymbol)} (te faltan ${faltante}), o puedes elegir recojo en tienda.`;
        }
        return `El monto mínimo para envío es ${formatMoney(minDelivery, hideDecimals, currencySymbol)}. Te faltan ${faltante}.`;
      }
      if (isPickup && minPickup > 0 && subtotal < minPickup) {
        const faltante = formatMoney(minPickup - subtotal, hideDecimals, currencySymbol);
        if (hasAlternativeValidDeliveryType) {
          return `El recojo en tienda requiere un mínimo de ${formatMoney(minPickup, hideDecimals, currencySymbol)} (te faltan ${faltante}), o puedes elegir otra modalidad.`;
        }
        return `El monto mínimo para recojo en tienda es ${formatMoney(minPickup, hideDecimals, currencySymbol)}. Te faltan ${faltante}.`;
      }
    } else if (
      shippingZones.length === 0 &&
      minDelivery > 0 &&
      subtotal < minDelivery &&
      store?.webBuilderPublished?.checkout?.askDeliveryInStore !== true &&
      minPickup === 0
    ) {
      const faltante = formatMoney(minDelivery - subtotal, hideDecimals, currencySymbol);
      return `El monto mínimo para envío es ${formatMoney(minDelivery, hideDecimals, currencySymbol)}. Te faltan ${faltante}.`;
    }

    return null;
  }, [
    items.length,
    wholesaleMinWarning,
    minGeneral,
    minDelivery,
    minPickup,
    subtotal,
    selectedDeliveryType,
    shippingZones.length,
    store?.webBuilderPublished?.checkout?.askDeliveryInStore,
    hasAlternativeValidDeliveryType,
    hideDecimals,
    currencySymbol,
  ]);

  const canOpenCheckout = useMemo(() => {
    if (items.length === 0 || isStoreClosed || wholesaleMinWarning) return false;
    if (minGeneral > 0 && subtotal < minGeneral) return false;
    if (shippingZones.length > 0) {
      return hasAlternativeValidDeliveryType;
    }
    return minOrderWarning === null;
  }, [
    items.length,
    isStoreClosed,
    wholesaleMinWarning,
    minGeneral,
    subtotal,
    shippingZones.length,
    hasAlternativeValidDeliveryType,
    minOrderWarning,
  ]);

  const canCheckout = items.length > 0 && minOrderWarning === null && !isStoreClosed;

  const applyPromotionCode = useCallback(async (
    code: string
  ): Promise<{ success: boolean; message: string }> => {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) {
      return { success: false, message: 'Ingresa un código promocional' };
    }
    if (!store?.id) {
      return { success: false, message: 'No se pudo validar el código' };
    }

    const res = await validateStorePromotion(store.id, trimmed, subtotal, currencySymbol, items);
    if (res.success && res.promotion) {
      setPromotion(res.promotion);
    }
    return { success: res.success, message: res.message };
  }, [store?.id, subtotal, currencySymbol, items]);

  const removePromotion = useCallback(() => {
    setPromotion(null);
  }, []);

  const contextValue = useMemo<CartContextType>(
    () => ({
      items,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      shippingZones,
      selectedZoneId,
      setSelectedZoneId,
      selectedZone,
      selectedDeliveryTypeId,
      setSelectedDeliveryTypeId,
      selectedDeliveryType,
      paymentOptions,
      selectedPaymentOption,
      setSelectedPaymentOption,
      promotion,
      applyPromotionCode,
      removePromotion,
      appliedAutoPromotions,
      earnedGifts,
      autoDiscountAmount,
      codeDiscountAmount,
      subtotal,
      discountAmount,
      deliveryCost,
      deliveryCostLabel,
      freeShippingProgress,
      totalAmount,
      itemCount,
      isCartOpen,
      setIsCartOpen,
      isCheckoutOpen,
      setIsCheckoutOpen,
      minGeneral,
      minPickup,
      minDelivery,
      minOrderWarning,
      isStoreClosed,
      closedNotice,
      canOpenCheckout,
      canCheckout,
      lastAddedTimestamp,
    }),
    [
      items,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      shippingZones,
      selectedZoneId,
      selectedZone,
      selectedDeliveryTypeId,
      selectedDeliveryType,
      paymentOptions,
      selectedPaymentOption,
      promotion,
      applyPromotionCode,
      removePromotion,
      appliedAutoPromotions,
      earnedGifts,
      autoDiscountAmount,
      codeDiscountAmount,
      subtotal,
      discountAmount,
      deliveryCost,
      deliveryCostLabel,
      freeShippingProgress,
      totalAmount,
      itemCount,
      isCartOpen,
      isCheckoutOpen,
      minGeneral,
      minPickup,
      minDelivery,
      minOrderWarning,
      isStoreClosed,
      closedNotice,
      canOpenCheckout,
      canCheckout,
      lastAddedTimestamp,
    ]
  );

  return (
    <CartContext.Provider value={contextValue}>
      {children}
    </CartContext.Provider>
  );
};

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}

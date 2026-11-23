import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CajaOrderFieldsConfig,
  ContactTagDTO,
  Order,
  OrderItem,
  Product,
  ProductVariantOption,
  StoreCustomer,
  StoreSettings,
} from '../types';
import { createContactApi, fetchContactsData } from '../services/contactService';
import { printOrderPdf } from '../utils/orderPdfGenerator';
import { getMergedPaymentOptions, getOrderDisplayNumber } from './orders/orderHelpers';
import { notifyAction } from '../components/ActionToast';
import { useStoreAnnouncements } from '../hooks/useStoreAnnouncements';
import { NEWS_BADGE_CONFIG } from '../services/saasPublicService';
import {
  IoAddOutline,
  IoBagHandleOutline,
  IoCardOutline,
  IoCheckmarkOutline,
  IoChevronBackOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoEllipsisHorizontal,
  IoHelpCircleOutline,
  IoInformationCircleOutline,
  IoNotificationsOutline,
  IoOpenOutline,
  IoPersonAddOutline,
  IoPersonOutline,
  IoPrintOutline,
  IoRefreshOutline,
  IoSearchOutline,
  IoSettingsOutline,
  IoSparklesOutline,
  IoTrashOutline,
  IoWalletOutline,
} from '../components/Icons';

export type CajaCustomer = StoreCustomer & { tags?: ContactTagDTO[] };

interface CajaCartItem {
  key: string;
  productId: string;
  name: string;
  baseName: string;
  price: number;
  quantity: number;
  imageUrl?: string | null;
  variantOptionIds: string[];
  variantLabel?: string;
}

interface CajaViewProps {
  settings: StoreSettings;
  products: Product[];
  orders?: Order[];
  customers?: StoreCustomer[];
  pendingOrdersCount?: number;
  onClose: () => void;
  onEditPaymentMethods: () => void;
  onOpenPlans?: () => void;
  onOpenHelp?: () => void;
  onOpenMaya?: () => void;
  onOpenPendingOrders?: () => void;
  onCreateOrder: (
    order: Order
  ) => Promise<{ success: boolean; order?: Order; error?: string }>;
  onOpenOrderInTerminados?: (order: Order) => void;
  onLocalStockDeduct?: (items: Array<{ productId?: string | null; quantity: number; variantOptionIds?: string[] }>) => void;
  onCustomerSaved?: (customer: StoreCustomer) => void;
  onContactsSynced?: (contacts: StoreCustomer[]) => void;
  onOpenInContacts?: (customerId?: string) => void;
  onSaveFieldsConfig?: (fields: CajaOrderFieldsConfig) => Promise<{ success: boolean; error?: string }> | void;
  onNewsSeen?: (seenAt: string) => void;
}

const COUNTRY_CODES = [
  { code: 'PE', dial: '+51', placeholder: '912 345 678' },
  { code: 'AR', dial: '+54', placeholder: '11 2345 6789' },
  { code: 'CL', dial: '+56', placeholder: '9 1234 5678' },
  { code: 'CO', dial: '+57', placeholder: '300 123 4567' },
  { code: 'EC', dial: '+593', placeholder: '99 123 4567' },
  { code: 'MX', dial: '+52', placeholder: '55 1234 5678' },
  { code: 'BO', dial: '+591', placeholder: '71234567' },
  { code: 'ES', dial: '+34', placeholder: '612 34 56 78' },
  { code: 'US', dial: '+1', placeholder: '555 123 4567' },
];

const HangerIcon: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M12 7a2 2 0 1 0-2-2c0 .6.3 1.1.8 1.5L12 7.5v1.3" />
    <path d="M12 8.8 3.6 15.1A1.5 1.5 0 0 0 4.5 17.8h15a1.5 1.5 0 0 0 .9-2.7L12 8.8Z" />
  </svg>
);

const BarcodeScanIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M4 7V5a1 1 0 0 1 1-1h2" />
    <path d="M17 4h2a1 1 0 0 1 1 1v2" />
    <path d="M20 17v2a1 1 0 0 1-1 1h-2" />
    <path d="M7 20H5a1 1 0 0 1-1-1v-2" />
    <line x1="8" y1="8" x2="8" y2="16" />
    <line x1="11" y1="8" x2="11" y2="16" />
    <line x1="14" y1="8" x2="14" y2="16" />
    <line x1="16.5" y1="8" x2="16.5" y2="16" />
  </svg>
);

function formatCajaMoney(amount: number): string {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return '0';
  if (Math.abs(num - Math.round(num)) < 0.005) {
    return String(Math.round(num));
  }
  return num.toFixed(2);
}

function formatPhoneDisplay(raw: string): string {
  const clean = String(raw || '').trim();
  const digits = clean.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('51')) {
    return `+51 ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  }
  if (digits.length === 9) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  }
  return clean;
}

function normalizePhoneDigits(raw: string): string {
  return String(raw || '').replace(/\D/g, '');
}

function isProductSellableInCaja(p: Product): boolean {
  if (p.isArchived) return false;
  if (p.productType === 'Oculto:' || p.productType === 'Sin stock:' || p.productType === 'A consultar:') {
    return false;
  }
  return p.isAvailable !== false || p.productType === 'Variante:';
}

function isProductStockTracked(p: Product): boolean {
  return Boolean(p.manageStock) && typeof p.stockQuantity === 'number' && Number.isFinite(p.stockQuantity);
}

// Regla de variantes en Productos + DB:
// - manageStock = false OR stockQuantity == null => ILIMITADO
// - manageStock = true y stockQuantity definido => controla stock (0 = Agotado)
function isOptionStockTracked(opt: ProductVariantOption): boolean {
  return Boolean(opt.manageStock ?? opt.hasStock) && typeof opt.stockQuantity === 'number' && Number.isFinite(opt.stockQuantity);
}

function getCartUsageMaps(items: CajaCartItem[], excludeKey?: string) {
  const productQtyMap = new Map<string, number>();
  const optionQtyMap = new Map<string, number>();
  for (const it of items) {
    if (excludeKey && it.key === excludeKey) continue;
    productQtyMap.set(it.productId, (productQtyMap.get(it.productId) || 0) + it.quantity);
    for (const optId of it.variantOptionIds || []) {
      optionQtyMap.set(optId, (optionQtyMap.get(optId) || 0) + it.quantity);
    }
  }
  return { productQtyMap, optionQtyMap };
}

function getOptionRemainingStock(
  opt: ProductVariantOption,
  optionQtyMap: Map<string, number>
): number {
  if (!isOptionStockTracked(opt)) return Infinity;
  return Math.max(0, Number(opt.stockQuantity) - (optionQtyMap.get(opt.id) || 0));
}

function getSelectionRemainingStock(
  product: Product,
  chosenMap: Record<string, string[]>,
  cartItems: CajaCartItem[],
  excludeKey?: string
): number {
  if (!isProductSellableInCaja(product)) return 0;
  const { productQtyMap, optionQtyMap } = getCartUsageMaps(cartItems, excludeKey);
  let limit = isProductStockTracked(product)
    ? Math.max(0, Number(product.stockQuantity) - (productQtyMap.get(product.id) || 0))
    : Infinity;

  if (limit <= 0) return 0;

  for (const v of product.variants || []) {
    const visibleOpts = (v.options || []).filter((o) => o.visible !== false);
    if (v.isRequired && visibleOpts.length > 0) {
      const hasAnyOptStock = visibleOpts.some((o) => getOptionRemainingStock(o, optionQtyMap) > 0);
      if (!hasAnyOptStock) return 0;
    }
    const chosenIds = chosenMap[v.id] || [];
    for (const optId of chosenIds) {
      const opt = (v.options || []).find((o) => o.id === optId);
      if (opt && isOptionStockTracked(opt)) {
        limit = Math.min(limit, getOptionRemainingStock(opt, optionQtyMap));
      }
    }
  }
  return Math.max(0, limit);
}

function getProductTotalAvailableStock(product: Product, cartItems: CajaCartItem[]): number {
  if (!isProductSellableInCaja(product)) return 0;
  const { productQtyMap, optionQtyMap } = getCartUsageMaps(cartItems);
  let limit = isProductStockTracked(product)
    ? Math.max(0, Number(product.stockQuantity) - (productQtyMap.get(product.id) || 0))
    : Infinity;

  if (limit <= 0) return 0;

  for (const v of product.variants || []) {
    if (!v.isRequired) continue;
    const visibleOpts = (v.options || []).filter((o) => o.visible !== false);
    if (visibleOpts.length === 0) continue;
    let groupBest = 0;
    for (const o of visibleOpts) {
      const rem = getOptionRemainingStock(o, optionQtyMap);
      if (rem === Infinity) {
        groupBest = Infinity;
        break;
      }
      groupBest = Math.max(groupBest, rem);
    }
    limit = Math.min(limit, groupBest);
  }
  return Math.max(0, limit);
}

export const CajaView: React.FC<CajaViewProps> = ({
  settings,
  products,
  orders: _orders,
  customers: dbCustomers = [],
  pendingOrdersCount = 0,
  onClose,
  onEditPaymentMethods,
  onOpenPlans,
  onOpenHelp,
  onOpenMaya,
  onOpenPendingOrders,
  onCreateOrder,
  onOpenOrderInTerminados,
  onLocalStockDeduct,
  onCustomerSaved,
  onContactsSynced,
  onOpenInContacts,
  onSaveFieldsConfig,
  onNewsSeen,
}) => {
  const storeKey = settings.username || settings.id || 'default';

  const [searchQuery, setSearchQuery] = useState('');
  const [cartItems, setCartItems] = useState<CajaCartItem[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<CajaCustomer | null>(null);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<string>('');
  const [mobileStep, setMobileStep] = useState<'catalog' | 'checkout'>('catalog');
  const [showMobileMoreMenu, setShowMobileMoreMenu] = useState(false);
  const [showMobileNotifications, setShowMobileNotifications] = useState(false);

  const {
    announcements,
    isLoadingAnnouncements,
    isRefreshingAnnouncements,
    unreadAnnouncementsCount,
    hasStoreSpecificUnread,
    loadAnnouncements,
  } = useStoreAnnouncements({
    storeId: settings.id,
    storeSlug: settings.username,
    lastSeenNewsAt: settings.lastSeenNewsAt,
    enabled: Boolean(settings.id || settings.username),
    isOpen: showMobileNotifications,
    onNewsSeen,
  });
  const [mobileUndoNotice, setMobileUndoNotice] = useState<{
    productName: string;
    addedQty: number;
    prevCart: CajaCartItem[];
  } | null>(null);
  const [showMobileManualScanInput, setShowMobileManualScanInput] = useState(false);
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);
  const [contactsSource, setContactsSource] = useState<CajaCustomer[]>([]);
  const [contactsLoaded, setContactsLoaded] = useState(false);
  const [extraCustomers, setExtraCustomers] = useState<CajaCustomer[]>([]);

  // Order fields config backed by PostgreSQL (`stores.cajaAskName`, `cajaAskEmail`, `cajaAskNote`)
  const [fieldsConfig, setFieldsConfig] = useState<CajaOrderFieldsConfig>(() => ({
    nombre: settings.cajaAskName !== undefined ? Boolean(settings.cajaAskName) : true,
    correo: Boolean(settings.cajaAskEmail),
    observacion: Boolean(settings.cajaAskNote),
  }));

  useEffect(() => {
    setFieldsConfig({
      nombre: settings.cajaAskName !== undefined ? Boolean(settings.cajaAskName) : true,
      correo: Boolean(settings.cajaAskEmail),
      observacion: Boolean(settings.cajaAskNote),
    });
  }, [settings.cajaAskName, settings.cajaAskEmail, settings.cajaAskNote]);

  const updateFieldsConfig = async (patch: Partial<CajaOrderFieldsConfig>) => {
    const prev = fieldsConfig;
    const next: CajaOrderFieldsConfig = {
      ...prev,
      ...patch,
    };
    setFieldsConfig(next);
    if (!next.nombre) setCheckoutName('');
    if (!next.correo) setCheckoutEmail('');
    if (!next.observacion) setCheckoutNotes('');
    if (!next.correo && !next.observacion) setShowCustomerExtraAccordion(false);
    const res = await onSaveFieldsConfig?.(next);
    if (res && res.success === false) {
      setFieldsConfig(prev);
    }
  };

  // Active right-pane anchored popover ('customer' | 'payment' | null)
  const [activePopover, setActivePopover] = useState<'customer' | 'payment' | null>(null);
  const [customerPopoverMode, setCustomerPopoverMode] = useState<'search' | 'create'>('search');
  const [showCustomerExtraAccordion, setShowCustomerExtraAccordion] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerDial, setNewCustomerDial] = useState('+51');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [paymentInfoOpen, setPaymentInfoOpen] = useState(false);

  // Modals
  const [productModalState, setProductModalState] = useState<{
    product: Product;
    editingKey?: string;
  } | null>(null);
  const [modalQty, setModalQty] = useState<number>(1);
  const [selectedVariantOptions, setSelectedVariantOptions] = useState<Record<string, string[]>>({});

  const [showFieldsModal, setShowFieldsModal] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [discardModalMode, setDiscardModalMode] = useState<'clear' | 'exit' | null>(null);

  // Optional checkout extra fields modal (when Correo or Observación is toggled ON, or Nombre is ON without a customer)
  const [showCloseOrderFieldsModal, setShowCloseOrderFieldsModal] = useState(false);
  const [checkoutName, setCheckoutName] = useState('');
  const [checkoutEmail, setCheckoutEmail] = useState('');
  const [checkoutNotes, setCheckoutNotes] = useState('');

  // Scan modal
  const [showScanModal, setShowScanModal] = useState(false);
  const [scanCodeInput, setScanCodeInput] = useState('');
  const [cameraScanActive, setCameraScanActive] = useState(false);
  const [cameraScanError, setCameraScanError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const scanInputRef = useRef<HTMLInputElement | null>(null);

  // Sale registration state + toast
  const [isSubmittingSale, setIsSubmittingSale] = useState(false);
  const [isPrintingReceipt, setIsPrintingReceipt] = useState(false);
  const [completedSale, setCompletedSale] = useState<{
    order: Order;
    total: number;
    units: number;
    paymentMethod: string;
    customerName?: string;
  } | null>(null);
  const [saleToast, setSaleToast] = useState<{
    order: Order;
    amount: number;
    customerName?: string;
  } | null>(null);

  const popoverContainerRef = useRef<HTMLDivElement | null>(null);

  // Close anchored popovers on outside click / Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActivePopover(null);
        setPaymentInfoOpen(false);
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (
        activePopover &&
        popoverContainerRef.current &&
        !popoverContainerRef.current.contains(e.target as Node)
      ) {
        setActivePopover(null);
        setPaymentInfoOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [activePopover]);

  // Auto-dismiss sale toast & mobile undo notice
  useEffect(() => {
    if (!saleToast) return;
    const id = window.setTimeout(() => setSaleToast(null), 6500);
    return () => window.clearTimeout(id);
  }, [saleToast]);

  useEffect(() => {
    if (!mobileUndoNotice) return;
    const id = window.setTimeout(() => setMobileUndoNotice(null), 4500);
    return () => window.clearTimeout(id);
  }, [mobileUndoNotice]);

  // Auto-return to mobile catalog if cart becomes empty while in checkout
  useEffect(() => {
    if (cartItems.length === 0 && mobileStep === 'checkout') {
      setMobileStep('catalog');
      setActivePopover(null);
    }
  }, [cartItems.length, mobileStep]);

  // Stop camera when scan modal closes & auto-start camera on scanner open
  useEffect(() => {
    if (showScanModal) {
      const id = window.setTimeout(() => {
        void handleStartCameraScan();
      }, 40);
      return () => window.clearTimeout(id);
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setCameraScanActive(false);
    setCameraScanError('');
    setShowMobileManualScanInput(false);
  }, [showScanModal]);

  const onContactsSyncedRef = useRef(onContactsSynced);
  onContactsSyncedRef.current = onContactsSynced;

  const syncContactsFromCrm = useCallback(async () => {
    if (!storeKey || storeKey === 'default') return;
    const res = await fetchContactsData(storeKey);
    if (res.success && res.data) {
      setContactsSource(res.data.contacts);
      setContactsLoaded(true);
      onContactsSyncedRef.current?.(res.data.contacts);
    }
  }, [storeKey]);

  useEffect(() => {
    void syncContactsFromCrm();
  }, [syncContactsFromCrm]);

  useEffect(() => {
    if (activePopover === 'customer') {
      void syncContactsFromCrm();
    }
  }, [activePopover, syncContactsFromCrm]);

  // Fuente única de verdad: Contactos (store_customers / CRM)
  const allCustomers = useMemo<CajaCustomer[]>(() => {
    const map = new Map<string, CajaCustomer>();

    const upsertEntry = (c: CajaCustomer) => {
      const phoneKey = normalizePhoneDigits(c.phone);
      const tailKey = phoneKey.length >= 8 ? phoneKey.slice(-9) : phoneKey;
      const nameKey = (c.name || '').trim().toLowerCase();
      const key = c.id
        ? `id:${c.id}`
        : tailKey
          ? `phone:${tailKey}`
          : `name:${nameKey}`;
      const existing = map.get(key);
      if (existing) {
        map.set(key, {
          ...existing,
          ...c,
          name: c.name || existing.name,
          phone: c.phone || existing.phone,
          email: c.email || existing.email,
          tags: c.tags && c.tags.length > 0 ? c.tags : existing.tags,
          ordersCount: Math.max(Number(existing.ordersCount || 0), Number(c.ordersCount || 0)),
        });
      } else {
        map.set(key, { ...c });
      }
    };

    const baseCustomers = contactsLoaded ? contactsSource : dbCustomers;
    for (const c of baseCustomers) {
      upsertEntry(c);
    }
    if (contactsLoaded) {
      for (const c of dbCustomers) {
        if (map.has(`id:${c.id}`)) {
          upsertEntry(c);
        }
      }
    }
    for (const c of extraCustomers) {
      upsertEntry(c);
    }

    return Array.from(map.values()).sort((a, b) => {
      const diff = Number(b.ordersCount || 0) - Number(a.ordersCount || 0);
      if (diff !== 0) return diff;
      return (a.name || a.phone || '').localeCompare(b.name || b.phone || '');
    });
  }, [contactsLoaded, contactsSource, dbCustomers, extraCustomers]);

  useEffect(() => {
    if (!selectedCustomer) return;
    const fresh = allCustomers.find((c) => c.id === selectedCustomer.id);
    if (
      fresh &&
      (fresh.name !== selectedCustomer.name ||
        fresh.phone !== selectedCustomer.phone ||
        fresh.ordersCount !== selectedCustomer.ordersCount ||
        fresh.email !== selectedCustomer.email)
    ) {
      setSelectedCustomer(fresh);
    }
  }, [allCustomers, selectedCustomer]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    const qDigits = normalizePhoneDigits(customerSearch);
    if (!q) return allCustomers;
    return allCustomers.filter((c) => {
      if (c.name.toLowerCase().includes(q)) return true;
      if (c.phone.toLowerCase().includes(q)) return true;
      if (qDigits && normalizePhoneDigits(c.phone).includes(qDigits)) return true;
      return false;
    });
  }, [allCustomers, customerSearch]);

  // Payment methods: canonical source from settings.paymentConfig (manualMethods + Mercado Pago when connected)
  const paymentMethods = useMemo(
    () => getMergedPaymentOptions(settings),
    [settings.paymentConfig]
  );

  useEffect(() => {
    if (selectedPaymentMethod && !paymentMethods.includes(selectedPaymentMethod)) {
      setSelectedPaymentMethod('');
    }
  }, [paymentMethods, selectedPaymentMethod]);

  // Available catalog products filtered by search (name, category, id, sku, barcode, variant option sku/barcode)
  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products
      .filter((p) => isProductSellableInCaja(p))
      .filter((p) => {
        if (!q) return true;
        if (
          p.name.toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q) ||
          p.id.toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q)
        ) {
          return true;
        }
        return (p.variants || []).some((v) =>
          (v.options || []).some(
            (o) =>
              (o.sku || '').toLowerCase().includes(q) ||
              (o.barcode || '').toLowerCase().includes(q)
          )
        );
      });
  }, [products, searchQuery]);

  // Count total units per productId in current cart
  const cartQtyByProductId = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cartItems) {
      map.set(item.productId, (map.get(item.productId) || 0) + item.quantity);
    }
    return map;
  }, [cartItems]);

  // Validate live stock across all cart items (handles realtime external sales or catalog edits)
  const cartStockValidation = useMemo(() => {
    const issueByKey = new Map<string, string>();
    const errorMessages: string[] = [];
    const totalProd = new Map<string, number>();
    const totalOpt = new Map<string, number>();

    for (const it of cartItems) {
      totalProd.set(it.productId, (totalProd.get(it.productId) || 0) + it.quantity);
      for (const optId of it.variantOptionIds || []) {
        totalOpt.set(optId, (totalOpt.get(optId) || 0) + it.quantity);
      }
    }

    for (const it of cartItems) {
      const prod = products.find((p) => p.id === it.productId);
      if (!prod || !isProductSellableInCaja(prod)) {
        const msg = `"${it.baseName || it.name}" ya no está disponible para la venta.`;
        issueByKey.set(it.key, 'No disponible');
        errorMessages.push(msg);
        continue;
      }
      if (isProductStockTracked(prod)) {
        const req = totalProd.get(prod.id) || 0;
        const avail = Math.max(0, Number(prod.stockQuantity));
        if (req > avail) {
          const msg =
            avail <= 0
              ? `"${prod.name}" se quedó sin stock.`
              : `Stock insuficiente para "${prod.name}" (disponible: ${avail}).`;
          issueByKey.set(it.key, avail <= 0 ? 'Sin stock' : `Stock máx: ${avail}`);
          errorMessages.push(msg);
          continue;
        }
      }
      for (const optId of it.variantOptionIds || []) {
        const opt = (prod.variants || [])
          .flatMap((v) => v.options || [])
          .find((o) => o.id === optId);
        if (opt && isOptionStockTracked(opt)) {
          const req = totalOpt.get(opt.id) || 0;
          const avail = Math.max(0, Number(opt.stockQuantity));
          if (req > avail) {
            const msg =
              avail <= 0
                ? `"${prod.name} (${opt.name})" se quedó sin stock.`
                : `Stock insuficiente para "${prod.name} (${opt.name})" (disponible: ${avail}).`;
            issueByKey.set(it.key, avail <= 0 ? `${opt.name}: agotado` : `${opt.name}: máx ${avail}`);
            errorMessages.push(msg);
            break;
          }
        }
      }
    }
    return { issueByKey, errorMessages };
  }, [cartItems, products]);

  const distinctModelCount = useMemo(() => {
    const ids = new Set(cartItems.map((it) => it.productId));
    return ids.size;
  }, [cartItems]);

  const totalUnits = useMemo(
    () => cartItems.reduce((sum, it) => sum + it.quantity, 0),
    [cartItems]
  );

  const totalAmount = useMemo(
    () => +cartItems.reduce((sum, it) => sum + it.price * it.quantity, 0).toFixed(2),
    [cartItems]
  );

  const openProductQuantityModal = (
    product: Product,
    existingItem?: CajaCartItem,
    preselectedOptionIds?: string[]
  ) => {
    const editingKey = existingItem?.key;
    const { optionQtyMap } = getCartUsageMaps(cartItems, editingKey);
    const initVariants: Record<string, string[]> = {};
    if (product.variants && product.variants.length > 0) {
      for (const v of product.variants) {
        if (existingItem) {
          const matchedIds = v.options
            .filter((o) => existingItem.variantOptionIds.includes(o.id))
            .map((o) => o.id);
          if (matchedIds.length > 0) {
            initVariants[v.id] = matchedIds;
            continue;
          }
        }
        if (preselectedOptionIds && preselectedOptionIds.length > 0) {
          const preIds = v.options
            .filter((o) => preselectedOptionIds.includes(o.id) && o.visible !== false)
            .map((o) => o.id);
          if (preIds.length > 0) {
            initVariants[v.id] = preIds;
            continue;
          }
        }
        const visibleOpts = v.options.filter((o) => o.visible !== false);
        const availableOpts = visibleOpts.filter((o) => getOptionRemainingStock(o, optionQtyMap) > 0);
        if (v.isRequired && visibleOpts.length > 0) {
          if (v.selectionType === 'definir') {
            const needCount = Math.max(1, v.minSelections || 1);
            const picks = (availableOpts.length > 0 ? availableOpts : visibleOpts)
              .slice(0, needCount)
              .map((o) => o.id);
            initVariants[v.id] = picks;
          } else {
            const firstAvailable = availableOpts[0] || visibleOpts[0];
            initVariants[v.id] = firstAvailable ? [firstAvailable.id] : [];
          }
        } else {
          initVariants[v.id] = [];
        }
      }
    }

    const initialMaxQty = getSelectionRemainingStock(product, initVariants, cartItems, editingKey);
    const initialQty = existingItem
      ? Number.isFinite(initialMaxQty)
        ? Math.min(existingItem.quantity, initialMaxQty)
        : existingItem.quantity
      : initialMaxQty > 0
        ? 1
        : 0;

    setSelectedVariantOptions(initVariants);
    setModalQty(initialQty);
    setProductModalState({ product, editingKey });
  };

  const modalEditingUsageMaps = useMemo(
    () => getCartUsageMaps(cartItems, productModalState?.editingKey),
    [cartItems, productModalState?.editingKey]
  );

  const modalProductBaseRemaining = useMemo(() => {
    if (!productModalState) return Infinity;
    const p = productModalState.product;
    if (!isProductSellableInCaja(p)) return 0;
    if (!isProductStockTracked(p)) return Infinity;
    return Math.max(
      0,
      Number(p.stockQuantity) - (modalEditingUsageMaps.productQtyMap.get(p.id) || 0)
    );
  }, [productModalState, modalEditingUsageMaps]);

  const modalMaxQty = useMemo(() => {
    if (!productModalState) return Infinity;
    return getSelectionRemainingStock(
      productModalState.product,
      selectedVariantOptions,
      cartItems,
      productModalState.editingKey
    );
  }, [productModalState, selectedVariantOptions, cartItems]);

  const modalComputedPrice = useMemo(() => {
    if (!productModalState) return 0;
    const base = Number(productModalState.product.price || 0);
    let extra = 0;
    for (const v of productModalState.product.variants || []) {
      const chosenIds = selectedVariantOptions[v.id] || [];
      for (const opt of v.options || []) {
        if (chosenIds.includes(opt.id)) {
          extra += Number(opt.price || 0);
        }
      }
    }
    return +(base + extra).toFixed(2);
  }, [productModalState, selectedVariantOptions]);

  const toggleModalVariantOption = (
    variantId: string,
    optionId: string,
    selectionType: 'una' | 'ilimitadas' | 'definir',
    maxSelections?: number
  ) => {
    setSelectedVariantOptions((prev) => {
      const curr = prev[variantId] || [];
      let nextForVariant: string[] = curr;
      if (selectionType === 'una') {
        nextForVariant = curr.includes(optionId) ? [] : [optionId];
      } else if (curr.includes(optionId)) {
        nextForVariant = curr.filter((id) => id !== optionId);
      } else if (selectionType === 'definir' && maxSelections && curr.length >= maxSelections) {
        return prev;
      } else {
        nextForVariant = [...curr, optionId];
      }

      const nextMap = { ...prev, [variantId]: nextForVariant };
      if (productModalState) {
        const nextMax = getSelectionRemainingStock(
          productModalState.product,
          nextMap,
          cartItems,
          productModalState.editingKey
        );
        setModalQty((q) => {
          if (nextMax <= 0) return 0;
          if (q <= 0) return 1;
          return Math.min(q, nextMax);
        });
      }
      return nextMap;
    });
  };

  const handleConfirmProductModal = () => {
    if (!productModalState) return;
    const { product, editingKey } = productModalState;
    if (modalQty <= 0) {
      if (editingKey) {
        setCartItems((prev) => prev.filter((it) => it.key !== editingKey));
      }
      setProductModalState(null);
      return;
    }

    // Check required variants & definir minimums
    for (const v of product.variants || []) {
      const visibleOpts = (v.options || []).filter((o) => o.visible !== false);
      const chosen = selectedVariantOptions[v.id] || [];
      if (v.isRequired && visibleOpts.length > 0 && chosen.length === 0) {
        notifyAction(`Selecciona una opción en "${v.title}"`, 'error');
        return;
      }
      if (
        v.selectionType === 'definir' &&
        v.minSelections &&
        (v.isRequired || chosen.length > 0) &&
        chosen.length < v.minSelections
      ) {
        notifyAction(`Selecciona al menos ${v.minSelections} opciones en "${v.title}"`, 'error');
        return;
      }
    }

    const availableMax = getSelectionRemainingStock(
      product,
      selectedVariantOptions,
      cartItems,
      editingKey
    );
    if (availableMax <= 0) {
      notifyAction(`"${product.name}" no tiene stock disponible para esta selección.`, 'error');
      return;
    }
    if (modalQty > availableMax) {
      setModalQty(availableMax);
      notifyAction(`Solo quedan ${availableMax} unidades disponibles.`, 'error');
      return;
    }

    const optionIds: string[] = [];
    const optionLabels: string[] = [];
    for (const v of product.variants || []) {
      const chosen = selectedVariantOptions[v.id] || [];
      for (const opt of v.options || []) {
        if (chosen.includes(opt.id)) {
          optionIds.push(opt.id);
          optionLabels.push(opt.name);
        }
      }
    }

    const variantLabel = optionLabels.length > 0 ? optionLabels.join(', ') : undefined;
    const displayName = variantLabel ? `${product.name} (${variantLabel})` : product.name;
    const key = `${product.id}_${optionIds.slice().sort().join('-')}`;
    const img = product.imageUrl || product.images?.[0] || null;

    setCartItems((prev) => {
      const prevSnapshot = [...prev];
      let next = [...prev];
      if (editingKey) {
        if (editingKey === key) {
          return next.map((it) =>
            it.key === editingKey
              ? {
                  ...it,
                  quantity: modalQty,
                  price: modalComputedPrice,
                  name: displayName,
                  variantOptionIds: optionIds,
                  variantLabel,
                }
              : it
          );
        }
        next = next.filter((it) => it.key !== editingKey);
      }

      const existingIdx = next.findIndex((it) => it.key === key);
      if (existingIdx >= 0) {
        next = next.map((it, idx) =>
          idx === existingIdx
            ? { ...it, quantity: it.quantity + modalQty, price: modalComputedPrice }
            : it
        );
      } else {
        next = [
          ...next,
          {
            key,
            productId: product.id,
            name: displayName,
            baseName: product.name,
            price: modalComputedPrice,
            quantity: modalQty,
            imageUrl: img,
            variantOptionIds: optionIds,
            variantLabel,
          },
        ];
      }

      if (!editingKey) {
        setMobileUndoNotice({
          productName: product.name,
          addedQty: modalQty,
          prevCart: prevSnapshot,
        });
      }
      return next;
    });

    setProductModalState(null);
  };

  const handleSaveNewCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = newCustomerPhone.trim();
    const cleanName = newCustomerName.trim();
    if ((!cleanPhone && !cleanName) || isSavingCustomer) return;

    setIsSavingCustomer(true);
    try {
      const allowedEmail = fieldsConfig.correo ? checkoutEmail.trim() : '';
      const allowedNotes = fieldsConfig.observacion ? checkoutNotes.trim() : '';
      const res = await createContactApi(storeKey, {
        name: cleanName || undefined,
        phone: cleanPhone || undefined,
        countryCode: newCustomerDial,
        email: allowedEmail || undefined,
        notes: allowedNotes || undefined,
        upsertIfExists: true,
        allowWithoutPhone: true,
        source: 'caja',
      });

      if (!res.success || !res.customerId) {
        notifyAction(res.error || 'No se pudo guardar el contacto', 'error');
        return;
      }

      const saved: CajaCustomer = res.contact || {
        id: res.customerId,
        name: cleanName,
        phone: cleanPhone ? `${newCustomerDial.replace(/\D/g, '')}${cleanPhone.replace(/\D/g, '')}` : '',
        countryCode: newCustomerDial,
        email: allowedEmail || undefined,
        notes: allowedNotes || undefined,
        ordersCount: 0,
      };
      setContactsSource((prev) => {
        const idx = prev.findIndex((c) => c.id === saved.id);
        if (idx >= 0) return prev.map((c, i) => (i === idx ? saved : c));
        return [saved, ...prev];
      });
      setExtraCustomers((prev) => {
        const idx = prev.findIndex((c) => c.id === saved.id);
        if (idx >= 0) return prev.map((c, i) => (i === idx ? saved : c));
        return [saved, ...prev];
      });
      onCustomerSaved?.(saved);
      setSelectedCustomer(saved);
      if (saved.email && !checkoutEmail.trim()) {
        setCheckoutEmail(saved.email);
      }
      setNewCustomerName('');
      setNewCustomerPhone('');
      setCustomerPopoverMode('search');
      setActivePopover(null);
      notifyAction(res.isUpdate ? 'Contacto actualizado' : 'Guardado en Contactos');
      void syncContactsFromCrm();
    } finally {
      setIsSavingCustomer(false);
    }
  };

  const executeSale = async (extra?: {
    customerName?: string;
    customerEmail?: string;
    notes?: string;
  }) => {
    if (cartItems.length === 0 || !selectedPaymentMethod || isSubmittingSale) return;
    if (cartStockValidation.errorMessages.length > 0) {
      notifyAction(cartStockValidation.errorMessages[0], 'error');
      setShowCloseOrderFieldsModal(false);
      return;
    }
    setIsSubmittingSale(true);

    const now = new Date();
    const genNumber = String(Math.floor(100000 + Math.random() * 899999));
    const finalName = (
      fieldsConfig.nombre
        ? (extra?.customerName ?? selectedCustomer?.name ?? '')
        : (selectedCustomer?.name ?? '')
    ).trim();
    const finalPhone = (selectedCustomer?.phone ?? '').trim();
    const finalEmail = (
      fieldsConfig.correo
        ? (extra?.customerEmail ?? (checkoutEmail || selectedCustomer?.email || ''))
        : (selectedCustomer?.email || '')
    ).trim();
    const finalNotes = (
      fieldsConfig.observacion
        ? (extra?.notes ?? checkoutNotes ?? '')
        : ''
    ).trim();

    const orderItems: OrderItem[] = cartItems.map((it, idx) => ({
      id: `ci_${Date.now()}_${idx}`,
      productId: it.productId,
      name: it.name,
      price: it.price,
      quantity: it.quantity,
      imageUrl: it.imageUrl || null,
      variantOptionIds: it.variantOptionIds,
    }));

    const resolvedCustomerId = selectedCustomer?.id || undefined;

    const newOrder: Order = {
      id: `caja_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      orderNumber: genNumber,
      dateStr: now.toISOString(),
      createdAt: now.toISOString(),
      amount: totalAmount,
      currency: settings.currency || 'PEN',
      status: 'Entregado',
      workflowStage: 'finalizado',
      paymentCondition: 'completo',
      pendingPaymentAmount: 0,
      paidAmount: totalAmount,
      salesChannel: 'Tienda física',
      orderOrigin: 'Caja',
      customerId: resolvedCustomerId,
      customerName: finalName || 'Cliente mostrador',
      customerPhone: finalPhone || undefined,
      customerEmail: finalEmail || undefined,
      paymentMethod: selectedPaymentMethod,
      deliveryMethod: 'Retiro en tienda',
      shippingCarrier: 'Retiro en tienda',
      notes: finalNotes || undefined,
      items: orderItems,
    };

    try {
      const res = await onCreateOrder(newOrder);
      if (!res.success) {
        setIsSubmittingSale(false);
        return;
      }
      const savedOrder = res.order || newOrder;
      onLocalStockDeduct?.(
        orderItems.map((it) => ({
          productId: it.productId,
          quantity: it.quantity,
          variantOptionIds: it.variantOptionIds,
        }))
      );

      if (selectedCustomer) {
        const incremented: CajaCustomer = {
          ...selectedCustomer,
          id: savedOrder.customerId || selectedCustomer.id,
          ordersCount: Number(selectedCustomer.ordersCount || 0) + 1,
        };
        setContactsSource((prev) =>
          prev.some((c) => c.id === incremented.id)
            ? prev.map((c) => (c.id === incremented.id ? incremented : c))
            : prev
        );
        setExtraCustomers((prev) =>
          prev.some((c) => c.id === incremented.id)
            ? prev.map((c) => (c.id === incremented.id ? incremented : c))
            : prev
        );
        onCustomerSaved?.(incremented);
      } else if (savedOrder.customerId) {
        void syncContactsFromCrm();
      }

      const displayCustomer =
        finalName && finalName !== 'Cliente mostrador'
          ? finalName
          : finalPhone || undefined;

      setShowCloseOrderFieldsModal(false);
      setCompletedSale({
        order: savedOrder,
        total: Number(savedOrder.amount ?? totalAmount),
        units: totalUnits,
        paymentMethod: selectedPaymentMethod,
        customerName: displayCustomer,
      });
      setSaleToast({
        order: savedOrder,
        amount: Number(savedOrder.amount ?? totalAmount),
        customerName: displayCustomer,
      });

      // Reset cart for next sale
      setCartItems([]);
      setSelectedCustomer(null);
      setSelectedPaymentMethod('');
      setCheckoutName('');
      setCheckoutEmail('');
      setCheckoutNotes('');
      setShowCustomerExtraAccordion(false);
      setMobileStep('catalog');
      setMobileUndoNotice(null);
    } finally {
      setIsSubmittingSale(false);
    }
  };

  const handleChargeClick = () => {
    if (!selectedPaymentMethod || cartItems.length === 0 || isSubmittingSale) return;
    if (cartStockValidation.errorMessages.length > 0) {
      notifyAction(cartStockValidation.errorMessages[0], 'error');
      return;
    }
    const needsName = fieldsConfig.nombre && !selectedCustomer;
    const needsExtra = fieldsConfig.correo || fieldsConfig.observacion || needsName;
    if (needsExtra) {
      setCheckoutName((prev) => prev || selectedCustomer?.name || '');
      setCheckoutEmail((prev) => prev || selectedCustomer?.email || '');
      setShowCloseOrderFieldsModal(true);
      return;
    }
    void executeSale({
      customerEmail: fieldsConfig.correo ? (checkoutEmail || selectedCustomer?.email || '') : (selectedCustomer?.email || ''),
      notes: fieldsConfig.observacion ? checkoutNotes : '',
    });
  };

  const handleScanLookup = (codeRaw: string) => {
    const clean = codeRaw.trim().toLowerCase();
    if (!clean) return;
    const activeProds = products.filter((p) => isProductSellableInCaja(p));

    const findMatchInList = (list: Product[]) => {
      let optIds: string[] | undefined;
      let foundOpt: ProductVariantOption | undefined;
      let found = list.find(
        (p) =>
          (p.barcode || '').trim().toLowerCase() === clean ||
          (p.sku || '').trim().toLowerCase() === clean ||
          p.id.toLowerCase() === clean
      );
      if (!found) {
        for (const p of list) {
          for (const v of p.variants || []) {
            const matchedOpt = (v.options || []).find(
              (o) =>
                o.visible !== false &&
                ((o.barcode || '').trim().toLowerCase() === clean ||
                  (o.sku || '').trim().toLowerCase() === clean)
            );
            if (matchedOpt) {
              found = p;
              optIds = [matchedOpt.id];
              foundOpt = matchedOpt;
              break;
            }
          }
          if (found) break;
        }
      }
      if (!found) {
        found =
          list.find((p) => p.name.toLowerCase() === clean) ||
          list.find((p) => p.name.toLowerCase().includes(clean));
      }
      return { found, optIds, foundOpt };
    };

    const { found: match, optIds: matchedOptionIds, foundOpt } = findMatchInList(activeProds);

    if (!match) {
      const inactiveMatch = findMatchInList(products.filter((p) => !p.isArchived)).found;
      if (inactiveMatch) {
        notifyAction(
          `"${inactiveMatch.name}" está marcado como ${inactiveMatch.productType || 'no disponible'}.`,
          'error'
        );
      } else {
        notifyAction(`No se encontró ningún modelo con "${codeRaw.trim()}"`, 'error');
      }
      return;
    }

    setShowScanModal(false);
    setScanCodeInput('');

    if (match.variants && match.variants.length > 0) {
      const { optionQtyMap } = getCartUsageMaps(cartItems);
      if (foundOpt && getOptionRemainingStock(foundOpt, optionQtyMap) <= 0) {
        notifyAction(`La opción "${foundOpt.name}" de "${match.name}" no tiene stock disponible.`, 'error');
      }
      openProductQuantityModal(match, undefined, matchedOptionIds);
      return;
    }

    const remaining = getSelectionRemainingStock(match, {}, cartItems);
    if (remaining <= 0) {
      notifyAction(`No queda más stock disponible para "${match.name}".`, 'error');
      return;
    }

    const img = match.imageUrl || match.images?.[0] || null;
    const key = `${match.id}_`;
    setCartItems((prev) => {
      const idx = prev.findIndex((it) => it.key === key);
      if (idx >= 0) {
        return prev.map((it, i) => (i === idx ? { ...it, quantity: it.quantity + 1 } : it));
      }
      return [
        ...prev,
        {
          key,
          productId: match.id,
          name: match.name,
          baseName: match.name,
          price: Number(match.price || 0),
          quantity: 1,
          imageUrl: img,
          variantOptionIds: [],
        },
      ];
    });
    notifyAction(`+1 ${match.name} agregado a la venta`);
  };

  const handleStartCameraScan = async () => {
    setCameraScanError('');
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraScanError('No pudimos abrir la cámara en este dispositivo.');
      return;
    }
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true });
      }
      mediaStreamRef.current = stream;
      setCameraScanActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      }, 60);

      const BarcodeDetectorCtor = (window as any).BarcodeDetector;
      if (BarcodeDetectorCtor) {
        const detector = new BarcodeDetectorCtor({
          formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code', 'upc_a'],
        });
        const tick = async () => {
          if (!mediaStreamRef.current || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes && codes.length > 0 && codes[0]?.rawValue) {
              handleScanLookup(String(codes[0].rawValue));
              return;
            }
          } catch {
            // ignore frame error
          }
          if (mediaStreamRef.current) {
            window.setTimeout(tick, 350);
          }
        };
        window.setTimeout(tick, 400);
      } else {
        setCameraScanError('Cámara activa. Toca el botón verde si deseas buscar por código.');
      }
    } catch {
      setCameraScanError('No pudimos abrir la cámara en este dispositivo.');
    }
  };

  const handleCloseClick = () => {
    if (cartItems.length > 0) {
      setDiscardModalMode('exit');
    } else {
      onClose();
    }
  };

  const handleConfirmDiscard = () => {
    const mode = discardModalMode;
    setCartItems([]);
    setSelectedCustomer(null);
    setCheckoutName('');
    setCheckoutEmail('');
    setCheckoutNotes('');
    setShowCustomerExtraAccordion(false);
    setDiscardModalMode(null);
    if (mode === 'exit') {
      onClose();
    }
  };

  const canCharge = Boolean(selectedPaymentMethod) && cartItems.length > 0 && !isSubmittingSale;

  return (
    <div className="min-h-[100dvh] lg:h-[100dvh] lg:overflow-hidden w-full max-w-full overflow-x-clip flex flex-col lg:flex-row bg-[#fcfcfd] text-slate-900 select-none">
      {/* LEFT MAIN PANE: Header + Search/Scan + Product Grid (hidden on mobile when step === 'checkout') */}
      <div
        className={`${
          mobileStep === 'checkout' ? 'hidden lg:flex' : 'flex'
        } flex-1 flex-col min-w-0 min-h-0 w-full bg-white lg:bg-[#fcfcfd]`}
      >
        {/* Pinned Top Header + Search/Scan Bar on mobile */}
        <div className="sticky top-0 z-30 lg:static bg-white/95 backdrop-blur-xs lg:bg-transparent lg:backdrop-blur-none border-b border-slate-200/70 lg:border-b-0 shrink-0">
        {/* Top Bar */}
        <header className="px-3.5 sm:px-7 pt-3.5 sm:pt-5 pb-3 sm:pb-3.5 flex items-center justify-between gap-2 sm:gap-4 shrink-0 relative min-w-0 w-full">
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={handleCloseClick}
              aria-label="Cerrar Caja"
              title="Volver al panel"
              className="lg:hidden w-8 h-8 rounded-lg text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <IoChevronBackOutline className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={handleCloseClick}
              aria-label="Cerrar Caja"
              title="Volver al panel"
              className="hidden lg:flex w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 items-center justify-center transition-colors cursor-pointer shadow-2xs shrink-0"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>
            <h1 className="text-[19px] sm:text-[22px] font-bold tracking-tight text-slate-950 whitespace-nowrap">
              Caja
            </h1>
            <span className="px-2 py-0.5 rounded-md bg-[#f1f2f3] text-[10.5px] font-semibold tracking-wide text-slate-500 uppercase shrink-0">
              BETA
            </span>
          </div>

          {/* Mobile Top-Right Actions: Bell, conditional Trash, and More (...) */}
          <div className="flex lg:hidden items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setShowMobileNotifications((v) => !v)}
              aria-label="Notificaciones"
              className="relative w-9 h-9 rounded-xl text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
            >
              <IoNotificationsOutline className="w-[20px] h-[20px]" />
              {pendingOrdersCount + unreadAnnouncementsCount > 0 && (
                <span
                  className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${
                    hasStoreSpecificUnread ? 'bg-amber-500 animate-pulse' : 'bg-rose-500'
                  }`}
                />
              )}
            </button>

            {totalUnits > 0 && (
              <button
                type="button"
                onClick={() => setDiscardModalMode('clear')}
                aria-label="Descartar venta"
                className="w-9 h-9 rounded-xl text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer"
              >
                <IoTrashOutline className="w-[19px] h-[19px]" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setShowMobileNotifications(false);
                setShowMobileMoreMenu(true);
              }}
              aria-label="Más opciones"
              className="w-9 h-9 rounded-xl text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
            >
              <IoEllipsisHorizontal className="w-[20px] h-[20px]" />
            </button>
          </div>

          {/* Mobile Bell Popover */}
          {showMobileNotifications && (
            <div className="lg:hidden absolute top-14 right-3.5 z-[65] w-80 max-w-[calc(100vw-1.75rem)] max-h-[calc(100dvh-5rem)] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-xl p-3.5 animate-scale-in">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div className="flex items-center gap-1.5">
                  <span className="text-[13.5px] font-bold text-slate-900">Notificaciones</span>
                  {pendingOrdersCount + unreadAnnouncementsCount > 0 && (
                    <span className="px-1.5 py-0.5 text-[10.5px] font-bold rounded-full bg-[#f0fdf4] text-[#164e43] border border-emerald-200/80">
                      {pendingOrdersCount + unreadAnnouncementsCount}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      void loadAnnouncements(announcements.length > 0, true);
                    }}
                    disabled={isLoadingAnnouncements || isRefreshingAnnouncements}
                    aria-label="Actualizar notificaciones"
                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer disabled:opacity-50"
                  >
                    <IoRefreshOutline
                      className={`w-4 h-4 ${isRefreshingAnnouncements ? 'animate-spin text-[#164e43]' : ''}`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowMobileNotifications(false)}
                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                  </button>
                </div>
              </div>
              {pendingOrdersCount > 0 || announcements.length > 0 ? (
                <div className="mt-2.5 space-y-2.5">
                  {pendingOrdersCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMobileNotifications(false);
                        onOpenPendingOrders?.();
                      }}
                      className="w-full px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-between text-left text-xs font-semibold text-slate-800 cursor-pointer"
                    >
                      <span>
                        {pendingOrdersCount}{' '}
                        {pendingOrdersCount === 1 ? 'pedido pendiente' : 'pedidos pendientes'}
                      </span>
                      <IoChevronForwardOutline className="w-4 h-4 text-amber-700" />
                    </button>
                  )}
                  {announcements.map((item, idx) => {
                    const isStoreSpecific = Boolean(item.storeId);
                    const bName = item.badge || 'NUEVO';
                    const cfg = NEWS_BADGE_CONFIG[bName] || {
                      bg: 'bg-emerald-100',
                      text: 'text-emerald-800',
                      border: 'border-emerald-200',
                    };
                    return (
                      <div
                        key={item.id || idx}
                        className={`space-y-1 ${
                          isStoreSpecific
                            ? 'bg-amber-50/70 p-2.5 rounded-xl border border-amber-200/80'
                            : idx > 0
                              ? 'pt-2.5 border-t border-slate-100'
                              : ''
                        }`}
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${cfg.bg} ${cfg.text} ${cfg.border}`}
                          >
                            {bName}
                          </span>
                          {isStoreSpecific && (
                            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300">
                              Para tu negocio
                            </span>
                          )}
                          <span className="text-[10.5px] text-slate-400">
                            {item.dateStr ||
                              (item.createdAt
                                ? new Date(item.createdAt).toLocaleString('es-PE')
                                : '')}
                          </span>
                        </div>
                        <p className="text-xs font-bold text-slate-900 leading-snug">
                          {item.title}
                        </p>
                        <p className="text-[11.5px] text-slate-600 leading-relaxed whitespace-pre-line">
                          {item.description || item.desc || ''}
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : isLoadingAnnouncements ? (
                <p className="py-4 text-center text-xs text-slate-400">
                  Cargando notificaciones...
                </p>
              ) : (
                <p className="py-4 text-center text-xs text-slate-400">
                  No tienes notificaciones
                </p>
              )}
            </div>
          )}

          {/* Desktop Top-Right Actions: ? and Gear */}
          <div className="hidden lg:flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowHelpModal(true)}
              aria-label="Cómo funciona Caja"
              title="Así vendes en el mostrador"
              className="w-9 h-9 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
            >
              <IoHelpCircleOutline className="w-[21px] h-[21px]" />
            </button>
            <button
              type="button"
              onClick={() => setShowFieldsModal(true)}
              aria-label="Campos del pedido"
              title="Campos del pedido"
              className="w-9 h-9 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
            >
              <IoSettingsOutline className="w-[20px] h-[20px]" />
            </button>
          </div>
        </header>

        {/* Search + Scan Bar */}
        <div className="px-3.5 sm:px-7 pb-3 lg:pb-4 flex items-center gap-2 sm:gap-3 shrink-0 min-w-0 w-full">
          <div className="flex-1 min-w-0 flex items-center gap-2 px-3 sm:px-3.5 py-2.5 bg-white border border-slate-200/95 rounded-xl focus-within:border-[#164e43] focus-within:ring-2 focus-within:ring-[#164e43]/15 transition-all">
            <IoSearchOutline className="w-[18px] h-[18px] text-slate-400 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar"
              className="lg:hidden flex-1 w-full min-w-0 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 outline-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar modelo"
              className="hidden lg:block flex-1 w-full min-w-0 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpiar búsqueda"
                className="text-slate-700 hover:text-slate-950 cursor-pointer shrink-0"
              >
                <IoCloseOutline className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowScanModal(true)}
            className="px-3 sm:px-4 py-2.5 rounded-xl bg-[#ecfdf5] hover:bg-[#d1fae5] border border-[#a7f3d0] text-[#164e43] font-semibold text-[13.5px] sm:text-sm flex items-center gap-1.5 sm:gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <BarcodeScanIcon className="w-[17px] h-[17px] sm:w-[18px] sm:h-[18px] shrink-0" />
            <span>Escanear</span>
          </button>
        </div>
        </div>

        {/* Product Grid */}
        <div className="flex-1 lg:overflow-y-auto px-4 sm:px-7 pt-3 lg:pt-0 pb-28 lg:pb-6">
          {visibleProducts.length === 0 ? (
            searchQuery.trim() ? (
              <>
                <p className="lg:hidden pt-6 text-center text-sm text-slate-500">
                  Ninguna prenda con ese nombre o código.
                </p>
                <div className="hidden lg:flex h-full min-h-[240px] flex-col items-center justify-center text-center px-6 py-12">
                  <div className="w-14 h-14 rounded-2xl bg-[#f1f2f3] text-slate-400 flex items-center justify-center mb-3">
                    <HangerIcon className="w-7 h-7" />
                  </div>
                  <p className="text-sm font-semibold text-slate-800">
                    No encontramos modelos para "{searchQuery.trim()}"
                  </p>
                  <p className="text-xs text-slate-500 mt-1 max-w-xs">
                    Prueba con otro nombre o limpia la búsqueda.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="mt-4 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Limpiar búsqueda
                  </button>
                </div>
              </>
            ) : (
              <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center px-6 py-12">
                <div className="w-14 h-14 rounded-2xl bg-[#f1f2f3] text-slate-400 flex items-center justify-center mb-3">
                  <HangerIcon className="w-7 h-7" />
                </div>
                <p className="text-sm font-semibold text-slate-800">
                  No hay modelos disponibles en tu catálogo
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-xs">
                  Agrega productos activos en la sección Productos para venderlos desde Caja.
                </p>
              </div>
            )
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-3.5">
              {visibleProducts.map((product) => {
                const countInSale = cartQtyByProductId.get(product.id) || 0;
                const imgSrc = product.imageUrl || product.images?.[0] || '';
                const dbTotalAvailable = getProductTotalAvailableStock(product, []);
                const remainingAvailable = getProductTotalAvailableStock(product, cartItems);
                const isOutOfStock = dbTotalAvailable <= 0;
                const isPromo =
                  product.productType === 'Promocional:' &&
                  product.previousPrice != null &&
                  product.previousPrice > product.price;

                return (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => {
                      if (isOutOfStock && countInSale === 0) {
                        notifyAction(`"${product.name}" no tiene stock disponible`, 'error');
                        return;
                      }
                      if (remainingAvailable <= 0 && countInSale > 0) {
                        const existingLines = cartItems.filter((it) => it.productId === product.id);
                        if (existingLines.length === 1) {
                          openProductQuantityModal(product, existingLines[0]);
                          return;
                        }
                        notifyAction(`Ya agregaste todo el stock disponible de "${product.name}"`, 'error');
                        return;
                      }
                      openProductQuantityModal(product);
                    }}
                    className={`group text-left bg-white rounded-2xl border transition-all overflow-hidden cursor-pointer flex flex-col min-w-0 w-full focus-visible:outline-2 focus-visible:outline-[#164e43] ${
                      countInSale > 0
                        ? 'border-[#164e43]/55 ring-1 ring-[#164e43]/20'
                        : isOutOfStock
                          ? 'border-slate-200/70 opacity-75'
                          : 'border-slate-200/90 hover:border-slate-300 hover:shadow-xs'
                    }`}
                  >
                    <div className="aspect-[4/3] w-full bg-[#f1f2f3] relative flex items-center justify-center overflow-hidden">
                      {imgSrc ? (
                        <img
                          src={imgSrc}
                          alt={product.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                        />
                      ) : (
                        <HangerIcon className="w-8 h-8 text-slate-400" />
                      )}

                      {countInSale > 0 && (
                        <span className="absolute top-2 right-2 max-w-[calc(100%-1rem)] truncate px-2 py-0.5 rounded-full bg-[#164e43] text-white text-[11px] font-semibold shadow-xs tabular-nums">
                          {countInSale} en la venta
                        </span>
                      )}

                      {isOutOfStock && countInSale === 0 && (
                        <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-white/90 text-[10px] font-semibold text-rose-600 border border-rose-200">
                          Sin stock
                        </span>
                      )}
                    </div>

                    <div className="px-3 sm:px-3.5 py-2.5 bg-white min-w-0 w-full">
                      <div className="text-[13.5px] font-semibold text-slate-900 truncate leading-snug">
                        {product.name}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5 tabular-nums">
                        <span className="text-[12.5px] text-slate-500">
                          S/ {formatCajaMoney(product.price)}
                        </span>
                        {isPromo && (
                          <span className="text-[11px] text-slate-400 line-through">
                            S/ {formatCajaMoney(product.previousPrice || 0)}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* MOBILE FLOATING UNDO SNACKBAR (matching 154537) */}
      {mobileStep === 'catalog' && mobileUndoNotice && !productModalState && !showScanModal && (
        <div className="lg:hidden fixed bottom-[82px] left-3 right-3 z-30 bg-[#0b0b0c] text-white rounded-xl px-4 py-3 flex items-center justify-between gap-3 shadow-xl animate-fade-in">
          <span className="text-[13px] font-medium truncate">
            {mobileUndoNotice.productName} · {mobileUndoNotice.addedQty}{' '}
            {mobileUndoNotice.addedQty === 1 ? 'prenda' : 'prendas'} en la venta
          </span>
          <button
            type="button"
            onClick={() => {
              setCartItems(mobileUndoNotice.prevCart);
              setMobileUndoNotice(null);
            }}
            className="text-[13px] font-bold text-white hover:text-[#6ee7b7] shrink-0 cursor-pointer"
          >
            Deshacer
          </button>
        </div>
      )}

      {/* MOBILE STICKY BOTTOM CHECKOUT BAR (matching 154411 & 154537) */}
      {mobileStep === 'catalog' && !completedSale && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-20 bg-white border-t border-slate-200/95 px-3.5 sm:px-4 py-3 flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 tabular-nums truncate">
              {distinctModelCount} {distinctModelCount === 1 ? 'modelo' : 'modelos'} · {totalUnits}{' '}
              {totalUnits === 1 ? 'prenda' : 'prendas'}
            </div>
            <div className="text-[19px] sm:text-[20px] font-bold text-slate-950 leading-tight tabular-nums">
              S/ {formatCajaMoney(totalAmount)}
            </div>
          </div>

          <button
            type="button"
            disabled={totalUnits === 0}
            onClick={() => {
              setActivePopover(null);
              setMobileStep('checkout');
            }}
            className={`px-5 sm:px-6 py-3 rounded-xl text-[13.5px] sm:text-[14px] font-semibold transition-colors shrink-0 whitespace-nowrap ${
              totalUnits > 0
                ? 'bg-[#164e43] hover:bg-[#123e35] text-white cursor-pointer shadow-xs'
                : 'bg-[#9ebdb6] text-white cursor-not-allowed'
            }`}
          >
            Cerrar venta
          </button>
        </div>
      )}

      {/* RIGHT PANE (Desktop Venta Sidebar) / MOBILE STEP 2 (Cerrar venta screen) */}
      <aside
        ref={popoverContainerRef}
        className={`${
          mobileStep === 'checkout' ? 'flex flex-1 min-h-[100dvh]' : 'hidden lg:flex'
        } w-full min-w-0 lg:w-[370px] xl:w-[390px] shrink-0 bg-white lg:border-l border-slate-200 flex-col relative lg:min-h-0`}
      >
        {/* Mobile Cerrar venta Header */}
        <div className="lg:hidden px-4 pt-3.5 pb-3 flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              setActivePopover(null);
              setMobileStep('catalog');
            }}
            aria-label="Volver al catálogo"
            className="w-8 h-8 rounded-lg text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            <IoChevronBackOutline className="w-5 h-5" />
          </button>
          <h2 className="text-[19px] font-bold text-slate-950">Cerrar venta</h2>
        </div>

        {/* Desktop Venta Header */}
        <div className="hidden lg:flex px-5 pt-5 pb-3 items-center justify-between gap-3 shrink-0">
          <h2 className="text-[17px] font-bold text-slate-950">Venta</h2>
          <div className="flex items-center gap-2.5 text-xs text-slate-500 tabular-nums">
            <span>
              {distinctModelCount} {distinctModelCount === 1 ? 'modelo' : 'modelos'} · {totalUnits}{' '}
              {totalUnits === 1 ? 'prenda' : 'prendas'}
            </span>
            {totalUnits > 0 && (
              <button
                type="button"
                onClick={() => setDiscardModalMode('clear')}
                aria-label="Descartar venta"
                title="Descartar venta"
                className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
              >
                <IoTrashOutline className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Cart Items List */}
        <div className="lg:flex-1 overflow-y-auto px-4 lg:px-5 py-2 space-y-5 max-h-[42dvh] lg:max-h-none">
          {cartItems.length === 0 ? (
            <p className="text-sm text-slate-500">Toca un modelo para empezar</p>
          ) : (
            cartItems.map((item) => (
              <div key={item.key} className="space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const prod = products.find((p) => p.id === item.productId);
                      if (prod) openProductQuantityModal(prod, item);
                    }}
                    className="text-left min-w-0 flex-1 cursor-pointer group"
                  >
                    <div className="text-[14px] font-bold text-slate-950 group-hover:text-[#164e43] transition-colors truncate">
                      {item.name}
                    </div>
                    {cartStockValidation.issueByKey.has(item.key) && (
                      <div className="text-[11px] font-semibold text-rose-600 mt-0.5">
                        {cartStockValidation.issueByKey.get(item.key)}
                      </div>
                    )}
                  </button>
                  <div className="text-right shrink-0">
                    <div className="text-[14px] font-bold text-slate-950 tabular-nums leading-tight">
                      S/ {formatCajaMoney(item.price * item.quantity)}
                    </div>
                    <div className="text-[11.5px] text-slate-500 tabular-nums mt-0.5">
                      {item.quantity} × S/ {formatCajaMoney(item.price)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => {
                      const prod = products.find((p) => p.id === item.productId);
                      if (prod) openProductQuantityModal(prod, item);
                    }}
                    title="Editar cantidad"
                    className="relative w-11 h-11 rounded-xl bg-[#f1f2f3] flex items-center justify-center cursor-pointer hover:ring-2 hover:ring-[#164e43]/30 transition-all"
                  >
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover rounded-xl"
                      />
                    ) : (
                      <HangerIcon className="w-5 h-5 text-slate-400" />
                    )}
                    <span className="absolute -bottom-1 -right-1.5 px-1.5 py-0.5 rounded-full bg-black text-white text-[10px] font-bold leading-none tabular-nums">
                      ×{item.quantity}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setCartItems((prev) => prev.filter((x) => x.key !== item.key))
                    }
                    aria-label={`Quitar ${item.name}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                  >
                    <IoTrashOutline className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Bottom Checkout Footer (Anchored to bottom on Desktop, flows right after items on Mobile) */}
        <div className="border-t border-slate-100 lg:border-slate-200 p-4 space-y-2.5 bg-white shrink-0">
          {/* Customer Row */}
          <button
            type="button"
            onClick={() => {
              setCustomerPopoverMode('search');
              setShowCustomerExtraAccordion(false);
              setActivePopover((prev) => (prev === 'customer' ? null : 'customer'));
            }}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200/95 bg-white hover:bg-slate-50/70 flex items-center justify-between gap-3 transition-colors cursor-pointer text-left"
          >
            {selectedCustomer ? (
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-full bg-[#ecfdf5] text-[#164e43] text-xs font-bold flex items-center justify-center shrink-0 uppercase">
                  {selectedCustomer.name && selectedCustomer.name !== selectedCustomer.phone ? (
                    selectedCustomer.name[0].toUpperCase()
                  ) : (
                    <IoPersonOutline className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-[13.5px] font-bold text-slate-950 truncate leading-tight tabular-nums">
                    {selectedCustomer.name && selectedCustomer.name !== selectedCustomer.phone
                      ? selectedCustomer.name
                      : formatPhoneDisplay(selectedCustomer.phone)}
                  </div>
                  {selectedCustomer.phone &&
                    selectedCustomer.name &&
                    selectedCustomer.name !== selectedCustomer.phone && (
                      <div className="text-[11.5px] text-slate-500 tabular-nums mt-0.5">
                        {formatPhoneDisplay(selectedCustomer.phone)}
                      </div>
                    )}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 min-w-0">
                <IoPersonOutline className="w-[18px] h-[18px] text-slate-500 shrink-0" />
                <span className="text-[13.5px] font-semibold text-slate-900 truncate">
                  Sin cliente
                </span>
              </div>
            )}

            <span className="text-[13px] font-semibold text-[#164e43] shrink-0">
              {selectedCustomer ? 'Cambiar' : 'Elegir'}
            </span>
          </button>

          {/* POPOVER: Cliente (Right below Customer row on Mobile, above footer on Desktop) */}
          {activePopover === 'customer' && (
            <div className="lg:absolute lg:bottom-[174px] lg:left-3 lg:right-3 lg:max-h-[calc(100dvh-200px)] lg:overflow-y-auto z-40 bg-white rounded-2xl border border-slate-200/95 shadow-[0_14px_40px_rgba(15,23,42,0.14)] p-4 animate-scale-in">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-[15px] font-bold text-slate-950">Cliente</h3>
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    setCustomerPopoverMode('search');
                  }}
                  aria-label="Cerrar selector de cliente"
                  className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </button>
              </div>

              {customerPopoverMode === 'search' ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white border-2 border-[#164e43]/60 focus-within:border-[#164e43]">
                    <IoSearchOutline className="w-4 h-4 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      autoFocus
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      placeholder="Nombre o WhatsApp"
                      className="flex-1 min-w-0 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 outline-none"
                    />
                  </div>

                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 -mx-1 px-1">
                    {filteredCustomers.length === 0 ? (
                      <div className="py-3 text-xs text-slate-400 text-center">
                        No se encontraron contactos
                      </div>
                    ) : (
                      filteredCustomers.map((cust) => {
                        const displayTitle =
                          cust.name && cust.name !== cust.phone
                            ? cust.name
                            : formatPhoneDisplay(cust.phone);
                        const displaySub =
                          cust.phone && cust.name && cust.name !== cust.phone
                            ? formatPhoneDisplay(cust.phone)
                            : '';
                        return (
                          <button
                            key={cust.id}
                            type="button"
                            onClick={() => {
                              setSelectedCustomer(cust);
                              if (cust.email) {
                                setCheckoutEmail(cust.email);
                              }
                              setActivePopover(null);
                            }}
                            className="w-full py-2.5 px-2 rounded-xl hover:bg-slate-50 flex items-center justify-between gap-2.5 text-left cursor-pointer transition-colors"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-[13.5px] font-bold text-slate-900 truncate">
                                {displayTitle}
                              </div>
                              {(displaySub || (cust.tags && cust.tags.length > 0)) && (
                                <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                  {displaySub && (
                                    <span className="text-[11.5px] text-slate-500 tabular-nums">
                                      {displaySub}
                                    </span>
                                  )}
                                  {cust.tags?.slice(0, 2).map((tag) => (
                                    <span
                                      key={tag.id}
                                      className="px-1.5 py-0.5 rounded-md bg-slate-100 text-[10.5px] font-medium text-slate-600 leading-none"
                                    >
                                      {tag.name}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                            <span className="text-xs text-slate-500 shrink-0 tabular-nums">
                              {cust.ordersCount}{' '}
                              {cust.ordersCount === 1 ? 'compra' : 'compras'}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>

                  <div className="pt-1 border-t border-slate-100 space-y-1">
                    {selectedCustomer && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCustomer(null);
                          setActivePopover(null);
                        }}
                        className="w-full py-2 px-1 rounded-xl hover:bg-slate-50 flex items-center gap-2.5 text-[13.5px] font-medium text-slate-700 cursor-pointer text-left"
                      >
                        <IoPersonOutline className="w-4 h-4 text-slate-400 shrink-0" />
                        <span>Sin cliente</span>
                      </button>
                    )}

                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setCustomerPopoverMode('create')}
                        className="inline-flex items-center gap-2 py-1.5 px-1 text-[13.5px] font-semibold text-[#164e43] hover:text-[#123e35] cursor-pointer"
                      >
                        <IoPersonAddOutline className="w-4 h-4" />
                        <span>Nueva clienta</span>
                      </button>

                      {onOpenInContacts && (
                        <button
                          type="button"
                          onClick={() => {
                            const cid = selectedCustomer?.id;
                            setActivePopover(null);
                            onOpenInContacts(cid);
                          }}
                          className="inline-flex items-center gap-1 py-1.5 px-1 text-[12.5px] font-medium text-slate-600 hover:text-[#164e43] cursor-pointer"
                        >
                          <span>{selectedCustomer ? 'Ver en Contactos' : 'Ir a Contactos'}</span>
                          <IoOpenOutline className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {(fieldsConfig.correo || fieldsConfig.observacion) && (
                    <div className="pt-2.5 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setShowCustomerExtraAccordion((v) => !v)}
                        className="w-full flex items-center justify-between py-1 text-[13px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer transition-colors"
                      >
                        <span>
                          {fieldsConfig.correo && fieldsConfig.observacion
                            ? 'Correo y observación'
                            : fieldsConfig.correo
                              ? 'Correo'
                              : 'Observación'}
                        </span>
                        <IoChevronDownOutline
                          className={`w-4 h-4 text-slate-400 transition-transform ${
                            showCustomerExtraAccordion ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      {showCustomerExtraAccordion && (
                        <div className="mt-2.5 space-y-3">
                          {fieldsConfig.correo && (
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="text-[13px] font-semibold text-slate-900">
                                  Correo
                                </label>
                              </div>
                              <input
                                type="email"
                                value={checkoutEmail}
                                onChange={(e) => setCheckoutEmail(e.target.value)}
                                placeholder="Ej: ana@email.com"
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm text-slate-900 placeholder:text-slate-400 outline-none"
                              />
                            </div>
                          )}

                          {fieldsConfig.observacion && (
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="text-[13px] font-semibold text-slate-900">
                                  Observación
                                </label>
                              </div>
                              <textarea
                                rows={2}
                                value={checkoutNotes}
                                onChange={(e) => setCheckoutNotes(e.target.value)}
                                placeholder="Ej: envolver para regalo"
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm text-slate-900 placeholder:text-slate-400 outline-none resize-none"
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <form onSubmit={handleSaveNewCustomer} className="space-y-3.5">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[13px] font-semibold text-slate-900">
                        Nombre
                      </label>
                      <span className="text-xs text-slate-400">Opcional</span>
                    </div>
                    <input
                      type="text"
                      autoFocus
                      value={newCustomerName}
                      onChange={(e) => setNewCustomerName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#164e43]/60 focus:border-[#164e43] text-sm text-slate-900 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[13px] font-semibold text-slate-900 mb-1.5">
                      WhatsApp
                    </label>
                    <div className="flex items-stretch rounded-xl border border-slate-200 overflow-hidden bg-slate-50/60 focus-within:border-[#164e43]">
                      <div className="relative flex items-center border-r border-slate-200 bg-white">
                        <select
                          value={newCustomerDial}
                          onChange={(e) => setNewCustomerDial(e.target.value)}
                          aria-label="Código de país"
                          className="appearance-none bg-transparent pl-3 pr-7 py-2.5 text-xs font-semibold text-slate-800 outline-none cursor-pointer"
                        >
                          {COUNTRY_CODES.map((cc) => (
                            <option key={cc.code} value={cc.dial}>
                              {cc.code} {cc.dial}
                            </option>
                          ))}
                        </select>
                        <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-500 absolute right-2 pointer-events-none" />
                      </div>
                      <input
                        type="tel"
                        value={newCustomerPhone}
                        onChange={(e) => setNewCustomerPhone(e.target.value)}
                        placeholder={
                          COUNTRY_CODES.find((c) => c.dial === newCustomerDial)?.placeholder ||
                          '912 345 678'
                        }
                        className="flex-1 min-w-0 px-3 py-2.5 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setCustomerPopoverMode('search')}
                      className="py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[13.5px] font-semibold text-slate-800 cursor-pointer transition-colors"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingCustomer || (!newCustomerPhone.trim() && !newCustomerName.trim())}
                      className="py-2.5 px-4 rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:bg-[#9ebdb6] text-white text-[13.5px] font-semibold cursor-pointer disabled:cursor-not-allowed transition-colors"
                    >
                      {isSavingCustomer ? 'Guardando...' : 'Guardar clienta'}
                    </button>
                  </div>

                  {(fieldsConfig.correo || fieldsConfig.observacion) && (
                    <div className="pt-2.5 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setShowCustomerExtraAccordion((v) => !v)}
                        className="w-full flex items-center justify-between py-1 text-[13px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer transition-colors"
                      >
                        <span>
                          {fieldsConfig.correo && fieldsConfig.observacion
                            ? 'Correo y observación'
                            : fieldsConfig.correo
                              ? 'Correo'
                              : 'Observación'}
                        </span>
                        <IoChevronDownOutline
                          className={`w-4 h-4 text-slate-400 transition-transform ${
                            showCustomerExtraAccordion ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      {showCustomerExtraAccordion && (
                        <div className="mt-2.5 space-y-3">
                          {fieldsConfig.correo && (
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="text-[13px] font-semibold text-slate-900">
                                  Correo
                                </label>
                              </div>
                              <input
                                type="email"
                                value={checkoutEmail}
                                onChange={(e) => setCheckoutEmail(e.target.value)}
                                placeholder="Ej: ana@email.com"
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm text-slate-900 placeholder:text-slate-400 outline-none"
                              />
                            </div>
                          )}

                          {fieldsConfig.observacion && (
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="text-[13px] font-semibold text-slate-900">
                                  Observación
                                </label>
                              </div>
                              <textarea
                                rows={2}
                                value={checkoutNotes}
                                onChange={(e) => setCheckoutNotes(e.target.value)}
                                placeholder="Ej: envolver para regalo"
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm text-slate-900 placeholder:text-slate-400 outline-none resize-none"
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </form>
              )}
            </div>
          )}

          {/* Payment Method Row */}
          <button
            type="button"
            onClick={() => {
              setActivePopover((prev) => (prev === 'payment' ? null : 'payment'));
            }}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200/95 bg-white hover:bg-slate-50/70 flex items-center justify-between gap-3 transition-colors cursor-pointer text-left"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <IoWalletOutline className="w-[18px] h-[18px] text-[#164e43] shrink-0" />
              <span className="text-[13.5px] font-semibold text-slate-900 truncate">
                {selectedPaymentMethod || 'Cómo pagó'}
              </span>
            </div>
            <span className="text-[13px] font-semibold text-[#164e43] shrink-0">
              Cambiar
            </span>
          </button>

          {/* POPOVER: Cómo pagó (Right below Payment row on Mobile, above footer on Desktop) */}
          {activePopover === 'payment' && (
            <div className="lg:absolute lg:bottom-[114px] lg:left-3 lg:right-3 lg:max-h-[calc(100dvh-140px)] lg:overflow-y-auto z-40 bg-white rounded-2xl border border-slate-200/95 shadow-[0_14px_40px_rgba(15,23,42,0.14)] p-4 animate-scale-in">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5 relative">
                  <h3 className="text-[15px] font-bold text-slate-950">Cómo pagó</h3>
                  <button
                    type="button"
                    onClick={() => setPaymentInfoOpen((v) => !v)}
                    aria-label="Información de métodos de pago"
                    className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <IoInformationCircleOutline className="w-4 h-4" />
                  </button>
                  {paymentInfoOpen && (
                    <div className="absolute left-0 top-6 z-50 w-56 max-w-[calc(100vw-3rem)] p-2.5 rounded-xl bg-slate-900 text-white text-[11.5px] leading-snug shadow-lg">
                      Elige el medio de pago recibido en mostrador para registrarlo en el pedido.
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    setPaymentInfoOpen(false);
                  }}
                  aria-label="Cerrar selector de método de pago"
                  className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </button>
              </div>

              <div className="max-h-56 overflow-y-auto pr-1 space-y-0.5">
                {paymentMethods.length === 0 ? (
                  <div className="px-2.5 py-3 rounded-xl bg-amber-50/80 border border-amber-200/80 text-[12px] text-amber-900">
                    No tienes métodos de pago activos. Activa al menos uno para cobrar desde Caja.
                  </div>
                ) : (
                  paymentMethods.map((method) => {
                    const isSelected = selectedPaymentMethod === method;
                    return (
                      <button
                        key={method}
                        type="button"
                        onClick={() => {
                          setSelectedPaymentMethod(method);
                          setActivePopover(null);
                          setPaymentInfoOpen(false);
                        }}
                        className={`w-full px-2.5 py-2 rounded-xl text-left text-[13.5px] flex items-center justify-between cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                            : 'text-slate-900 hover:bg-slate-50 font-medium'
                        }`}
                      >
                        <span>{method}</span>
                        {isSelected && <IoCheckmarkOutline className="w-4 h-4 text-[#164e43]" />}
                      </button>
                    );
                  })
                )}
              </div>

              <div className="mt-2 pt-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    onEditPaymentMethods();
                  }}
                  className="text-[13.5px] font-semibold text-[#164e43] hover:text-[#123e35] cursor-pointer"
                >
                  Editar mis métodos de pago
                </button>
              </div>
            </div>
          )}

          {/* Primary Charge CTA */}
          <button
            type="button"
            disabled={!canCharge}
            onClick={handleChargeClick}
            className={`w-full py-3 px-4 rounded-xl text-[14px] font-semibold transition-colors flex items-center justify-center gap-2 tabular-nums ${
              canCharge
                ? 'bg-[#164e43] hover:bg-[#123e35] text-white cursor-pointer shadow-xs'
                : 'bg-[#f1f2f3] text-slate-400 cursor-not-allowed'
            }`}
          >
            {isSubmittingSale ? (
              <>
                <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                <span>Registrando...</span>
              </>
            ) : !selectedPaymentMethod ? (
              <span>Elige cómo pagó</span>
            ) : (
              <span>Cobrar S/ {formatCajaMoney(totalAmount)}</span>
            )}
          </button>
        </div>
      </aside>

      {/* FLOATING TOP-RIGHT / MOBILE TOP ORDER TOAST (matching 151545 & 154738) */}
      {saleToast && (
        <div className="fixed top-3 left-3 right-3 lg:left-auto lg:top-4 lg:right-4 z-[135] lg:w-80 bg-white rounded-2xl border border-slate-200 shadow-xl p-3.5 flex items-start gap-3 animate-fade-in">
          <div className="w-9 h-9 rounded-full bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
            <IoBagHandleOutline className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0 text-left">
            <div className="text-[13px] font-bold text-slate-950 tabular-nums">
              Nuevo pedido · S/ {Number(saleToast.amount || 0).toFixed(2)}
            </div>
            <div className="hidden lg:block text-xs text-slate-500 truncate mt-0.5">
              {saleToast.customerName ? `de ${saleToast.customerName}` : 'Venta en Caja'}
            </div>
            {onOpenOrderInTerminados && (
              <button
                type="button"
                onClick={() => {
                  const ord = saleToast.order;
                  setSaleToast(null);
                  setCompletedSale(null);
                  onOpenOrderInTerminados(ord);
                }}
                className="mt-1 lg:mt-1.5 text-xs font-semibold text-[#164e43] hover:underline cursor-pointer"
              >
                Ver pedido
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSaleToast(null)}
            aria-label="Cerrar notificación"
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <IoCloseOutline className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* MODAL 1: Product Quantity / Variant (Bottom sheet on mobile, Centered modal on desktop) */}
      {productModalState && (
        <div
          className="fixed inset-0 z-[110] bg-black/45 flex items-end lg:items-center justify-center p-0 lg:p-4 animate-fade-in"
          onClick={() => setProductModalState(null)}
        >
          <div
            className="bg-white rounded-t-3xl lg:rounded-2xl max-w-[500px] w-full max-h-[90dvh] flex flex-col shadow-2xl border border-slate-200/80 overflow-hidden animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="lg:hidden pt-2.5 pb-1 flex justify-center shrink-0">
              <span className="w-10 h-1 rounded-full bg-slate-200" />
            </div>
            <div className="px-5 lg:px-6 pt-3 lg:pt-5 pb-4 flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#f1f2f3] flex items-center justify-center shrink-0 overflow-hidden">
                  {productModalState.product.imageUrl || productModalState.product.images?.[0] ? (
                    <img
                      src={
                        productModalState.product.imageUrl ||
                        productModalState.product.images?.[0]
                      }
                      alt={productModalState.product.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <HangerIcon className="w-5 h-5 text-slate-400" />
                  )}
                </div>
                <h3 className="text-base font-bold text-slate-950 truncate">
                  {productModalState.product.name}
                </h3>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span className="text-sm font-medium text-slate-500 tabular-nums">
                  S/ {formatCajaMoney(modalComputedPrice)}
                </span>
                <button
                  type="button"
                  onClick={() => setProductModalState(null)}
                  aria-label="Cerrar"
                  className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="px-6 pb-5 space-y-4 flex-1 min-h-0 overflow-y-auto">
              {/* Optional Variants if product defines them */}
              {productModalState.product.variants &&
                productModalState.product.variants.length > 0 && (
                  <div className="space-y-3 pt-1">
                    {productModalState.product.variants.map((variant) => {
                      const chosenIds = selectedVariantOptions[variant.id] || [];
                      return (
                        <div key={variant.id} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-800">
                              {variant.title}
                            </span>
                            {variant.isRequired && (
                              <span className="text-[11px] text-slate-400">Obligatorio</span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {variant.options
                              .filter((o) => o.visible !== false)
                              .map((opt) => {
                                const active = chosenIds.includes(opt.id);
                                const optTracked = isOptionStockTracked(opt);
                                const optRemaining = getOptionRemainingStock(
                                  opt,
                                  modalEditingUsageMaps.optionQtyMap
                                );
                                const effectiveOptRemaining = Math.min(
                                  optRemaining,
                                  modalProductBaseRemaining
                                );
                                const isOptExhausted =
                                  (optTracked && optRemaining <= 0) ||
                                  modalProductBaseRemaining <= 0;

                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    disabled={!active && isOptExhausted}
                                    onClick={() =>
                                      toggleModalVariantOption(
                                        variant.id,
                                        opt.id,
                                        variant.selectionType,
                                        variant.maxSelections
                                      )
                                    }
                                    className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                      active
                                        ? 'bg-[#ecfdf5] border-[#164e43] text-[#164e43] font-semibold'
                                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                    }`}
                                  >
                                    {opt.name}
                                    {opt.price > 0 ? ` (+S/ ${formatCajaMoney(opt.price)})` : ''}
                                    {optTracked && (
                                      <span
                                        className={`ml-1 text-[10.5px] ${
                                          effectiveOptRemaining <= 0
                                            ? 'text-rose-500 font-semibold'
                                            : 'text-slate-400'
                                        }`}
                                      >
                                        {effectiveOptRemaining <= 0
                                          ? '· Agotado'
                                          : `· ${effectiveOptRemaining} disp.`}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

              {/* Quantity Stepper Row */}
              <div className="flex items-center justify-between pt-2">
                <div>
                  <span className="text-[14px] font-semibold text-slate-900">Cantidad</span>
                  {Number.isFinite(modalMaxQty) && (
                    <div
                      className={`text-[11.5px] mt-0.5 tabular-nums ${
                        modalMaxQty <= 0 ? 'text-rose-600 font-semibold' : 'text-slate-500'
                      }`}
                    >
                      {modalMaxQty <= 0
                        ? 'Sin stock disponible'
                        : `Máx. ${modalMaxQty} ${modalMaxQty === 1 ? 'disponible' : 'disponibles'}`}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-3.5">
                  <button
                    type="button"
                    disabled={modalQty <= 0}
                    onClick={() => setModalQty((q) => Math.max(0, q - 1))}
                    aria-label="Disminuir cantidad"
                    className="w-10 h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 flex items-center justify-center text-lg cursor-pointer transition-colors"
                  >
                    −
                  </button>
                  <span className="w-6 text-center text-[15px] font-bold text-slate-950 tabular-nums">
                    {modalQty}
                  </span>
                  <button
                    type="button"
                    disabled={modalQty >= modalMaxQty}
                    onClick={() =>
                      setModalQty((q) =>
                        Number.isFinite(modalMaxQty) ? Math.min(modalMaxQty, q + 1) : q + 1
                      )
                    }
                    aria-label="Aumentar cantidad"
                    className={`w-10 h-10 rounded-xl border bg-white hover:bg-[#ecfdf5]/50 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white disabled:hover:border-slate-200 text-slate-800 flex items-center justify-center text-lg cursor-pointer transition-colors ${
                      modalQty === 0 && modalMaxQty > 0
                        ? 'border-[#164e43] ring-1 ring-[#164e43]/25'
                        : 'border-slate-200 hover:border-[#164e43]'
                    }`}
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            <div className="px-5 lg:px-6 pt-2 pb-5 lg:py-4 lg:border-t lg:border-slate-100 flex justify-end shrink-0">
              <button
                type="button"
                disabled={
                  (modalQty <= 0 && !productModalState.editingKey) ||
                  (modalQty > 0 && modalQty > modalMaxQty)
                }
                onClick={handleConfirmProductModal}
                className={`w-full lg:w-auto px-5 py-3 lg:py-2.5 rounded-xl text-[13.5px] font-semibold transition-colors tabular-nums ${
                  modalQty > 0 && modalQty <= modalMaxQty
                    ? 'bg-[#164e43] hover:bg-[#123e35] text-white cursor-pointer shadow-xs'
                    : modalQty === 0 && productModalState.editingKey
                      ? 'bg-[#c54136] hover:bg-[#b0352b] text-white cursor-pointer'
                      : 'bg-[#f1f2f3] text-slate-400 cursor-not-allowed'
                }`}
              >
                {modalQty > 0
                  ? `${productModalState.editingKey ? 'Actualizar' : 'Agregar'} ${modalQty} ${
                      modalQty === 1 ? 'prenda' : 'prendas'
                    } · S/ ${formatCajaMoney(modalComputedPrice * modalQty)}`
                  : productModalState.editingKey
                    ? 'Quitar de la venta'
                    : modalMaxQty <= 0
                      ? 'Sin stock disponible'
                      : 'Elige las prendas'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Campos del pedido (151356) */}
      {showFieldsModal && (
        <div
          className="fixed inset-0 z-[110] bg-black/45 flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setShowFieldsModal(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-[440px] w-full max-h-[90dvh] overflow-y-auto p-6 shadow-2xl border border-slate-200/80 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-[17px] font-bold text-slate-950">Campos del pedido</h3>
                <p className="text-[13px] text-slate-500 mt-1.5 leading-relaxed">
                  Elige qué pide Cerrar pedido. Vale para todos en esta tienda.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowFieldsModal(false)}
                aria-label="Cerrar"
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <IoCloseOutline className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-5 rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
              {(
                [
                  { key: 'nombre', label: 'Nombre' },
                  { key: 'correo', label: 'Correo' },
                  { key: 'observacion', label: 'Observación' },
                ] as const
              ).map((field) => {
                const enabled = fieldsConfig[field.key];
                return (
                  <div
                    key={field.key}
                    className="px-4 py-3.5 flex items-center justify-between gap-3 bg-white"
                  >
                    <span className="text-[14px] font-semibold text-slate-900">
                      {field.label}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={field.label}
                      onClick={() => updateFieldsConfig({ [field.key]: !enabled })}
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer flex items-center ${
                        enabled ? 'bg-[#164e43]' : 'bg-slate-200'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                          enabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Optional Close Order Extra Fields (when Correo / Observación / missing Nombre are enabled) */}
      {showCloseOrderFieldsModal && (
        <div
          className="fixed inset-0 z-[115] bg-black/45 flex items-center justify-center p-4 animate-fade-in"
          onClick={() => !isSubmittingSale && setShowCloseOrderFieldsModal(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void executeSale({
                customerName: checkoutName,
                customerEmail: checkoutEmail,
                notes: checkoutNotes,
              });
            }}
            className="bg-white rounded-2xl max-w-[440px] w-full max-h-[90dvh] overflow-y-auto p-6 shadow-2xl border border-slate-200/80 space-y-4 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[17px] font-bold text-slate-950">Cerrar pedido</h3>
              <button
                type="button"
                onClick={() => setShowCloseOrderFieldsModal(false)}
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
              >
                <IoCloseOutline className="w-4 h-4" />
              </button>
            </div>

            {fieldsConfig.nombre && (
              <div>
                <label className="block text-[13px] font-semibold text-slate-800 mb-1">
                  Nombre
                </label>
                <input
                  type="text"
                  value={checkoutName}
                  onChange={(e) => setCheckoutName(e.target.value)}
                  placeholder="Nombre del cliente"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm outline-none"
                />
              </div>
            )}

            {fieldsConfig.correo && (
              <div>
                <label className="block text-[13px] font-semibold text-slate-800 mb-1">
                  Correo
                </label>
                <input
                  type="email"
                  value={checkoutEmail}
                  onChange={(e) => setCheckoutEmail(e.target.value)}
                  placeholder="cliente@correo.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm outline-none"
                />
              </div>
            )}

            {fieldsConfig.observacion && (
              <div>
                <label className="block text-[13px] font-semibold text-slate-800 mb-1">
                  Observación
                </label>
                <textarea
                  rows={3}
                  value={checkoutNotes}
                  onChange={(e) => setCheckoutNotes(e.target.value)}
                  placeholder="Notas sobre la venta en mostrador..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm outline-none resize-none"
                />
              </div>
            )}

            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowCloseOrderFieldsModal(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[13.5px] font-semibold text-slate-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSubmittingSale}
                className="px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13.5px] font-semibold cursor-pointer tabular-nums"
              >
                {isSubmittingSale ? 'Registrando...' : `Cobrar S/ ${formatCajaMoney(totalAmount)}`}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 4: Así vendes en el mostrador (151517) */}
      {showHelpModal && (
        <div
          className="fixed inset-0 z-[110] bg-black/45 flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setShowHelpModal(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-[440px] w-full max-h-[90dvh] overflow-y-auto p-6 shadow-2xl border border-slate-200/80 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-[17px] font-bold text-slate-950">
                Así vendes en el mostrador
              </h3>
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                aria-label="Cerrar"
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
              >
                <IoCloseOutline className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-3.5 text-[13.5px] text-slate-700">
              {[
                'Busca la prenda por nombre o código.',
                'Revisa las prendas y las cantidades.',
                'Toca Confirmar venta, indica cómo pagó la clienta y regístrala.',
                'La venta entra en Pedidos y descuenta el stock.',
              ].map((step, idx) => (
                <li key={idx} className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-[#ecfdf5] text-[#164e43] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                    {idx + 1}
                  </span>
                  <span className="leading-snug">{step}</span>
                </li>
              ))}
            </ol>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13.5px] font-semibold cursor-pointer transition-colors"
              >
                Empezar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: ¿Descartar esta venta? (151445) */}
      {discardModalMode && (
        <div
          className="fixed inset-0 z-[120] bg-black/45 flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setDiscardModalMode(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-[440px] w-full max-h-[90dvh] overflow-y-auto p-6 shadow-2xl border border-slate-200/80 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-[17px] font-bold text-slate-950">
              ¿Descartar esta venta?
            </h3>
            <p className="text-[13.5px] text-slate-500 mt-1.5">
              Quitas {totalUnits} {totalUnits === 1 ? 'prenda' : 'prendas'} y la venta empieza de cero.
            </p>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDiscardModalMode(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[13.5px] font-semibold text-slate-800 cursor-pointer transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDiscard}
                className="px-5 py-2.5 rounded-xl bg-[#c54136] hover:bg-[#b0352b] text-white text-[13.5px] font-semibold cursor-pointer transition-colors"
              >
                Descartar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 6: Venta registrada (Full-screen on mobile 154738/154746, modal on desktop 151545) */}
      {completedSale && (
        <div className="fixed inset-0 z-[120] bg-white lg:bg-black/45 flex flex-col lg:items-center lg:justify-center p-5 lg:p-4 animate-fade-in overflow-y-auto">
          <div className="flex-1 lg:flex-none flex flex-col justify-between lg:justify-start bg-white lg:rounded-2xl max-w-[440px] w-full lg:max-h-[90dvh] lg:overflow-y-auto mx-auto lg:p-6 lg:shadow-2xl lg:border lg:border-slate-200/80 relative text-center animate-scale-in">
            <button
              type="button"
              onClick={() => setCompletedSale(null)}
              aria-label="Cerrar"
              className="hidden lg:flex absolute top-4 right-4 p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
            >
              <IoCloseOutline className="w-4 h-4" />
            </button>

            <div className="pt-14 lg:pt-0">
              <div className="w-12 h-12 mx-auto rounded-full bg-[#ecfdf5] text-[#16a34a] flex items-center justify-center">
                <IoCheckmarkOutline className="w-6 h-6" />
              </div>

              <h3 className="text-[22px] lg:text-xl font-bold text-slate-950 mt-4 lg:mt-3.5">
                Venta registrada
              </h3>
              <p className="text-[13.5px] text-slate-500 mt-1 tabular-nums">
                S/ {formatCajaMoney(completedSale.total)} · {completedSale.units}{' '}
                {completedSale.units === 1 ? 'prenda' : 'prendas'} · {completedSale.paymentMethod}
              </p>

              <div className="mt-6 lg:mt-5 rounded-2xl border border-slate-200 divide-y divide-slate-100 text-left overflow-hidden">
                <div className="px-4 py-3.5 lg:py-3 flex items-center gap-3 text-[13.5px] font-medium text-slate-900">
                  <IoCheckmarkOutline className="w-4 h-4 text-[#16a34a] shrink-0" />
                  <span>Stock actualizado</span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const ord = completedSale.order;
                    setCompletedSale(null);
                    if (onOpenOrderInTerminados) {
                      onOpenOrderInTerminados(ord);
                    } else {
                      onClose();
                    }
                  }}
                  className="w-full px-4 py-3.5 lg:py-3 flex items-center justify-between gap-3 text-[13.5px] font-medium text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer text-left"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <IoCheckmarkOutline className="w-4 h-4 text-[#16a34a] shrink-0" />
                    <span className="truncate tabular-nums">
                      Pedido #{getOrderDisplayNumber(completedSale.order)} en «Terminados»
                    </span>
                  </span>
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
                </button>

                <div className="px-4 py-3.5 lg:py-3 flex items-center gap-3 text-[13.5px] font-medium text-slate-900">
                  <IoCheckmarkOutline className="w-4 h-4 text-[#16a34a] shrink-0" />
                  <span className="truncate">
                    {completedSale.customerName
                      ? `Compra guardada en ${completedSale.customerName}`
                      : 'Venta registrada en mostrador'}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-6 lg:mt-5 flex flex-col-reverse lg:grid lg:grid-cols-2 gap-2.5 pb-2 lg:pb-0">
              <button
                type="button"
                disabled={isPrintingReceipt}
                onClick={async () => {
                  if (isPrintingReceipt) return;
                  setIsPrintingReceipt(true);
                  try {
                    await printOrderPdf(completedSale.order, settings);
                  } finally {
                    setIsPrintingReceipt(false);
                  }
                }}
                className={`py-3 lg:py-2.5 px-4 rounded-xl border text-[13.5px] font-semibold transition-colors inline-flex items-center justify-center gap-2 ${
                  isPrintingReceipt
                    ? 'border-[#164e43]/30 bg-[#f0fdf4] text-[#164e43] cursor-wait'
                    : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-900 cursor-pointer'
                }`}
              >
                {isPrintingReceipt ? (
                  <>
                    <span className="w-4 h-4 rounded-full border-2 border-[#164e43]/25 border-t-[#164e43] animate-spin shrink-0" />
                    <span>Imprimiendo...</span>
                  </>
                ) : (
                  <>
                    <IoPrintOutline className="hidden lg:inline w-4 h-4 text-slate-600 shrink-0" />
                    <span>Imprimir comprobante</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setCompletedSale(null)}
                className="py-3 lg:py-2.5 px-4 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13.5px] font-semibold cursor-pointer transition-colors"
              >
                Nueva venta
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 7: Escanear etiquetas (Unified full-screen dark camera UI for Laptop & Mobile) */}
      {showScanModal && (
        <div className="fixed inset-0 z-[115] bg-[#0b0b0d] text-white flex flex-col justify-between p-4 sm:p-5 pb-6 overflow-y-auto animate-fade-in">
          <div>
            <div className="relative flex items-center justify-center h-10">
              <button
                type="button"
                onClick={() => setShowScanModal(false)}
                aria-label="Cerrar escáner"
                className="absolute left-0 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
              <h3 className="text-[15px] font-bold">Escanear etiquetas</h3>
            </div>

            <div className="mt-3 flex justify-center">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/15 text-xs font-semibold tabular-nums">
                <IoBagHandleOutline className="w-4 h-4 text-white/90" />
                <span>
                  {totalUnits} {totalUnits === 1 ? 'prenda' : 'prendas'} · S/{' '}
                  {totalAmount.toFixed(2)}
                </span>
              </div>
            </div>
          </div>

          <div className="my-auto w-full max-w-[340px] mx-auto">
            <div className="aspect-[4/3] w-full rounded-2xl border-2 border-white/60 overflow-hidden bg-black relative flex items-center justify-center">
              {cameraScanActive && (
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
              )}
            </div>

            {showMobileManualScanInput && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleScanLookup(scanCodeInput);
                }}
                className="mt-3 flex gap-2"
              >
                <input
                  ref={scanInputRef}
                  type="text"
                  autoFocus
                  value={scanCodeInput}
                  onChange={(e) => setScanCodeInput(e.target.value)}
                  placeholder="Código o nombre del modelo..."
                  className="flex-1 w-full min-w-0 px-3.5 py-2.5 rounded-xl bg-white text-slate-900 text-sm outline-none"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-semibold cursor-pointer shrink-0"
                >
                  Agregar
                </button>
              </form>
            )}
          </div>

          <div className="space-y-4 w-full">
            {cameraScanError && (
              <div className="px-4 py-3 rounded-xl bg-[#fdf0f0] text-[#b42318] text-xs sm:text-[13px] font-medium text-center">
                {cameraScanError}
              </div>
            )}

            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setShowMobileManualScanInput((v) => !v)}
                aria-label="Ingresar código manualmente o escanear"
                title="Ingresar código o nombre manualmente"
                className="w-14 h-14 rounded-full bg-[#164e43] hover:bg-[#123e35] border-2 border-white/35 text-white flex items-center justify-center shadow-lg cursor-pointer transition-colors"
              >
                <BarcodeScanIcon className="w-6 h-6" />
              </button>
            </div>

            {totalUnits > 0 && (
              <button
                type="button"
                onClick={() => {
                  setShowScanModal(false);
                  setMobileStep('checkout');
                }}
                className="w-full max-w-md mx-auto block py-3.5 rounded-xl bg-white hover:bg-slate-100 text-slate-950 text-sm font-semibold cursor-pointer transition-colors"
              >
                Ir al pedido
              </button>
            )}
          </div>
        </div>
      )}

      {/* MOBILE BOTTOM SHEET: Más opciones (154420) */}
      {showMobileMoreMenu && (
        <div
          className="lg:hidden fixed inset-0 z-[110] bg-black/45 flex items-end justify-center animate-fade-in"
          onClick={() => setShowMobileMoreMenu(false)}
        >
          <div
            className="bg-white rounded-t-3xl w-full max-h-[88dvh] overflow-y-auto px-5 pt-3 pb-7 shadow-2xl space-y-4 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-center">
              <span className="w-10 h-1 rounded-full bg-slate-200" />
            </div>

            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-bold text-slate-950">Más opciones</h3>
              <button
                type="button"
                onClick={() => setShowMobileMoreMenu(false)}
                aria-label="Cerrar"
                className="w-8 h-8 rounded-xl border border-slate-200 bg-white text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <IoCloseOutline className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  setShowMobileMoreMenu(false);
                  setShowFieldsModal(true);
                }}
                className="w-full px-4 py-3.5 flex items-center gap-3 text-left text-[14px] font-medium text-slate-900 hover:bg-slate-50 cursor-pointer"
              >
                <IoSettingsOutline className="w-[18px] h-[18px] text-slate-500 shrink-0" />
                <span>Configurar campos del pedido</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowMobileMoreMenu(false);
                  setShowHelpModal(true);
                }}
                className="w-full px-4 py-3.5 flex items-center gap-3 text-left text-[14px] font-medium text-slate-900 hover:bg-slate-50 cursor-pointer"
              >
                <IoHelpCircleOutline className="w-[18px] h-[18px] text-slate-500 shrink-0" />
                <span>Cómo funciona</span>
              </button>
            </div>

            <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  setShowMobileMoreMenu(false);
                  if (onOpenMaya) {
                    onOpenMaya();
                  } else {
                    onClose();
                  }
                }}
                className="w-full px-4 py-3.5 flex items-center gap-3 text-left text-[14px] font-medium text-slate-900 hover:bg-slate-50 cursor-pointer"
              >
                <IoSparklesOutline className="w-[18px] h-[18px] text-slate-500 shrink-0" />
                <span>Maya</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowMobileMoreMenu(false);
                  if (onOpenPlans) {
                    onOpenPlans();
                  } else {
                    onClose();
                  }
                }}
                className="w-full px-4 py-3.5 flex items-center gap-3 text-left text-[14px] font-medium text-slate-900 hover:bg-slate-50 cursor-pointer"
              >
                <IoCardOutline className="w-[18px] h-[18px] text-slate-500 shrink-0" />
                <span>Planes y precios</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowMobileMoreMenu(false);
                  if (onOpenHelp) {
                    onOpenHelp();
                  } else {
                    setShowHelpModal(true);
                  }
                }}
                className="w-full px-4 py-3.5 flex items-center gap-3 text-left text-[14px] font-medium text-slate-900 hover:bg-slate-50 cursor-pointer"
              >
                <IoOpenOutline className="w-[18px] h-[18px] text-slate-500 shrink-0" />
                <span>Soporte</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

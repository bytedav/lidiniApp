import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  MiWebBlockProps,
  MiWebConfig,
  MiWebLiveDbContext,
  MiWebProductSort,
  MiWebStorefrontFields,
  Product,
  ShippingDeliveryTemplate,
  StoreCategoryItem,
  StoreSettings,
} from '../../types';
import { DEFAULT_STOREFRONT_FIELDS } from './miWebUtils';
import { computePromotionDiscount } from '../orders/orderHelpers';
import {
  IoAddOutline,
  IoArrowBackOutline,
  IoCheckmarkOutline,
  IoCloseOutline,
  IoLogoWhatsapp,
  IoPricetagOutline,
  IoRemoveOutline,
} from '../../components/Icons';
import { notifyAction } from '../../components/ActionToast';

export interface CartEntry {
  key: string;
  product: Product;
  quantity: number;
  selectedOptionIds: string[];
  selectedOptionLabels: string[];
  unitPrice: number;
  note?: string;
}

export interface EnrichedStoreCategory extends StoreCategoryItem {
  count: number;
  thumb: string;
}

const CURRENCY_SYMBOL_BY_COUNTRY: Record<string, string> = {
  Perú: 'S/',
  Peru: 'S/',
  México: '$',
  Mexico: '$',
  Colombia: '$',
  Chile: '$',
  Argentina: '$',
  Ecuador: '$',
  España: '€',
  Spain: '€',
  'Estados Unidos': '$',
};

export interface StorefrontContextValue {
  settings: StoreSettings;
  products: Product[];
  config: MiWebConfig;
  dbContext: MiWebLiveDbContext | null;
  viewport: 'mobile' | 'desktop';
  editMode: boolean;
  fieldsCfg: MiWebStorefrontFields;
  resolvedGroupingMode: 'fluida' | 'colapsada';
  resolvedLayoutBlock: 'vertical' | 'horizontal';
  isVerticalBlock: boolean;
  effectiveDark: boolean;
  primaryColor: string;
  radius: {
    card: string;
    button: string;
    input: string;
    pill: string;
  };
  titleFontCss: string;
  bodyFontCss: string;
  pageBg: string;
  surfaceTint: string;
  surfaceBg: string;
  mutedText: string;
  inputBg: string;
  photoAspectClass: string;
  formatPrice: (val: number) => string;
  visibleProducts: Product[];
  featuredProducts: Product[];
  resolvedCategories: EnrichedStoreCategory[];
  filteredAndSortedProducts: Product[];
  searchTerm: string;
  setSearchTerm: React.Dispatch<React.SetStateAction<string>>;
  activeCategory: string;
  setActiveCategory: React.Dispatch<React.SetStateAction<string>>;
  sortBy: MiWebProductSort;
  setSortBy: React.Dispatch<React.SetStateAction<MiWebProductSort>>;
  collapsedCategories: Record<string, boolean>;
  setCollapsedCategories: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  buyerColorOverride: 'claro' | 'oscuro' | null;
  setBuyerColorOverride: React.Dispatch<React.SetStateAction<'claro' | 'oscuro' | null>>;
  openProductModal: (product: Product) => void;
  setCouponInput: React.Dispatch<React.SetStateAction<string>>;
  renderProductCard: (product: Product, blockProps?: MiWebBlockProps) => React.ReactNode;
  renderFeaturedCarouselCard: (product: Product, showBadgesFlag: boolean) => React.ReactNode;
}

const StorefrontContext = createContext<StorefrontContextValue | null>(null);

export const useStorefrontContext = (): StorefrontContextValue => {
  const ctx = useContext(StorefrontContext);
  if (!ctx) {
    throw new Error('useStorefrontContext must be used inside StorefrontProvider');
  }
  return ctx;
};

interface StorefrontProviderProps {
  settings: StoreSettings;
  products: Product[];
  config: MiWebConfig;
  categoriesFull?: StoreCategoryItem[];
  dbContext?: MiWebLiveDbContext | null;
  viewport?: 'mobile' | 'desktop';
  editMode?: boolean;
  children: React.ReactNode;
}

export const StorefrontProvider: React.FC<StorefrontProviderProps> = ({
  settings,
  products,
  config,
  categoriesFull,
  dbContext = null,
  viewport = 'mobile',
  editMode = false,
  children,
}) => {
  const isMobileFrame = viewport === 'mobile';
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('Todo');
  const [sortBy, setSortBy] = useState<MiWebProductSort>(config.display.productSort || 'relevancia');
  const [buyerColorOverride, setBuyerColorOverride] = useState<'claro' | 'oscuro' | null>(null);
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});

  // Interactive preview drawers
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [modalVariantChoices, setModalVariantChoices] = useState<Record<string, string[]>>({});
  const [modalQty, setModalQty] = useState<number>(1);
  const [modalSpecialNotes, setModalSpecialNotes] = useState<string>('');
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [drawerStep, setDrawerStep] = useState<'closed' | 'cart' | 'checkout' | 'summary'>('closed');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discount: number;
    label: string;
  } | null>(null);
  const [checkoutName, setCheckoutName] = useState('');
  const [checkoutPhone, setCheckoutPhone] = useState('');
  const [checkoutEmail, setCheckoutEmail] = useState('');
  const [checkoutDoc, setCheckoutDoc] = useState('');
  const [checkoutAddress, setCheckoutAddress] = useState('');
  const [checkoutNote, setCheckoutNote] = useState('');
  const [selectedDeliveryId, setSelectedDeliveryId] = useState('');
  const [selectedPaymentId, setSelectedPaymentId] = useState('');

  const fieldsCfg: MiWebStorefrontFields = {
    ...DEFAULT_STOREFRONT_FIELDS,
    ...(config.storefrontFields || {}),
  };

  const resolvedGroupingMode: 'fluida' | 'colapsada' =
    config.display.groupingMode || (config.display.groupBySubcategory ? 'colapsada' : 'fluida');
  const resolvedLayoutBlock: 'vertical' | 'horizontal' =
    config.display.layoutBlock || (config.display.cardSize === 'grande' ? 'vertical' : 'horizontal');
  const isVerticalBlock = resolvedLayoutBlock === 'vertical' || config.display.cardSize === 'grande';

  useEffect(() => {
    setSortBy(config.display.productSort || 'relevancia');
  }, [config.display.productSort]);

  useEffect(() => {
    setBuyerColorOverride(null);
  }, [config.design.colorMode]);

  useEffect(() => {
    setCollapsedCategories({});
  }, [resolvedGroupingMode]);

  const effectiveDark = useMemo(() => {
    if (buyerColorOverride) return buyerColorOverride === 'oscuro';
    return config.design.colorMode === 'oscuro';
  }, [config.design.colorMode, buyerColorOverride]);

  const primaryColor = config.design.primaryColor || '#164e43';
  const radius = {
    card: 'rounded-xl',
    button: 'rounded-lg',
    input: 'rounded-lg',
    pill: 'rounded-md',
  };
  const titleFontCss = "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif";
  const bodyFontCss = "'Inter', system-ui, sans-serif";
  const currencySymbol = CURRENCY_SYMBOL_BY_COUNTRY[settings.country || 'Perú'] || 'S/';

  const formatPrice = (val: number) => {
    const num = Number(val) || 0;
    return config.design.hideDecimals
      ? `${currencySymbol} ${Math.round(num)}`
      : `${currencySymbol} ${num.toFixed(2)}`;
  };

  const visibleProducts = useMemo(
    () => products.filter((p) => !p.isArchived && p.productType !== 'Oculto:'),
    [products]
  );

  const resolvedCategories = useMemo<EnrichedStoreCategory[]>(() => {
    const countMap = new Map<string, number>();
    const sampleImgMap = new Map<string, string>();
    for (const p of visibleProducts) {
      const cat = (p.category || '').trim();
      if (!cat) continue;
      countMap.set(cat, (countMap.get(cat) || 0) + 1);
      if (!sampleImgMap.has(cat)) {
        const img = p.imageUrl || (p.images && p.images[0]) || '';
        if (img) sampleImgMap.set(cat, img);
      }
    }

    const baseList: StoreCategoryItem[] =
      categoriesFull && categoriesFull.length > 0
        ? categoriesFull
        : Array.from(countMap.keys()).map((name, idx) => ({
            id: `cat-${idx}-${name}`,
            name,
            sortOrder: idx,
            isVisible: true,
            imageUrl: sampleImgMap.get(name) || null,
          }));

    const onlyVisible = baseList.filter((c) => c.isVisible !== false);
    const enriched = onlyVisible.map((c) => ({
      ...c,
      count: countMap.get(c.name) || 0,
      thumb: c.imageUrl || sampleImgMap.get(c.name) || '',
    }));

    if (config.display.categorySort === 'az') {
      enriched.sort((a, b) => a.name.localeCompare(b.name, 'es'));
    } else if (config.display.categorySort === 'mas_productos') {
      enriched.sort((a, b) => b.count - a.count || a.sortOrder - b.sortOrder);
    } else {
      enriched.sort((a, b) => a.sortOrder - b.sortOrder);
    }

    return enriched;
  }, [categoriesFull, visibleProducts, config.display.categorySort]);

  const sortProductList = (list: Product[]) => {
    const sorted = [...list];
    switch (sortBy) {
      case 'menor_precio':
        sorted.sort((a, b) => Number(a.price) - Number(b.price));
        break;
      case 'mayor_precio':
        sorted.sort((a, b) => Number(b.price) - Number(a.price));
        break;
      case 'nombre':
        sorted.sort((a, b) => a.name.localeCompare(b.name, 'es'));
        break;
      case 'mas_vendidos':
        sorted.sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));
        break;
      case 'manual':
        sorted.sort((a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999));
        break;
      case 'mas_recientes':
        sorted.reverse();
        break;
      case 'relevancia':
      default:
        sorted.sort(
          (a, b) =>
            Number(b.isFeatured) - Number(a.isFeatured) ||
            (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999)
        );
        break;
    }
    return sorted;
  };

  const filteredAndSortedProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = visibleProducts.filter((p) => {
      const matchesCat =
        activeCategory === 'Todo' ||
        (p.category || '').trim().toLowerCase() === activeCategory.trim().toLowerCase();
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
      );
    });
    return sortProductList(list);
  }, [visibleProducts, activeCategory, searchTerm, sortBy]);

  const featuredProducts = useMemo(
    () => sortProductList(visibleProducts.filter((p) => p.isFeatured)),
    [visibleProducts, sortBy]
  );

  const deliveryTemplateLabels: Record<ShippingDeliveryTemplate, string> = {
    motorizado: 'Motorizado',
    olva: 'Olva Courier',
    recojo_tienda: 'Retiro en tienda',
    personalizado: 'Personalizado',
  };

  const configuredDeliveryOptions = useMemo(() => {
    const out: Array<{
      id: string;
      label: string;
      zoneName: string;
      template: ShippingDeliveryTemplate;
      cost: number | null;
      pickupAddress?: string;
      pickupPointName?: string;
      requiredFields: string[];
    }> = [];
    for (const z of settings.shippingZones || []) {
      if (!z || z.isActive === false) continue;
      for (const dt of z.deliveryTypes || []) {
        if (!dt || dt.isReady === false) continue;
        const label = (dt.customName || '').trim() || deliveryTemplateLabels[dt.template] || 'Envío';
        let cost: number | null = null;
        if (dt.costMode === 'gratis') {
          cost = 0;
        } else if (dt.costMode === 'fijo' && dt.fixedCost !== undefined && dt.fixedCost !== '') {
          const parsed = Number(dt.fixedCost);
          if (Number.isFinite(parsed) && parsed >= 0) cost = parsed;
        }
        out.push({
          id: dt.id,
          label,
          zoneName: z.name,
          template: dt.template,
          cost,
          pickupAddress: dt.pickupAddress,
          pickupPointName: dt.pickupPointName,
          requiredFields: Array.isArray(dt.requiredFields) ? dt.requiredFields : [],
        });
      }
    }
    return out;
  }, [settings.shippingZones]);

  const configuredPaymentOptions = useMemo(() => {
    const out: Array<{ id: string; name: string; instructions: string; isOnline: boolean }> = [];
    const pc = settings.paymentConfig;
    if (!pc) return out;
    for (const m of pc.manualMethods || []) {
      if (!m || m.isActive === false || !m.name?.trim()) continue;
      out.push({
        id: m.id,
        name: m.name.trim(),
        instructions: m.instructions || '',
        isOnline: false,
      });
    }
    if (pc.onlinePaymentEnabled && pc.mercadoPagoConnected) {
      out.push({
        id: 'mercado-pago',
        name: 'Mercado Pago',
        instructions: pc.mercadoPagoAccountLabel
          ? `Link automático (${pc.mercadoPagoAccountLabel})`
          : 'Pago en línea automático',
        isOnline: true,
      });
    }
    return out;
  }, [settings.paymentConfig]);

  useEffect(() => {
    if (configuredDeliveryOptions.length > 0 && !configuredDeliveryOptions.some((d) => d.id === selectedDeliveryId)) {
      setSelectedDeliveryId(configuredDeliveryOptions[0].id);
    } else if (configuredDeliveryOptions.length === 0 && selectedDeliveryId) {
      setSelectedDeliveryId('');
    }
  }, [configuredDeliveryOptions, selectedDeliveryId]);

  useEffect(() => {
    if (configuredPaymentOptions.length > 0 && !configuredPaymentOptions.some((p) => p.id === selectedPaymentId)) {
      setSelectedPaymentId(configuredPaymentOptions[0].id);
    } else if (configuredPaymentOptions.length === 0 && selectedPaymentId) {
      setSelectedPaymentId('');
    }
  }, [configuredPaymentOptions, selectedPaymentId]);

  const selectedDelivery = useMemo(
    () => configuredDeliveryOptions.find((d) => d.id === selectedDeliveryId) || configuredDeliveryOptions[0] || null,
    [configuredDeliveryOptions, selectedDeliveryId]
  );

  const selectedPayment = useMemo(
    () => configuredPaymentOptions.find((p) => p.id === selectedPaymentId) || configuredPaymentOptions[0] || null,
    [configuredPaymentOptions, selectedPaymentId]
  );

  const openProductModal = (product: Product) => {
    const defaults: Record<string, string[]> = {};
    if (product.variants && product.variants.length > 0) {
      product.variants.forEach((v) => {
        const visibleOpts = v.options.filter(
          (o) =>
            o.visible !== false &&
            o.hasStock !== false &&
            !(o.manageStock && typeof o.stockQuantity === 'number' && o.stockQuantity <= 0)
        );
        const fallbackOpts = v.options.filter((o) => o.visible !== false);
        if (v.isRequired && visibleOpts.length > 0) {
          defaults[v.id] = [visibleOpts[0].id];
        } else if (v.isRequired && fallbackOpts.length > 0) {
          defaults[v.id] = [fallbackOpts[0].id];
        } else {
          defaults[v.id] = [];
        }
      });
    }
    setModalVariantChoices(defaults);
    setModalQty(1);
    setModalSpecialNotes('');
    setSelectedProduct(product);
  };

  const computeProductSelectedUnitPrice = (
    product: Product,
    choices: Record<string, string[]>
  ): { unitPrice: number; ids: string[]; labels: string[] } => {
    const optionMap = new Map<string, { name: string; price: number }>();
    for (const v of product.variants || []) {
      for (const o of v.options || []) {
        optionMap.set(o.id, { name: o.name, price: Number(o.price) || 0 });
      }
    }
    const sortedIds = Object.values(choices).flat().sort();
    const extraPrice = sortedIds.reduce((sum, id) => sum + (optionMap.get(id)?.price || 0), 0);
    const labels = sortedIds.map((id) => optionMap.get(id)?.name || '').filter(Boolean);
    return {
      unitPrice: Math.max(0, Number(product.price) + extraPrice),
      ids: sortedIds,
      labels,
    };
  };

  const addToCart = (
    product: Product,
    qty: number = 1,
    choices: Record<string, string[]> = {},
    note: string = ''
  ) => {
    const { unitPrice, ids, labels } = computeProductSelectedUnitPrice(product, choices);
    const cleanNote = note.trim();
    const key = `${product.id}::${ids.join(',')}::${cleanNote}`;

    setCart((prev) => {
      const existing = prev.find((e) => e.key === key);
      if (existing) {
        return prev.map((e) => (e.key === key ? { ...e, quantity: e.quantity + qty } : e));
      }
      return [
        ...prev,
        {
          key,
          product,
          quantity: qty,
          selectedOptionIds: ids,
          selectedOptionLabels: labels,
          unitPrice,
          note: cleanNote || undefined,
        },
      ];
    });
    notifyAction(`Vista previa: ${product.name} agregado`);
  };

  const updateCartItemQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((e) => (e.key === key ? { ...e, quantity: e.quantity + delta } : e))
        .filter((e) => e.quantity > 0)
    );
  };

  const totalCartItems = cart.reduce((acc, c) => acc + c.quantity, 0);
  const cartSubtotal = useMemo(
    () => cart.reduce((acc, entry) => acc + entry.unitPrice * entry.quantity, 0),
    [cart]
  );
  const discountValue = appliedCoupon ? Math.min(cartSubtotal, appliedCoupon.discount) : 0;
  const checkoutShippingCost = selectedDelivery?.cost ?? 0;
  const cartTotal = Math.max(0, cartSubtotal - discountValue);
  const checkoutFinalTotal = Math.max(0, +(cartTotal + checkoutShippingCost).toFixed(2));

  const handleApplyCoupon = () => {
    const clean = couponInput.trim().toUpperCase();
    if (!clean) return;
    const nowMs = Date.now();
    const matchedPromo = (settings.promotions || []).find((p) => {
      if (!p.isActive) return false;
      if ((p.code || '').trim().toUpperCase() !== clean) return false;
      if (p.startDate && new Date(p.startDate).getTime() > nowMs) return false;
      if (p.endDate && new Date(p.endDate).getTime() < nowMs) return false;
      return true;
    });

    if (matchedPromo) {
      if (matchedPromo.minPurchase != null && cartSubtotal < Number(matchedPromo.minPurchase)) {
        notifyAction(
          `El código "${clean}" requiere compra mínima de ${formatPrice(Number(matchedPromo.minPurchase))}`,
          'error'
        );
        return;
      }
      const cartAsOrderItems = cart.map((entry) => ({
        productId: entry.product.id,
        price: entry.unitPrice,
        quantity: entry.quantity,
      }));
      const disc = computePromotionDiscount(cartAsOrderItems, matchedPromo, products);
      setAppliedCoupon({
        code: clean,
        discount: disc,
        label: matchedPromo.name,
      });
      notifyAction(`Promoción ${clean} aplicada`);
      return;
    }

    notifyAction(`El código "${clean}" no existe o está inactivo en tu BD`, 'error');
  };

  const pageBg = effectiveDark ? 'bg-[#0b1210] text-slate-100' : 'bg-[#f8fafc] text-slate-900';
  const surfaceTint = effectiveDark ? '#0b1210' : '#f8fafc';
  const surfaceBg = effectiveDark
    ? 'bg-[#121d19] border-emerald-900/50 text-slate-100'
    : 'bg-white border-slate-200/90 text-slate-900';
  const mutedText = effectiveDark ? 'text-slate-400' : 'text-slate-500';
  const inputBg = effectiveDark
    ? 'bg-[#16231e] border-emerald-900/60 text-white placeholder:text-slate-400'
    : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400';
  const photoAspectClass =
    config.display.photoRatio === 'vertical' ? 'aspect-[3/4]' : 'aspect-square';

  const getProductBadges = (
    product: Product,
    showBadgesFlag: boolean
  ): Array<{ label: string; tone: 'discount' | 'new' | 'hot' | 'consult' | 'out' }> => {
    if (!showBadgesFlag) return [];
    const items: Array<{ label: string; tone: 'discount' | 'new' | 'hot' | 'consult' | 'out' }> = [];
    if (product.productType === 'Sin stock:') {
      items.push({ label: 'Sin stock', tone: 'out' });
    }
    const hasDiscount = product.previousPrice && product.previousPrice > product.price;
    if (hasDiscount) {
      const pct = Math.round(((product.previousPrice! - product.price) / product.previousPrice!) * 100);
      if (pct > 0) items.push({ label: `-${pct}%`, tone: 'discount' });
    }
    if (product.productType === 'A consultar:') {
      items.push({ label: 'A consultar', tone: 'consult' });
    }
    for (const badge of product.badges || []) {
      const b = String(badge || '').trim();
      if (!b) continue;
      if (b.toLowerCase().includes('vendid') || b.toLowerCase().includes('top')) {
        items.push({ label: b, tone: 'hot' });
      } else {
        items.push({ label: b, tone: 'new' });
      }
    }
    return items.slice(0, 3);
  };

  const renderBadgePill = (
    b: { label: string; tone: 'discount' | 'new' | 'hot' | 'consult' | 'out' },
    i: number,
    overlay = false
  ) => (
    <span
      key={i}
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-full leading-none shadow-2xs max-w-full truncate ${
        b.tone === 'discount'
          ? 'bg-orange-500 text-white'
          : b.tone === 'out'
            ? overlay
              ? 'bg-white/95 text-rose-600 border border-rose-200'
              : 'bg-rose-50 text-rose-600 border border-rose-200'
            : b.tone === 'hot'
              ? overlay
                ? 'bg-white/95 text-slate-900 border border-slate-200/80'
                : 'bg-amber-50 text-amber-800 border border-amber-200'
              : b.tone === 'consult'
                ? overlay
                  ? 'bg-white/95 text-purple-700 border border-purple-200'
                  : 'bg-purple-50 text-purple-700 border border-purple-200'
                : overlay
                  ? 'bg-white/95 text-slate-800 border border-slate-200/80'
                  : 'bg-slate-50 text-slate-700 border border-slate-200'
      }`}
    >
      {b.tone === 'out' && <span>✕</span>}
      {b.tone === 'hot' && <span>🔥</span>}
      {b.tone === 'new' && <span className="text-[9px] font-black text-sky-600">NEW</span>}
      <span>{b.label}</span>
    </span>
  );

  const renderProductCard = (product: Product, blockProps?: MiWebBlockProps) => {
    const imgUrl = product.imageUrl || (product.images && product.images[0]) || '';
    const isCompact = config.display.cardSize === 'compacta';
    const isLarge = isVerticalBlock;
    const showBadgesFlag = blockProps?.showBadges ?? fieldsCfg.showBadges;
    const showPrevPriceFlag = blockProps?.showPreviousPrice ?? fieldsCfg.showPreviousPrice;
    const showStockWarnFlag = blockProps?.showStockWarning ?? fieldsCfg.showStockWarning;
    const showDescFlag = blockProps?.showDescription ?? fieldsCfg.showShortDescription;

    const hasDiscount =
      showPrevPriceFlag && product.previousPrice && product.previousPrice > product.price;
    const isConsult = product.productType === 'A consultar:';
    const isOut = product.productType === 'Sin stock:';
    const lowStock =
      showStockWarnFlag &&
      !isOut &&
      !isConsult &&
      product.manageStock &&
      typeof product.stockQuantity === 'number' &&
      product.stockQuantity > 0 &&
      product.stockQuantity <= 5;
    const badges = getProductBadges(product, showBadgesFlag);

    if (isLarge) {
      return (
        <div
          key={product.id}
          onClick={() => openProductModal(product)}
          className={`group min-w-0 w-full flex flex-col border overflow-hidden cursor-pointer transition-shadow hover:shadow-md ${
            product.isFeatured
              ? effectiveDark
                ? 'bg-amber-950/20 border-amber-400'
                : 'bg-amber-50/45 border-amber-400'
              : surfaceBg
          } ${radius.card}`}
        >
          <div
            className={`relative w-full overflow-hidden ${photoAspectClass} ${
              effectiveDark ? 'bg-[#16231e]' : 'bg-slate-200/75'
            }`}
          >
            {imgUrl ? (
              <img
                src={imgUrl}
                alt={product.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                loading="lazy"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <IoPricetagOutline className="w-7 h-7 text-slate-400/70" />
              </div>
            )}
            {badges.length > 0 && (
              <div className="absolute top-2 left-2 right-2 flex flex-col items-start gap-1 max-w-full overflow-hidden">
                {badges.map((b, i) => renderBadgePill(b, i, true))}
              </div>
            )}
          </div>

          <div className="p-3 space-y-1 min-w-0">
            <h4
              style={{ fontFamily: titleFontCss }}
              className={`text-[13px] font-semibold leading-snug line-clamp-2 break-words ${
                config.display.titleCase === 'mayusculas' ? 'uppercase tracking-wide' : ''
              }`}
            >
              {product.name}
            </h4>
            {showDescFlag && product.description && (
              <p className={`text-[11px] line-clamp-1 break-words ${mutedText}`}>{product.description}</p>
            )}
            <div className="flex items-baseline gap-1.5 pt-0.5 flex-wrap">
              {isConsult ? (
                <span className="text-[12.5px] font-bold" style={{ color: primaryColor }}>
                  A consultar
                </span>
              ) : isOut ? (
                <span className="text-[11.5px] font-semibold text-rose-500">Sin stock</span>
              ) : (
                <>
                  <span
                    className="text-[14px] font-extrabold tabular-nums"
                    style={{ color: primaryColor }}
                  >
                    {formatPrice(product.price)}
                  </span>
                  {hasDiscount && (
                    <span className="text-[11px] line-through opacity-50 tabular-nums">
                      {formatPrice(product.previousPrice!)}
                    </span>
                  )}
                </>
              )}
            </div>
            {lowStock && (
              <p className="text-[11px] font-semibold text-orange-600">
                Últimas {product.stockQuantity} disponibles
              </p>
            )}
          </div>
        </div>
      );
    }

    return (
      <div
        key={product.id}
        onClick={() => openProductModal(product)}
        className={`group min-w-0 w-full overflow-hidden flex items-center justify-between gap-3 border cursor-pointer transition-all hover:shadow-sm ${
          isCompact ? 'p-2.5' : 'p-3'
        } ${
          product.isFeatured
            ? effectiveDark
              ? 'bg-[#17231e] border-amber-400/80'
              : 'bg-amber-50/35 border-amber-400'
            : surfaceBg
        } ${radius.card}`}
      >
        <div className="flex-1 min-w-0 space-y-1">
          {badges.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 max-w-full">
              {badges.map((b, i) => renderBadgePill(b, i, false))}
            </div>
          )}

          <h4
            style={{ fontFamily: titleFontCss }}
            className={`${isCompact ? 'text-[12px]' : 'text-[13px]'} font-bold leading-snug line-clamp-1 break-words ${
              config.display.titleCase === 'mayusculas' ? 'uppercase' : ''
            }`}
          >
            {product.name}
          </h4>

          {!isCompact && showDescFlag && product.description && (
            <p className={`text-[11.5px] leading-snug line-clamp-1 break-words ${mutedText}`}>
              {product.description}
            </p>
          )}

          <div className="flex items-baseline gap-2 pt-0.5 flex-wrap">
            {isConsult ? (
              <span className="text-[12.5px] font-bold" style={{ color: primaryColor }}>
                A consultar
              </span>
            ) : isOut ? (
              <span className="text-[11.5px] font-semibold text-rose-500">Sin stock</span>
            ) : (
              <>
                <span
                  className="text-[14px] font-extrabold tabular-nums"
                  style={{ color: primaryColor }}
                >
                  {formatPrice(product.price)}
                </span>
                {hasDiscount && (
                  <span className="text-[11px] line-through opacity-50 tabular-nums">
                    {formatPrice(product.previousPrice!)}
                  </span>
                )}
              </>
            )}
          </div>

          {lowStock && (
            <p className="text-[11px] font-semibold text-orange-600">
              {product.stockQuantity === 1
                ? 'Última 1 disponible'
                : `Últimas ${product.stockQuantity} disponibles`}
            </p>
          )}
        </div>

        <div
          className={`shrink-0 overflow-hidden bg-slate-100 border border-slate-200/70 ${
            isCompact ? 'w-16 h-16' : config.display.photoRatio === 'vertical' ? 'w-20 h-24' : 'w-20 h-20'
          } ${radius.button}`}
        >
          {imgUrl ? (
            <img
              src={imgUrl}
              alt={product.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              loading="lazy"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-slate-200/70">
              <IoPricetagOutline className="w-5 h-5 text-slate-400" />
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderFeaturedCarouselCard = (product: Product, showBadgesFlag: boolean) => {
    const imgUrl = product.imageUrl || (product.images && product.images[0]) || '';
    const badges = getProductBadges(product, showBadgesFlag);
    const isConsult = product.productType === 'A consultar:';
    const hasDiscount =
      fieldsCfg.showPreviousPrice &&
      product.previousPrice &&
      product.previousPrice > product.price;

    return (
      <div
        key={`feat-${product.id}`}
        onClick={() => openProductModal(product)}
        className={`shrink-0 border overflow-hidden cursor-pointer transition-shadow hover:shadow-md flex flex-col ${
          isMobileFrame ? 'w-[158px]' : 'w-[196px]'
        } ${
          effectiveDark ? 'bg-[#121d19] border-amber-400/80' : 'bg-white border-amber-400/90'
        } ${radius.card}`}
      >
        <div
          className={`relative w-full ${photoAspectClass} ${
            effectiveDark ? 'bg-[#16231e]' : 'bg-slate-200/75'
          } overflow-hidden`}
        >
          {imgUrl ? (
            <img
              src={imgUrl}
              alt={product.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <IoPricetagOutline className="w-7 h-7 text-slate-400/70" />
            </div>
          )}
          {badges.length > 0 && (
            <div className="absolute top-2 left-2 right-2 flex flex-wrap gap-1 max-w-full overflow-hidden">
              {badges.map((b, i) => renderBadgePill(b, i, true))}
            </div>
          )}
        </div>
        <div className="p-2.5 space-y-1 flex-1 flex flex-col justify-between min-w-0">
          <div className="min-w-0">
            <h4
              style={{ fontFamily: titleFontCss }}
              className={`text-[12.5px] font-bold leading-snug line-clamp-2 break-words ${
                config.display.titleCase === 'mayusculas' ? 'uppercase' : ''
              }`}
            >
              {product.name}
            </h4>
            {fieldsCfg.showShortDescription && product.description && (
              <p className={`text-[11px] line-clamp-2 break-words mt-0.5 ${mutedText}`}>{product.description}</p>
            )}
          </div>
          <div className="pt-1 flex items-baseline gap-1.5">
            {isConsult ? (
              <span className="text-[12px] font-bold" style={{ color: primaryColor }}>
                A consultar
              </span>
            ) : (
              <>
                <span
                  className="text-[13px] font-extrabold tabular-nums"
                  style={{ color: primaryColor }}
                >
                  {formatPrice(product.price)}
                </span>
                {hasDiscount && (
                  <span className="text-[10.5px] line-through opacity-50 tabular-nums">
                    {formatPrice(product.previousPrice!)}
                  </span>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  const value: StorefrontContextValue = {
    settings,
    products,
    config,
    dbContext,
    viewport,
    editMode,
    fieldsCfg,
    resolvedGroupingMode,
    resolvedLayoutBlock,
    isVerticalBlock,
    effectiveDark,
    primaryColor,
    radius,
    titleFontCss,
    bodyFontCss,
    pageBg,
    surfaceTint,
    surfaceBg,
    mutedText,
    inputBg,
    photoAspectClass,
    formatPrice,
    visibleProducts,
    featuredProducts,
    resolvedCategories,
    filteredAndSortedProducts,
    searchTerm,
    setSearchTerm,
    activeCategory,
    setActiveCategory,
    sortBy,
    setSortBy,
    collapsedCategories,
    setCollapsedCategories,
    buyerColorOverride,
    setBuyerColorOverride,
    openProductModal,
    setCouponInput,
    renderProductCard,
    renderFeaturedCarouselCard,
  };

  return (
    <StorefrontContext.Provider value={value}>
      {children}

      {/* Bottom Sticky Order Pill */}
      {totalCartItems > 0 && !selectedProduct && drawerStep === 'closed' && (
        <div className="sticky bottom-3 z-20 flex justify-center px-4 pointer-events-none">
          <button
            type="button"
            onClick={() => setDrawerStep('cart')}
            style={{ backgroundColor: primaryColor }}
            className={`pointer-events-auto inline-flex items-center gap-3 px-4 py-2.5 text-white text-[12.5px] font-bold shadow-xl hover:brightness-110 transition-all cursor-pointer ${radius.button}`}
          >
            <span>Tu pedido</span>
            <span className="px-2 py-0.5 rounded bg-black/25 text-[11px] font-bold">
              {totalCartItems} {totalCartItems === 1 ? 'item' : 'items'}
            </span>
            <span className="tabular-nums">{formatPrice(cartTotal)}</span>
          </button>
        </div>
      )}

      {/* Product Detail Slide-Over Drawer */}
      {selectedProduct && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px] flex justify-end"
          onClick={() => setSelectedProduct(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${isMobileFrame ? '' : 'sm:max-w-[400px]'} h-full flex flex-col overflow-hidden shadow-2xl ${surfaceBg}`}
          >
            <div className="flex-1 overflow-y-auto overflow-x-hidden">
              <div className="relative w-full h-56 bg-slate-100">
                {selectedProduct.imageUrl || (selectedProduct.images && selectedProduct.images[0]) ? (
                  <img
                    src={selectedProduct.imageUrl || selectedProduct.images![0]}
                    alt={selectedProduct.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-slate-200/75">
                    <IoPricetagOutline className="w-10 h-10 text-slate-400" />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedProduct(null)}
                  aria-label="Volver"
                  className="absolute top-3 left-3 w-8 h-8 rounded-lg bg-white text-slate-800 shadow-md flex items-center justify-center cursor-pointer"
                >
                  <IoArrowBackOutline className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-4">
                <div>
                  <h3
                    style={{ fontFamily: titleFontCss }}
                    className="text-[16px] font-extrabold uppercase tracking-tight"
                  >
                    {selectedProduct.name}
                  </h3>
                  {selectedProduct.description && (
                    <p className={`text-[12px] mt-1.5 leading-relaxed whitespace-pre-line ${mutedText}`}>
                      {selectedProduct.description}
                    </p>
                  )}
                </div>

                {selectedProduct.productType !== 'A consultar:' &&
                  selectedProduct.productType !== 'Sin stock:' && (
                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <span className="text-[12.5px] font-bold">Cantidad</span>
                      <div className="inline-flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setModalQty((q) => Math.max(1, q - 1))}
                          className="w-7 h-7 rounded-full bg-slate-200/80 text-slate-700 flex items-center justify-center cursor-pointer"
                        >
                          <IoRemoveOutline className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-6 text-center text-[13px] font-bold tabular-nums">
                          {modalQty}
                        </span>
                        <button
                          type="button"
                          onClick={() => setModalQty((q) => q + 1)}
                          style={{ backgroundColor: primaryColor }}
                          className="w-7 h-7 rounded-full text-white flex items-center justify-center cursor-pointer"
                        >
                          <IoAddOutline className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                {(selectedProduct.variants || []).map((v) => {
                  const chosen = modalVariantChoices[v.id] || [];
                  return (
                    <div key={v.id} className="space-y-2 pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between">
                        <span className="text-[12px] font-extrabold uppercase tracking-wide">
                          {v.title} {v.isRequired && <span className="text-rose-500">*</span>}
                        </span>
                        <span className={`text-[11px] ${mutedText}`}>
                          {v.selectionType === 'una'
                            ? 'Selecciona 1'
                            : v.maxSelections
                              ? `Hasta ${v.maxSelections}`
                              : 'Opcional'}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {v.options
                          .filter((o) => o.visible !== false)
                          .map((o) => {
                            const isPicked = chosen.includes(o.id);
                            const isOptOut = o.manageStock
                              ? typeof o.stockQuantity === 'number'
                                ? o.stockQuantity <= 0
                                : o.hasStock === false
                              : o.hasStock === false;
                            return (
                              <button
                                key={o.id}
                                type="button"
                                disabled={isOptOut}
                                onClick={() => {
                                  if (isOptOut) return;
                                  setModalVariantChoices((prev) => {
                                    const curr = prev[v.id] || [];
                                    if (v.selectionType === 'una') {
                                      return { ...prev, [v.id]: [o.id] };
                                    }
                                    const next = curr.includes(o.id)
                                      ? curr.filter((x) => x !== o.id)
                                      : [...curr, o.id];
                                    return { ...prev, [v.id]: next };
                                  });
                                }}
                                style={
                                  isPicked
                                    ? {
                                        borderColor: primaryColor,
                                        backgroundColor: `${primaryColor}0d`,
                                      }
                                    : undefined
                                }
                                className={`w-full px-3 py-2.5 border rounded-xl flex items-center justify-between text-left transition-colors ${
                                  isOptOut
                                    ? 'border-slate-100 bg-slate-50/70 opacity-65 cursor-not-allowed'
                                    : isPicked
                                      ? 'cursor-pointer'
                                      : 'border-slate-200 hover:border-slate-300 cursor-pointer'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span
                                    style={
                                      isPicked
                                        ? { borderColor: primaryColor, backgroundColor: primaryColor }
                                        : undefined
                                    }
                                    className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                      isPicked ? 'text-white' : 'border-slate-300'
                                    }`}
                                  >
                                    {isPicked && <IoCheckmarkOutline className="w-2.5 h-2.5" />}
                                  </span>
                                  <span className="text-[12.5px] font-medium truncate">{o.name}</span>
                                  {isOptOut && (
                                    <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-600 text-[10px] font-semibold">
                                      Sin stock
                                    </span>
                                  )}
                                </div>
                                {o.price > 0 && (
                                  <span className="text-[11.5px] font-semibold">
                                    +{formatPrice(o.price)}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  );
                })}

                {selectedProduct.productType !== 'A consultar:' && (
                  <div className="pt-1">
                    <label className="block text-[11.5px] font-semibold mb-1">
                      Indicaciones especiales (opcional):
                    </label>
                    <input
                      type="text"
                      value={modalSpecialNotes}
                      onChange={(e) => setModalSpecialNotes(e.target.value)}
                      placeholder="Aclaraciones o preferencias..."
                      className={`w-full px-3 py-2 text-[12px] border outline-none ${inputBg} ${radius.input}`}
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="p-3 border-t border-slate-100 bg-inherit">
              {selectedProduct.productType === 'A consultar:' ? (
                <button
                  type="button"
                  onClick={() => {
                    notifyAction('Vista previa: redirige a consulta por WhatsApp en lidini.com');
                    setSelectedProduct(null);
                  }}
                  style={{ backgroundColor: primaryColor }}
                  className={`w-full py-2.5 px-4 text-white text-[13px] font-bold flex items-center justify-center gap-2 shadow-sm hover:brightness-110 cursor-pointer ${radius.button}`}
                >
                  <IoLogoWhatsapp className="w-4 h-4" />
                  <span>Consultar por WhatsApp</span>
                </button>
              ) : selectedProduct.productType === 'Sin stock:' ? (
                <button
                  type="button"
                  disabled
                  className={`w-full py-2.5 px-4 bg-slate-200 text-slate-500 text-[13px] font-bold ${radius.button}`}
                >
                  Producto sin stock
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    addToCart(selectedProduct, modalQty, modalVariantChoices, modalSpecialNotes);
                    setSelectedProduct(null);
                  }}
                  style={{ backgroundColor: primaryColor }}
                  className={`w-full py-2.5 px-4 text-white text-[13px] font-bold flex items-center justify-between shadow-sm hover:brightness-110 cursor-pointer ${radius.button}`}
                >
                  <span className="inline-flex items-center gap-2">
                    <span>Agregar</span>
                    <span className="px-2 py-0.5 rounded bg-black/20 text-[11px] font-semibold">
                      {modalQty} {modalQty === 1 ? 'item' : 'items'}
                    </span>
                  </span>
                  <span className="tabular-nums">
                    {formatPrice(
                      computeProductSelectedUnitPrice(selectedProduct, modalVariantChoices).unitPrice *
                        modalQty
                    )}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Multi-Step Right Slide-Over Drawer: Cart -> Checkout -> Summary */}
      {drawerStep !== 'closed' && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px] flex justify-end"
          onClick={() => setDrawerStep('closed')}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${isMobileFrame ? '' : 'sm:max-w-[400px]'} h-full overflow-y-auto overflow-x-hidden flex flex-col shadow-2xl ${surfaceBg}`}
          >
            <div className="px-4 py-3 border-b border-slate-200/80 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {drawerStep !== 'cart' && (
                  <button
                    type="button"
                    onClick={() => setDrawerStep(drawerStep === 'summary' ? 'checkout' : 'cart')}
                    className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
                    aria-label="Atrás"
                  >
                    <IoArrowBackOutline className="w-3.5 h-3.5" />
                  </button>
                )}
                <h3 style={{ fontFamily: titleFontCss }} className="text-[16px] font-extrabold">
                  {drawerStep === 'cart'
                    ? `Tu pedido (${totalCartItems})`
                    : drawerStep === 'checkout'
                      ? 'Completa tu pedido'
                      : 'Detalle de tu compra'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDrawerStep('closed')}
                className="w-7 h-7 rounded-lg border border-slate-200 hover:bg-slate-50 flex items-center justify-center cursor-pointer"
              >
                <IoCloseOutline className="w-4 h-4" />
              </button>
            </div>

            {drawerStep === 'cart' && (
              <>
                <div className="p-4 space-y-3 flex-1 overflow-y-auto">
                  {cart.map((entry) => {
                    const img =
                      entry.product.imageUrl || (entry.product.images && entry.product.images[0]) || '';
                    return (
                      <div
                        key={entry.key}
                        className="pb-3 border-b border-slate-100 flex items-center justify-between gap-2.5"
                      >
                        <div className="w-11 h-11 rounded-lg overflow-hidden bg-slate-100 shrink-0">
                          {img ? (
                            <img src={img} alt={entry.product.name} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <IoPricetagOutline className="w-4 h-4 text-slate-400" />
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-[12.5px] font-semibold truncate">{entry.product.name}</p>
                          {entry.selectedOptionLabels.length > 0 && (
                            <p className={`text-[11px] truncate ${mutedText}`}>
                              {entry.selectedOptionLabels.join(', ')}
                            </p>
                          )}
                          <p className="text-[12px] font-bold mt-0.5 tabular-nums">
                            {formatPrice(entry.unitPrice * entry.quantity)}
                          </p>
                        </div>
                        <div className="inline-flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => updateCartItemQty(entry.key, -1)}
                            style={{ backgroundColor: primaryColor }}
                            className="w-6 h-6 rounded-full text-white flex items-center justify-center cursor-pointer"
                          >
                            <IoRemoveOutline className="w-3 h-3" />
                          </button>
                          <span className="w-5 text-center text-[12px] font-bold tabular-nums">
                            {entry.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartItemQty(entry.key, 1)}
                            style={{ backgroundColor: primaryColor }}
                            className="w-6 h-6 rounded-full text-white flex items-center justify-center cursor-pointer"
                          >
                            <IoAddOutline className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="p-4 border-t border-slate-200/80 space-y-3">
                  {fieldsCfg.allowCouponsInCart && (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={couponInput}
                          onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                          placeholder="¿TIENES UN CUPÓN?"
                          className={`flex-1 px-3 py-2 text-[11.5px] border outline-none uppercase ${inputBg} ${radius.input}`}
                        />
                        <button
                          type="button"
                          onClick={handleApplyCoupon}
                          disabled={!couponInput.trim()}
                          style={couponInput.trim() ? { backgroundColor: primaryColor } : undefined}
                          className={`px-3.5 py-2 text-[12px] font-bold text-white transition-colors cursor-pointer disabled:opacity-40 disabled:bg-slate-400 ${radius.button}`}
                        >
                          Aplicar
                        </button>
                      </div>
                      {appliedCoupon && (
                        <div className="flex items-center justify-between text-[11px] text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg">
                          <span>
                            Cupón <strong>{appliedCoupon.code}</strong> ({appliedCoupon.label})
                          </span>
                          <button
                            type="button"
                            onClick={() => setAppliedCoupon(null)}
                            className="font-bold hover:underline cursor-pointer"
                          >
                            Quitar
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[13.5px] font-bold">
                    <span>Total estimado</span>
                    <span className="tabular-nums">{formatPrice(cartTotal)}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (!config.checkout.enabled) {
                        notifyAction('Checkout web desactivado: envía el pedido directo al chat');
                        setDrawerStep('closed');
                        return;
                      }
                      setDrawerStep('checkout');
                    }}
                    style={{ backgroundColor: primaryColor }}
                    className={`w-full py-2.5 text-white text-[13px] font-bold cursor-pointer hover:brightness-110 ${radius.button}`}
                  >
                    Iniciar compra
                  </button>
                </div>
              </>
            )}

            {drawerStep === 'checkout' && (
              <>
                <div className="p-4 space-y-4 flex-1 overflow-y-auto">
                  {/* Nombre completo */}
                  <div className="space-y-1">
                    <label className="block text-[12px] font-bold">
                      Nombre completo{' '}
                      <span className="px-1 bg-emerald-50 text-emerald-700 rounded">*</span>
                    </label>
                    <input
                      type="text"
                      maxLength={70}
                      value={checkoutName}
                      onChange={(e) => setCheckoutName(e.target.value)}
                      placeholder="Ingresa tu nombre completo..."
                      className="w-full py-1.5 border-b border-slate-200 focus:border-[#164e43] bg-transparent text-[13px] outline-none"
                    />
                    <div className="text-right text-[10.5px] font-semibold" style={{ color: primaryColor }}>
                      {checkoutName.length}/70
                    </div>
                  </div>

                  {/* Método de entrega desde shippingZones */}
                  <div className="space-y-1.5">
                    <label className="block text-[12px] font-bold">
                      Método de entrega{' '}
                      <span className="px-1 bg-emerald-50 text-emerald-700 rounded">*</span>
                    </label>
                    {configuredDeliveryOptions.length === 0 ? (
                      <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
                        Sin modalidades de envío activas en Ajustes → Envíos y plazos.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {configuredDeliveryOptions.map((opt) => {
                          const isSel = selectedDelivery?.id === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setSelectedDeliveryId(opt.id)}
                              style={
                                isSel
                                  ? {
                                      borderColor: primaryColor,
                                      backgroundColor: `${primaryColor}10`,
                                    }
                                  : undefined
                              }
                              className={`w-full px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer ${
                                isSel ? '' : 'border-slate-200'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="text-[12px] font-bold truncate">{opt.label}</p>
                                <p className={`text-[10.5px] truncate ${mutedText}`}>
                                  {opt.template === 'recojo_tienda' && opt.pickupAddress
                                    ? opt.pickupAddress
                                    : opt.zoneName}
                                </p>
                              </div>
                              <span className="text-[11.5px] font-bold shrink-0 tabular-nums">
                                {opt.cost === null
                                  ? 'Por coordinar'
                                  : opt.cost === 0
                                    ? 'Gratis'
                                    : formatPrice(opt.cost)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Teléfono / Documento / Correo según requiredFields de la zona */}
                  <div className="space-y-1">
                    <label className="block text-[12px] font-bold">
                      Teléfono / WhatsApp
                      {selectedDelivery?.requiredFields.some((f) => /tel|cel|whats/i.test(f)) && (
                        <span className="ml-1 px-1 bg-emerald-50 text-emerald-700 rounded">*</span>
                      )}
                    </label>
                    <input
                      type="tel"
                      maxLength={30}
                      value={checkoutPhone}
                      onChange={(e) => setCheckoutPhone(e.target.value)}
                      placeholder="Ej: 999888777"
                      className="w-full py-1.5 border-b border-slate-200 focus:border-[#164e43] bg-transparent text-[13px] outline-none"
                    />
                  </div>

                  {selectedDelivery?.requiredFields.some((f) => /dni|doc|ruc/i.test(f)) && (
                    <div className="space-y-1">
                      <label className="block text-[12px] font-bold">
                        DNI / Documento <span className="px-1 bg-emerald-50 text-emerald-700 rounded">*</span>
                      </label>
                      <input
                        type="text"
                        maxLength={20}
                        value={checkoutDoc}
                        onChange={(e) => setCheckoutDoc(e.target.value)}
                        placeholder="Número de documento..."
                        className="w-full py-1.5 border-b border-slate-200 focus:border-[#164e43] bg-transparent text-[13px] outline-none"
                      />
                    </div>
                  )}

                  {selectedDelivery?.requiredFields.some((f) => /mail|correo/i.test(f)) && (
                    <div className="space-y-1">
                      <label className="block text-[12px] font-bold">
                        Correo electrónico <span className="px-1 bg-emerald-50 text-emerald-700 rounded">*</span>
                      </label>
                      <input
                        type="email"
                        maxLength={70}
                        value={checkoutEmail}
                        onChange={(e) => setCheckoutEmail(e.target.value)}
                        placeholder="correo@ejemplo.com"
                        className="w-full py-1.5 border-b border-slate-200 focus:border-[#164e43] bg-transparent text-[13px] outline-none"
                      />
                    </div>
                  )}

                  {(config.checkout.askDeliveryInStore ||
                    (selectedDelivery && selectedDelivery.template !== 'recojo_tienda')) && (
                    <div className="space-y-1">
                      <label className="block text-[12px] font-bold">
                        Dirección o agencia de entrega{' '}
                        {selectedDelivery && selectedDelivery.template !== 'recojo_tienda' && (
                          <span className="px-1 bg-emerald-50 text-emerald-700 rounded">*</span>
                        )}
                      </label>
                      <input
                        type="text"
                        maxLength={120}
                        value={checkoutAddress}
                        onChange={(e) => setCheckoutAddress(e.target.value)}
                        placeholder="Ingresa dirección, distrito o agencia..."
                        className="w-full py-1.5 border-b border-slate-200 focus:border-[#164e43] bg-transparent text-[13px] outline-none"
                      />
                    </div>
                  )}

                  {/* Forma de pago desde store_payment_configs & store_manual_payment_methods */}
                  <div className="space-y-1.5">
                    <label className="block text-[12px] font-bold">
                      Forma de pago{' '}
                      <span className="px-1 bg-emerald-50 text-emerald-700 rounded">*</span>
                    </label>
                    {configuredPaymentOptions.length === 0 ? (
                      <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
                        Sin métodos de pago activos en Ajustes → Métodos de pago.
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {configuredPaymentOptions.map((pm) => {
                          const isSel = selectedPayment?.id === pm.id;
                          return (
                            <button
                              key={pm.id}
                              type="button"
                              onClick={() => setSelectedPaymentId(pm.id)}
                              style={
                                isSel
                                  ? {
                                      borderColor: primaryColor,
                                      backgroundColor: `${primaryColor}12`,
                                      color: primaryColor,
                                    }
                                  : undefined
                              }
                              className={`px-3 py-1.5 rounded-lg border text-[11.5px] font-semibold cursor-pointer ${
                                isSel ? '' : 'border-slate-200'
                              }`}
                            >
                              {pm.name}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {selectedPayment?.instructions && (
                      <p className={`text-[11px] leading-snug pt-0.5 ${mutedText}`}>
                        {selectedPayment.instructions}
                      </p>
                    )}
                  </div>

                  {/* Aclaraciones */}
                  <div className="space-y-1">
                    <label className="block text-[12px] font-bold">Aclaraciones del pedido</label>
                    <input
                      type="text"
                      maxLength={70}
                      value={checkoutNote}
                      onChange={(e) => setCheckoutNote(e.target.value)}
                      placeholder="Referencia, horario preferido u otra indicación..."
                      className="w-full py-1.5 border-b border-slate-200 focus:border-[#164e43] bg-transparent text-[13px] outline-none"
                    />
                  </div>
                </div>

                <div className="p-4 border-t border-slate-200/80 space-y-2.5">
                  <div className="flex items-center justify-between text-[13.5px] font-bold">
                    <span>Total estimado</span>
                    <span className="tabular-nums">{formatPrice(checkoutFinalTotal)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!checkoutName.trim()) {
                        notifyAction('Ingresa tu nombre completo', 'error');
                        return;
                      }
                      setDrawerStep('summary');
                    }}
                    style={{ backgroundColor: primaryColor }}
                    className={`w-full py-2.5 text-white text-[13px] font-bold cursor-pointer hover:brightness-110 ${radius.button}`}
                  >
                    Realizar compra
                  </button>
                </div>
              </>
            )}

            {drawerStep === 'summary' && (
              <>
                <div className="p-4 space-y-4 flex-1 overflow-y-auto">
                  <div className="flex items-center justify-between">
                    <span className="text-[12.5px] font-bold">Estado del pago:</span>
                    <span className="px-2.5 py-0.5 rounded-md bg-emerald-100 text-emerald-700 text-[11px] font-bold">
                      Pendiente
                    </span>
                  </div>

                  <div className="space-y-2.5 border-b border-slate-100 pb-3">
                    {cart.map((entry) => (
                      <div key={entry.key} className="flex items-start justify-between gap-2 text-[12px]">
                        <div className="flex items-start gap-2 min-w-0">
                          <span className="w-5 h-5 rounded bg-slate-100 text-slate-700 font-bold text-[11px] flex items-center justify-center shrink-0">
                            {entry.quantity}
                          </span>
                          <div className="min-w-0">
                            <p className="font-bold uppercase leading-snug">{entry.product.name}</p>
                            {entry.selectedOptionLabels.length > 0 && (
                              <p className={`text-[11px] uppercase ${mutedText}`}>
                                {entry.selectedOptionLabels.join(' · ')}
                              </p>
                            )}
                          </div>
                        </div>
                        <span className="font-bold tabular-nums shrink-0">
                          {formatPrice(entry.unitPrice * entry.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-1 text-[12.5px]">
                    <div className="flex items-center justify-between">
                      <span className={mutedText}>Subtotal</span>
                      <span className="font-semibold tabular-nums">{formatPrice(cartSubtotal)}</span>
                    </div>
                    {discountValue > 0 && (
                      <div className="flex items-center justify-between text-emerald-700">
                        <span>Descuento ({appliedCoupon?.code})</span>
                        <span className="font-semibold tabular-nums">
                          -{formatPrice(discountValue)}
                        </span>
                      </div>
                    )}
                    {selectedDelivery && (
                      <div className="flex items-center justify-between">
                        <span className={mutedText}>Entrega ({selectedDelivery.label})</span>
                        <span className="font-semibold tabular-nums">
                          {selectedDelivery.cost === null
                            ? 'Por coordinar'
                            : selectedDelivery.cost === 0
                              ? 'Gratis'
                              : formatPrice(selectedDelivery.cost)}
                        </span>
                      </div>
                    )}
                    {selectedPayment && (
                      <div className="flex items-center justify-between">
                        <span className={mutedText}>Pago</span>
                        <span className="font-semibold">{selectedPayment.name}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="p-4 border-t border-slate-200/80 space-y-2.5">
                  <div className="flex items-center justify-between text-[14px] font-extrabold">
                    <span>Total estimado</span>
                    <span className="tabular-nums">{formatPrice(checkoutFinalTotal)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      notifyAction('Vista previa: abriría WhatsApp con el resumen de pedido');
                      setDrawerStep('closed');
                    }}
                    style={{ backgroundColor: primaryColor }}
                    className={`w-full py-2.5 text-white text-[13px] font-bold flex items-center justify-center gap-2 cursor-pointer hover:brightness-110 ${radius.button}`}
                  >
                    <IoLogoWhatsapp className="w-4 h-4" />
                    <span>Completar pedido en WhatsApp</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </StorefrontContext.Provider>
  );
};

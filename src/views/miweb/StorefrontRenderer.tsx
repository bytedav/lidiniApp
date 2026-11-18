import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MiWebBlock,
  MiWebConfig,
  MiWebLiveDbContext,
  MiWebProductSort,
  MiWebSectionKey,
  MiWebStorefrontFields,
  Product,
  StoreCategoryItem,
  StoreSettings,
} from '../../types';
import {
  createDefaultBlocks,
  DEFAULT_STOREFRONT_FIELDS,
  evaluateBlockDbStatus,
  getBorderRadiusClasses,
  getFontFamilyCss,
} from './miWebUtils';
import {
  IoAddOutline,
  IoArrowBackOutline,
  IoBagHandleOutline,
  IoCarOutline,
  IoCheckmarkOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoChevronUpOutline,
  IoCloseOutline,
  IoLocationOutline,
  IoLogoInstagram,
  IoLogoTiktok,
  IoLogoWhatsapp,
  IoMoonOutline,
  IoPricetagOutline,
  IoRemoveOutline,
  IoSearchOutline,
  IoShieldCheckmarkOutline,
  IoSparklesOutline,
  IoSunnyOutline,
  MenuChatWebIcon,
  MenuMessengerIcon,
} from '../../components/Icons';
import { notifyAction } from '../../components/ActionToast';

interface CartEntry {
  key: string;
  product: Product;
  quantity: number;
  selectedOptionIds: string[];
  selectedOptionLabels: string[];
  unitPrice: number;
  note?: string;
}

interface StorefrontRendererProps {
  settings: StoreSettings;
  products: Product[];
  config: MiWebConfig;
  categoriesFull?: StoreCategoryItem[];
  dbContext?: MiWebLiveDbContext | null;
  viewport?: 'mobile' | 'desktop';
  editMode?: boolean;
  selectedSection?: MiWebSectionKey | null;
  selectedBlockId?: string | null;
  onSelectSection?: (section: MiWebSectionKey) => void;
  onSelectBlock?: (block: MiWebBlock) => void;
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

export const StorefrontRenderer: React.FC<StorefrontRendererProps> = ({
  settings,
  products,
  config,
  categoriesFull,
  dbContext = null,
  viewport = 'mobile',
  editMode = true,
  selectedSection = null,
  selectedBlockId = null,
  onSelectSection,
  onSelectBlock,
}) => {
  const isMobileFrame = viewport === 'mobile';
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('Todo');
  const [sortBy, setSortBy] = useState<MiWebProductSort>(config.display.productSort || 'relevancia');
  const [buyerColorOverride, setBuyerColorOverride] = useState<'claro' | 'oscuro' | null>(null);
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});

  // Interactive preview drawers (cart -> coupon -> dynamic DB fields checkout -> order summary)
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
  const [checkoutFormValues, setCheckoutFormValues] = useState<Record<string, string>>({});

  const featuredScrollRef = useRef<HTMLDivElement | null>(null);

  const fieldsCfg: MiWebStorefrontFields = {
    ...DEFAULT_STOREFRONT_FIELDS,
    ...(config.storefrontFields || {}),
  };

  const resolvedGroupingMode =
    config.display.groupingMode || (config.display.groupBySubcategory ? 'colapsada' : 'fluida');
  const resolvedLayoutBlock =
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
    if (config.design.colorMode === 'oscuro') return true;
    return false;
  }, [config.design.colorMode, buyerColorOverride]);

  const primaryColor = config.design.primaryColor || '#164e43';
  const radius = getBorderRadiusClasses(config.design.borders);
  const titleFontCss = getFontFamilyCss(config.design.titleFont);
  const bodyFontCss = getFontFamilyCss(config.design.bodyFont);
  const currencySymbol = CURRENCY_SYMBOL_BY_COUNTRY[settings.country || 'Perú'] || 'S/';

  const formatPrice = (val: number) => {
    const num = Number(val) || 0;
    return config.design.hideDecimals
      ? `${currencySymbol} ${Math.round(num)}`
      : `${currencySymbol} ${num.toFixed(2)}`;
  };

  const visibleProducts = useMemo(() => {
    return products.filter((p) => !p.isArchived && p.productType !== 'Oculto:');
  }, [products]);

  const resolvedCategories = useMemo(() => {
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
      enriched.sort((a, b) => b.count - a.count || a.sortOrder - a.sortOrder);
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

  const featuredProducts = useMemo(() => {
    return sortProductList(visibleProducts.filter((p) => p.isFeatured));
  }, [visibleProducts, sortBy]);

  const activeOrderFields = useMemo(() => {
    const raw =
      dbContext?.orderFields && dbContext.orderFields.length > 0
        ? dbContext.orderFields
        : settings.orderFields || [];
    return raw.filter((f) => {
      if (!f.isActive) return false;
      if (!config.checkout.askDeliveryInStore && f.systemKey === 'direccion') return false;
      return true;
    });
  }, [dbContext?.orderFields, settings.orderFields, config.checkout.askDeliveryInStore]);

  const openProductModal = (product: Product) => {
    const defaults: Record<string, string[]> = {};
    if (product.variants && product.variants.length > 0) {
      product.variants.forEach((v) => {
        const visibleOpts = v.options.filter((o) => o.visible !== false && o.hasStock !== false);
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

  const cleanWaPhone = (settings.whatsappNumber || '').replace(/\D/g, '');
  const totalCartItems = cart.reduce((acc, c) => acc + c.quantity, 0);
  const cartSubtotal = useMemo(
    () => cart.reduce((acc, entry) => acc + entry.unitPrice * entry.quantity, 0),
    [cart]
  );
  const discountValue = appliedCoupon ? Math.min(cartSubtotal, appliedCoupon.discount) : 0;
  const cartTotal = Math.max(0, cartSubtotal - discountValue);

  const handleApplyCoupon = () => {
    const clean = couponInput.trim().toUpperCase();
    if (!clean) return;
    const matchedCoupon = (settings.coupons || []).find(
      (c) => c.isActive && c.code.trim().toUpperCase() === clean
    );
    const matchedPromo = (settings.promotions || []).find(
      (p) => p.isActive && (p.code || '').trim().toUpperCase() === clean
    );

    if (matchedCoupon) {
      const disc =
        matchedCoupon.type === 'percentage'
          ? (cartSubtotal * Number(matchedCoupon.value)) / 100
          : Number(matchedCoupon.value);
      setAppliedCoupon({
        code: clean,
        discount: disc,
        label:
          matchedCoupon.type === 'percentage'
            ? `${matchedCoupon.value}% OFF`
            : formatPrice(Number(matchedCoupon.value)),
      });
      notifyAction(`Cupón ${clean} aplicado`);
      return;
    }

    if (matchedPromo) {
      const rawVal = Number(matchedPromo.discountValue || 0);
      const disc =
        matchedPromo.discountMode === 'monto_fijo' ? rawVal : (cartSubtotal * rawVal) / 100;
      setAppliedCoupon({
        code: clean,
        discount: disc,
        label: matchedPromo.name,
      });
      notifyAction(`Promoción ${clean} aplicada`);
      return;
    }

    notifyAction(`El cupón "${clean}" no existe o está inactivo en tu BD`, 'error');
  };

  // Surface styling tokens matching lidini.com/slug light & dark mode
  const pageBg = effectiveDark ? 'bg-[#0b1210] text-slate-100' : 'bg-[#f8fafc] text-slate-900';
  const surfaceBg = effectiveDark
    ? 'bg-[#121d19] border-emerald-900/50 text-slate-100'
    : 'bg-white border-slate-200/90 text-slate-900';
  const mutedText = effectiveDark ? 'text-slate-400' : 'text-slate-500';
  const inputBg = effectiveDark
    ? 'bg-[#16231e] border-emerald-900/60 text-white placeholder:text-slate-400'
    : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400';

  const photoAspectClass =
    config.display.photoRatio === 'vertical' ? 'aspect-[3/4]' : 'aspect-square';

  const getBlockEditRing = (block: MiWebBlock, legacySection?: MiWebSectionKey) => {
    if (!editMode) return '';
    const isSel =
      (selectedBlockId && selectedBlockId === block.id) ||
      (!selectedBlockId && legacySection && selectedSection === legacySection);
    return isSel
      ? 'ring-2 ring-[#164e43] ring-offset-1 cursor-pointer transition-all'
      : 'hover:ring-2 hover:ring-[#164e43]/40 cursor-pointer transition-all';
  };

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
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-full leading-none shadow-2xs ${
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

  // Storefront product card (Vertical block or Horizontal block) matching screenshots 1–4
  const renderProductCard = (
    product: Product,
    blockProps?: MiWebBlock['props']
  ) => {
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
          className={`group flex flex-col border overflow-hidden cursor-pointer transition-shadow hover:shadow-md ${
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
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                loading="lazy"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <IoPricetagOutline className="w-7 h-7 text-slate-400/70" />
              </div>
            )}
            {badges.length > 0 && (
              <div className="absolute top-2 left-2 right-2 flex flex-col items-start gap-1">
                {badges.map((b, i) => renderBadgePill(b, i, true))}
              </div>
            )}
          </div>

          <div className="p-3 space-y-1">
            <h4
              style={{ fontFamily: titleFontCss }}
              className={`text-[13px] font-semibold leading-snug line-clamp-2 ${
                config.display.titleCase === 'mayusculas' ? 'uppercase tracking-wide' : ''
              }`}
            >
              {product.name}
            </h4>
            {showDescFlag && product.description && (
              <p className={`text-[11px] line-clamp-1 ${mutedText}`}>{product.description}</p>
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

    // Horizontal Card matching image_ecd9f819.png
    return (
      <div
        key={product.id}
        onClick={() => openProductModal(product)}
        className={`group flex items-center justify-between gap-3 border cursor-pointer transition-all hover:shadow-sm ${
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
            <div className="flex flex-wrap items-center gap-1.5">
              {badges.map((b, i) => renderBadgePill(b, i, false))}
            </div>
          )}

          <h4
            style={{ fontFamily: titleFontCss }}
            className={`${isCompact ? 'text-[12px]' : 'text-[13px]'} font-bold leading-snug line-clamp-1 ${
              config.display.titleCase === 'mayusculas' ? 'uppercase' : ''
            }`}
          >
            {product.name}
          </h4>

          {!isCompact && showDescFlag && product.description && (
            <p className={`text-[11.5px] leading-snug line-clamp-1 ${mutedText}`}>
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
                  <span className="text-[11.5px] line-through opacity-50 tabular-nums">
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

  // Compact vertical featured card matching Destacado carousel in image_6f42c50f.png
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
          isMobileFrame ? 'w-[175px]' : 'w-[205px]'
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
              className="w-full h-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <IoPricetagOutline className="w-7 h-7 text-slate-400/70" />
            </div>
          )}
          {badges.length > 0 && (
            <div className="absolute top-2 left-2 right-2 flex flex-wrap gap-1">
              {badges.map((b, i) => renderBadgePill(b, i, true))}
            </div>
          )}
        </div>
        <div className="p-2.5 space-y-1 flex-1 flex flex-col justify-between">
          <div>
            <h4
              style={{ fontFamily: titleFontCss }}
              className={`text-[12.5px] font-bold leading-snug line-clamp-2 ${
                config.display.titleCase === 'mayusculas' ? 'uppercase' : ''
              }`}
            >
              {product.name}
            </h4>
            {fieldsCfg.showShortDescription && product.description && (
              <p className={`text-[11px] line-clamp-2 mt-0.5 ${mutedText}`}>{product.description}</p>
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

  // Modular block list (either custom ordered blocks or backwards-compatible defaults)
  const resolvedBlocks: MiWebBlock[] = useMemo(() => {
    if (Array.isArray(config.blocks) && config.blocks.length > 0) {
      return config.blocks;
    }
    return createDefaultBlocks(settings);
  }, [config.blocks, settings]);

  const handleSelectBlockOrSection = (block: MiWebBlock, legacy?: MiWebSectionKey) => {
    if (!editMode) return;
    onSelectBlock?.(block);
    if (legacy) onSelectSection?.(legacy);
  };

  const renderBlock = (block: MiWebBlock) => {
    const evalRes = evaluateBlockDbStatus(block, dbContext, settings, products);
    if (!evalRes.visible) return null;

    // 1. Store Header (cover banner + logo + DB open status + location + WhatsApp)
    if (block.type === 'store_header') {
      const bannerSrc = isMobileFrame
        ? config.sections.cover.mobileBannerUrl || config.sections.cover.desktopBannerUrl
        : config.sections.cover.desktopBannerUrl || config.sections.cover.mobileBannerUrl;

      const storeInitials = (settings.businessName || settings.username || 'LI')
        .trim()
        .slice(0, 2)
        .toUpperCase();

      const showStatus = block.props?.showStatusBadge ?? fieldsCfg.showStatusBadge;
      const showDesc = block.props?.showDescription ?? fieldsCfg.showDescription;
      const showLoc = block.props?.showLocation ?? fieldsCfg.showLocation;
      const showWa = (block.props?.showWhatsappButton ?? fieldsCfg.showWhatsappButton) && config.channels.whatsapp;
      const showDarkBtn = block.props?.showDarkModeToggle ?? fieldsCfg.showDarkModeToggle;
      const statusText = dbContext?.schedules.statusLabel || (settings.hasBusinessHours ? 'Abierto ahora' : 'Abierto 24 horas');

      return (
        <section
          key={block.id}
          onClick={() => handleSelectBlockOrSection(block, 'cover')}
          className={`w-full ${getBlockEditRing(block, 'cover')}`}
        >
          {config.sections.cover.visible && (
            <div
              className={`relative w-full overflow-hidden ${
                isMobileFrame ? 'h-[116px]' : 'h-[168px]'
              }`}
              style={{
                background: bannerSrc
                  ? '#e2e8f0'
                  : `linear-gradient(135deg, ${primaryColor}55 0%, ${primaryColor}22 65%, #e2e8f0 100%)`,
              }}
            >
              {bannerSrc && (
                <img
                  src={bannerSrc}
                  alt={settings.businessName}
                  className="w-full h-full object-cover"
                />
              )}

              {showDarkBtn && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setBuyerColorOverride((prev) => {
                      const currentDark = prev ? prev === 'oscuro' : config.design.colorMode === 'oscuro';
                      return currentDark ? 'claro' : 'oscuro';
                    });
                  }}
                  title="Cambiar tema claro/oscuro"
                  className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-black/45 text-white flex items-center justify-center backdrop-blur-xs cursor-pointer hover:bg-black/60"
                >
                  {effectiveDark ? (
                    <IoSunnyOutline className="w-3.5 h-3.5" />
                  ) : (
                    <IoMoonOutline className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>
          )}

          <div
            className={`max-w-5xl mx-auto px-4 ${isMobileFrame ? '' : 'md:px-6'} ${
              config.sections.cover.visible ? 'pb-3' : 'pt-4 pb-3'
            }`}
          >
            <div
              className={`flex gap-3 ${
                config.design.logoPosition === 'center'
                  ? 'flex-col items-center text-center'
                  : isMobileFrame
                    ? 'flex-col items-start'
                    : 'items-end justify-between'
              }`}
            >
              <div
                className={`flex gap-3.5 min-w-0 ${
                  config.design.logoPosition === 'center'
                    ? 'flex-col items-center'
                    : isMobileFrame
                      ? 'flex-col items-start w-full'
                      : 'items-end'
                }`}
              >
                <div
                  className={`flex items-end justify-between ${
                    isMobileFrame && config.design.logoPosition !== 'center' ? 'w-full' : ''
                  }`}
                >
                  <div
                    className={`rounded-full border-4 overflow-hidden shadow-md flex items-center justify-center shrink-0 ${
                      effectiveDark ? 'border-[#0b1210]' : 'border-white'
                    } ${config.sections.cover.visible ? '-mt-9 md:-mt-12 relative z-10' : ''} ${
                      isMobileFrame ? 'w-16 h-16' : 'w-24 h-24'
                    }`}
                    style={{ backgroundColor: config.design.logoUrl ? '#ffffff' : primaryColor }}
                  >
                    {config.design.longLogoUrl ? (
                      <img
                        src={config.design.longLogoUrl}
                        alt={settings.businessName}
                        className="w-full h-full object-contain p-1.5 bg-white"
                      />
                    ) : config.design.logoUrl ? (
                      <img
                        src={config.design.logoUrl}
                        alt={settings.businessName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-white font-extrabold text-xl tracking-wide">
                        {storeInitials}
                      </span>
                    )}
                  </div>

                  {isMobileFrame && showWa && (
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        notifyAction('Botón directo a WhatsApp en lidini.com');
                      }}
                      className="w-9 h-9 rounded-full bg-[#25D366] text-white flex items-center justify-center shadow-sm cursor-pointer"
                      title="WhatsApp"
                    >
                      <IoLogoWhatsapp className="w-5 h-5" />
                    </span>
                  )}
                </div>

                <div className="min-w-0 pt-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1
                      style={{ fontFamily: titleFontCss }}
                      className={`${
                        isMobileFrame ? 'text-[17px]' : 'text-[22px]'
                      } font-extrabold tracking-tight leading-tight`}
                    >
                      {settings.businessName || settings.username || 'Mi tienda'}
                    </h1>
                    {showStatus && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10.5px] font-semibold">
                        {statusText}
                      </span>
                    )}
                  </div>

                  {showDesc && (config.sections.cover.subtitle || settings.description) && (
                    <p className={`text-[12px] mt-1 leading-snug line-clamp-2 ${mutedText}`}>
                      {config.sections.cover.subtitle || settings.description}
                    </p>
                  )}

                  {showLoc && settings.country && (
                    <p className={`inline-flex items-center gap-1 text-[11px] mt-1 ${mutedText}`}>
                      <IoLocationOutline className="w-3.5 h-3.5" />
                      <span>{settings.country}</span>
                    </p>
                  )}
                </div>
              </div>

              {!isMobileFrame && showWa && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    notifyAction('Botón directo a WhatsApp en lidini.com');
                  }}
                  className="w-10 h-10 rounded-full bg-[#25D366] text-white flex items-center justify-center shadow-sm shrink-0 cursor-pointer hover:brightness-105"
                  title="WhatsApp"
                >
                  <IoLogoWhatsapp className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>
        </section>
      );
    }

    // 2. Welcome / Announcement Bar
    if (block.type === 'announcement_bar') {
      if (!config.sections.announcement.visible) return null;
      const text = block.props?.title || config.sections.announcement.text || '¡Bienvenido a nuestra tienda online!';
      const badge = block.props?.badge ?? config.sections.announcement.badge;
      return (
        <div
          key={block.id}
          onClick={() => handleSelectBlockOrSection(block, 'announcement')}
          className={`max-w-5xl mx-auto px-4 ${isMobileFrame ? 'mb-2.5' : 'md:px-6 mb-3'} ${getBlockEditRing(
            block,
            'announcement'
          )}`}
        >
          <div
            style={{
              backgroundColor: effectiveDark ? '#122620' : `${primaryColor}12`,
              color: effectiveDark ? '#a7f3d0' : primaryColor,
            }}
            className={`w-full px-4 py-2 text-center text-[12px] font-semibold flex items-center justify-center gap-2 ${radius.card}`}
          >
            {badge && (
              <span
                style={{ backgroundColor: primaryColor }}
                className="px-2 py-0.5 text-white text-[10px] font-bold rounded uppercase tracking-wider"
              >
                {badge}
              </span>
            )}
            <span className="truncate">{text}</span>
          </div>
        </div>
      );
    }

    // 3. Database-reactive Promotions & Coupons Banner
    if (block.type === 'promo_banner') {
      const activePromos =
        dbContext?.promotions.items ||
        (settings.promotions || [])
          .filter((p) => p.isActive)
          .map((p) => ({
            id: p.id,
            name: p.name,
            discountType: p.discountMode,
            discountValue: p.discountValue,
          }));
      const activeCoupons =
        dbContext?.coupons.codes ||
        (settings.coupons || []).filter((c) => c.isActive).map((c) => c.code);

      return (
        <div
          key={block.id}
          onClick={() => handleSelectBlockOrSection(block)}
          className={`max-w-5xl mx-auto px-4 ${isMobileFrame ? 'mb-3' : 'md:px-6 mb-4'} ${getBlockEditRing(
            block
          )}`}
        >
          <div
            style={{
              borderColor: `${primaryColor}35`,
              backgroundColor: effectiveDark ? '#11221c' : `${primaryColor}0d`,
            }}
            className={`border px-3.5 py-2.5 flex items-center justify-between gap-3 flex-wrap ${radius.card}`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                style={{ backgroundColor: primaryColor }}
                className="w-7 h-7 rounded-lg text-white flex items-center justify-center shrink-0"
              >
                <IoPricetagOutline className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0">
                <p className="text-[12px] font-bold truncate">
                  {activePromos[0]?.name || block.props?.title || 'Promociones activas en tienda'}
                </p>
                {activeCoupons.length > 0 && (
                  <p className={`text-[11px] truncate ${mutedText}`}>
                    Usa el cupón: <strong className="font-mono">{activeCoupons[0]}</strong> en tu pedido
                  </p>
                )}
              </div>
            </div>
            {activeCoupons.length > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setCouponInput(activeCoupons[0]);
                  notifyAction(`Código ${activeCoupons[0]} copiado para tu pedido`);
                }}
                style={{ backgroundColor: primaryColor }}
                className={`px-2.5 py-1 text-white text-[11px] font-bold shrink-0 cursor-pointer ${radius.button}`}
              >
                {activeCoupons[0]}
              </button>
            )}
          </div>
        </div>
      );
    }

    // 4. Custom Hero CTA Block
    if (block.type === 'custom_hero') {
      return (
        <section
          key={block.id}
          onClick={() => handleSelectBlockOrSection(block)}
          className={`max-w-5xl mx-auto px-4 ${isMobileFrame ? 'mb-3' : 'md:px-6 mb-4'} ${getBlockEditRing(
            block
          )}`}
        >
          <div
            style={{
              background: effectiveDark
                ? `linear-gradient(120deg, #13251e 0%, ${primaryColor}55 100%)`
                : `linear-gradient(120deg, ${primaryColor} 0%, #0f3a31 100%)`,
            }}
            className={`p-4 sm:p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm ${radius.card}`}
          >
            <div className="space-y-1 min-w-0">
              {block.props?.badge && (
                <span className="inline-block px-2 py-0.5 rounded-md bg-white/20 text-[10px] font-extrabold uppercase tracking-wider">
                  {block.props.badge}
                </span>
              )}
              <h3 style={{ fontFamily: titleFontCss }} className="text-[15px] sm:text-[17px] font-extrabold leading-tight">
                {block.props?.title || 'Nueva colección disponible'}
              </h3>
              {block.props?.subtitle && (
                <p className="text-[12px] text-white/85 leading-snug">{block.props.subtitle}</p>
              )}
            </div>
            {block.props?.ctaText && (
              <a
                href="#storefront-catalog"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  document.getElementById('storefront-catalog')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className={`px-4 py-2 bg-white text-slate-900 font-bold text-[12px] shrink-0 text-center hover:bg-slate-100 transition-colors ${radius.button}`}
              >
                {block.props.ctaText}
              </a>
            )}
          </div>
        </section>
      );
    }

    // 5. Featured Carousel (Destacado — matches image_6f42c50f.png)
    if (block.type === 'featured_carousel') {
      if (!fieldsCfg.showDestacado) return null;
      if (featuredProducts.length === 0) return null;
      const maxItems = block.dbBinding.maxItems || 12;
      const itemsToShow = featuredProducts.slice(0, maxItems);
      const showBadgesFlag = block.props?.showBadges ?? fieldsCfg.showBadges;

      return (
        <section
          key={block.id}
          onClick={() => handleSelectBlockOrSection(block)}
          className={`w-full max-w-5xl mx-auto px-4 ${isMobileFrame ? 'pb-4' : 'md:px-6 pb-5'} ${getBlockEditRing(
            block
          )}`}
        >
          <div className="relative" onClick={(e) => editMode && e.stopPropagation()}>
            <h3
              style={{ fontFamily: titleFontCss }}
              onClick={() => handleSelectBlockOrSection(block)}
              className="text-[15px] font-extrabold mb-2.5"
            >
              {block.props?.title || 'Destacado'}
            </h3>
            <div className="relative">
              <div
                ref={featuredScrollRef}
                className="flex items-stretch gap-3 overflow-x-auto pb-1 no-scrollbar scroll-smooth"
              >
                {itemsToShow.map((p) => renderFeaturedCarouselCard(p, showBadgesFlag))}
              </div>
              {itemsToShow.length > 2 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    featuredScrollRef.current?.scrollBy({ left: 220, behavior: 'smooth' });
                  }}
                  className="hidden sm:flex absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white border border-slate-200 shadow-md items-center justify-center text-slate-700 cursor-pointer hover:bg-slate-50"
                  aria-label="Ver más destacados"
                >
                  <IoChevronForwardOutline className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </section>
      );
    }

    // 6. Catalog Grid Block (Search + Categories + Horizontal 2-col or Vertical 2/3/4-col)
    if (block.type === 'catalog_grid') {
      const blockCategoryFilter = block.dbBinding.filterCategory?.trim();
      const onlyDiscounted = Boolean(block.dbBinding.onlyDiscounted);

      const scopedProducts = (blockCategoryFilter || onlyDiscounted
        ? visibleProducts.filter((p) => {
            if (
              blockCategoryFilter &&
              (p.category || '').trim().toLowerCase() !== blockCategoryFilter.toLowerCase()
            ) {
              return false;
            }
            if (onlyDiscounted && !(p.previousPrice && p.previousPrice > p.price)) {
              return false;
            }
            return true;
          })
        : filteredAndSortedProducts);

      const showSearchAndCats =
        !blockCategoryFilter &&
        (block.props?.showSearchBar ?? true) &&
        (block.props?.showCategoryFilter ?? true);

      const useAccordionGroups =
        !blockCategoryFilter &&
        !onlyDiscounted &&
        activeCategory === 'Todo' &&
        !searchTerm.trim() &&
        resolvedCategories.length > 0;

      const desktopCols = block.props?.columnsDesktop || fieldsCfg.desktopColumns || (isVerticalBlock ? 4 : 2);
      const gridColsClass = isVerticalBlock
        ? isMobileFrame
          ? 'grid-cols-2'
          : desktopCols === 4
            ? 'grid-cols-2 md:grid-cols-4'
            : desktopCols === 3
              ? 'grid-cols-2 md:grid-cols-3'
              : 'grid-cols-2'
        : isMobileFrame
          ? 'grid-cols-1'
          : 'grid-cols-1 md:grid-cols-2';

      const showHeaderThumb = block.props?.showCategoryHeaderImage ?? fieldsCfg.showCategoryThumb;

      return (
        <section
          id="storefront-catalog"
          key={block.id}
          onClick={() => handleSelectBlockOrSection(block, 'catalog')}
          className={`w-full max-w-5xl mx-auto px-4 ${isMobileFrame ? 'pb-5' : 'md:px-6 pb-6'} ${getBlockEditRing(
            block,
            'catalog'
          )}`}
        >
          {/* Unified Category Dropdown + Search Input Bar matching lidini.com/slug */}
          {showSearchAndCats && (
            <div
              onClick={(e) => e.stopPropagation()}
              className={`flex items-center border overflow-hidden shadow-2xs ${inputBg} ${radius.input}`}
            >
              <div className="relative shrink-0">
                <select
                  value={activeCategory}
                  onChange={(e) => setActiveCategory(e.target.value)}
                  aria-label="Filtrar categoría"
                  className={`appearance-none bg-transparent pl-3 pr-7 py-2.5 text-[12.5px] font-semibold outline-none cursor-pointer ${
                    effectiveDark ? 'text-slate-100' : 'text-slate-700'
                  }`}
                >
                  <option value="Todo">Categorías</option>
                  {resolvedCategories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <IoChevronDownOutline className="w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 opacity-50 pointer-events-none" />
              </div>

              <div
                className={`w-px h-5 shrink-0 ${
                  effectiveDark ? 'bg-emerald-900/60' : 'bg-slate-200'
                }`}
              />

              <div className="relative flex-1 min-w-0">
                <IoSearchOutline className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-45" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={config.sections.catalog.searchPlaceholder || 'Buscar...'}
                  className="w-full bg-transparent pl-9 pr-3 py-2.5 text-[12.5px] outline-none"
                />
              </div>
            </div>
          )}

          {/* Optional Visual Category Strip when customized (Círculos / Tarjetas) */}
          {!blockCategoryFilter &&
            resolvedCategories.length > 0 &&
            config.display.categoryDisplay !== 'sellos' && (
              <div className="mt-3.5 overflow-x-auto pb-1 no-scrollbar" onClick={(e) => e.stopPropagation()}>
                {config.display.categoryDisplay === 'circulos' && (
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveCategory('Todo')}
                      className="flex flex-col items-center gap-1 shrink-0 w-14 cursor-pointer"
                    >
                      <div
                        style={
                          activeCategory === 'Todo'
                            ? { borderColor: primaryColor, backgroundColor: `${primaryColor}15` }
                            : undefined
                        }
                        className={`w-11 h-11 rounded-full border-2 flex items-center justify-center text-[11px] font-bold ${
                          activeCategory === 'Todo' ? '' : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        Todo
                      </div>
                      <span className={`text-[10.5px] truncate max-w-full ${mutedText}`}>Todo</span>
                    </button>
                    {resolvedCategories.map((cat) => {
                      const isAct = activeCategory === cat.name;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setActiveCategory(cat.name)}
                          className="flex flex-col items-center gap-1 shrink-0 w-14 cursor-pointer"
                        >
                          <div
                            style={isAct ? { borderColor: primaryColor } : undefined}
                            className={`w-11 h-11 rounded-full border-2 overflow-hidden flex items-center justify-center text-[11px] font-bold ${
                              isAct ? '' : 'border-slate-200 bg-white text-slate-700'
                            }`}
                          >
                            {cat.thumb ? (
                              <img src={cat.thumb} alt={cat.name} className="w-full h-full object-cover" />
                            ) : (
                              <span>{cat.name.slice(0, 2).toUpperCase()}</span>
                            )}
                          </div>
                          <span
                            className={`text-[10.5px] truncate max-w-full ${
                              isAct ? 'font-bold text-slate-900' : mutedText
                            }`}
                          >
                            {cat.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {config.display.categoryDisplay === 'tarjetas' && (
                  <div className="flex items-stretch gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveCategory('Todo')}
                      style={activeCategory === 'Todo' ? { borderColor: primaryColor } : undefined}
                      className={`px-3 py-2 border text-left shrink-0 cursor-pointer ${surfaceBg} ${radius.card}`}
                    >
                      <p className="text-[11.5px] font-bold">Todo</p>
                      <p className={`text-[10px] ${mutedText}`}>{visibleProducts.length} items</p>
                    </button>
                    {resolvedCategories.map((cat) => {
                      const isAct = activeCategory === cat.name;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setActiveCategory(cat.name)}
                          style={isAct ? { borderColor: primaryColor } : undefined}
                          className={`flex items-center gap-2 px-2.5 py-1.5 border text-left shrink-0 cursor-pointer ${surfaceBg} ${radius.card}`}
                        >
                          {cat.thumb && (
                            <img
                              src={cat.thumb}
                              alt={cat.name}
                              className={`w-8 h-8 object-cover shrink-0 ${radius.button}`}
                            />
                          )}
                          <div>
                            <p className="text-[11.5px] font-bold whitespace-nowrap">{cat.name}</p>
                            <p className={`text-[10px] ${mutedText}`}>{cat.count} prod.</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

          {/* Catalog Listing: Numbered Category Accordions OR Flat Grid */}
          {scopedProducts.length === 0 ? (
            <div className={`mt-5 border border-dashed py-10 text-center ${surfaceBg} ${radius.card}`}>
              <IoBagHandleOutline className="w-8 h-8 mx-auto opacity-30" />
              <p className="mt-2 text-[13px] font-semibold">No hay productos para mostrar</p>
              <p className={`text-[11px] mt-0.5 ${mutedText}`}>
                Agrega productos en tu panel o cambia el filtro de búsqueda.
              </p>
            </div>
          ) : useAccordionGroups ? (
            <div className="mt-4 space-y-3.5" onClick={(e) => e.stopPropagation()}>
              {resolvedCategories.map((cat, idx) => {
                const catProds = scopedProducts.filter(
                  (p) => (p.category || '').trim() === cat.name
                );
                if (catProds.length === 0) return null;
                const defaultCollapsed = resolvedGroupingMode === 'colapsada';
                const isCollapsed =
                  collapsedCategories[cat.id] !== undefined
                    ? collapsedCategories[cat.id]
                    : defaultCollapsed;
                return (
                  <div
                    key={cat.id}
                    className={`border overflow-hidden ${surfaceBg} ${radius.card}`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedCategories((prev) => {
                          const curr =
                            prev[cat.id] !== undefined ? prev[cat.id] : defaultCollapsed;
                          return {
                            ...prev,
                            [cat.id]: !curr,
                          };
                        })
                      }
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left relative overflow-hidden cursor-pointer"
                    >
                      {showHeaderThumb && cat.thumb && (
                        <img
                          src={cat.thumb}
                          alt=""
                          aria-hidden="true"
                          style={{
                            maskImage: 'linear-gradient(to left, rgba(0,0,0,0.45), transparent)',
                            WebkitMaskImage: 'linear-gradient(to left, rgba(0,0,0,0.45), transparent)',
                          }}
                          className="absolute right-8 top-0 bottom-0 w-44 object-cover opacity-35 pointer-events-none"
                        />
                      )}
                      <div className="flex items-center gap-2.5 min-w-0 relative z-10">
                        <span
                          className={`w-6 h-6 rounded-md text-[11px] font-bold flex items-center justify-center shrink-0 ${
                            effectiveDark
                              ? 'bg-emerald-950 text-emerald-300'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span
                          style={{ fontFamily: titleFontCss }}
                          className="text-[13px] font-extrabold uppercase tracking-wide truncate"
                        >
                          {cat.name}
                        </span>
                      </div>
                      <span className="relative z-10 text-slate-400">
                        {isCollapsed ? (
                          <IoChevronDownOutline className="w-4 h-4" />
                        ) : (
                          <IoChevronUpOutline className="w-4 h-4" />
                        )}
                      </span>
                    </button>

                    {!isCollapsed && (
                      <div className={`px-3 pb-3 pt-1 grid gap-2.5 ${gridColsClass}`}>
                        {catProds.map((p) => renderProductCard(p, block.props))}
                      </div>
                    )}
                  </div>
                );
              })}

              {(() => {
                const knownNames = new Set(
                  resolvedCategories.map((c) => c.name.trim().toLowerCase())
                );
                const uncategorized = scopedProducts.filter(
                  (p) => !knownNames.has((p.category || '').trim().toLowerCase())
                );
                if (uncategorized.length === 0) return null;
                return (
                  <div className={`grid gap-2.5 pt-1 ${gridColsClass}`}>
                    {uncategorized.map((p) => renderProductCard(p, block.props))}
                  </div>
                );
              })()}
            </div>
          ) : (
            <div className="mt-4 space-y-2.5" onClick={(e) => e.stopPropagation()}>
              {(block.props?.title || config.sections.catalog.title) && (
                <h3
                  style={{ fontFamily: titleFontCss }}
                  className="text-[14px] font-extrabold"
                >
                  {block.props?.title || config.sections.catalog.title}
                </h3>
              )}
              <div className={`grid gap-2.5 ${gridColsClass}`}>
                {scopedProducts.map((p) => renderProductCard(p, block.props))}
              </div>
            </div>
          )}
        </section>
      );
    }

    // 7. Database-Driven Shipping & Payment Info Block
    if (block.type === 'shipping_payments_info') {
      const activeZones = (settings.shippingZones || []).filter((z) => z.isActive);
      const manualMethods = (settings.paymentConfig?.manualMethods || []).filter((m) => m.isActive);
      return (
        <section
          key={block.id}
          onClick={() => handleSelectBlockOrSection(block)}
          className={`w-full max-w-5xl mx-auto px-4 pb-5 ${isMobileFrame ? '' : 'md:px-6'} ${getBlockEditRing(
            block
          )}`}
        >
          <div className={`border p-4 space-y-3 ${surfaceBg} ${radius.card}`}>
            <h4 style={{ fontFamily: titleFontCss }} className="text-[13.5px] font-extrabold">
              {block.props?.title || 'Envíos y medios de pago'}
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
              <div className="space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <IoCarOutline className="w-4 h-4" style={{ color: primaryColor }} />
                  <span>Cobertura y entregas</span>
                </p>
                {activeZones.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {activeZones.map((z) => (
                      <span
                        key={z.id}
                        className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium"
                      >
                        {z.name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className={mutedText}>Coordina tu envío directo al finalizar la compra.</p>
                )}
              </div>

              <div className="space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <IoShieldCheckmarkOutline className="w-4 h-4" style={{ color: primaryColor }} />
                  <span>Medios de pago aceptados</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {settings.paymentConfig?.mercadoPagoConnected && (
                    <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 text-[11px] font-semibold">
                      Mercado Pago
                    </span>
                  )}
                  {manualMethods.map((m) => (
                    <span
                      key={m.id}
                      className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[11px] font-semibold"
                    >
                      {m.name}
                    </span>
                  ))}
                  {!settings.paymentConfig?.mercadoPagoConnected && manualMethods.length === 0 && (
                    <span className={mutedText}>Pago a coordinar por WhatsApp</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      );
    }

    // 8. Promises / Trust Cards
    if (block.type === 'promises_grid') {
      const items = config.sections.promises.items || [];
      return (
        <section
          key={block.id}
          onClick={() => handleSelectBlockOrSection(block, 'promises')}
          className={`w-full max-w-5xl mx-auto px-4 pb-6 ${
            isMobileFrame ? '' : 'md:px-6'
          } ${getBlockEditRing(block, 'promises')}`}
        >
          <div
            className={`grid ${
              isMobileFrame ? 'grid-cols-1 gap-2.5' : 'grid-cols-1 md:grid-cols-3 gap-3.5'
            }`}
          >
            {items.map((item) => (
              <div
                key={item.id}
                className={`border p-3.5 flex items-start gap-3 ${surfaceBg} ${radius.card}`}
              >
                <div
                  className={`w-8 h-8 flex items-center justify-center shrink-0 text-white ${radius.button}`}
                  style={{ backgroundColor: primaryColor }}
                >
                  {item.icon === 'shipping' ? (
                    <IoCarOutline className="w-4 h-4" />
                  ) : item.icon === 'whatsapp' ? (
                    <IoLogoWhatsapp className="w-4 h-4" />
                  ) : item.icon === 'shield' ? (
                    <IoShieldCheckmarkOutline className="w-4 h-4" />
                  ) : (
                    <IoSparklesOutline className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <h4 style={{ fontFamily: titleFontCss }} className="text-[12.5px] font-bold">
                    {item.title}
                  </h4>
                  <p className={`text-[11.5px] mt-0.5 leading-snug ${mutedText}`}>
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      );
    }

    // 9. Social Channels Footer Block
    if (block.type === 'social_channels') {
      return (
        <footer
          key={block.id}
          onClick={() => handleSelectBlockOrSection(block)}
          className={`mt-2 border-t px-4 py-5 text-center text-[11px] ${
            effectiveDark
              ? 'border-emerald-950/70 bg-[#080e0c] text-slate-400'
              : 'border-slate-200/70 bg-white text-slate-500'
          } ${getBlockEditRing(block)}`}
        >
          <div className="max-w-5xl mx-auto flex flex-col items-center gap-2.5">
            {(config.channels.instagram && settings.instagramUser) ||
            (config.channels.tiktok && settings.tiktokUser) ||
            (config.channels.whatsapp && cleanWaPhone) ||
            config.channels.webChat ||
            config.channels.messenger ? (
              <div className="flex items-center justify-center gap-2 flex-wrap">
                {config.channels.whatsapp && cleanWaPhone && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 text-[11px] font-medium">
                    <IoLogoWhatsapp className="w-3.5 h-3.5 text-[#25D366]" />
                    <span>WhatsApp</span>
                  </span>
                )}
                {config.channels.webChat && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 text-[11px] font-medium">
                    <MenuChatWebIcon className="w-3.5 h-3.5 text-[#164e43]" />
                    <span>Chat web</span>
                  </span>
                )}
                {config.channels.messenger && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 text-[11px] font-medium">
                    <MenuMessengerIcon className="w-3.5 h-3.5 text-sky-600" />
                    <span>Messenger</span>
                  </span>
                )}
                {config.channels.instagram && settings.instagramUser && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 text-[11px] font-medium">
                    <IoLogoInstagram className="w-3.5 h-3.5 text-rose-500" />
                    <span>@{settings.instagramUser.replace(/^@/, '')}</span>
                  </span>
                )}
                {config.channels.tiktok && settings.tiktokUser && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 text-[11px] font-medium">
                    <IoLogoTiktok className="w-3.5 h-3.5" />
                    <span>@{settings.tiktokUser.replace(/^@/, '')}</span>
                  </span>
                )}
              </div>
            ) : null}

            <p className="font-medium">
              {settings.businessName || settings.username} · lidini.com/
              {settings.username || 'tienda'}
            </p>
          </div>
        </footer>
      );
    }

    return null;
  };

  return (
    <div
      style={{ fontFamily: bodyFontCss }}
      className={`min-h-full flex flex-col relative transition-colors ${pageBg}`}
    >
      <main className="flex-1">
        {resolvedBlocks.map((block) => renderBlock(block))}
      </main>

      {/* Bottom Sticky Order Pill matching image_96605fc5.png */}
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

      {/* Product Detail Right Slide-Over Drawer matching image_16e2e10c.png & image_1f585fff.png */}
      {selectedProduct && (
        <div
          className="absolute inset-0 z-40 bg-black/50 backdrop-blur-[1px] flex justify-end"
          onClick={() => setSelectedProduct(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${isMobileFrame ? '' : 'sm:max-w-[400px]'} h-full flex flex-col overflow-hidden shadow-2xl ${surfaceBg}`}
          >
            <div className="flex-1 overflow-y-auto">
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
                          {v.title}{' '}
                          {v.isRequired && <span className="text-rose-500">*</span>}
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
                            const isOptOut = o.hasStock === false;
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
                                  <span className="text-[12.5px] font-medium truncate">
                                    {o.name}
                                  </span>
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

      {/* Multi-Step Right Slide-Over Drawer: Cart -> Dynamic DB Fields Checkout -> Order Summary (Screenshots 9, 10, 11) */}
      {drawerStep !== 'closed' && (
        <div
          className="absolute inset-0 z-40 bg-black/50 backdrop-blur-[1px] flex justify-end"
          onClick={() => setDrawerStep('closed')}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${isMobileFrame ? '' : 'sm:max-w-[400px]'} h-full overflow-y-auto flex flex-col shadow-2xl ${surfaceBg}`}
          >
            {/* Drawer Header */}
            <div className="px-4 py-3 border-b border-slate-200/80 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {drawerStep !== 'cart' && (
                  <button
                    type="button"
                    onClick={() =>
                      setDrawerStep(drawerStep === 'summary' ? 'checkout' : 'cart')
                    }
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

            {/* STEP 1: Cart Drawer (image_be0c034c.png) */}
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

            {/* STEP 2: Dynamic DB-Driven Checkout Fields (image_06e191ac.png) */}
            {drawerStep === 'checkout' && (
              <>
                <div className="p-4 space-y-4 flex-1 overflow-y-auto">
                  {activeOrderFields.length === 0 ? (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[12px] text-slate-600">
                      Todos los campos del formulario están desactivados en tu base de datos. Actívalos en el bloque de Checkout.
                    </div>
                  ) : (
                    activeOrderFields.map((field) => {
                      const val = checkoutFormValues[field.id] || '';
                      if (field.type === 'radio' && field.options && field.options.length > 0) {
                        return (
                          <div key={field.id} className="space-y-1.5">
                            <label className="block text-[12px] font-bold">
                              {field.name}{' '}
                              {field.isRequired && (
                                <span className="px-1 bg-emerald-50 text-emerald-700 rounded">*</span>
                              )}
                            </label>
                            <div className="flex flex-wrap gap-1.5">
                              {field.options.map((opt) => {
                                const isSel = val === opt;
                                return (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() =>
                                      setCheckoutFormValues((prev) => ({ ...prev, [field.id]: opt }))
                                    }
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
                                    {opt}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div key={field.id} className="space-y-1">
                          <label className="block text-[12px] font-bold">
                            {field.name}{' '}
                            {field.isRequired && (
                              <span className="px-1 bg-emerald-50 text-emerald-700 rounded">*</span>
                            )}
                          </label>
                          <input
                            type="text"
                            maxLength={70}
                            value={val}
                            onChange={(e) =>
                              setCheckoutFormValues((prev) => ({
                                ...prev,
                                [field.id]: e.target.value,
                              }))
                            }
                            placeholder={`Ingresa ${field.name.toLowerCase()}...`}
                            className="w-full py-1.5 border-b border-slate-200 focus:border-[#164e43] bg-transparent text-[13px] outline-none"
                          />
                          <div className="text-right text-[10.5px] font-semibold" style={{ color: primaryColor }}>
                            {val.length}/70
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="p-4 border-t border-slate-200/80 space-y-2.5">
                  <div className="flex items-center justify-between text-[13.5px] font-bold">
                    <span>Total estimado</span>
                    <span className="tabular-nums">{formatPrice(cartTotal)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerStep('summary')}
                    style={{ backgroundColor: primaryColor }}
                    className={`w-full py-2.5 text-white text-[13px] font-bold cursor-pointer hover:brightness-110 ${radius.button}`}
                  >
                    Realizar compra
                  </button>
                </div>
              </>
            )}

            {/* STEP 3: Order Summary & WhatsApp Completion Preview (image_8f7ad89c.png) */}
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
                  </div>
                </div>

                <div className="p-4 border-t border-slate-200/80 space-y-2.5">
                  <div className="flex items-center justify-between text-[14px] font-extrabold">
                    <span>Total estimado</span>
                    <span className="tabular-nums">{formatPrice(cartTotal)}</span>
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
    </div>
  );
};

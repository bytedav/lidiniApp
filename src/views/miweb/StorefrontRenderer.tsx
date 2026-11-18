import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MiWebConfig,
  MiWebProductSort,
  MiWebSectionKey,
  Product,
  StoreCategoryItem,
  StoreSettings,
} from '../../types';
import { getBorderRadiusClasses, getFontFamilyCss } from './miWebUtils';
import {
  IoAddOutline,
  IoArrowBackOutline,
  IoBagHandleOutline,
  IoCarOutline,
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
  IoTrashOutline,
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
  viewport?: 'mobile' | 'desktop';
  editMode?: boolean;
  selectedSection?: MiWebSectionKey | null;
  onSelectSection?: (section: MiWebSectionKey) => void;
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
  viewport = 'mobile',
  editMode = true,
  selectedSection = null,
  onSelectSection,
}) => {
  const isMobileFrame = viewport === 'mobile';
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('Todo');
  const [sortBy, setSortBy] = useState<MiWebProductSort>(config.display.productSort || 'relevancia');
  const [buyerColorOverride, setBuyerColorOverride] = useState<'claro' | 'oscuro' | null>(null);
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});

  // Interactive preview state (strictly preview — no backend persistence or public checkout)
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [modalVariantChoices, setModalVariantChoices] = useState<Record<string, string[]>>({});
  const [modalQty, setModalQty] = useState<number>(1);
  const [modalSpecialNotes, setModalSpecialNotes] = useState<string>('');
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);

  const featuredScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSortBy(config.display.productSort || 'relevancia');
  }, [config.display.productSort]);

  const effectiveDark = useMemo(() => {
    if (config.design.colorMode === 'oscuro') return true;
    if (config.design.colorMode === 'claro') return false;
    if (buyerColorOverride) return buyerColorOverride === 'oscuro';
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

  const featuredProducts = useMemo(() => {
    return sortProductList(visibleProducts.filter((p) => p.isFeatured));
  }, [visibleProducts, sortBy]);

  const openProductModal = (product: Product) => {
    const defaults: Record<string, string[]> = {};
    if (product.variants && product.variants.length > 0) {
      product.variants.forEach((v) => {
        const visibleOpts = v.options.filter((o) => o.visible !== false);
        if (v.isRequired && visibleOpts.length > 0) {
          defaults[v.id] = [visibleOpts[0].id];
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

  const cleanWaPhone = (settings.whatsappNumber || '').replace(/\D/g, '');
  const totalCartItems = cart.reduce((acc, c) => acc + c.quantity, 0);
  const cartSubtotal = useMemo(
    () => cart.reduce((acc, entry) => acc + entry.unitPrice * entry.quantity, 0),
    [cart]
  );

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

  const getSectionEditRing = (key: MiWebSectionKey) => {
    if (!editMode) return '';
    const isSel = selectedSection === key;
    return isSel
      ? 'ring-2 ring-[#164e43] ring-offset-1 cursor-pointer transition-all'
      : 'hover:ring-2 hover:ring-[#164e43]/40 cursor-pointer transition-all';
  };

  const getProductBadges = (product: Product) => {
    const items: Array<{ label: string; tone: 'discount' | 'new' | 'hot' | 'consult' }> = [];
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

  // Horizontal storefront product card matching lidini.com/slug screenshots
  const renderHorizontalProductCard = (product: Product) => {
    const imgUrl = product.imageUrl || (product.images && product.images[0]) || '';
    const isCompact = config.display.cardSize === 'compacta';
    const isLarge = config.display.cardSize === 'grande';
    const hasDiscount = product.previousPrice && product.previousPrice > product.price;
    const isConsult = product.productType === 'A consultar:';
    const isOut = product.productType === 'Sin stock:';
    const lowStock =
      !isOut &&
      !isConsult &&
      product.manageStock &&
      typeof product.stockQuantity === 'number' &&
      product.stockQuantity > 0 &&
      product.stockQuantity <= 5;
    const badges = getProductBadges(product);

    if (isLarge) {
      return (
        <div
          key={product.id}
          onClick={() => openProductModal(product)}
          className={`group flex flex-col border overflow-hidden cursor-pointer transition-shadow hover:shadow-md ${surfaceBg} ${
            product.isFeatured ? 'border-amber-400 bg-amber-50/20' : ''
          } ${radius.card}`}
        >
          <div className={`relative w-full overflow-hidden ${photoAspectClass} bg-slate-100`}>
            {imgUrl ? (
              <img
                src={imgUrl}
                alt={product.name}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                loading="lazy"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-emerald-50 to-slate-100">
                <IoBagHandleOutline className="w-8 h-8 text-slate-300" />
              </div>
            )}
          </div>
          <div className="p-3 space-y-1.5">
            {badges.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {badges.map((b, i) => (
                  <span
                    key={i}
                    className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                      b.tone === 'discount'
                        ? 'bg-orange-500 text-white'
                        : b.tone === 'hot'
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : b.tone === 'consult'
                            ? 'bg-purple-50 text-purple-700 border border-purple-200'
                            : 'bg-sky-50 text-sky-700 border border-sky-200'
                    }`}
                  >
                    {b.label}
                  </span>
                ))}
              </div>
            )}
            <h4
              style={{ fontFamily: titleFontCss }}
              className={`text-[13px] font-bold leading-snug line-clamp-2 ${
                config.display.titleCase === 'mayusculas' ? 'uppercase tracking-wide' : ''
              }`}
            >
              {product.name}
            </h4>
            {product.description && (
              <p className={`text-[11px] line-clamp-2 ${mutedText}`}>{product.description}</p>
            )}
            <div className="flex items-baseline gap-1.5 pt-0.5">
              {isConsult ? (
                <span className="text-[12px] font-bold" style={{ color: primaryColor }}>
                  A consultar
                </span>
              ) : isOut ? (
                <span className="text-[11px] font-semibold text-rose-500">Sin stock</span>
              ) : (
                <>
                  <span className="text-[14px] font-extrabold">{formatPrice(product.price)}</span>
                  {hasDiscount && (
                    <span className="text-[11px] line-through opacity-50">
                      {formatPrice(product.previousPrice!)}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      );
    }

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
              : 'bg-amber-50/20 border-amber-400'
            : surfaceBg
        } ${radius.card}`}
      >
        <div className="flex-1 min-w-0 space-y-1">
          {badges.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {badges.map((b, i) => (
                <span
                  key={i}
                  className={`inline-flex items-center px-2 py-0.5 text-[10px] font-bold rounded-full leading-none ${
                    b.tone === 'discount'
                      ? 'bg-orange-500 text-white'
                      : b.tone === 'hot'
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : b.tone === 'consult'
                          ? 'bg-slate-100 text-slate-700 border border-slate-200'
                          : 'bg-sky-50 text-sky-700 border border-sky-200'
                  }`}
                >
                  {b.label}
                </span>
              ))}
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

          {!isCompact && product.description && (
            <p className={`text-[11.5px] leading-snug line-clamp-2 ${mutedText}`}>
              {product.description}
            </p>
          )}

          <div className="flex items-baseline gap-2 pt-0.5 flex-wrap">
            {isConsult ? (
              <span className="text-[12.5px] font-bold" style={{ color: primaryColor }}>
                A consultar
              </span>
            ) : isOut ? (
              <span className="text-[11.5px] font-semibold text-rose-500">Agotado</span>
            ) : (
              <>
                <span className="text-[14px] font-extrabold tabular-nums">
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
              Últimas {product.stockQuantity} disponibles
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
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-emerald-50 to-slate-100">
              <IoBagHandleOutline className="w-5 h-5 text-slate-300" />
            </div>
          )}
        </div>
      </div>
    );
  };

  // Compact vertical featured card matching Destacado carousel in image_075ce881.png
  const renderFeaturedCarouselCard = (product: Product) => {
    const imgUrl = product.imageUrl || (product.images && product.images[0]) || '';
    const badges = getProductBadges(product);
    const isConsult = product.productType === 'A consultar:';
    const hasDiscount = product.previousPrice && product.previousPrice > product.price;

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
        <div className={`relative w-full ${photoAspectClass} bg-slate-100 overflow-hidden`}>
          {imgUrl ? (
            <img
              src={imgUrl}
              alt={product.name}
              className="w-full h-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-emerald-50 to-slate-100">
              <IoBagHandleOutline className="w-7 h-7 text-slate-300" />
            </div>
          )}
          {badges.length > 0 && (
            <div className="absolute top-2 left-2 right-2 flex flex-wrap gap-1">
              {badges.map((b, i) => (
                <span
                  key={i}
                  className={`px-2 py-0.5 text-[10px] font-bold rounded-full shadow-xs ${
                    b.tone === 'discount'
                      ? 'bg-orange-500 text-white'
                      : b.tone === 'hot'
                        ? 'bg-white/95 text-slate-900'
                        : 'bg-white/95 text-slate-800'
                  }`}
                >
                  {b.label}
                </span>
              ))}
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
            {product.description && (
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
                <span className="text-[13px] font-extrabold tabular-nums">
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

  const renderSection = (key: MiWebSectionKey) => {
    if (key === 'cover') {
      const bannerSrc = isMobileFrame
        ? config.sections.cover.mobileBannerUrl || config.sections.cover.desktopBannerUrl
        : config.sections.cover.desktopBannerUrl || config.sections.cover.mobileBannerUrl;

      const storeInitials = (settings.businessName || settings.username || 'LI')
        .trim()
        .slice(0, 2)
        .toUpperCase();

      return (
        <section
          key="cover"
          onClick={() => editMode && onSelectSection?.('cover')}
          className={`w-full ${getSectionEditRing('cover')}`}
        >
          {/* Banner Area matching lidini.com/slug screenshots */}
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

              {config.design.colorMode === 'automatico' && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setBuyerColorOverride((prev) => (prev === 'oscuro' ? 'claro' : 'oscuro'));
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

          {/* Overlapping Circular Logo + Store Identity Row */}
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
                {/* Logo & Top-Right WhatsApp shortcut on mobile */}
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

                  {isMobileFrame && config.channels.whatsapp && (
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

                {/* Store Name, Status Pill, Description & Location */}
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
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10.5px] font-semibold">
                      Abierto ahora
                    </span>
                  </div>

                  {(config.sections.cover.subtitle || settings.description) && (
                    <p className={`text-[12px] mt-1 leading-snug line-clamp-2 ${mutedText}`}>
                      {config.sections.cover.subtitle || settings.description}
                    </p>
                  )}

                  {settings.country && (
                    <p className={`inline-flex items-center gap-1 text-[11px] mt-1 ${mutedText}`}>
                      <IoLocationOutline className="w-3.5 h-3.5" />
                      <span>{settings.country}</span>
                    </p>
                  )}
                </div>
              </div>

              {!isMobileFrame && config.channels.whatsapp && (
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

    if (key === 'announcement') {
      if (!config.sections.announcement.visible) return null;
      return (
        <div
          key="announcement"
          onClick={() => editMode && onSelectSection?.('announcement')}
          className={`max-w-5xl mx-auto px-4 ${isMobileFrame ? 'mb-2.5' : 'md:px-6 mb-3'} ${getSectionEditRing(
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
            {config.sections.announcement.badge && (
              <span
                style={{ backgroundColor: primaryColor }}
                className="px-2 py-0.5 text-white text-[10px] font-bold rounded uppercase tracking-wider"
              >
                {config.sections.announcement.badge}
              </span>
            )}
            <span className="truncate">
              {config.sections.announcement.text || '¡Bienvenido a nuestra tienda online!'}
            </span>
          </div>
        </div>
      );
    }

    if (key === 'catalog') {
      const showDestacado =
        featuredProducts.length > 0 && activeCategory === 'Todo' && !searchTerm.trim();

      const useAccordionGroups =
        config.display.groupBySubcategory &&
        activeCategory === 'Todo' &&
        !searchTerm.trim() &&
        resolvedCategories.length > 0;

      return (
        <section
          id="storefront-catalog"
          key="catalog"
          onClick={() => editMode && onSelectSection?.('catalog')}
          className={`w-full max-w-5xl mx-auto px-4 ${isMobileFrame ? 'pb-5' : 'md:px-6 pb-6'} ${getSectionEditRing(
            'catalog'
          )}`}
        >
          {/* Unified Category Dropdown + Search Input Bar matching lidini.com/slug */}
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

          {/* Optional Visual Category Strip when customized (Círculos / Sellos / Tarjetas) */}
          {resolvedCategories.length > 0 && config.display.categoryDisplay !== 'sellos' && (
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

          {/* Destacado Carousel matching image_075ce881.png */}
          {showDestacado && (
            <div className="mt-5 relative" onClick={(e) => e.stopPropagation()}>
              <h3
                style={{ fontFamily: titleFontCss }}
                className="text-[15px] font-extrabold mb-2.5"
              >
                Destacado
              </h3>
              <div className="relative">
                <div
                  ref={featuredScrollRef}
                  className="flex items-stretch gap-3 overflow-x-auto pb-1 no-scrollbar scroll-smooth"
                >
                  {featuredProducts.map(renderFeaturedCarouselCard)}
                </div>
                {featuredProducts.length > 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      featuredScrollRef.current?.scrollBy({ left: 220, behavior: 'smooth' })
                    }
                    className="hidden sm:flex absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white border border-slate-200 shadow-md items-center justify-center text-slate-700 cursor-pointer hover:bg-slate-50"
                    aria-label="Ver más destacados"
                  >
                    <IoChevronForwardOutline className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Catalog Listing: Numbered Category Accordions OR Flat List */}
          {filteredAndSortedProducts.length === 0 ? (
            <div className={`mt-5 border border-dashed py-10 text-center ${surfaceBg} ${radius.card}`}>
              <IoBagHandleOutline className="w-8 h-8 mx-auto opacity-30" />
              <p className="mt-2 text-[13px] font-semibold">No hay productos para mostrar</p>
              <p className={`text-[11px] mt-0.5 ${mutedText}`}>
                Agrega productos en tu panel o cambia el filtro de búsqueda.
              </p>
            </div>
          ) : useAccordionGroups ? (
            <div className="mt-5 space-y-3.5" onClick={(e) => e.stopPropagation()}>
              {resolvedCategories.map((cat, idx) => {
                const catProds = filteredAndSortedProducts.filter(
                  (p) => (p.category || '').trim() === cat.name
                );
                if (catProds.length === 0) return null;
                const isCollapsed = Boolean(collapsedCategories[cat.id]);
                return (
                  <div
                    key={cat.id}
                    className={`border overflow-hidden ${surfaceBg} ${radius.card}`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedCategories((prev) => ({
                          ...prev,
                          [cat.id]: !prev[cat.id],
                        }))
                      }
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left relative overflow-hidden cursor-pointer"
                    >
                      {cat.thumb && (
                        <img
                          src={cat.thumb}
                          alt=""
                          aria-hidden="true"
                          className="absolute right-0 top-0 bottom-0 w-36 object-cover opacity-15 pointer-events-none"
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
                      <div
                        className={`px-3 pb-3 pt-1 grid gap-2.5 ${
                          config.display.cardSize === 'grande'
                            ? isMobileFrame
                              ? 'grid-cols-1'
                              : 'grid-cols-2 md:grid-cols-3'
                            : isMobileFrame
                              ? 'grid-cols-1'
                              : 'grid-cols-1 md:grid-cols-2'
                        }`}
                      >
                        {catProds.map(renderHorizontalProductCard)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-4 space-y-2.5" onClick={(e) => e.stopPropagation()}>
              {config.sections.catalog.title && (
                <h3
                  style={{ fontFamily: titleFontCss }}
                  className="text-[14px] font-extrabold"
                >
                  {config.sections.catalog.title}
                </h3>
              )}
              <div
                className={`grid gap-2.5 ${
                  config.display.cardSize === 'grande'
                    ? isMobileFrame
                      ? 'grid-cols-1'
                      : 'grid-cols-2 md:grid-cols-3'
                    : isMobileFrame
                      ? 'grid-cols-1'
                      : 'grid-cols-1 md:grid-cols-2'
                }`}
              >
                {filteredAndSortedProducts.map(renderHorizontalProductCard)}
              </div>
            </div>
          )}
        </section>
      );
    }

    if (key === 'promises') {
      if (!config.sections.promises.visible) return null;
      const items = config.sections.promises.items || [];
      return (
        <section
          key="promises"
          onClick={() => editMode && onSelectSection?.('promises')}
          className={`w-full max-w-5xl mx-auto px-4 pb-6 ${
            isMobileFrame ? '' : 'md:px-6'
          } ${getSectionEditRing('promises')}`}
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

    return null;
  };

  return (
    <div
      style={{ fontFamily: bodyFontCss }}
      className={`min-h-full flex flex-col relative transition-colors ${pageBg}`}
    >
      {/* Sections rendered in user-configured order */}
      <main className="flex-1">
        {config.sectionOrder.map((key) => renderSection(key))}
      </main>

      {/* Store Channels Footer */}
      <footer
        className={`mt-4 border-t px-4 py-5 text-center text-[11px] ${
          effectiveDark
            ? 'border-emerald-950/70 bg-[#080e0c] text-slate-400'
            : 'border-slate-200/70 bg-white text-slate-500'
        }`}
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

      {/* Bottom Sticky Order Pill matching image_b8244dd5.png */}
      {totalCartItems > 0 && !selectedProduct && !isCartOpen && (
        <div className="sticky bottom-3 z-20 flex justify-center px-4 pointer-events-none">
          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            style={{ backgroundColor: primaryColor }}
            className={`pointer-events-auto inline-flex items-center gap-3 px-4 py-2.5 text-white text-[12.5px] font-bold shadow-xl hover:brightness-110 transition-all cursor-pointer ${radius.button}`}
          >
            <span>Tu pedido</span>
            <span className="px-2 py-0.5 rounded bg-black/25 text-[11px] font-bold">
              {totalCartItems} {totalCartItems === 1 ? 'item' : 'items'}
            </span>
            <span className="tabular-nums">{formatPrice(cartSubtotal)}</span>
          </button>
        </div>
      )}

      {/* Product Detail Preview Overlay matching image_465231ef.png */}
      {selectedProduct && (
        <div
          className="absolute inset-0 z-40 bg-black/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center"
          onClick={() => setSelectedProduct(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full h-full sm:h-auto sm:max-h-[90%] flex flex-col overflow-hidden ${surfaceBg}`}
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
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-emerald-50 to-slate-100">
                    <IoBagHandleOutline className="w-10 h-10 text-slate-300" />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedProduct(null)}
                  aria-label="Volver"
                  className="absolute top-3 left-3 w-8 h-8 rounded-lg bg-white/95 text-slate-800 shadow-md flex items-center justify-center cursor-pointer"
                >
                  <IoArrowBackOutline className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-4">
                <div>
                  <h3
                    style={{ fontFamily: titleFontCss }}
                    className={`text-[16px] font-extrabold ${
                      config.display.titleCase === 'mayusculas' ? 'uppercase' : ''
                    }`}
                  >
                    {selectedProduct.name}
                  </h3>
                  {selectedProduct.description && (
                    <p className={`text-[12px] mt-1.5 leading-relaxed whitespace-pre-line ${mutedText}`}>
                      {selectedProduct.description}
                    </p>
                  )}
                </div>

                {(selectedProduct.variants || []).map((v) => {
                  const chosen = modalVariantChoices[v.id] || [];
                  return (
                    <div key={v.id} className="space-y-2 pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between">
                        <span className="text-[12.5px] font-bold">{v.title}</span>
                        {v.isRequired && (
                          <span className="text-[10.5px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                            Obligatorio
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {v.options
                          .filter((o) => o.visible !== false)
                          .map((o) => {
                            const isPicked = chosen.includes(o.id);
                            return (
                              <button
                                key={o.id}
                                type="button"
                                onClick={() => {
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
                                        backgroundColor: `${primaryColor}15`,
                                      }
                                    : undefined
                                }
                                className={`px-2.5 py-1.5 border text-[11.5px] font-medium cursor-pointer ${
                                  radius.button
                                } ${isPicked ? 'font-bold' : 'border-slate-200'}`}
                              >
                                {o.name}
                                {o.price > 0 ? ` (+${formatPrice(o.price)})` : ''}
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  );
                })}

                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <span className="text-[12.5px] font-bold">Cantidad</span>
                  <div className="inline-flex items-center gap-2">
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

                <div>
                  <label className="block text-[12px] font-semibold mb-1">
                    Indicaciones especiales (opcional):
                  </label>
                  <input
                    type="text"
                    value={modalSpecialNotes}
                    onChange={(e) => setModalSpecialNotes(e.target.value)}
                    placeholder="Aclaraciones o preferencias para este producto..."
                    className={`w-full px-3 py-2 text-[12px] border outline-none ${inputBg} ${radius.input}`}
                  />
                </div>
              </div>
            </div>

            <div className="p-3 border-t border-slate-100 bg-inherit">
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
            </div>
          </div>
        </div>
      )}

      {/* Preview-Only Cart Summary Drawer */}
      {isCartOpen && (
        <div
          className="absolute inset-0 z-40 bg-black/50 backdrop-blur-[1px] flex justify-end"
          onClick={() => setIsCartOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-sm h-full overflow-y-auto flex flex-col shadow-2xl ${surfaceBg}`}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <IoPricetagOutline className="w-4 h-4" style={{ color: primaryColor }} />
                <h3 style={{ fontFamily: titleFontCss }} className="text-[14px] font-bold">
                  Tu pedido ({totalCartItems})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCartOpen(false)}
                className="w-7 h-7 rounded-full hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <IoCloseOutline className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 flex-1">
              <div className="p-2.5 rounded-lg bg-[#ecfdf5] border border-emerald-200 text-[#164e43] text-[11px]">
                Vista previa de personalización. El pedido real se envía desde{' '}
                <strong>lidini.com/{settings.username || 'tu-tienda'}</strong>.
              </div>

              {cart.map((entry) => (
                <div
                  key={entry.key}
                  className={`border p-2.5 flex items-center justify-between gap-2 ${surfaceBg} ${radius.card}`}
                >
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-semibold truncate">{entry.product.name}</p>
                    {entry.selectedOptionLabels.length > 0 && (
                      <p className={`text-[10.5px] truncate ${mutedText}`}>
                        {entry.selectedOptionLabels.join(', ')}
                      </p>
                    )}
                    {entry.note && (
                      <p className={`text-[10.5px] italic truncate ${mutedText}`}>{entry.note}</p>
                    )}
                    <p className="text-[12px] font-bold mt-0.5" style={{ color: primaryColor }}>
                      {formatPrice(entry.unitPrice * entry.quantity)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setCart((prev) => prev.filter((e) => e.key !== entry.key))
                    }
                    className="p-1.5 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                  >
                    <IoTrashOutline className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="p-4 border-t border-slate-200 space-y-2">
              <div className="flex items-center justify-between text-[13.5px] font-bold">
                <span>Total estimado</span>
                <span style={{ color: primaryColor }}>{formatPrice(cartSubtotal)}</span>
              </div>
              <button
                type="button"
                onClick={() => setIsCartOpen(false)}
                style={{ backgroundColor: primaryColor }}
                className={`w-full py-2.5 text-white text-[12.5px] font-bold cursor-pointer ${radius.button}`}
              >
                Seguir personalizando
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

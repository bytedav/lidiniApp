import React, { useRef } from 'react';
import { useStorefrontContext } from './StorefrontContext';
import { MiWebConfig, StoreSettings } from '../../types';
import {
  createDefaultBlocks,
  DEFAULT_PROMISES,
  DEFAULT_STOREFRONT_FIELDS,
} from './miWebUtils';
import { notifyAction } from '../../components/ActionToast';
import {
  IoBagHandleOutline,
  IoCarOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoChevronUpOutline,
  IoLocationOutline,
  IoLogoInstagram,
  IoLogoTiktok,
  IoLogoWhatsapp,
  IoMoonOutline,
  IoPricetagOutline,
  IoSearchOutline,
  IoShieldCheckmarkOutline,
  IoSparklesOutline,
  IoSunnyOutline,
  MenuChatWebIcon,
  MenuMessengerIcon,
} from '../../components/Icons';

export type StorefrontBlockPropsMap = {
  StoreHeader: {
    showBanner: boolean;
    titleOverride: string;
    subtitleOverride: string;
    showStatusBadge: boolean;
    showDescription: boolean;
    showLocation: boolean;
    showWhatsappButton: boolean;
    showDarkModeToggle: boolean;
  };
  AnnouncementBar: {
    badge: string;
    text: string;
    align: 'center' | 'left';
  };
  PromoBanner: {
    title: string;
    autoHideIfEmpty: boolean;
  };
  FeaturedCarousel: {
    title: string;
    maxItems: number;
    showBadges: boolean;
    autoHideIfEmpty: boolean;
  };
  CatalogGrid: {
    title: string;
    columnsDesktop: 2 | 3 | 4;
    filterCategory: string;
    onlyDiscounted: boolean;
    showSearchBar: boolean;
    showCategoryFilter: boolean;
    showBadges: boolean;
    showPreviousPrice: boolean;
    showStockWarning: boolean;
    showShortDescription: boolean;
    showCategoryHeaderImage: boolean;
  };
  ShippingPaymentsInfo: {
    title: string;
    autoHideIfEmpty: boolean;
  };
  CustomHero: {
    badge: string;
    title: string;
    subtitle: string;
    ctaText: string;
    ctaHref: string;
    imageUrl: string;
    styleVariant: 'brand' | 'dark' | 'soft';
  };
  PromisesGrid: {
    columns: 1 | 2 | 3;
    items: Array<{
      icon: 'shipping' | 'whatsapp' | 'shield' | 'sparkles';
      title: string;
      description: string;
    }>;
  };
  SocialChannels: {
    showChannelPills: boolean;
    customFooterNote: string;
  };
};

const StoreHeaderBlock: React.FC<StorefrontBlockPropsMap['StoreHeader']> = ({
  showBanner,
  titleOverride,
  subtitleOverride,
  showStatusBadge,
  showDescription,
  showLocation,
  showWhatsappButton,
  showDarkModeToggle,
}) => {
  const {
    settings,
    config,
    dbContext,
    viewport,
    effectiveDark,
    primaryColor,
    titleFontCss,
    mutedText,
    setBuyerColorOverride,
    visibleProducts,
    featuredProducts,
    openProductModal,
    formatPrice,
  } = useStorefrontContext();

  const isMobileFrame = viewport === 'mobile';
  const isRevista = config.design.storefrontStyle === 'revista';
  const coverMode = config.sections.cover.mode || (config.sections.cover.visible === false ? 'sin_portada' : 'campana');
  const spotlightProd =
    (coverMode === 'producto' && config.sections.cover.productId
      ? visibleProducts.find((p) => p.id === config.sections.cover.productId)
      : undefined) ||
    featuredProducts[0] ||
    visibleProducts[0];

  const rawBannerSrc = isMobileFrame
    ? config.sections.cover.mobileBannerUrl || config.sections.cover.desktopBannerUrl
    : config.sections.cover.desktopBannerUrl || config.sections.cover.mobileBannerUrl;

  const bannerSrc =
    coverMode === 'campana'
      ? rawBannerSrc
      : coverMode === 'producto'
        ? spotlightProd?.imageUrl || spotlightProd?.images?.[0] || rawBannerSrc
        : coverMode === 'novedades'
          ? rawBannerSrc || spotlightProd?.imageUrl || spotlightProd?.images?.[0] || ''
          : '';

  const storeInitials = (settings.businessName || settings.username || 'LI')
    .trim()
    .slice(0, 2)
    .toUpperCase();

  const showWa = showWhatsappButton && config.channels.whatsapp;
  const statusText =
    dbContext?.schedules.statusLabel ||
    (settings.hasBusinessHours ? 'Abierto ahora' : 'Abierto 24 horas');
  const displayTitle =
    titleOverride?.trim() || settings.businessName || settings.username || 'Mi tienda';
  const displaySubtitle =
    subtitleOverride?.trim() || config.sections.cover.subtitle || settings.description;
  const bannerVisible =
    coverMode !== 'sin_portada' && showBanner && config.sections.cover.visible !== false;

  return (
    <section className="w-full overflow-x-hidden">
      {bannerVisible && (
        <div
          className={`relative w-full overflow-hidden ${
            isRevista
              ? isMobileFrame
                ? 'h-[168px]'
                : 'h-[240px]'
              : isMobileFrame
                ? 'h-[116px]'
                : 'h-[168px]'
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
              alt={displayTitle}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          )}

          {(coverMode === 'producto' && spotlightProd) || (coverMode === 'campana' && config.sections.cover.title) || coverMode === 'novedades' ? (
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent flex items-end p-4 md:p-6">
              <div className="text-white max-w-lg space-y-1">
                {coverMode === 'novedades' && (
                  <p className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-200">
                    Novedades de la tienda
                  </p>
                )}
                {coverMode === 'producto' && spotlightProd && (
                  <>
                    <p className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-200">
                      {spotlightProd.category || 'Producto destacado'} · {formatPrice(spotlightProd.price)}
                    </p>
                    <h2 style={{ fontFamily: titleFontCss }} className="text-[17px] md:text-[21px] font-extrabold leading-tight">
                      {spotlightProd.name}
                    </h2>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openProductModal(spotlightProd);
                      }}
                      className="mt-1 inline-flex items-center px-3 py-1 rounded-full bg-white text-slate-900 text-[11px] font-bold cursor-pointer hover:bg-slate-100"
                    >
                      Ver producto
                    </button>
                  </>
                )}
                {coverMode === 'campana' && (config.sections.cover.title || config.sections.cover.ctaText) && (
                  <>
                    {config.sections.cover.title && (
                      <h2 style={{ fontFamily: titleFontCss }} className="text-[17px] md:text-[21px] font-extrabold leading-tight">
                        {config.sections.cover.title}
                      </h2>
                    )}
                    {config.sections.cover.ctaText && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          document.getElementById('storefront-catalog')?.scrollIntoView({ behavior: 'smooth' });
                        }}
                        className="mt-1 inline-flex items-center px-3 py-1 rounded-full bg-white text-slate-900 text-[11px] font-bold cursor-pointer hover:bg-slate-100"
                      >
                        {config.sections.cover.ctaText}
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          ) : null}

          {showDarkModeToggle && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setBuyerColorOverride((prev) => {
                  const currentDark = prev
                    ? prev === 'oscuro'
                    : config.design.colorMode === 'oscuro';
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
          bannerVisible ? 'pb-3' : 'pt-4 pb-3'
        }`}
      >
        <div
          className={`flex gap-3 min-w-0 ${
            config.design.logoPosition === 'center'
              ? 'flex-col items-center text-center'
              : isMobileFrame
                ? 'flex-col items-start'
                : 'items-end justify-between'
          }`}
        >
          <div
            className={`flex gap-3.5 min-w-0 flex-1 ${
              config.design.logoPosition === 'center'
                ? 'flex-col items-center w-full'
                : isMobileFrame
                  ? 'flex-col items-start w-full'
                  : 'items-end'
            }`}
          >
            <div
              className={`flex items-end justify-between shrink-0 ${
                isMobileFrame && config.design.logoPosition !== 'center' ? 'w-full' : ''
              }`}
            >
              <div
                className={`rounded-full border-4 overflow-hidden shadow-md flex items-center justify-center shrink-0 ${
                  effectiveDark ? 'border-[#0b1210]' : 'border-white'
                } ${bannerVisible ? '-mt-9 md:-mt-12 relative z-10' : ''} ${
                  isMobileFrame ? 'w-16 h-16' : 'w-24 h-24'
                }`}
                style={{ backgroundColor: config.design.logoUrl ? '#ffffff' : primaryColor }}
              >
                {config.design.longLogoUrl ? (
                  <img
                    src={config.design.longLogoUrl}
                    alt={displayTitle}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain p-1.5 bg-white"
                  />
                ) : config.design.logoUrl ? (
                  <img
                    src={config.design.logoUrl}
                    alt={displayTitle}
                    referrerPolicy="no-referrer"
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
                  className="w-9 h-9 rounded-full bg-[#25D366] text-white flex items-center justify-center shadow-sm shrink-0 cursor-pointer"
                  title="WhatsApp"
                >
                  <IoLogoWhatsapp className="w-5 h-5" />
                </span>
              )}
            </div>

            <div className="min-w-0 flex-1 pt-1 max-w-full">
              <div
                className={`flex items-center gap-2 flex-wrap ${
                  config.design.logoPosition === 'center' ? 'justify-center' : ''
                }`}
              >
                <h1
                  style={{ fontFamily: titleFontCss }}
                  className={`${
                    isMobileFrame ? 'text-[17px]' : 'text-[22px]'
                  } font-extrabold tracking-tight leading-tight break-words max-w-full`}
                >
                  {displayTitle}
                </h1>
                {showStatusBadge && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10.5px] font-semibold max-w-full truncate">
                    {statusText}
                  </span>
                )}
              </div>

              {showDescription && displaySubtitle && (
                <p className={`text-[12px] mt-1 leading-snug line-clamp-2 break-words ${mutedText}`}>
                  {displaySubtitle}
                </p>
              )}

              {showLocation && settings.country && (
                <p className={`inline-flex items-center gap-1 text-[11px] mt-1 max-w-full truncate ${mutedText}`}>
                  <IoLocationOutline className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{settings.country}</span>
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
};

const AnnouncementBarBlock: React.FC<StorefrontBlockPropsMap['AnnouncementBar']> = ({
  badge,
  text,
  align,
}) => {
  const { viewport, effectiveDark, primaryColor, radius } = useStorefrontContext();
  const isMobileFrame = viewport === 'mobile';
  return (
    <div className={`w-full max-w-5xl mx-auto px-4 ${isMobileFrame ? 'mb-2.5' : 'md:px-6 mb-3'}`}>
      <div
        style={{
          backgroundColor: effectiveDark ? '#122620' : `${primaryColor}12`,
          color: effectiveDark ? '#a7f3d0' : primaryColor,
        }}
        className={`w-full px-3.5 py-2 text-[12px] font-semibold flex items-center flex-wrap gap-2 overflow-hidden ${
          align === 'left' ? 'justify-start text-left' : 'justify-center text-center'
        } ${radius.card}`}
      >
        {badge && (
          <span
            style={{ backgroundColor: primaryColor }}
            className="px-2 py-0.5 text-white text-[10px] font-bold rounded uppercase tracking-wider shrink-0 max-w-full truncate"
          >
            {badge}
          </span>
        )}
        <span className="min-w-0 break-words leading-snug">
          {text || '¡Bienvenido a nuestra tienda online!'}
        </span>
      </div>
    </div>
  );
};

const PromoBannerBlock: React.FC<StorefrontBlockPropsMap['PromoBanner']> = ({
  title,
  autoHideIfEmpty,
}) => {
  const {
    settings,
    dbContext,
    viewport,
    effectiveDark,
    primaryColor,
    radius,
    mutedText,
    setCouponInput,
    editMode,
  } = useStorefrontContext();
  const isMobileFrame = viewport === 'mobile';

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
    dbContext?.promotions.codes ||
    (settings.promotions || [])
      .filter((p) => p.isActive && p.code)
      .map((p) => p.code!.trim().toUpperCase());

  const hasAny = activePromos.length > 0 || activeCoupons.length > 0;
  if (autoHideIfEmpty && !hasAny) {
    if (!editMode) return null;
    return (
      <div className={`max-w-5xl mx-auto px-4 ${isMobileFrame ? 'mb-3' : 'md:px-6 mb-4'}`}>
        <div
          className={`border border-dashed border-amber-300 bg-amber-50/70 px-3.5 py-2 text-[11px] text-amber-800 ${radius.card}`}
        >
          Promociones (BD): auto-oculto al visitante porque actualmente hay 0 promociones/cupones activos.
        </div>
      </div>
    );
  }

  return (
    <div className={`max-w-5xl mx-auto px-4 ${isMobileFrame ? 'mb-3' : 'md:px-6 mb-4'}`}>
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
              {activePromos[0]?.name || title || 'Promociones activas en tienda'}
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
};

const FeaturedCarouselBlock: React.FC<StorefrontBlockPropsMap['FeaturedCarousel']> = ({
  title,
  maxItems,
  showBadges,
  autoHideIfEmpty,
}) => {
  const {
    featuredProducts,
    viewport,
    titleFontCss,
    renderFeaturedCarouselCard,
    editMode,
    radius,
  } = useStorefrontContext();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const isMobileFrame = viewport === 'mobile';

  if (featuredProducts.length === 0) {
    if (autoHideIfEmpty && !editMode) return null;
    if (!editMode) return null;
    return (
      <section className={`w-full max-w-5xl mx-auto px-4 ${isMobileFrame ? 'pb-4' : 'md:px-6 pb-5'}`}>
        <div
          className={`border border-dashed border-amber-300 bg-amber-50/70 px-3.5 py-2.5 text-[11px] text-amber-800 ${radius.card}`}
        >
          Carrusel Destacado (BD): marca productos como Destacados para mostrarlos aquí automáticamente.
        </div>
      </section>
    );
  }

  const itemsToShow = featuredProducts.slice(0, Math.max(2, maxItems || 10));

  return (
    <section
      className={`w-full max-w-5xl mx-auto px-4 ${isMobileFrame ? 'pb-4' : 'md:px-6 pb-5'}`}
    >
      <div className="relative">
        <h3 style={{ fontFamily: titleFontCss }} className="text-[15px] font-extrabold mb-2.5">
          {title || 'Destacado'}
        </h3>
        <div className="relative">
          <div
            ref={scrollRef}
            className="flex items-stretch gap-3 overflow-x-auto pb-1 no-scrollbar scroll-smooth"
          >
            {itemsToShow.map((p) => renderFeaturedCarouselCard(p, showBadges))}
          </div>
          {itemsToShow.length > 2 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                scrollRef.current?.scrollBy({ left: 220, behavior: 'smooth' });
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
};

const CatalogGridBlock: React.FC<StorefrontBlockPropsMap['CatalogGrid']> = ({
  title,
  columnsDesktop,
  filterCategory,
  onlyDiscounted,
  showSearchBar,
  showCategoryFilter,
  showBadges,
  showPreviousPrice,
  showStockWarning,
  showShortDescription,
  showCategoryHeaderImage,
}) => {
  const {
    config,
    viewport,
    visibleProducts,
    filteredAndSortedProducts,
    resolvedCategories,
    searchTerm,
    setSearchTerm,
    activeCategory,
    setActiveCategory,
    collapsedCategories,
    setCollapsedCategories,
    resolvedGroupingMode,
    isVerticalBlock,
    fieldsCfg,
    effectiveDark,
    primaryColor,
    surfaceBg,
    mutedText,
    inputBg,
    radius,
    titleFontCss,
    renderProductCard,
  } = useStorefrontContext();

  const isMobileFrame = viewport === 'mobile';
  const blockCategoryFilter = (filterCategory || '').trim();

  const scopedProducts =
    blockCategoryFilter || onlyDiscounted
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
      : filteredAndSortedProducts;

  const categoriesVisible = config.sections.categoriesVisible !== false;
  const showSearchAndCats = !blockCategoryFilter && showSearchBar && showCategoryFilter && categoriesVisible;
  const useAccordionGroups =
    categoriesVisible &&
    !blockCategoryFilter &&
    !onlyDiscounted &&
    activeCategory === 'Todo' &&
    !searchTerm.trim() &&
    resolvedCategories.length > 0;

  const desktopCols = columnsDesktop || fieldsCfg.desktopColumns || (isVerticalBlock ? 4 : 2);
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

  const cardProps = {
    showBadges,
    showPreviousPrice,
    showStockWarning,
    showDescription: showShortDescription,
  };

  return (
    <section
      id="storefront-catalog"
      className={`w-full max-w-5xl mx-auto px-4 overflow-hidden ${isMobileFrame ? 'pb-5' : 'md:px-6 pb-6'}`}
    >
      {showSearchAndCats && (
        <div
          className={`flex items-center border overflow-hidden shadow-2xs min-w-0 w-full ${inputBg} ${radius.input}`}
        >
          <div className="relative shrink-0 max-w-[130px] sm:max-w-[180px]">
            <select
              value={activeCategory}
              onChange={(e) => setActiveCategory(e.target.value)}
              aria-label="Filtrar categoría"
              className={`w-full truncate appearance-none bg-transparent pl-3 pr-7 py-2.5 text-[12.5px] font-semibold outline-none cursor-pointer ${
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
            className={`w-px h-5 shrink-0 ${effectiveDark ? 'bg-emerald-900/60' : 'bg-slate-200'}`}
          />

          <div className="relative flex-1 min-w-0">
            <IoSearchOutline className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-45" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={config.sections.catalog.searchPlaceholder || 'Buscar...'}
              className="w-full min-w-0 bg-transparent pl-9 pr-3 py-2.5 text-[12.5px] outline-none"
            />
          </div>
        </div>
      )}

      {categoriesVisible &&
        !blockCategoryFilter &&
        resolvedCategories.length > 0 &&
        config.display.categoryDisplay !== 'sellos' && (
          <div className="mt-3.5 overflow-x-auto pb-1 no-scrollbar">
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
                        <p className="text-[11.5px] font-bold truncate max-w-[140px]">{cat.name}</p>
                        <p className={`text-[10px] ${mutedText}`}>{cat.count} prod.</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

      {scopedProducts.length === 0 ? (
        <div className={`mt-5 border border-dashed py-10 text-center ${surfaceBg} ${radius.card}`}>
          <IoBagHandleOutline className="w-8 h-8 mx-auto opacity-30" />
          <p className="mt-2 text-[13px] font-semibold">No hay productos para mostrar</p>
          <p className={`text-[11px] mt-0.5 ${mutedText}`}>
            Agrega productos en tu panel o cambia el filtro de búsqueda.
          </p>
        </div>
      ) : useAccordionGroups ? (
        <div className="mt-4 space-y-3.5 min-w-0">
          {resolvedCategories.map((cat, idx) => {
            const catProds = scopedProducts.filter((p) => (p.category || '').trim() === cat.name);
            if (catProds.length === 0) return null;
            const defaultCollapsed = resolvedGroupingMode === 'colapsada';
            const isCollapsed =
              collapsedCategories[cat.id] !== undefined
                ? collapsedCategories[cat.id]
                : defaultCollapsed;
            return (
              <div key={cat.id} className={`border overflow-hidden min-w-0 ${surfaceBg} ${radius.card}`}>
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedCategories((prev) => {
                      const curr = prev[cat.id] !== undefined ? prev[cat.id] : defaultCollapsed;
                      return { ...prev, [cat.id]: !curr };
                    })
                  }
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left relative overflow-hidden cursor-pointer"
                >
                  {showCategoryHeaderImage && cat.thumb && (
                    <img
                      src={cat.thumb}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      style={{
                        maskImage: 'linear-gradient(to left, rgba(0,0,0,0.45), transparent)',
                        WebkitMaskImage: 'linear-gradient(to left, rgba(0,0,0,0.45), transparent)',
                      }}
                      className="absolute right-8 top-0 bottom-0 w-44 object-cover opacity-35 pointer-events-none"
                    />
                  )}
                  <div className="flex items-center gap-2.5 flex-1 min-w-0 relative z-10">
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
                  <span className="relative z-10 text-slate-400 shrink-0">
                    {isCollapsed ? (
                      <IoChevronDownOutline className="w-4 h-4" />
                    ) : (
                      <IoChevronUpOutline className="w-4 h-4" />
                    )}
                  </span>
                </button>

                {!isCollapsed && (
                  <div className={`px-3 pb-3 pt-1 grid gap-2.5 min-w-0 w-full ${gridColsClass}`}>
                    {catProds.map((p) => renderProductCard(p, cardProps))}
                  </div>
                )}
              </div>
            );
          })}

          {(() => {
            const knownNames = new Set(resolvedCategories.map((c) => c.name.trim().toLowerCase()));
            const uncategorized = scopedProducts.filter(
              (p) => !knownNames.has((p.category || '').trim().toLowerCase())
            );
            if (uncategorized.length === 0) return null;
            return (
              <div className={`grid gap-2.5 pt-1 min-w-0 w-full ${gridColsClass}`}>
                {uncategorized.map((p) => renderProductCard(p, cardProps))}
              </div>
            );
          })()}
        </div>
      ) : (
        <div className="mt-4 space-y-2.5 min-w-0">
          {(title || config.sections.catalog.title) && (
            <h3 style={{ fontFamily: titleFontCss }} className="text-[14px] font-extrabold break-words">
              {title || config.sections.catalog.title}
            </h3>
          )}
          <div className={`grid gap-2.5 min-w-0 w-full ${gridColsClass}`}>
            {scopedProducts.map((p) => renderProductCard(p, cardProps))}
          </div>
        </div>
      )}
    </section>
  );
};

const ShippingPaymentsBlock: React.FC<StorefrontBlockPropsMap['ShippingPaymentsInfo']> = ({
  title,
  autoHideIfEmpty,
}) => {
  const { settings, viewport, surfaceBg, radius, titleFontCss, primaryColor, mutedText, editMode } =
    useStorefrontContext();
  const isMobileFrame = viewport === 'mobile';
  const activeZones = (settings.shippingZones || []).filter((z) => z.isActive);
  const manualMethods = (settings.paymentConfig?.manualMethods || []).filter((m) => m.isActive);
  const hasCfg =
    activeZones.length > 0 ||
    manualMethods.length > 0 ||
    Boolean(settings.paymentConfig?.mercadoPagoConnected);

  if (autoHideIfEmpty && !hasCfg && !editMode) return null;

  return (
    <section
      className={`w-full max-w-5xl mx-auto px-4 pb-5 ${isMobileFrame ? '' : 'md:px-6'}`}
    >
      <div className={`border p-4 space-y-3 h-full overflow-hidden ${surfaceBg} ${radius.card}`}>
        <h4 style={{ fontFamily: titleFontCss }} className="text-[13.5px] font-extrabold break-words">
          {title || 'Envíos y medios de pago'}
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
          <div className="space-y-1 min-w-0">
            <p className="font-bold flex items-center gap-1.5">
              <IoCarOutline className="w-4 h-4 shrink-0" style={{ color: primaryColor }} />
              <span className="truncate">Cobertura y entregas</span>
            </p>
            {activeZones.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {activeZones.map((z) => (
                  <span
                    key={z.id}
                    className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium max-w-full break-words"
                  >
                    {z.name}
                  </span>
                ))}
              </div>
            ) : (
              <p className={mutedText}>Coordina tu envío directo al finalizar la compra.</p>
            )}
          </div>

          <div className="space-y-1 min-w-0">
            <p className="font-bold flex items-center gap-1.5">
              <IoShieldCheckmarkOutline className="w-4 h-4 shrink-0" style={{ color: primaryColor }} />
              <span className="truncate">Medios de pago aceptados</span>
            </p>
            <div className="flex flex-wrap gap-1.5">
              {settings.paymentConfig?.mercadoPagoConnected && (
                <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 text-[11px] font-semibold max-w-full break-words">
                  Mercado Pago
                </span>
              )}
              {manualMethods.map((m) => (
                <span
                  key={m.id}
                  className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[11px] font-semibold max-w-full break-words"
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
};

const CustomHeroBlock: React.FC<StorefrontBlockPropsMap['CustomHero']> = ({
  badge,
  title,
  subtitle,
  ctaText,
  ctaHref,
  imageUrl,
  styleVariant,
}) => {
  const { viewport, effectiveDark, primaryColor, radius, titleFontCss } = useStorefrontContext();
  const isMobileFrame = viewport === 'mobile';

  const bgStyle: React.CSSProperties =
    styleVariant === 'soft'
      ? {
          backgroundColor: effectiveDark ? '#122620' : `${primaryColor}14`,
          borderColor: `${primaryColor}35`,
        }
      : styleVariant === 'dark'
        ? {
            background: 'linear-gradient(125deg, #0b1210 0%, #16231e 100%)',
          }
        : {
            background: effectiveDark
              ? `linear-gradient(120deg, #13251e 0%, ${primaryColor}55 100%)`
              : `linear-gradient(120deg, ${primaryColor} 0%, #0f3a31 100%)`,
          };

  const isSoft = styleVariant === 'soft';

  return (
    <section className={`max-w-5xl mx-auto px-4 ${isMobileFrame ? 'mb-3' : 'md:px-6 mb-4'}`}>
      <div
        style={bgStyle}
        className={`relative overflow-hidden p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm ${
          isSoft ? 'border text-slate-900' : 'text-white'
        } ${radius.card}`}
      >
        {imageUrl && (
          <img
            src={imageUrl}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-20 pointer-events-none"
          />
        )}
        <div className="space-y-1 min-w-0 flex-1 relative z-10">
          {badge && (
            <span
              style={isSoft ? { backgroundColor: primaryColor, color: '#ffffff' } : undefined}
              className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider max-w-full truncate ${
                isSoft ? '' : 'bg-white/20 text-white'
              }`}
            >
              {badge}
            </span>
          )}
          <h3
            style={{ fontFamily: titleFontCss }}
            className={`text-[15px] sm:text-[17px] font-extrabold leading-tight break-words ${
              isSoft && effectiveDark ? 'text-white' : ''
            }`}
          >
            {title || 'Nueva colección disponible'}
          </h3>
          {subtitle && (
            <p
              className={`text-[12px] leading-snug break-words ${
                isSoft ? (effectiveDark ? 'text-slate-300' : 'text-slate-600') : 'text-white/85'
              }`}
            >
              {subtitle}
            </p>
          )}
        </div>
        {ctaText && (
          <a
            href={ctaHref || '#storefront-catalog'}
            onClick={(e) => {
              if (!ctaHref || ctaHref.startsWith('#')) {
                e.preventDefault();
                e.stopPropagation();
                document.getElementById('storefront-catalog')?.scrollIntoView({ behavior: 'smooth' });
              }
            }}
            style={isSoft ? { backgroundColor: primaryColor, color: '#ffffff' } : undefined}
            className={`relative z-10 px-4 py-2 font-bold text-[12px] shrink-0 text-center transition-colors ${
              isSoft ? 'hover:brightness-110' : 'bg-white text-slate-900 hover:bg-slate-100'
            } ${radius.button}`}
          >
            {ctaText}
          </a>
        )}
      </div>
    </section>
  );
};

const PromisesGridBlock: React.FC<StorefrontBlockPropsMap['PromisesGrid']> = ({ columns, items }) => {
  const { viewport, surfaceBg, radius, primaryColor, titleFontCss, mutedText } =
    useStorefrontContext();
  const isMobileFrame = viewport === 'mobile';
  const colsClass = isMobileFrame
    ? 'grid-cols-1 gap-2.5'
    : columns === 1
      ? 'grid-cols-1 gap-3'
      : columns === 2
        ? 'grid-cols-1 md:grid-cols-2 gap-3.5'
        : 'grid-cols-1 md:grid-cols-3 gap-3.5';

  return (
    <section className={`w-full max-w-5xl mx-auto px-4 pb-6 ${isMobileFrame ? '' : 'md:px-6'}`}>
      <div className={`grid ${colsClass}`}>
        {(items || []).map((item, idx) => (
          <div key={idx} className={`border p-3.5 flex items-start gap-3 ${surfaceBg} ${radius.card}`}>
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
};

const SocialChannelsBlock: React.FC<StorefrontBlockPropsMap['SocialChannels']> = ({
  showChannelPills,
  customFooterNote,
}) => {
  const { settings, config, effectiveDark, surfaceBg, radius, titleFontCss, primaryColor, mutedText } =
    useStorefrontContext();
  const cleanWaPhone = (settings.whatsappNumber || '').replace(/\D/g, '');
  const aboutText = (config.sections.about?.text || '').trim();
  const resellerText = (config.sections.reseller?.text || '').trim();
  const howToBuySteps = config.sections.howToBuy?.steps || [];
  const contactAddress = (config.sections.contact?.address || '').trim();

  const renderStepIcon = (icon: string) => {
    switch (icon) {
      case 'bag':
        return <IoBagHandleOutline className="w-4 h-4" />;
      case 'chat':
        return <MenuChatWebIcon className="w-4 h-4" />;
      case 'truck':
        return <IoCarOutline className="w-4 h-4" />;
      case 'card':
        return <IoShieldCheckmarkOutline className="w-4 h-4" />;
      case 'pin':
        return <IoLocationOutline className="w-4 h-4" />;
      case 'search':
      default:
        return <IoSearchOutline className="w-4 h-4" />;
    }
  };

  return (
    <div className="mt-auto">
      {(aboutText || resellerText || howToBuySteps.length > 0 || contactAddress) && (
        <div className="max-w-5xl mx-auto px-4 md:px-6 pb-6 space-y-4">
          {howToBuySteps.length > 0 && (
            <div className={`border p-4 space-y-3 ${surfaceBg} ${radius.card}`}>
              <h3 style={{ fontFamily: titleFontCss }} className="text-[14px] font-extrabold">
                {config.sections.howToBuy?.title || 'Cómo comprar'}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {howToBuySteps.map((step, i) => (
                  <div key={step.id || i} className="flex items-start gap-2.5">
                    <span
                      style={{ backgroundColor: `${primaryColor}15`, color: primaryColor }}
                      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                    >
                      {renderStepIcon(step.icon)}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[12px] font-bold leading-snug">
                        {step.title || `Paso ${i + 1}`}
                      </p>
                      {step.description && (
                        <p className={`text-[11px] leading-snug mt-0.5 ${mutedText}`}>
                          {step.description}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {aboutText && (
            <div className={`border p-4 space-y-1.5 ${surfaceBg} ${radius.card}`}>
              <h3 style={{ fontFamily: titleFontCss }} className="text-[14px] font-extrabold">
                Nosotros
              </h3>
              <p className={`text-[12px] leading-relaxed whitespace-pre-line ${mutedText}`}>
                {aboutText}
              </p>
            </div>
          )}

          {resellerText && (
            <div className={`border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${surfaceBg} ${radius.card}`}>
              <div className="space-y-1 min-w-0">
                <h3 style={{ fontFamily: titleFontCss }} className="text-[14px] font-extrabold">
                  {config.sections.reseller?.title || 'Sé revendedor'}
                </h3>
                <p className={`text-[12px] leading-relaxed whitespace-pre-line ${mutedText}`}>
                  {resellerText}
                </p>
              </div>
              {cleanWaPhone && (
                <button
                  type="button"
                  onClick={() => notifyAction('Abrirá WhatsApp para consultas de reventa')}
                  style={{ backgroundColor: primaryColor }}
                  className={`px-3.5 py-2 text-white text-[12px] font-bold flex items-center gap-1.5 shrink-0 cursor-pointer ${radius.button}`}
                >
                  <IoLogoWhatsapp className="w-4 h-4" />
                  <span>Escribir por WhatsApp</span>
                </button>
              )}
            </div>
          )}

          {contactAddress && (
            <div className={`border p-4 flex items-start gap-2.5 ${surfaceBg} ${radius.card}`}>
              <IoLocationOutline className="w-4 h-4 shrink-0 mt-0.5" style={{ color: primaryColor }} />
              <div className="min-w-0">
                <p className="text-[12.5px] font-bold">Dónde estamos</p>
                <p className={`text-[11.5px] mt-0.5 ${mutedText}`}>{contactAddress}</p>
              </div>
            </div>
          )}
        </div>
      )}

      <footer
        className={`border-t px-4 py-5 text-center text-[11px] ${
          effectiveDark
            ? 'border-emerald-950/70 bg-[#080e0c] text-slate-400'
            : 'border-slate-200/70 bg-white/80 text-slate-500'
        }`}
      >
        <div className="max-w-5xl mx-auto flex flex-col items-center gap-2.5">
          {showChannelPills &&
          ((config.channels.instagram && settings.instagramUser) ||
            (config.channels.tiktok && settings.tiktokUser) ||
            (config.channels.whatsapp && cleanWaPhone) ||
            config.channels.webChat ||
            config.channels.messenger) ? (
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

          <p className="font-medium max-w-full break-words">
            {customFooterNote?.trim() ||
              `${settings.businessName || settings.username} · lidini.com/${
                settings.username || 'tienda'
              } · Hecho con LIDINI`}
          </p>
        </div>
      </footer>
    </div>
  );
};

const RootShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pageBg, surfaceTint, bodyFontCss } = useStorefrontContext();
  return (
    <div
      style={{ fontFamily: bodyFontCss, backgroundColor: surfaceTint }}
      className={`min-h-full w-full max-w-full overflow-x-hidden flex flex-col relative transition-colors ${pageBg}`}
    >
      <main className="flex-1 min-w-0 w-full flex flex-col">{children}</main>
    </div>
  );
};

export const StorefrontBlocksView: React.FC<{
  config: MiWebConfig;
  settings: StoreSettings;
}> = ({ config, settings }) => {
  const fieldsCfg = {
    ...DEFAULT_STOREFRONT_FIELDS,
    ...(config.storefrontFields || {}),
  };

  const baseBlocks =
    Array.isArray(config.blocks) && config.blocks.length > 0
      ? config.blocks
      : createDefaultBlocks(settings);

  const enabledBlocks = baseBlocks.filter((b) => b.enabled);
  const blocksToRender =
    enabledBlocks.length > 0 ? enabledBlocks : createDefaultBlocks(settings).filter((b) => b.enabled);

  return (
    <RootShell>
      {blocksToRender.map((blk, idx) => {
        const bp = blk.props || {};
        const key = blk.id || `blk-${blk.type}-${idx}`;

        switch (blk.type) {
          case 'store_header':
            return (
              <StoreHeaderBlock
                key={key}
                showBanner={bp.showBanner ?? config.sections.cover.visible !== false}
                titleOverride=""
                subtitleOverride=""
                showStatusBadge={bp.showStatusBadge ?? fieldsCfg.showStatusBadge}
                showDescription={bp.showDescription ?? fieldsCfg.showDescription}
                showLocation={bp.showLocation ?? fieldsCfg.showLocation}
                showWhatsappButton={bp.showWhatsappButton ?? fieldsCfg.showWhatsappButton}
                showDarkModeToggle={bp.showDarkModeToggle ?? fieldsCfg.showDarkModeToggle}
              />
            );

          case 'announcement_bar':
            if (config.sections.announcement.visible === false) return null;
            return (
              <AnnouncementBarBlock
                key={key}
                badge={bp.badge ?? config.sections.announcement.badge ?? ''}
                text={
                  bp.title ??
                  config.sections.announcement.text ??
                  '¡Bienvenido a nuestra tienda online!'
                }
                align="center"
              />
            );

          case 'promo_banner':
            return (
              <PromoBannerBlock
                key={key}
                title={bp.title || 'Promociones vigentes'}
                autoHideIfEmpty={blk.dbBinding?.autoHideIfEmpty ?? true}
              />
            );

          case 'featured_carousel':
            if (fieldsCfg.showDestacado === false) return null;
            return (
              <FeaturedCarouselBlock
                key={key}
                title={bp.title || 'Destacado'}
                maxItems={blk.dbBinding?.maxItems ?? 10}
                showBadges={bp.showBadges ?? fieldsCfg.showBadges}
                autoHideIfEmpty={blk.dbBinding?.autoHideIfEmpty ?? true}
              />
            );

          case 'catalog_grid':
            return (
              <CatalogGridBlock
                key={key}
                title={bp.title || config.sections.catalog.title || 'Nuestros productos'}
                columnsDesktop={
                  bp.columnsDesktop ||
                  fieldsCfg.desktopColumns ||
                  (config.display.layoutBlock === 'vertical' ? 4 : 2)
                }
                filterCategory={blk.dbBinding?.filterCategory || ''}
                onlyDiscounted={Boolean(blk.dbBinding?.onlyDiscounted)}
                showSearchBar={bp.showSearchBar ?? true}
                showCategoryFilter={bp.showCategoryFilter ?? true}
                showBadges={bp.showBadges ?? fieldsCfg.showBadges}
                showPreviousPrice={bp.showPreviousPrice ?? fieldsCfg.showPreviousPrice}
                showStockWarning={bp.showStockWarning ?? fieldsCfg.showStockWarning}
                showShortDescription={bp.showDescription ?? fieldsCfg.showShortDescription}
                showCategoryHeaderImage={bp.showCategoryHeaderImage ?? fieldsCfg.showCategoryThumb}
              />
            );

          case 'shipping_payments_info':
            return (
              <ShippingPaymentsBlock
                key={key}
                title={bp.title || 'Envíos y medios de pago'}
                autoHideIfEmpty={blk.dbBinding?.autoHideIfEmpty ?? true}
              />
            );

          case 'custom_hero':
            return (
              <CustomHeroBlock
                key={key}
                badge={bp.badge || 'NUEVO'}
                title={bp.title || 'Nueva colección disponible'}
                subtitle={
                  bp.subtitle || 'Pide directo por WhatsApp con envío rápido a todo el país.'
                }
                ctaText={bp.ctaText || 'Ver productos'}
                ctaHref="#storefront-catalog"
                imageUrl={bp.imageUrl || ''}
                styleVariant={config.design.colorMode === 'oscuro' ? 'dark' : 'brand'}
              />
            );

          case 'promises_grid':
            return (
              <PromisesGridBlock
                key={key}
                columns={3}
                items={(config.sections.promises.items?.length
                  ? config.sections.promises.items
                  : DEFAULT_PROMISES
                ).map((it) => ({
                  icon: it.icon,
                  title: it.title,
                  description: it.description,
                }))}
              />
            );

          case 'social_channels':
            return (
              <SocialChannelsBlock
                key={key}
                showChannelPills={true}
                customFooterNote=""
              />
            );

          default:
            return null;
        }
      })}
    </RootShell>
  );
};


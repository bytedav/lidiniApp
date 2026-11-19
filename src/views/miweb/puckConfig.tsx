import React, { createContext, useContext, useRef, useState } from 'react';
import type { Config, CustomField, Slot } from '@measured/puck';
import { FieldLabel } from '@measured/puck';
import { useStorefrontContext } from './StorefrontContext';
import { uploadImageToR2 } from '../../services/r2Service';
import { notifyAction } from '../../components/ActionToast';
import {
  IoBagHandleOutline,
  IoCarOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoChevronUpOutline,
  IoCloudUploadOutline,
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

const createImageField = (label: string): CustomField<string> => ({
  type: 'custom',
  label,
  render: ({ value, onChange, field }) => {
    const [uploading, setUploading] = useState(false);
    const inputRef = useRef<HTMLInputElement | null>(null);

    const handleFile = async (file: File) => {
      setUploading(true);
      try {
        const res = await uploadImageToR2(file, 'design', value || undefined);
        if (res.success && res.url) {
          onChange(res.url);
          notifyAction('Imagen cargada en el bloque');
        } else {
          notifyAction(res.error || 'No se pudo subir la imagen', 'error');
        }
      } catch {
        notifyAction('Error al subir imagen', 'error');
      } finally {
        setUploading(false);
      }
    };

    return (
      <FieldLabel label={field.label || label}>
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={value || ''}
              onChange={(e) => onChange(e.target.value)}
              placeholder="https://... o sube una imagen"
              className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-[12px] text-slate-800 outline-none focus:border-[#164e43]"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              title="Subir imagen"
              className="px-2.5 py-1.5 rounded-md bg-[#ecfdf5] text-[#164e43] border border-emerald-200 hover:bg-emerald-100 text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
            >
              <IoCloudUploadOutline className="w-3.5 h-3.5" />
              <span>{uploading ? '...' : 'Subir'}</span>
            </button>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
                e.target.value = '';
              }}
            />
          </div>
          {value && (
            <div className="relative rounded-lg overflow-hidden border border-slate-200 h-20 bg-slate-50">
              <img src={value} alt="Vista previa" className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={() => onChange('')}
                className="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-black/65 text-white text-[10px] font-semibold cursor-pointer"
              >
                Quitar
              </button>
            </div>
          )}
        </div>
      </FieldLabel>
    );
  },
});

export type LidiniPuckProps = {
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
  RichBanner: {
    eyebrow: string;
    heading: string;
    body: string;
    imageUrl: string;
    imagePosition: 'left' | 'right';
    buttonText: string;
  };
  FaqAccordion: {
    title: string;
    items: Array<{
      question: string;
      answer: string;
    }>;
  };
  ColumnsLayout: {
    columns: 2 | 3;
    gap: 'sm' | 'md' | 'lg';
    colA: Slot;
    colB: Slot;
    colC: Slot;
  };
  Spacer: {
    height: number;
    showDivider: boolean;
  };
  SocialChannels: {
    showChannelPills: boolean;
    customFooterNote: string;
  };
};

export type LidiniRootProps = {
  title?: string;
};

export type LidiniPuckConfig = Config<
  LidiniPuckProps,
  LidiniRootProps,
  'tienda' | 'contenido' | 'cierre'
>;

const YES_NO_OPTIONS = [
  { label: 'Mostrar', value: true },
  { label: 'Ocultar', value: false },
];

const ColumnSlotContext = createContext(false);

const StoreHeaderBlock: React.FC<LidiniPuckProps['StoreHeader']> = ({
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
  } = useStorefrontContext();

  const isMobileFrame = viewport === 'mobile';
  const bannerSrc = isMobileFrame
    ? config.sections.cover.mobileBannerUrl || config.sections.cover.desktopBannerUrl
    : config.sections.cover.desktopBannerUrl || config.sections.cover.mobileBannerUrl;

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
  const bannerVisible = showBanner && config.sections.cover.visible !== false;

  return (
    <section className="w-full overflow-x-hidden">
      {bannerVisible && (
        <div
          className={`relative w-full overflow-hidden ${isMobileFrame ? 'h-[116px]' : 'h-[168px]'}`}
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

const AnnouncementBarBlock: React.FC<LidiniPuckProps['AnnouncementBar']> = ({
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

const PromoBannerBlock: React.FC<LidiniPuckProps['PromoBanner']> = ({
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

const FeaturedCarouselBlock: React.FC<LidiniPuckProps['FeaturedCarousel']> = ({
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

const CatalogGridBlock: React.FC<LidiniPuckProps['CatalogGrid']> = ({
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

  const showSearchAndCats = !blockCategoryFilter && showSearchBar && showCategoryFilter;
  const useAccordionGroups =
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

      {!blockCategoryFilter &&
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

const ShippingPaymentsBlock: React.FC<LidiniPuckProps['ShippingPaymentsInfo']> = ({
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

  const inColumnSlot = useContext(ColumnSlotContext);
  if (autoHideIfEmpty && !hasCfg && !editMode) return null;

  return (
    <section
      className={
        inColumnSlot
          ? 'w-full h-full min-w-0'
          : `w-full max-w-5xl mx-auto px-4 pb-5 ${isMobileFrame ? '' : 'md:px-6'}`
      }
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

const CustomHeroBlock: React.FC<LidiniPuckProps['CustomHero']> = ({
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

const PromisesGridBlock: React.FC<LidiniPuckProps['PromisesGrid']> = ({ columns, items }) => {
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

const RichBannerBlock: React.FC<LidiniPuckProps['RichBanner']> = ({
  eyebrow,
  heading,
  body,
  imageUrl,
  imagePosition,
  buttonText,
}) => {
  const { viewport, surfaceBg, radius, primaryColor, titleFontCss, mutedText } =
    useStorefrontContext();
  const inColumnSlot = useContext(ColumnSlotContext);
  const isMobileFrame = viewport === 'mobile';
  const stackImage = inColumnSlot || isMobileFrame;

  return (
    <section
      className={
        inColumnSlot
          ? 'w-full h-full min-w-0'
          : `w-full max-w-5xl mx-auto px-4 pb-5 ${isMobileFrame ? '' : 'md:px-6'}`
      }
    >
      <div
        className={`border overflow-hidden grid min-w-0 ${
          stackImage ? 'grid-cols-1 h-full' : 'grid-cols-1 md:grid-cols-2'
        } ${surfaceBg} ${radius.card}`}
      >
        {imageUrl && (imagePosition === 'left' || inColumnSlot) && (
          <div
            className={`${
              inColumnSlot ? 'h-36' : 'h-44 md:h-auto min-h-[160px]'
            } bg-slate-100 overflow-hidden`}
          >
            <img
              src={imageUrl}
              alt={heading}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        )}
        <div className="p-4 sm:p-5 flex flex-col justify-center space-y-2 min-w-0">
          {eyebrow && (
            <span
              className="text-[10.5px] font-extrabold uppercase tracking-wider break-words"
              style={{ color: primaryColor }}
            >
              {eyebrow}
            </span>
          )}
          <h3
            style={{ fontFamily: titleFontCss }}
            className="text-[16px] font-extrabold leading-snug break-words"
          >
            {heading || 'Nuestra historia'}
          </h3>
          {body && <p className={`text-[12px] leading-relaxed break-words ${mutedText}`}>{body}</p>}
          {buttonText && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() =>
                  document.getElementById('storefront-catalog')?.scrollIntoView({ behavior: 'smooth' })
                }
                style={{ backgroundColor: primaryColor }}
                className={`px-3.5 py-2 text-white text-[12px] font-bold cursor-pointer hover:brightness-110 max-w-full truncate ${radius.button}`}
              >
                {buttonText}
              </button>
            </div>
          )}
        </div>
        {imageUrl && !inColumnSlot && imagePosition === 'right' && (
          <div className="h-44 md:h-auto min-h-[160px] bg-slate-100 overflow-hidden">
            <img
              src={imageUrl}
              alt={heading}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        )}
      </div>
    </section>
  );
};

const FaqAccordionBlock: React.FC<LidiniPuckProps['FaqAccordion']> = ({ title, items }) => {
  const { viewport, surfaceBg, radius, titleFontCss, mutedText } = useStorefrontContext();
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const isMobileFrame = viewport === 'mobile';

  return (
    <section className={`w-full max-w-5xl mx-auto px-4 pb-5 ${isMobileFrame ? '' : 'md:px-6'}`}>
      <div className={`border p-4 space-y-2.5 ${surfaceBg} ${radius.card}`}>
        <h3 style={{ fontFamily: titleFontCss }} className="text-[14px] font-extrabold">
          {title || 'Preguntas frecuentes'}
        </h3>
        <div className="divide-y divide-slate-200/70">
          {(items || []).map((item, idx) => {
            const isOpen = openIdx === idx;
            return (
              <div key={idx} className="py-2 first:pt-0 last:pb-0">
                <button
                  type="button"
                  onClick={() => setOpenIdx(isOpen ? null : idx)}
                  className="w-full flex items-center justify-between gap-2 text-left text-[12.5px] font-bold cursor-pointer py-1"
                >
                  <span>{item.question}</span>
                  {isOpen ? (
                    <IoChevronUpOutline className="w-4 h-4 shrink-0 opacity-60" />
                  ) : (
                    <IoChevronDownOutline className="w-4 h-4 shrink-0 opacity-60" />
                  )}
                </button>
                {isOpen && (
                  <p className={`text-[11.5px] leading-relaxed pb-1 ${mutedText}`}>{item.answer}</p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

const SocialChannelsBlock: React.FC<LidiniPuckProps['SocialChannels']> = ({
  showChannelPills,
  customFooterNote,
}) => {
  const { settings, config, effectiveDark } = useStorefrontContext();
  const cleanWaPhone = (settings.whatsappNumber || '').replace(/\D/g, '');

  return (
    <footer
      className={`mt-auto border-t px-4 py-5 text-center text-[11px] ${
        effectiveDark
          ? 'border-emerald-950/70 bg-[#080e0c] text-slate-400'
          : 'border-slate-200/70 bg-white text-slate-500'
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
            }`}
        </p>
      </div>
    </footer>
  );
};

const RootShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pageBg, bodyFontCss } = useStorefrontContext();
  return (
    <div
      style={{ fontFamily: bodyFontCss }}
      className={`min-h-full w-full max-w-full overflow-x-hidden flex flex-col relative transition-colors ${pageBg}`}
    >
      <main className="flex-1 min-w-0 w-full flex flex-col">{children}</main>
    </div>
  );
};

export function createLidiniPuckConfig(categoryNames: string[]): LidiniPuckConfig {
  const categoryOptions = [
    { label: 'Todas las categorías', value: '' },
    ...categoryNames.filter(Boolean).map((name) => ({ label: name, value: name })),
  ];

  return {
    categories: {
      tienda: {
        title: 'Tienda y Catálogo (BD)',
        defaultExpanded: true,
        components: [
          'StoreHeader',
          'AnnouncementBar',
          'PromoBanner',
          'FeaturedCarousel',
          'CatalogGrid',
          'ShippingPaymentsInfo',
        ],
      },
      contenido: {
        title: 'Contenido y Marketing',
        defaultExpanded: true,
        components: [
          'CustomHero',
          'PromisesGrid',
          'RichBanner',
          'FaqAccordion',
          'ColumnsLayout',
          'Spacer',
        ],
      },
      cierre: {
        title: 'Canales y Pie',
        defaultExpanded: false,
        components: ['SocialChannels'],
      },
    },
    root: {
      fields: {
        title: {
          type: 'text',
          label: 'Título de la página',
        },
      },
      defaultProps: {
        title: 'Mi tienda online',
      },
      render: ({ children }) => <RootShell>{children}</RootShell>,
    },
    components: {
      StoreHeader: {
        label: 'Cabecera y Portada',
        defaultProps: {
          showBanner: true,
          titleOverride: '',
          subtitleOverride: '',
          showStatusBadge: true,
          showDescription: true,
          showLocation: true,
          showWhatsappButton: true,
          showDarkModeToggle: true,
        },
        fields: {
          showBanner: { type: 'radio', label: 'Imagen de portada', options: YES_NO_OPTIONS },
          titleOverride: { type: 'text', label: 'Título personalizado (opcional)' },
          subtitleOverride: { type: 'textarea', label: 'Descripción personalizada (opcional)' },
          showStatusBadge: { type: 'radio', label: 'Estado horario BD', options: YES_NO_OPTIONS },
          showDescription: { type: 'radio', label: 'Mostrar descripción', options: YES_NO_OPTIONS },
          showLocation: { type: 'radio', label: 'Mostrar país / ubicación', options: YES_NO_OPTIONS },
          showWhatsappButton: { type: 'radio', label: 'Botón WhatsApp', options: YES_NO_OPTIONS },
          showDarkModeToggle: {
            type: 'radio',
            label: 'Botón modo claro/oscuro',
            options: YES_NO_OPTIONS,
          },
        },
        render: (props) => <StoreHeaderBlock {...props} />,
      },

      AnnouncementBar: {
        label: 'Barra de avisos',
        defaultProps: {
          badge: '',
          text: '¡Bienvenido a nuestra tienda online!',
          align: 'center',
        },
        fields: {
          badge: { type: 'text', label: 'Etiqueta (ej: NUEVO)' },
          text: { type: 'textarea', label: 'Mensaje del aviso' },
          align: {
            type: 'radio',
            label: 'Alineación',
            options: [
              { label: 'Centrado', value: 'center' },
              { label: 'Izquierda', value: 'left' },
            ],
          },
        },
        render: (props) => <AnnouncementBarBlock {...props} />,
      },

      PromoBanner: {
        label: 'Promociones y cupones (BD)',
        defaultProps: {
          title: 'Promociones vigentes',
          autoHideIfEmpty: true,
        },
        fields: {
          title: { type: 'text', label: 'Título de la banda' },
          autoHideIfEmpty: {
            type: 'radio',
            label: 'Auto-ocultar si no hay promos',
            options: [
              { label: 'Sí', value: true },
              { label: 'No', value: false },
            ],
          },
        },
        render: (props) => <PromoBannerBlock {...props} />,
      },

      FeaturedCarousel: {
        label: 'Carrusel Destacado (BD)',
        defaultProps: {
          title: 'Destacado',
          maxItems: 10,
          showBadges: true,
          autoHideIfEmpty: true,
        },
        fields: {
          title: { type: 'text', label: 'Título del carrusel' },
          maxItems: { type: 'number', label: 'Máximo de productos', min: 2, max: 24 },
          showBadges: { type: 'radio', label: 'Badges en tarjetas', options: YES_NO_OPTIONS },
          autoHideIfEmpty: {
            type: 'radio',
            label: 'Auto-ocultar si no hay destacados',
            options: [
              { label: 'Sí', value: true },
              { label: 'No', value: false },
            ],
          },
        },
        render: (props) => <FeaturedCarouselBlock {...props} />,
      },

      CatalogGrid: {
        label: 'Catálogo de productos',
        defaultProps: {
          title: 'Nuestros productos',
          columnsDesktop: 4,
          filterCategory: '',
          onlyDiscounted: false,
          showSearchBar: true,
          showCategoryFilter: true,
          showBadges: true,
          showPreviousPrice: true,
          showStockWarning: true,
          showShortDescription: true,
          showCategoryHeaderImage: true,
        },
        fields: {
          title: { type: 'text', label: 'Título del catálogo' },
          columnsDesktop: {
            type: 'select',
            label: 'Columnas en computadora',
            options: [
              { label: '2 columnas', value: 2 },
              { label: '3 columnas', value: 3 },
              { label: '4 columnas', value: 4 },
            ],
          },
          filterCategory: {
            type: 'select',
            label: 'Filtrar categoría (BD)',
            options: categoryOptions,
          },
          onlyDiscounted: {
            type: 'radio',
            label: 'Solo productos con descuento',
            options: [
              { label: 'Todos', value: false },
              { label: 'Solo ofertas', value: true },
            ],
          },
          showSearchBar: { type: 'radio', label: 'Buscador', options: YES_NO_OPTIONS },
          showCategoryFilter: {
            type: 'radio',
            label: 'Selector de categorías',
            options: YES_NO_OPTIONS,
          },
          showBadges: { type: 'radio', label: 'Badges (Nuevo, % DTO)', options: YES_NO_OPTIONS },
          showPreviousPrice: {
            type: 'radio',
            label: 'Precio anterior tachado',
            options: YES_NO_OPTIONS,
          },
          showStockWarning: { type: 'radio', label: 'Alertas de stock', options: YES_NO_OPTIONS },
          showShortDescription: {
            type: 'radio',
            label: 'Descripción corta',
            options: YES_NO_OPTIONS,
          },
          showCategoryHeaderImage: {
            type: 'radio',
            label: 'Miniatura en categorías',
            options: YES_NO_OPTIONS,
          },
        },
        render: (props) => <CatalogGridBlock {...props} />,
      },

      ShippingPaymentsInfo: {
        label: 'Envíos y medios de pago (BD)',
        defaultProps: {
          title: 'Envíos y medios de pago',
          autoHideIfEmpty: true,
        },
        fields: {
          title: { type: 'text', label: 'Título de sección' },
          autoHideIfEmpty: {
            type: 'radio',
            label: 'Auto-ocultar si está vacío',
            options: [
              { label: 'Sí', value: true },
              { label: 'No', value: false },
            ],
          },
        },
        render: (props) => <ShippingPaymentsBlock {...props} />,
      },

      CustomHero: {
        label: 'Banner CTA / Campaña',
        defaultProps: {
          badge: 'NUEVO',
          title: 'Nueva colección disponible',
          subtitle: 'Pide directo por WhatsApp con envío rápido a todo el país.',
          ctaText: 'Ver productos',
          ctaHref: '#storefront-catalog',
          imageUrl: '',
          styleVariant: 'brand',
        },
        fields: {
          badge: { type: 'text', label: 'Etiqueta' },
          title: { type: 'text', label: 'Título principal' },
          subtitle: { type: 'textarea', label: 'Subtítulo' },
          ctaText: { type: 'text', label: 'Texto del botón' },
          ctaHref: { type: 'text', label: 'Enlace del botón' },
          imageUrl: createImageField('Imagen de fondo (opcional)'),
          styleVariant: {
            type: 'select',
            label: 'Estilo visual',
            options: [
              { label: 'Color de marca', value: 'brand' },
              { label: 'Oscuro elegante', value: 'dark' },
              { label: 'Suave tintado', value: 'soft' },
            ],
          },
        },
        render: (props) => <CustomHeroBlock {...props} />,
      },

      PromisesGrid: {
        label: 'Promesas y confianza',
        defaultProps: {
          columns: 3,
          items: [
            {
              icon: 'shipping',
              title: 'Envíos rápidos',
              description: 'Despachamos tu pedido con seguimiento claro hasta tu puerta.',
            },
            {
              icon: 'whatsapp',
              title: 'Atención por WhatsApp',
              description: 'Resolvemos tus dudas y confirmamos stock al instante.',
            },
            {
              icon: 'shield',
              title: 'Compra protegida',
              description: 'Medios de pago verificados y atención directa con nuestra tienda.',
            },
          ],
        },
        fields: {
          columns: {
            type: 'select',
            label: 'Columnas',
            options: [
              { label: '1 columna', value: 1 },
              { label: '2 columnas', value: 2 },
              { label: '3 columnas', value: 3 },
            ],
          },
          items: {
            type: 'array',
            label: 'Tarjetas de confianza',
            getItemSummary: (item) => item.title || 'Promesa',
            defaultItemProps: {
              icon: 'sparkles',
              title: 'Garantía de calidad',
              description: 'Productos seleccionados con atención personalizada.',
            },
            arrayFields: {
              icon: {
                type: 'select',
                label: 'Icono',
                options: [
                  { label: 'Envío', value: 'shipping' },
                  { label: 'WhatsApp', value: 'whatsapp' },
                  { label: 'Seguridad', value: 'shield' },
                  { label: 'Calidad', value: 'sparkles' },
                ],
              },
              title: { type: 'text', label: 'Título' },
              description: { type: 'textarea', label: 'Descripción' },
            },
          },
        },
        render: (props) => <PromisesGridBlock {...props} />,
      },

      RichBanner: {
        label: 'Texto e Imagen',
        defaultProps: {
          eyebrow: 'SOBRE NOSOTROS',
          heading: 'Calidad y atención directa',
          body: 'Seleccionamos cada producto para brindarte la mejor experiencia de compra con envíos seguros.',
          imageUrl: '',
          imagePosition: 'right',
          buttonText: 'Explorar catálogo',
        },
        fields: {
          eyebrow: { type: 'text', label: 'Antetítulo' },
          heading: { type: 'text', label: 'Título' },
          body: { type: 'textarea', label: 'Contenido' },
          imageUrl: createImageField('Imagen'),
          imagePosition: {
            type: 'radio',
            label: 'Posición de imagen',
            options: [
              { label: 'Izquierda', value: 'left' },
              { label: 'Derecha', value: 'right' },
            ],
          },
          buttonText: { type: 'text', label: 'Texto del botón (opcional)' },
        },
        render: (props) => <RichBannerBlock {...props} />,
      },

      FaqAccordion: {
        label: 'Preguntas frecuentes (FAQ)',
        defaultProps: {
          title: 'Preguntas frecuentes',
          items: [
            {
              question: '¿Cuánto demora el envío?',
              answer: 'Despachamos en 24 a 48 horas hábiles según tu distrito o provincia.',
            },
            {
              question: '¿Qué medios de pago aceptan?',
              answer: 'Aceptamos Yape, Plin, transferencia y pagos en línea según disponibilidad.',
            },
          ],
        },
        fields: {
          title: { type: 'text', label: 'Título' },
          items: {
            type: 'array',
            label: 'Preguntas',
            getItemSummary: (item) => item.question || 'Pregunta',
            defaultItemProps: {
              question: '¿Cómo hago mi pedido?',
              answer: 'Agrega los productos al carrito y finaliza directo por WhatsApp.',
            },
            arrayFields: {
              question: { type: 'text', label: 'Pregunta' },
              answer: { type: 'textarea', label: 'Respuesta' },
            },
          },
        },
        render: (props) => <FaqAccordionBlock {...props} />,
      },

      ColumnsLayout: {
        label: 'Columnas flexibles',
        defaultProps: {
          columns: 2,
          gap: 'md',
          colA: [],
          colB: [],
          colC: [],
        },
        fields: {
          columns: {
            type: 'radio',
            label: 'Número de columnas',
            options: [
              { label: '2 columnas', value: 2 },
              { label: '3 columnas', value: 3 },
            ],
          },
          gap: {
            type: 'select',
            label: 'Espaciado',
            options: [
              { label: 'Compacto', value: 'sm' },
              { label: 'Normal', value: 'md' },
              { label: 'Amplio', value: 'lg' },
            ],
          },
          colA: { type: 'slot', label: 'Columna 1' },
          colB: { type: 'slot', label: 'Columna 2' },
          colC: { type: 'slot', label: 'Columna 3' },
        },
        render: ({ columns, gap, colA: ColA, colB: ColB, colC: ColC }) => {
          const gapClass = gap === 'sm' ? 'gap-2' : gap === 'lg' ? 'gap-5' : 'gap-3';
          const gridClass =
            columns === 3 ? 'grid-cols-1 md:grid-cols-3' : 'grid-cols-1 md:grid-cols-2';
          return (
            <ColumnSlotContext.Provider value={true}>
              <section className="w-full max-w-5xl mx-auto px-4 md:px-6 pb-4 overflow-hidden">
                <div className={`grid ${gridClass} ${gapClass} min-w-0`}>
                  <div className="min-w-0 overflow-hidden" data-lidini-slot="true">
                    <ColA />
                  </div>
                  <div className="min-w-0 overflow-hidden" data-lidini-slot="true">
                    <ColB />
                  </div>
                  {columns === 3 && (
                    <div className="min-w-0 overflow-hidden" data-lidini-slot="true">
                      <ColC />
                    </div>
                  )}
                </div>
              </section>
            </ColumnSlotContext.Provider>
          );
        },
      },

      Spacer: {
        label: 'Espaciador / Separador',
        defaultProps: {
          height: 24,
          showDivider: false,
        },
        fields: {
          height: { type: 'number', label: 'Altura (px)', min: 8, max: 120 },
          showDivider: {
            type: 'radio',
            label: 'Línea divisora',
            options: [
              { label: 'Sí', value: true },
              { label: 'No', value: false },
            ],
          },
        },
        render: ({ height, showDivider }) => (
          <div
            style={{ height: `${Math.max(8, height || 24)}px` }}
            className="w-full max-w-5xl mx-auto px-4 md:px-6 flex items-center"
          >
            {showDivider && <div className="w-full border-t border-slate-200/80" />}
          </div>
        ),
      },

      SocialChannels: {
        label: 'Canales de atención',
        defaultProps: {
          showChannelPills: true,
          customFooterNote: '',
        },
        fields: {
          showChannelPills: {
            type: 'radio',
            label: 'Mostrar botones de redes y chat',
            options: YES_NO_OPTIONS,
          },
          customFooterNote: { type: 'text', label: 'Texto de pie personalizado (opcional)' },
        },
        render: (props) => <SocialChannelsBlock {...props} />,
      },
    },
  };
}

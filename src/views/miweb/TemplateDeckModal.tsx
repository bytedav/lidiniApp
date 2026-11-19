import React, { useMemo, useState } from 'react';
import {
  MiWebConfig,
  MiWebLiveDbContext,
  MiWebTemplate,
  Product,
  StoreCategoryItem,
  StoreSettings,
} from '../../types';
import {
  applyTemplateToConfig,
  buildPersonalizedThemeDeck,
  formatStoreCurrency,
} from './miWebUtils';
import { StorefrontRenderer } from './StorefrontRenderer';
import {
  IoCheckmarkOutline,
  IoCloseOutline,
  IoEyeOutline,
  IoPhonePortraitOutline,
  IoTrashOutline,
} from '../../components/Icons';

interface TemplateDeckModalProps {
  open: boolean;
  onClose: () => void;
  settings: StoreSettings;
  products: Product[];
  config: MiWebConfig;
  categoriesFull?: StoreCategoryItem[];
  dbContext?: MiWebLiveDbContext | null;
  onApplyTemplate: (tpl: MiWebTemplate) => void;
  onSaveCustomTemplate: (name: string, desc: string) => void;
  onDeleteCustomTemplate: (templateId: string) => void;
}

const DECK_CATEGORIES: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'Todos los temas' },
  { id: 'Clásico', label: 'Clásico' },
  { id: 'Visual y Galería', label: 'Visual y Galería' },
  { id: 'Multi-sección', label: 'Multi-sección' },
  { id: 'Ofertas y Promos', label: 'Ofertas y Promos' },
  { id: 'Oscuro', label: 'Oscuro' },
  { id: 'Catálogo Rápido', label: 'Catálogo Rápido' },
  { id: 'custom', label: 'Mis plantillas' },
];

const DesktopMonitorIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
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
    <rect x="3" y="4" width="18" height="12" rx="2" />
    <path d="M2 20h20" />
  </svg>
);

interface MiniThumbProps {
  src?: string;
  label: string;
  accent: string;
  isDark?: boolean;
  className?: string;
}

const MiniThumb: React.FC<MiniThumbProps> = ({
  src,
  label,
  accent,
  isDark = false,
  className = '',
}) => {
  const [failed, setFailed] = useState(false);
  const initial = (label || 'T').trim().slice(0, 1).toUpperCase();

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={label}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`object-cover ${className}`}
      />
    );
  }

  return (
    <div
      style={{
        backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : `${accent}16`,
        color: isDark ? '#e2e8f0' : accent,
      }}
      className={`flex items-center justify-center font-bold text-[10px] select-none ${className}`}
    >
      {initial}
    </div>
  );
};

interface RealDataPreviewProps {
  template: MiWebTemplate;
  settings: StoreSettings;
  products: Product[];
  categoriesFull?: StoreCategoryItem[];
  dbContext?: MiWebLiveDbContext | null;
  config: MiWebConfig;
}

const RealDataThemeMiniPreview: React.FC<RealDataPreviewProps> = ({
  template,
  settings,
  products,
  categoriesFull,
  dbContext,
  config,
}) => {
  const snap = template.configSnapshot;
  const accent = snap.design?.primaryColor || template.accentColor || '#164e43';
  const isDark = snap.design?.colorMode === 'oscuro' || template.surfaceTone === 'dark';
  const isCentered = snap.design?.logoPosition === 'center';
  const isVertical = snap.display?.layoutBlock === 'vertical';
  const isCollapsed = snap.display?.groupingMode === 'colapsada';
  const catStyle = snap.display?.categoryDisplay || 'sellos';
  const hideDec = Boolean(config.design.hideDecimals ?? settings.hideDecimals);

  const radiusClass =
    snap.design?.borders === 'recto'
      ? 'rounded-none'
      : snap.design?.borders === 'redondo'
        ? 'rounded-xl'
        : 'rounded-md';

  const storeName = (settings.businessName || settings.username || 'Tu tienda').trim();
  const logoUrl = config.design.logoUrl || settings.logoUrl || '';
  const bannerUrl =
    config.sections.cover.desktopBannerUrl ||
    settings.bannerUrl ||
    settings.mobileBannerUrl ||
    '';

  const visibleProds = useMemo(
    () => products.filter((p) => !p.isArchived && p.productType !== 'Oculto:'),
    [products]
  );
  const featuredProds = useMemo(
    () => visibleProds.filter((p) => p.isFeatured),
    [visibleProds]
  );
  const discountedProds = useMemo(
    () =>
      visibleProds.filter(
        (p) => p.previousPrice && Number(p.previousPrice) > Number(p.price)
      ),
    [visibleProds]
  );

  const topCategories = useMemo(() => {
    const map = new Map<string, { name: string; count: number; thumb: string }>();
    for (const p of visibleProds) {
      const cName = (p.category || '').trim();
      if (!cName) continue;
      const prev = map.get(cName) || { name: cName, count: 0, thumb: '' };
      map.set(cName, {
        name: cName,
        count: prev.count + 1,
        thumb: prev.thumb || p.imageUrl || p.images?.[0] || '',
      });
    }
    if (categoriesFull && categoriesFull.length > 0) {
      for (const c of categoriesFull) {
        if (c.isVisible === false) {
          map.delete(c.name);
          continue;
        }
        const entry = map.get(c.name);
        if (entry && c.imageUrl) {
          entry.thumb = c.imageUrl;
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [visibleProds, categoriesFull]);

  const topCat1 = topCategories[0];
  const topCat2 = topCategories[1];
  const spotlightProd = featuredProds[0] || discountedProds[0] || visibleProds[0] || null;
  const activeCoupons =
    dbContext?.promotions.codes ||
    (settings.promotions || [])
      .filter((p) => p.isActive && p.code)
      .map((p) => p.code!.trim().toUpperCase());
  const activePromos =
    dbContext?.promotions.items ||
    (settings.promotions || []).filter((p) => p.isActive).map((p) => ({ id: p.id, name: p.name }));
  const activeZones = (settings.shippingZones || []).filter((z) => z.isActive);
  const paymentLabels = [
    ...(settings.paymentConfig?.mercadoPagoConnected ? ['Mercado Pago'] : []),
    ...((settings.paymentConfig?.manualMethods || []).filter((m) => m.isActive).map((m) => m.name)),
  ];

  const puckHeader = snap.puckData?.content?.find((c) => c.type === 'StoreHeader');
  const showBanner = puckHeader ? puckHeader.props?.showBanner !== false : true;
  const colsDesktop = snap.storefrontFields?.desktopColumns || 3;

  const bgCanvas = isDark
    ? 'bg-[#0b1210] border-emerald-950/80 text-slate-100'
    : template.surfaceTone === 'warm'
      ? 'bg-[#faf8f5] border-stone-200 text-slate-900'
      : 'bg-slate-50 border-slate-200 text-slate-900';
  const cardBg = isDark
    ? 'bg-[#121c18] border-emerald-900/50 text-slate-100'
    : 'bg-white border-slate-200/85 text-slate-900';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';

  const sampleProds = useMemo(() => {
    if (template.id === 'tpl-campana-promo' && discountedProds.length > 0) {
      return [...discountedProds, ...visibleProds.filter((p) => !discountedProds.includes(p))].slice(
        0,
        4
      );
    }
    if (template.id === 'tpl-colecciones-reales' && topCat1) {
      const inCat1 = visibleProds.filter(
        (p) => (p.category || '').trim().toLowerCase() === topCat1.name.toLowerCase()
      );
      if (inCat1.length > 0) return inCat1.slice(0, 3);
    }
    return (featuredProds.length > 0 ? featuredProds : visibleProds).slice(0, 4);
  }, [template.id, discountedProds, visibleProds, featuredProds, topCat1]);

  const scheduleStatus =
    dbContext?.schedules.statusLabel ||
    (settings.hasBusinessHours ? 'Horario activo' : 'Abierto 24h');

  const compactHeader = (
    <div className={`border overflow-hidden shrink-0 ${cardBg} ${radiusClass}`}>
      {showBanner && bannerUrl && (
        <div className="h-5 w-full overflow-hidden relative">
          <MiniThumb
            src={bannerUrl}
            label={storeName}
            accent={accent}
            isDark={isDark}
            className="w-full h-full"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/10 to-black/35" />
        </div>
      )}
      <div
        className={`px-2 py-1.5 flex items-center gap-1.5 ${
          isCentered ? 'justify-center text-center' : 'justify-between'
        }`}
      >
        <div className={`flex items-center gap-1.5 min-w-0 ${isCentered ? 'flex-col gap-0.5' : ''}`}>
          <MiniThumb
            src={logoUrl}
            label={storeName}
            accent={accent}
            isDark={isDark}
            className="w-4.5 h-4.5 rounded-full shrink-0 border border-white/60"
          />
          <div className="min-w-0">
            <p className="text-[9.5px] font-bold leading-none truncate max-w-[140px]">
              {storeName}
            </p>
            {!isCentered && (
              <p className={`text-[7.5px] leading-tight truncate max-w-[130px] ${mutedText}`}>
                {settings.category || scheduleStatus}
              </p>
            )}
          </div>
        </div>
        {!isCentered && (
          <span
            style={{ backgroundColor: accent }}
            className={`px-1.5 py-0.5 text-[7px] font-bold text-white shrink-0 ${radiusClass}`}
          >
            {visibleProds.length} ítems
          </span>
        )}
      </div>
    </div>
  );

  return (
    <div
      className={`w-full h-48 border overflow-hidden p-2 flex flex-col gap-1.5 select-none transition-transform duration-200 group-hover:scale-[1.01] ${bgCanvas} ${radiusClass}`}
    >
      {compactHeader}

      {/* Layout 1: ColumnsLayout Split by Real Top Categories */}
      {template.id === 'tpl-colecciones-reales' && (
        <>
          <div className="grid grid-cols-2 gap-1.5 shrink-0">
            {[topCat1, topCat2].map((cat, idx) => (
              <div
                key={idx}
                className={`border p-1.5 flex items-center gap-1.5 min-w-0 ${cardBg} ${radiusClass}`}
              >
                <MiniThumb
                  src={cat?.thumb || spotlightProd?.imageUrl || ''}
                  label={cat?.name || storeName}
                  accent={accent}
                  isDark={isDark}
                  className={`w-7 h-7 shrink-0 ${radiusClass}`}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[8.5px] font-bold truncate leading-tight">
                    {cat ? cat.name : idx === 1 && activeZones[0] ? activeZones[0].name : storeName}
                  </p>
                  <p className={`text-[7.5px] truncate ${mutedText}`}>
                    {cat ? `${cat.count} prod.` : 'Envíos activos'}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1.5 flex-1 min-h-0">
            {sampleProds.slice(0, 3).map((p) => (
              <div
                key={p.id}
                className={`border p-1 flex flex-col justify-between min-h-0 overflow-hidden ${cardBg} ${radiusClass}`}
              >
                <MiniThumb
                  src={p.imageUrl || p.images?.[0]}
                  label={p.name}
                  accent={accent}
                  isDark={isDark}
                  className={`w-full flex-1 min-h-0 ${radiusClass}`}
                />
                <div className="pt-1 shrink-0">
                  <p className="text-[7.5px] font-semibold truncate leading-tight">{p.name}</p>
                  <p style={{ color: accent }} className="text-[7.5px] font-bold tabular-nums">
                    {formatStoreCurrency(p.price, settings, hideDec)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Layout 2: Spotlight Hero Product */}
      {template.id === 'tpl-producto-estrella' && (
        <>
          <div className={`border p-1.5 flex items-center gap-2 shrink-0 ${cardBg} ${radiusClass}`}>
            <div className="flex-1 min-w-0 space-y-0.5">
              <p
                style={{ color: accent }}
                className="text-[7px] font-extrabold uppercase tracking-wider truncate"
              >
                {spotlightProd?.category || settings.category || 'Destacado'}
              </p>
              <p className="text-[9.5px] font-bold leading-tight truncate">
                {spotlightProd?.name || storeName}
              </p>
              <p className={`text-[7.5px] truncate ${mutedText}`}>
                {spotlightProd
                  ? `${formatStoreCurrency(spotlightProd.price, settings, hideDec)}${
                      activeZones[0] ? ` · ${activeZones[0].name}` : ''
                    }`
                  : settings.description || scheduleStatus}
              </p>
            </div>
            <MiniThumb
              src={spotlightProd?.imageUrl || spotlightProd?.images?.[0] || bannerUrl}
              label={spotlightProd?.name || storeName}
              accent={accent}
              isDark={isDark}
              className={`w-12 h-11 shrink-0 ${radiusClass}`}
            />
          </div>
          <div className="grid grid-cols-3 gap-1.5 flex-1 min-h-0">
            {sampleProds.slice(0, 3).map((p) => (
              <div
                key={p.id}
                className={`border p-1 flex flex-col justify-between min-h-0 overflow-hidden ${cardBg} ${radiusClass}`}
              >
                <MiniThumb
                  src={p.imageUrl || p.images?.[0]}
                  label={p.name}
                  accent={accent}
                  isDark={isDark}
                  className={`w-full flex-1 min-h-0 ${radiusClass}`}
                />
                <div className="pt-0.5 shrink-0">
                  <p className="text-[7.5px] font-semibold truncate">{p.name}</p>
                  <p style={{ color: accent }} className="text-[7.5px] font-bold tabular-nums">
                    {formatStoreCurrency(p.price, settings, hideDec)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Layout 3: Showroom Nocturno (Dark Mode with Hero Backdrop) */}
      {template.id === 'tpl-showroom-nocturno' && (
        <>
          <div
            className={`relative border border-emerald-900/60 overflow-hidden px-2.5 py-2 shrink-0 flex items-center justify-between gap-2 bg-[#101c17] ${radiusClass}`}
          >
            {(bannerUrl || spotlightProd?.imageUrl) && (
              <img
                src={bannerUrl || spotlightProd?.imageUrl}
                alt=""
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-25 pointer-events-none"
              />
            )}
            <div className="relative z-10 min-w-0">
              <p className="text-[7px] font-bold uppercase tracking-wider text-emerald-300 truncate">
                {settings.category || scheduleStatus}
              </p>
              <p className="text-[10px] font-bold text-white truncate">{storeName}</p>
              <p className="text-[7.5px] text-slate-300 truncate">
                {activeZones.length > 0
                  ? `${activeZones.map((z) => z.name).slice(0, 2).join(' · ')}`
                  : `${visibleProds.length} productos`}
              </p>
            </div>
            <span
              style={{ backgroundColor: accent }}
              className={`relative z-10 px-2 py-1 text-[7.5px] font-bold text-white shrink-0 ${radiusClass}`}
            >
              Ver catálogo
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 flex-1 min-h-0">
            {sampleProds.slice(0, 3).map((p) => (
              <div
                key={p.id}
                className={`border p-1 flex flex-col justify-between min-h-0 overflow-hidden ${cardBg} ${radiusClass}`}
              >
                <MiniThumb
                  src={p.imageUrl || p.images?.[0]}
                  label={p.name}
                  accent={accent}
                  isDark
                  className={`w-full flex-1 min-h-0 ${radiusClass}`}
                />
                <div className="pt-0.5 shrink-0">
                  <p className="text-[7.5px] font-semibold truncate text-slate-100">{p.name}</p>
                  <p className="text-[7.5px] font-bold text-emerald-300 tabular-nums">
                    {formatStoreCurrency(p.price, settings, hideDec)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Layout 4: Ofertas & Cupones Reales */}
      {template.id === 'tpl-campana-promo' && (
        <>
          <div
            style={{ backgroundColor: accent }}
            className={`px-2.5 py-1.5 text-white shrink-0 flex items-center justify-between gap-2 ${radiusClass}`}
          >
            <div className="min-w-0">
              <p className="text-[7px] font-extrabold uppercase tracking-wider text-white/85 truncate">
                {activeCoupons[0]
                  ? `CUPÓN ${activeCoupons[0]}`
                  : discountedProds.length > 0
                    ? `${discountedProds.length} PRODUCTOS EN OFERTA`
                    : settings.category || storeName}
              </p>
              <p className="text-[9px] font-bold truncate">
                {activePromos[0]?.name || `Promociones de ${storeName}`}
              </p>
            </div>
            <MiniThumb
              src={discountedProds[0]?.imageUrl || spotlightProd?.imageUrl || ''}
              label={storeName}
              accent="#ffffff"
              isDark
              className={`w-7 h-7 shrink-0 border border-white/40 ${radiusClass}`}
            />
          </div>
          <div className="grid grid-cols-3 gap-1.5 flex-1 min-h-0">
            {sampleProds.slice(0, 3).map((p) => {
              const hasDisc = p.previousPrice && Number(p.previousPrice) > Number(p.price);
              return (
                <div
                  key={p.id}
                  className={`border p-1 flex flex-col justify-between min-h-0 overflow-hidden ${cardBg} ${radiusClass}`}
                >
                  <MiniThumb
                    src={p.imageUrl || p.images?.[0]}
                    label={p.name}
                    accent={accent}
                    isDark={isDark}
                    className={`w-full flex-1 min-h-0 ${radiusClass}`}
                  />
                  <div className="pt-0.5 shrink-0">
                    <p className="text-[7.5px] font-semibold truncate">{p.name}</p>
                    <div className="flex items-center gap-1">
                      <span style={{ color: accent }} className="text-[7.5px] font-bold tabular-nums">
                        {formatStoreCurrency(p.price, settings, hideDec)}
                      </span>
                      {hasDisc && (
                        <span className="text-[6.5px] line-through text-slate-400 tabular-nums">
                          {formatStoreCurrency(p.previousPrice!, settings, hideDec)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Layout 5: Galería Visual 4 Cols (3:4 Photos) */}
      {template.id === 'tpl-boutique-vertical' && (
        <div className="grid grid-cols-4 gap-1 flex-1 min-h-0">
          {sampleProds.slice(0, 4).map((p) => (
            <div
              key={p.id}
              className={`border p-0.5 flex flex-col justify-between min-h-0 overflow-hidden ${cardBg} ${radiusClass}`}
            >
              <MiniThumb
                src={p.imageUrl || p.images?.[0]}
                label={p.name}
                accent={accent}
                isDark={isDark}
                className="w-full flex-1 min-h-0"
              />
              <div className="px-0.5 py-0.5 shrink-0">
                <p className="text-[7px] font-semibold truncate">{p.name}</p>
                <p style={{ color: accent }} className="text-[7px] font-bold tabular-nums">
                  {formatStoreCurrency(p.price, settings, hideDec)}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Layout 6: Círculos & Entregas Express */}
      {template.id === 'tpl-menu-express' && (
        <>
          {topCategories.length > 0 && (
            <div className="flex items-center gap-2 px-0.5 shrink-0 overflow-hidden">
              {topCategories.slice(0, 5).map((c) => (
                <div key={c.name} className="flex flex-col items-center gap-0.5 w-9 shrink-0">
                  <MiniThumb
                    src={c.thumb}
                    label={c.name}
                    accent={accent}
                    isDark={isDark}
                    className="w-6 h-6 rounded-full border border-slate-200"
                  />
                  <span className="text-[6.5px] font-medium truncate w-full text-center">
                    {c.name}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="space-y-1 flex-1 min-h-0 overflow-hidden">
            {sampleProds.slice(0, 2).map((p) => (
              <div
                key={p.id}
                className={`border p-1 flex items-center gap-2 ${cardBg} ${radiusClass}`}
              >
                <MiniThumb
                  src={p.imageUrl || p.images?.[0]}
                  label={p.name}
                  accent={accent}
                  isDark={isDark}
                  className={`w-8 h-7 shrink-0 ${radiusClass}`}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[8px] font-semibold truncate">{p.name}</p>
                  <p style={{ color: accent }} className="text-[7.5px] font-bold tabular-nums">
                    {formatStoreCurrency(p.price, settings, hideDec)}
                  </p>
                </div>
              </div>
            ))}
          </div>
          {(activeZones.length > 0 || paymentLabels.length > 0) && (
            <p className={`text-[7px] truncate shrink-0 ${mutedText}`}>
              {activeZones.length > 0 ? `Envíos: ${activeZones.map((z) => z.name).slice(0, 2).join(', ')}` : ''}
              {activeZones.length > 0 && paymentLabels.length > 0 ? ' · ' : ''}
              {paymentLabels.length > 0 ? paymentLabels.slice(0, 2).join(', ') : ''}
            </p>
          )}
        </>
      )}

      {/* Layout 7: Catálogo Rápido Colapsado */}
      {template.id === 'tpl-rapido-colapsado' && (
        <>
          <div className={`border px-2 py-1 text-[7.5px] flex items-center justify-between shrink-0 ${cardBg} ${radiusClass} ${mutedText}`}>
            <span className="truncate">Buscar entre {visibleProds.length} productos...</span>
            <span>{topCategories.length} cat.</span>
          </div>
          <div className="space-y-1 flex-1 min-h-0 overflow-hidden">
            {(topCategories.length > 0
              ? topCategories.slice(0, 3)
              : [{ name: storeName, count: visibleProds.length, thumb: spotlightProd?.imageUrl || '' }]
            ).map((c, idx) => (
              <div
                key={c.name}
                className={`border px-2 py-1.5 flex items-center justify-between ${cardBg} ${radiusClass}`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <MiniThumb
                    src={c.thumb}
                    label={c.name}
                    accent={accent}
                    isDark={isDark}
                    className={`w-4 h-4 shrink-0 ${radiusClass}`}
                  />
                  <span className="text-[8px] font-bold truncate">{c.name}</span>
                </div>
                <span className={`text-[7.5px] tabular-nums shrink-0 ${mutedText}`}>
                  {c.count} {idx === 0 ? '▾' : '▸'}
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Layout 8: Clásico Directo + Any Custom Saved Template */}
      {![
        'tpl-colecciones-reales',
        'tpl-producto-estrella',
        'tpl-showroom-nocturno',
        'tpl-campana-promo',
        'tpl-boutique-vertical',
        'tpl-menu-express',
        'tpl-rapido-colapsado',
      ].includes(template.id) && (
        <>
          {(settings.highlightMessage || settings.description) && (
            <div
              style={{ backgroundColor: `${accent}14`, borderColor: `${accent}30` }}
              className={`border px-2 py-1 shrink-0 ${radiusClass}`}
            >
              <p style={{ color: accent }} className="text-[7.5px] font-semibold truncate">
                {settings.highlightMessage || settings.description}
              </p>
            </div>
          )}

          {catStyle === 'circulos' && topCategories.length > 0 && (
            <div className="flex items-center gap-1.5 px-0.5 shrink-0 overflow-hidden">
              {topCategories.slice(0, 5).map((c) => (
                <MiniThumb
                  key={c.name}
                  src={c.thumb}
                  label={c.name}
                  accent={accent}
                  isDark={isDark}
                  className="w-5 h-5 rounded-full border border-slate-200 shrink-0"
                />
              ))}
            </div>
          )}

          {isCollapsed ? (
            <div className="space-y-1 flex-1 min-h-0 overflow-hidden">
              {topCategories.slice(0, 3).map((c) => (
                <div
                  key={c.name}
                  className={`border px-2 py-1 flex items-center justify-between ${cardBg} ${radiusClass}`}
                >
                  <span className="text-[8px] font-semibold truncate">{c.name}</span>
                  <span className={`text-[7.5px] ${mutedText}`}>{c.count}</span>
                </div>
              ))}
            </div>
          ) : isVertical ? (
            <div
              className={`grid ${colsDesktop >= 4 ? 'grid-cols-4' : 'grid-cols-3'} gap-1.5 flex-1 min-h-0`}
            >
              {sampleProds.slice(0, colsDesktop >= 4 ? 4 : 3).map((p) => (
                <div
                  key={p.id}
                  className={`border p-1 flex flex-col justify-between min-h-0 overflow-hidden ${cardBg} ${radiusClass}`}
                >
                  <MiniThumb
                    src={p.imageUrl || p.images?.[0]}
                    label={p.name}
                    accent={accent}
                    isDark={isDark}
                    className={`w-full flex-1 min-h-0 ${radiusClass}`}
                  />
                  <div className="pt-0.5 shrink-0">
                    <p className="text-[7.5px] font-semibold truncate">{p.name}</p>
                    <p style={{ color: accent }} className="text-[7.5px] font-bold tabular-nums">
                      {formatStoreCurrency(p.price, settings, hideDec)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-1 flex-1 min-h-0 overflow-hidden">
              {sampleProds.slice(0, 2).map((p) => (
                <div
                  key={p.id}
                  className={`border p-1 flex items-center gap-2 ${cardBg} ${radiusClass}`}
                >
                  <MiniThumb
                    src={p.imageUrl || p.images?.[0]}
                    label={p.name}
                    accent={accent}
                    isDark={isDark}
                    className={`w-8 h-7 shrink-0 ${radiusClass}`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[8px] font-semibold truncate">{p.name}</p>
                    <p style={{ color: accent }} className="text-[7.5px] font-bold tabular-nums">
                      {formatStoreCurrency(p.price, settings, hideDec)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export const TemplateDeckModal: React.FC<TemplateDeckModalProps> = ({
  open,
  onClose,
  settings,
  products,
  config,
  categoriesFull,
  dbContext = null,
  onApplyTemplate,
  onSaveCustomTemplate,
  onDeleteCustomTemplate,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [previewTemplate, setPreviewTemplate] = useState<MiWebTemplate | null>(null);
  const [previewViewport, setPreviewViewport] = useState<'mobile' | 'desktop'>('mobile');
  const [saveOpen, setSaveOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');

  const personalizedBuiltIn = useMemo(
    () => buildPersonalizedThemeDeck(settings, products, categoriesFull, dbContext),
    [settings, products, categoriesFull, dbContext]
  );

  const allTemplates = useMemo(() => {
    const custom = (config.savedTemplates || []).map((t) => ({
      ...t,
      category: t.category || ('Personalizada' as const),
      isBuiltIn: false,
    }));
    return { builtIn: personalizedBuiltIn, custom };
  }, [config.savedTemplates, personalizedBuiltIn]);

  const filteredTemplates = useMemo(() => {
    if (selectedCategory === 'custom') return allTemplates.custom;
    if (selectedCategory === 'all') return [...allTemplates.custom, ...allTemplates.builtIn];
    return allTemplates.builtIn.filter((t) => t.category === selectedCategory);
  }, [selectedCategory, allTemplates]);

  const previewConfig = useMemo(() => {
    if (!previewTemplate) return null;
    const base = applyTemplateToConfig(config, previewTemplate);
    if (previewTemplate.configSnapshot.puckData) {
      return {
        ...base,
        puckData: JSON.parse(JSON.stringify(previewTemplate.configSnapshot.puckData)),
      };
    }
    return base;
  }, [config, previewTemplate]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Baraja de plantillas web"
    >
      <div className="bg-white w-full max-w-[1220px] h-[92dvh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        <header className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0 bg-white">
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold text-slate-900 leading-tight truncate">
              Baraja de plantillas web
            </h2>
            <p className="text-[12px] text-slate-500 mt-0.5 truncate">
              Temas generados con tus productos, categorías, promociones y envíos reales de{' '}
              {settings.businessName || settings.username || 'tu tienda'}.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSaveOpen((o) => !o)}
              className="px-3.5 py-2 rounded-lg border border-slate-200 hover:border-[#164e43] hover:text-[#164e43] text-[12px] font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
            >
              {saveOpen ? 'Cancelar guardado' : 'Guardar diseño actual'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-lg border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer"
              aria-label="Cerrar baraja de plantillas"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>
          </div>
        </header>

        {saveOpen && (
          <div className="px-5 py-3 bg-[#f0fdf4]/70 border-b border-emerald-200/70 flex flex-wrap items-center gap-2.5 shrink-0">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nombre para guardar tu tema actual..."
              className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-slate-200 bg-white text-[12.5px] outline-none focus:border-[#164e43]"
            />
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Descripción breve (opcional)"
              className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-slate-200 bg-white text-[12.5px] outline-none focus:border-[#164e43]"
            />
            <button
              type="button"
              onClick={() => {
                if (!newName.trim()) return;
                onSaveCustomTemplate(newName, newDesc);
                setNewName('');
                setNewDesc('');
                setSaveOpen(false);
                setSelectedCategory('custom');
              }}
              disabled={!newName.trim()}
              className="px-4 py-2 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-[12px] font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              Guardar en Mis plantillas
            </button>
          </div>
        )}

        <div className="px-5 py-2.5 border-b border-slate-100 bg-slate-50/70 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {DECK_CATEGORIES.map((cat) => {
            const isAct = selectedCategory === cat.id;
            const countLabel =
              cat.id === 'custom'
                ? ` (${allTemplates.custom.length})`
                : cat.id === 'all'
                  ? ` (${allTemplates.builtIn.length + allTemplates.custom.length})`
                  : '';
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isAct
                    ? 'bg-[#164e43] text-white shadow-2xs'
                    : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                {cat.label}
                {countLabel}
              </button>
            );
          })}
        </div>

        {previewTemplate && previewConfig ? (
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
            <div className="w-full lg:w-[340px] border-b lg:border-b-0 lg:border-r border-slate-200 p-5 flex flex-col justify-between gap-4 bg-white shrink-0 overflow-y-auto">
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => setPreviewTemplate(null)}
                  className="text-[12px] font-semibold text-[#164e43] hover:underline cursor-pointer"
                >
                  ← Volver a la baraja de temas
                </button>

                <div>
                  <div className="flex items-center gap-2 text-[11.5px] text-slate-500">
                    <span>{previewTemplate.category || 'Tema listo'}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {previewTemplate.configSnapshot.display?.layoutBlock === 'vertical'
                        ? 'Tarjetas verticales'
                        : 'Tarjetas horizontales'}
                    </span>
                  </div>
                  <h3 className="text-[19px] font-bold text-slate-900 mt-1">
                    {previewTemplate.name}
                  </h3>
                  <p className="text-[12.5px] text-slate-600 mt-1.5 leading-relaxed">
                    {previewTemplate.description}
                  </p>
                </div>

                {previewTemplate.structureSummary && previewTemplate.structureSummary.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-100">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Estructura de bloques incluida
                    </p>
                    <ol className="space-y-1">
                      {previewTemplate.structureSummary.map((step, idx) => (
                        <li key={idx} className="text-[12px] text-slate-700 flex items-center gap-2">
                          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                            0{idx + 1}.
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>

              <div className="space-y-2.5 pt-3 border-t border-slate-100">
                <div className="inline-flex w-full p-1 rounded-lg bg-slate-100">
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('mobile')}
                    className={`flex-1 py-1.5 rounded-md text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                      previewViewport === 'mobile'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600'
                    }`}
                  >
                    <IoPhonePortraitOutline className="w-3.5 h-3.5" />
                    <span>Celular</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('desktop')}
                    className={`flex-1 py-1.5 rounded-md text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                      previewViewport === 'desktop'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600'
                    }`}
                  >
                    <DesktopMonitorIcon className="w-3.5 h-3.5" />
                    <span>Computadora</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onApplyTemplate(previewTemplate);
                    setPreviewTemplate(null);
                    onClose();
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-bold cursor-pointer"
                >
                  Aplicar este tema a mi tienda
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 bg-slate-100 p-4 sm:p-6 flex items-center justify-center overflow-hidden">
              {previewViewport === 'mobile' ? (
                <div className="w-full max-w-[375px] h-full max-h-[700px] bg-white rounded-[24px] shadow-2xl border border-slate-200 overflow-y-auto overflow-x-hidden">
                  <StorefrontRenderer
                    settings={settings}
                    products={products}
                    config={previewConfig}
                    categoriesFull={categoriesFull}
                    dbContext={dbContext}
                    viewport="mobile"
                    editMode={false}
                  />
                </div>
              ) : (
                <div className="w-full max-w-[900px] h-full bg-white rounded-xl shadow-xl border border-slate-200 overflow-y-auto overflow-x-hidden">
                  <StorefrontRenderer
                    settings={settings}
                    products={products}
                    config={previewConfig}
                    categoriesFull={categoriesFull}
                    dbContext={dbContext}
                    viewport="desktop"
                    editMode={false}
                  />
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto p-5 bg-[#f8fafc]">
            {filteredTemplates.length === 0 ? (
              <div className="max-w-md mx-auto my-12 text-center space-y-2 p-6 rounded-xl border border-dashed border-slate-300 bg-white">
                <p className="text-[14px] font-bold text-slate-900">
                  Aún no tienes plantillas guardadas
                </p>
                <p className="text-[12px] text-slate-500">
                  Pulsa &quot;Guardar diseño actual&quot; arriba para conservar tu propia estructura y reutilizarla cuando quieras.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredTemplates.map((tpl) => {
                  const isActive = config.activeTemplateId === tpl.id;
                  const blockCount =
                    tpl.configSnapshot.puckData?.content?.length ??
                    tpl.configSnapshot.blocks.filter((b) => b.enabled).length;
                  const layoutLabel =
                    tpl.configSnapshot.display?.layoutBlock === 'vertical'
                      ? 'Vertical'
                      : 'Horizontal';
                  const fontLabel = tpl.configSnapshot.design?.titleFont || 'Directa';

                  return (
                    <article
                      key={tpl.id}
                      className={`group min-w-0 overflow-hidden rounded-xl border bg-white p-4 flex flex-col justify-between gap-3.5 transition-all ${
                        isActive
                          ? 'border-[#164e43] ring-2 ring-[#164e43]/15 shadow-sm'
                          : 'border-slate-200 hover:border-slate-300 hover:shadow-md'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="relative">
                          <RealDataThemeMiniPreview
                            template={tpl}
                            settings={settings}
                            products={products}
                            categoriesFull={categoriesFull}
                            dbContext={dbContext}
                            config={config}
                          />
                          {!tpl.isBuiltIn && (
                            <button
                              type="button"
                              onClick={() => onDeleteCustomTemplate(tpl.id)}
                              title="Eliminar plantilla"
                              className="absolute top-2 right-2 w-7 h-7 rounded-lg bg-white/90 border border-slate-200 text-slate-500 hover:text-rose-600 flex items-center justify-center shadow-xs cursor-pointer"
                            >
                              <IoTrashOutline className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate">
                              <span>{tpl.category || 'Tema'}</span>
                              <span aria-hidden="true">·</span>
                              <span>{blockCount} bloques</span>
                              <span aria-hidden="true">·</span>
                              <span>{layoutLabel}</span>
                              <span aria-hidden="true">·</span>
                              <span>{fontLabel}</span>
                            </div>
                            {isActive && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#164e43] shrink-0">
                                <IoCheckmarkOutline className="w-3.5 h-3.5" />
                                En uso
                              </span>
                            )}
                          </div>

                          <h3 className="text-[15px] font-bold text-slate-900 leading-snug">
                            {tpl.name}
                          </h3>
                          <p className="text-[12px] text-slate-600 leading-relaxed line-clamp-2">
                            {tpl.tagline || tpl.description}
                          </p>
                        </div>

                        {tpl.structureSummary && tpl.structureSummary.length > 0 && (
                          <p className="text-[11px] text-slate-400 truncate border-t border-slate-100 pt-2">
                            {tpl.structureSummary.join(' → ')}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setPreviewTemplate(tpl)}
                          className="px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <IoEyeOutline className="w-3.5 h-3.5" />
                          <span>Vista previa</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onApplyTemplate(tpl);
                            onClose();
                          }}
                          className={`flex-1 py-2 px-3 rounded-lg text-[12px] font-bold cursor-pointer whitespace-nowrap transition-colors ${
                            isActive
                              ? 'bg-[#ecfdf5] text-[#164e43] hover:bg-emerald-100'
                              : 'bg-[#164e43] hover:bg-[#123e35] text-white'
                          }`}
                        >
                          {isActive ? 'Reaplicar tema' : 'Usar tema'}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

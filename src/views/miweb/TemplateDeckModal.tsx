import React, { useMemo, useState } from 'react';
import {
  MiWebConfig,
  MiWebLiveDbContext,
  MiWebTemplate,
  Product,
  StoreCategoryItem,
  StoreSettings,
} from '../../types';
import { BUILT_IN_TEMPLATES, applyTemplateToConfig } from './miWebUtils';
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
  { id: 'Moda y Boutique', label: 'Moda y Boutique' },
  { id: 'Comida y Bebidas', label: 'Comida y Bebidas' },
  { id: 'Tech y Gadgets', label: 'Tech y Gadgets' },
  { id: 'Belleza y Salud', label: 'Belleza y Salud' },
  { id: 'Catálogo Express', label: 'Catálogo Express' },
  { id: 'Promociones', label: 'Promociones' },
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

const ThemeWireframePreview: React.FC<{ template: MiWebTemplate }> = ({ template }) => {
  const snap = template.configSnapshot;
  const accent = snap.design?.primaryColor || template.accentColor || '#164e43';
  const isDark = snap.design?.colorMode === 'oscuro' || template.surfaceTone === 'dark';
  const isCentered = snap.design?.logoPosition === 'center';
  const isVertical = snap.display?.layoutBlock === 'vertical';
  const isCollapsed = snap.display?.groupingMode === 'colapsada';
  const catStyle = snap.display?.categoryDisplay || 'sellos';
  const radiusClass =
    snap.design?.borders === 'recto'
      ? 'rounded-none'
      : snap.design?.borders === 'redondo'
        ? 'rounded-xl'
        : 'rounded-md';

  const blockTypes = (
    snap.puckData?.content?.map((c) => c.type) ||
    snap.blocks.filter((b) => b.enabled).map((b) => b.type)
  ).map((t) => t.toLowerCase());

  const hasHero = blockTypes.some((t) => t.includes('hero'));
  const hasPromo = blockTypes.some((t) => t.includes('promo'));
  const hasFeatured = blockTypes.some((t) => t.includes('featured'));
  const hasRich = blockTypes.some((t) => t.includes('rich'));
  const hasFaq = blockTypes.some((t) => t.includes('faq'));

  const bgCanvas = isDark
    ? 'bg-[#0b1210] border-emerald-950/80'
    : template.surfaceTone === 'warm'
      ? 'bg-[#faf8f5] border-stone-200'
      : 'bg-slate-50 border-slate-200';
  const cardBg = isDark ? 'bg-[#121c18] border-emerald-900/50' : 'bg-white border-slate-200/80';
  const lineBg = isDark ? 'bg-slate-700' : 'bg-slate-200';
  const softLineBg = isDark ? 'bg-slate-800' : 'bg-slate-100';

  return (
    <div
      className={`w-full h-44 border overflow-hidden p-2.5 flex flex-col gap-1.5 select-none transition-transform duration-200 group-hover:scale-[1.01] ${bgCanvas} ${radiusClass}`}
    >
      {/* Store Header Wireframe */}
      <div className={`border p-2 shrink-0 ${cardBg} ${radiusClass}`}>
        <div
          className={`flex items-center gap-2 ${
            isCentered ? 'flex-col text-center' : 'justify-between'
          }`}
        >
          <div className={`flex items-center gap-1.5 ${isCentered ? 'flex-col' : ''}`}>
            <div
              style={{ backgroundColor: accent }}
              className="w-5 h-5 rounded-full shrink-0 border border-white/40"
            />
            <div className={`space-y-1 ${isCentered ? 'flex flex-col items-center' : ''}`}>
              <div className={`h-2 w-16 rounded-xs ${lineBg}`} />
              <div className={`h-1.5 w-10 rounded-xs ${softLineBg}`} />
            </div>
          </div>
          {!isCentered && (
            <div style={{ backgroundColor: accent }} className="w-4 h-4 rounded-full opacity-85" />
          )}
        </div>
      </div>

      {/* Optional Hero or Promo Strip */}
      {hasHero ? (
        <div
          style={{ backgroundColor: accent }}
          className={`px-2.5 py-2 shrink-0 flex items-center justify-between ${radiusClass}`}
        >
          <div className="space-y-1">
            <div className="h-1.5 w-20 bg-white/90 rounded-xs" />
            <div className="h-1 w-14 bg-white/55 rounded-xs" />
          </div>
          <div className={`h-3 w-8 bg-white/95 ${radiusClass}`} />
        </div>
      ) : hasPromo ? (
        <div
          style={{ backgroundColor: `${accent}20`, borderColor: `${accent}45` }}
          className={`border px-2 py-1 shrink-0 flex items-center justify-between ${radiusClass}`}
        >
          <div style={{ backgroundColor: accent }} className="h-1.5 w-20 rounded-xs opacity-80" />
          <div style={{ backgroundColor: accent }} className="h-2.5 w-6 rounded-xs" />
        </div>
      ) : null}

      {/* Categories Strip */}
      {catStyle === 'circulos' && (
        <div className="flex items-center gap-1.5 px-0.5 shrink-0">
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              style={i === 0 ? { borderColor: accent } : undefined}
              className={`w-4 h-4 rounded-full border ${
                i === 0 ? '' : isDark ? 'border-slate-700 bg-slate-800' : 'border-slate-200 bg-white'
              }`}
            />
          ))}
        </div>
      )}
      {catStyle === 'tarjetas' && (
        <div className="grid grid-cols-3 gap-1 shrink-0">
          {[0, 1, 2].map((i) => (
            <div key={i} className={`h-3.5 border px-1 flex items-center ${cardBg} ${radiusClass}`}>
              <div className={`h-1 w-full rounded-xs ${lineBg}`} />
            </div>
          ))}
        </div>
      )}

      {/* Featured Row if present and not hero */}
      {hasFeatured && !hasHero && (
        <div className="grid grid-cols-3 gap-1 shrink-0">
          {[0, 1, 2].map((i) => (
            <div key={i} className={`h-6 border p-1 flex flex-col justify-between ${cardBg} ${radiusClass}`}>
              <div className={`h-2.5 w-full rounded-xs ${softLineBg}`} />
              <div style={{ backgroundColor: accent }} className="h-1 w-6 rounded-xs opacity-70" />
            </div>
          ))}
        </div>
      )}

      {/* Catalog Grid Structure */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {isCollapsed ? (
          <div className="space-y-1">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className={`border px-2 py-1.5 flex items-center justify-between ${cardBg} ${radiusClass}`}
              >
                <div className="flex items-center gap-1.5">
                  <div className={`w-2.5 h-2.5 rounded-xs ${softLineBg}`} />
                  <div className={`h-1.5 w-20 rounded-xs ${lineBg}`} />
                </div>
                <div className={`w-1.5 h-1.5 rounded-full ${lineBg}`} />
              </div>
            ))}
          </div>
        ) : isVertical ? (
          <div className="grid grid-cols-3 gap-1.5 h-full">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className={`border p-1 flex flex-col justify-between ${cardBg} ${radiusClass}`}
              >
                <div className={`flex-1 w-full rounded-xs ${softLineBg}`} />
                <div className="pt-1 space-y-0.5">
                  <div className={`h-1.5 w-full rounded-xs ${lineBg}`} />
                  <div style={{ backgroundColor: accent }} className="h-1 w-1/2 rounded-xs opacity-80" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-1">
            {[0, 1].map((i) => (
              <div
                key={i}
                className={`border p-1.5 flex items-center gap-2 ${cardBg} ${radiusClass}`}
              >
                <div className={`w-7 h-6 shrink-0 rounded-xs ${softLineBg}`} />
                <div className="flex-1 space-y-1">
                  <div className={`h-1.5 w-4/5 rounded-xs ${lineBg}`} />
                  <div style={{ backgroundColor: accent }} className="h-1 w-1/3 rounded-xs opacity-75" />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer / Rich / FAQ hint */}
      {(hasRich || hasFaq) && (
        <div className={`h-2 border px-1.5 flex items-center justify-between shrink-0 ${cardBg} ${radiusClass}`}>
          <div className={`h-1 w-12 rounded-xs ${lineBg}`} />
          <div className={`h-1 w-6 rounded-xs ${softLineBg}`} />
        </div>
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

  const allTemplates = useMemo(() => {
    const custom = (config.savedTemplates || []).map((t) => ({
      ...t,
      category: t.category || ('Personalizada' as const),
      isBuiltIn: false,
    }));
    return { builtIn: BUILT_IN_TEMPLATES, custom };
  }, [config.savedTemplates]);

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
        {/* Clean Header */}
        <header className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0 bg-white">
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold text-slate-900 leading-tight truncate">
              Baraja de plantillas web
            </h2>
            <p className="text-[12px] text-slate-500 mt-0.5 truncate">
              Estructuras de temas listos para tu tienda. Tu logo, productos y enlaces se mantienen intactos.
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

        {/* Save current design drawer row */}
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

        {/* Filter Bar */}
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

        {/* Main Content: Deck Grid OR Live Storefront Preview Split */}
        {previewTemplate && previewConfig ? (
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
            {/* Left summary column */}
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

            {/* Right Live Preview Stage using merchant's real products */}
            <div className="flex-1 min-h-0 bg-slate-100 p-4 sm:p-6 flex items-center justify-center overflow-hidden">
              {previewViewport === 'mobile' ? (
                <div className="w-[375px] h-full max-h-[700px] bg-white rounded-[24px] shadow-2xl border border-slate-200 overflow-y-auto">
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
                <div className="w-full max-w-[900px] h-full bg-white rounded-xl shadow-xl border border-slate-200 overflow-y-auto">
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
                      className={`group rounded-xl border bg-white p-4 flex flex-col justify-between gap-3.5 transition-all ${
                        isActive
                          ? 'border-[#164e43] ring-2 ring-[#164e43]/15 shadow-sm'
                          : 'border-slate-200 hover:border-slate-300 hover:shadow-md'
                      }`}
                    >
                      <div className="space-y-3">
                        {/* Visual Wireframe Preview */}
                        <div className="relative">
                          <ThemeWireframePreview template={tpl} />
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

                        {/* Clean Typographic Metadata (no pill boxes) */}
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

                      {/* Actions */}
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

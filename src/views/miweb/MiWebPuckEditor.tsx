import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Puck,
  usePuck,
  type Data,
  type Overrides,
  type Viewports,
} from '@measured/puck';
import '@measured/puck/no-external.css';
import {
  MiWebConfig,
  MiWebLiveDbContext,
  MiWebTemplate,
  Product,
  StoreCategoryItem,
  StoreSettings,
} from '../../types';
import { StorefrontProvider } from './StorefrontContext';
import { createLidiniPuckConfig, LidiniPuckConfig } from './puckConfig';
import { miWebConfigToPuckData } from './puckAdapter';
import { BUILT_IN_TEMPLATES } from './miWebUtils';
import {
  IoCheckmarkOutline,
  IoChevronDownOutline,
  IoCloseOutline,
  IoEyeOutline,
  IoLayersOutline,
  IoOptionsOutline,
  IoSparklesOutline,
  IoTrashOutline,
} from '../../components/Icons';

interface MiWebPuckEditorProps {
  settings: StoreSettings;
  products: Product[];
  config: MiWebConfig;
  categoriesFull?: StoreCategoryItem[];
  dbContext?: MiWebLiveDbContext | null;
  viewport: 'mobile' | 'desktop';
  isAiFilling: boolean;
  onAiFill: () => void;
  onChangeData: (nextData: Data) => void;
  onApplyTemplate: (tpl: MiWebTemplate) => void;
  onSaveCustomTemplate: (name: string, desc: string, currentPuckData: Data) => void;
  onDeleteCustomTemplate: (templateId: string) => void;
  onCloseMobile?: () => void;
}

const PUCK_VIEWPORTS: Viewports = [
  { width: 390, height: 'auto', label: 'Celular', icon: 'Smartphone' },
  { width: 768, height: 'auto', label: 'Tablet', icon: 'Tablet' },
  { width: 1120, height: 'auto', label: 'Computadora', icon: 'Monitor' },
];

const UndoIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M9 14L4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5v0a5.5 5.5 0 0 1-5.5 5.5H11" />
  </svg>
);

const RedoIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M15 14l5-5-5-5" />
    <path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5v0A5.5 5.5 0 0 0 9.5 20H13" />
  </svg>
);

interface PuckToolbarProps {
  viewport: 'mobile' | 'desktop';
  config: MiWebConfig;
  isAiFilling: boolean;
  onAiFill: () => void;
  onApplyTemplate: (tpl: MiWebTemplate) => void;
  onSaveCustomTemplate: (name: string, desc: string, currentPuckData: Data) => void;
  onDeleteCustomTemplate: (templateId: string) => void;
  onCloseMobile?: () => void;
}

const PuckToolbarHeader: React.FC<PuckToolbarProps> = ({
  viewport,
  config,
  isAiFilling,
  onAiFill,
  onApplyTemplate,
  onSaveCustomTemplate,
  onDeleteCustomTemplate,
  onCloseMobile,
}) => {
  const { appState, dispatch, history } = usePuck<LidiniPuckConfig>();
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const targetWidth = viewport === 'mobile' ? 390 : 1120;
  useEffect(() => {
    dispatch({
      type: 'setUi',
      ui: (prev) => ({
        viewports: {
          ...prev.viewports,
          current: {
            width: targetWidth,
            height: 'auto',
          },
        },
      }),
    });
  }, [targetWidth, dispatch]);

  useEffect(() => {
    if (!templatesOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setTemplatesOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [templatesOpen]);

  const isInteractive = appState.ui.previewMode === 'interactive';
  const leftVisible = appState.ui.leftSideBarVisible;
  const rightVisible = appState.ui.rightSideBarVisible;

  return (
    <div className="bg-white border-b border-slate-200 px-3 py-2 flex items-center justify-between gap-2 flex-wrap shrink-0 z-30">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() =>
            dispatch({ type: 'setUi', ui: { leftSideBarVisible: !leftVisible } })
          }
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-semibold border transition-colors cursor-pointer ${
            leftVisible
              ? 'bg-[#ecfdf5] text-[#164e43] border-emerald-200'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
          title="Mostrar u ocultar barra de bloques y capas"
        >
          <IoLayersOutline className="w-3.5 h-3.5" />
          <span>Bloques</span>
        </button>

        <button
          type="button"
          onClick={() =>
            dispatch({ type: 'setUi', ui: { rightSideBarVisible: !rightVisible } })
          }
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-semibold border transition-colors cursor-pointer ${
            rightVisible
              ? 'bg-[#ecfdf5] text-[#164e43] border-emerald-200'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
          title="Mostrar u ocultar inspector de campos"
        >
          <IoOptionsOutline className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Propiedades</span>
        </button>

        <div className="h-4 w-px bg-slate-200 mx-0.5" />

        <button
          type="button"
          disabled={!history.hasPast}
          onClick={() => history.back()}
          title="Deshacer"
          className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
        >
          <UndoIcon className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={!history.hasFuture}
          onClick={() => history.forward()}
          title="Rehacer"
          className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
        >
          <RedoIcon className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        {/* Edit vs Interactive test mode */}
        <div className="inline-flex items-center p-0.5 rounded-lg border border-slate-200 bg-slate-50">
          <button
            type="button"
            onClick={() => dispatch({ type: 'setUi', ui: { previewMode: 'edit' } })}
            className={`px-2.5 py-1 rounded-md text-[11.5px] font-semibold transition-colors cursor-pointer ${
              !isInteractive
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Editar
          </button>
          <button
            type="button"
            onClick={() => dispatch({ type: 'setUi', ui: { previewMode: 'interactive' } })}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-semibold transition-colors cursor-pointer ${
              isInteractive
                ? 'bg-white text-[#164e43] shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <IoEyeOutline className="w-3.5 h-3.5" />
            <span>Probar tienda</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onAiFill}
          disabled={isAiFilling}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#062019] hover:bg-[#123e35] text-white text-[11.5px] font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-60"
        >
          <IoSparklesOutline className="w-3.5 h-3.5 text-emerald-300" />
          <span>{isAiFilling ? 'Generando...' : 'Rellenar con IA'}</span>
        </button>

        {/* Templates Popover */}
        <div className="relative" ref={popoverRef}>
          <button
            type="button"
            onClick={() => setTemplatesOpen((o) => !o)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11.5px] font-semibold transition-colors cursor-pointer ${
              templatesOpen
                ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span>Plantillas</span>
            <IoChevronDownOutline className="w-3.5 h-3.5" />
          </button>

          {templatesOpen && (
            <div className="absolute right-0 mt-2 w-80 max-h-[70vh] overflow-y-auto bg-white rounded-2xl shadow-2xl border border-slate-200 p-3.5 z-50 space-y-3.5">
              <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                <span className="text-[12.5px] font-bold text-slate-900">
                  Plantillas del editor
                </span>
                <button
                  type="button"
                  onClick={() => setTemplatesOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </button>
              </div>

              {/* Save current */}
              <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5">
                <p className="text-[11.5px] font-bold text-slate-800">
                  Guardar diseño actual
                </p>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nombre de tu plantilla..."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[12px] outline-none focus:border-[#164e43]"
                />
                <input
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Descripción breve (opcional)"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] outline-none focus:border-[#164e43]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newName.trim()) return;
                    onSaveCustomTemplate(newName, newDesc, appState.data as Data);
                    setNewName('');
                    setNewDesc('');
                  }}
                  className="w-full py-1.5 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-[11.5px] font-bold cursor-pointer"
                >
                  Guardar nueva plantilla
                </button>
              </div>

              {(config.savedTemplates || []).length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10.5px] font-bold text-slate-400 uppercase tracking-wider">
                    Mis plantillas
                  </p>
                  {(config.savedTemplates || []).map((tpl) => {
                    const isAct = config.activeTemplateId === tpl.id;
                    return (
                      <div
                        key={tpl.id}
                        className={`p-2.5 rounded-xl border space-y-1.5 ${
                          isAct
                            ? 'border-[#164e43] bg-[#f0fdf4]/60'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[12px] font-bold text-slate-900 truncate">
                              {tpl.name}
                            </p>
                            <p className="text-[11px] text-slate-500 line-clamp-2">
                              {tpl.description}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onDeleteCustomTemplate(tpl.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                            title="Eliminar"
                          >
                            <IoTrashOutline className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onApplyTemplate(tpl);
                            setTemplatesOpen(false);
                          }}
                          className="w-full py-1 rounded-lg border border-[#164e43] text-[#164e43] hover:bg-[#ecfdf5] text-[11px] font-bold cursor-pointer"
                        >
                          {isAct ? 'Reaplicar' : 'Usar plantilla'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="space-y-1.5">
                <p className="text-[10.5px] font-bold text-slate-400 uppercase tracking-wider">
                  Plantillas predefinidas Lidini
                </p>
                {BUILT_IN_TEMPLATES.map((tpl) => {
                  const isAct = config.activeTemplateId === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      className={`p-2.5 rounded-xl border space-y-1.5 ${
                        isAct
                          ? 'border-[#164e43] bg-[#f0fdf4]/60'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-bold text-slate-900">
                          {tpl.name}
                        </span>
                        {isAct && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#164e43] text-white text-[9.5px] font-bold">
                            <IoCheckmarkOutline className="w-2.5 h-2.5" />
                            Activa
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 leading-snug">
                        {tpl.description}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onApplyTemplate(tpl);
                          setTemplatesOpen(false);
                        }}
                        className={`w-full py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                          isAct
                            ? 'bg-[#ecfdf5] text-[#164e43]'
                            : 'bg-[#164e43] hover:bg-[#123e35] text-white'
                        }`}
                      >
                        {isAct ? 'Reaplicar plantilla' : 'Aplicar plantilla'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-[11.5px] font-bold cursor-pointer"
          >
            <IoCloseOutline className="w-3.5 h-3.5" />
            <span>Listo</span>
          </button>
        )}
      </div>
    </div>
  );
};

export const MiWebPuckEditor: React.FC<MiWebPuckEditorProps> = ({
  settings,
  products,
  config,
  categoriesFull,
  dbContext = null,
  viewport,
  isAiFilling,
  onAiFill,
  onChangeData,
  onApplyTemplate,
  onSaveCustomTemplate,
  onDeleteCustomTemplate,
  onCloseMobile,
}) => {
  const categoryNames = useMemo(() => {
    const names = new Set<string>();
    (categoriesFull || []).forEach((c) => {
      if (c.isVisible !== false && c.name?.trim()) names.add(c.name.trim());
    });
    products.forEach((p) => {
      if (!p.isArchived && p.productType !== 'Oculto:' && p.category?.trim()) {
        names.add(p.category.trim());
      }
    });
    return Array.from(names);
  }, [categoriesFull, products]);

  const puckConfig = useMemo(
    () => createLidiniPuckConfig(categoryNames),
    [categoryNames]
  );

  // Capture initial data once per mount; parent changes `key` only on store switch / template apply / AI fill.
  const initialData = useMemo<Data>(
    () => miWebConfigToPuckData(config, settings),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const initialUi = useMemo(
    () => ({
      leftSideBarVisible: !onCloseMobile,
      rightSideBarVisible: !onCloseMobile,
      viewports: {
        current: {
          width: viewport === 'mobile' ? 390 : 1120,
          height: 'auto' as const,
        },
        controlsVisible: true,
        options: PUCK_VIEWPORTS,
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const overrides: Partial<Overrides<LidiniPuckConfig>> = useMemo(
    () => ({
      header: () => (
        <PuckToolbarHeader
          viewport={viewport}
          config={config}
          isAiFilling={isAiFilling}
          onAiFill={onAiFill}
          onApplyTemplate={onApplyTemplate}
          onSaveCustomTemplate={onSaveCustomTemplate}
          onDeleteCustomTemplate={onDeleteCustomTemplate}
          onCloseMobile={onCloseMobile}
        />
      ),
    }),
    [
      viewport,
      config,
      isAiFilling,
      onAiFill,
      onApplyTemplate,
      onSaveCustomTemplate,
      onDeleteCustomTemplate,
      onCloseMobile,
    ]
  );

  return (
    <div className="lidini-puck-host flex-1 min-w-0 min-h-0 overflow-hidden bg-[#f5f6f8]">
      <StorefrontProvider
        settings={settings}
        products={products}
        config={config}
        categoriesFull={categoriesFull}
        dbContext={dbContext}
        viewport={viewport}
        editMode
      >
        <Puck
          config={puckConfig}
          data={initialData}
          ui={initialUi}
          viewports={PUCK_VIEWPORTS}
          iframe={{ enabled: true, waitForStyles: false }}
          overrides={overrides}
          onChange={(nextData) => onChangeData(nextData as Data)}
        />
      </StorefrontProvider>
    </div>
  );
};

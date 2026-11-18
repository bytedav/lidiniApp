import React, { useEffect, useMemo } from 'react';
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
  Product,
  StoreCategoryItem,
  StoreSettings,
} from '../../types';
import { StorefrontProvider } from './StorefrontContext';
import { createLidiniPuckConfig, LidiniPuckConfig } from './puckConfig';
import { miWebConfigToPuckData } from './puckAdapter';
import {
  IoCloseOutline,
  IoEyeOutline,
  IoLayersOutline,
  IoOptionsOutline,
  IoSparklesOutline,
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
  onOpenTemplateDeck: () => void;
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
  isAiFilling: boolean;
  onAiFill: () => void;
  onOpenTemplateDeck: () => void;
  onCloseMobile?: () => void;
}

const PuckToolbarHeader: React.FC<PuckToolbarProps> = ({
  viewport,
  isAiFilling,
  onAiFill,
  onOpenTemplateDeck,
  onCloseMobile,
}) => {
  const { appState, dispatch, history } = usePuck<LidiniPuckConfig>();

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

  const isInteractive = appState.ui.previewMode === 'interactive';
  const leftVisible = appState.ui.leftSideBarVisible;
  const rightVisible = appState.ui.rightSideBarVisible;

  return (
    <div className="bg-white border-b border-slate-200 px-3 py-2 flex items-center justify-between gap-2 min-w-0 w-full overflow-x-auto no-scrollbar shrink-0 z-30">
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() =>
            dispatch({ type: 'setUi', ui: { leftSideBarVisible: !leftVisible } })
          }
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            leftVisible
              ? 'bg-[#ecfdf5] text-[#164e43] border-emerald-200'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
          title="Mostrar u ocultar barra de bloques y capas"
        >
          <IoLayersOutline className="w-3.5 h-3.5 shrink-0" />
          <span>Bloques</span>
        </button>

        <button
          type="button"
          onClick={() =>
            dispatch({ type: 'setUi', ui: { rightSideBarVisible: !rightVisible } })
          }
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            rightVisible
              ? 'bg-[#ecfdf5] text-[#164e43] border-emerald-200'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
          title="Mostrar u ocultar inspector de campos"
        >
          <IoOptionsOutline className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Propiedades</span>
        </button>

        <div className="h-4 w-px bg-slate-200 mx-0.5 shrink-0" />

        <button
          type="button"
          disabled={!history.hasPast}
          onClick={() => history.back()}
          title="Deshacer"
          className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
        >
          <UndoIcon className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={!history.hasFuture}
          onClick={() => history.forward()}
          title="Rehacer"
          className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
        >
          <RedoIcon className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {/* Edit vs Interactive test mode */}
        <div className="inline-flex items-center p-0.5 rounded-lg border border-slate-200 bg-slate-50 shrink-0">
          <button
            type="button"
            onClick={() => dispatch({ type: 'setUi', ui: { previewMode: 'edit' } })}
            className={`px-2.5 py-1 rounded-md text-[11.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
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
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              isInteractive
                ? 'bg-white text-[#164e43] shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <IoEyeOutline className="w-3.5 h-3.5 shrink-0" />
            <span>Probar tienda</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onAiFill}
          disabled={isAiFilling}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#062019] hover:bg-[#123e35] text-white text-[11.5px] font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <IoSparklesOutline className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
          <span>{isAiFilling ? 'Generando...' : 'Rellenar con IA'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenTemplateDeck}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-[#164e43] hover:text-[#164e43] text-[11.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <span>Plantillas y temas</span>
        </button>

        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-[11.5px] font-bold cursor-pointer whitespace-nowrap shrink-0"
          >
            <IoCloseOutline className="w-3.5 h-3.5 shrink-0" />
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
  onOpenTemplateDeck,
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
        controlsVisible: false,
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
          isAiFilling={isAiFilling}
          onAiFill={onAiFill}
          onOpenTemplateDeck={onOpenTemplateDeck}
          onCloseMobile={onCloseMobile}
        />
      ),
    }),
    [
      viewport,
      isAiFilling,
      onAiFill,
      onOpenTemplateDeck,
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

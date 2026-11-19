import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Product, StoreSettings } from '../types';
import {
  IoAddOutline,
  IoChatbubbleEllipsesOutline,
  IoCheckmarkCircleOutline,
  IoChevronDownOutline,
  IoChevronUpOutline,
  IoCloseOutline,
  IoCloudUploadOutline,
  IoCopyOutline,
  IoDocumentTextOutline,
  IoEyeOffOutline,
  IoEyeOutline,
  IoGlobeOutline,
  IoHelpCircleOutline,
  IoImageOutline,
  IoLayersOutline,
  IoLinkOutline,
  IoLogoInstagram,
  IoLogoTiktok,
  IoOpenOutline,
  IoPaperPlaneOutline,
  IoSend,
  IoSwapVerticalOutline,
  IoTrashOutline,
  MenuChatWebIcon,
  MenuMetaAdsIcon,
  MenuMessengerIcon,
} from '../components/Icons';
import { notifyAction } from '../components/ActionToast';
import {
  loadWorkspaceConfig,
  markSellerDraftDirty,
  publishAgentSnapshot,
  saveWorkspaceConfigSection,
  VisualCatalogItem,
  VisualCatalogItemType,
} from '../services/workspaceConfigService';
import { formatPublishedTimestamp } from './settings/SellerPageHeader';

interface CatalogoVisualViewProps {
  products: Product[];
  categories: string[];
  settings: StoreSettings;
  onBackToProducts: () => void;
  onOpenMiWeb: () => void;
}

const GripSixDotsIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} aria-hidden="true">
    <circle cx="5.5" cy="3.5" r="1.1" />
    <circle cx="10.5" cy="3.5" r="1.1" />
    <circle cx="5.5" cy="8" r="1.1" />
    <circle cx="10.5" cy="8" r="1.1" />
    <circle cx="5.5" cy="12.5" r="1.1" />
    <circle cx="10.5" cy="12.5" r="1.1" />
  </svg>
);

export const CatalogoVisualView: React.FC<CatalogoVisualViewProps> = ({
  settings,
}) => {
  const slug = settings.username;
  const [catalogConfig, setCatalogConfig] = useState(() => loadWorkspaceConfig(slug).visualCatalog);
  const [items, setItems] = useState<VisualCatalogItem[]>(() => catalogConfig.draftItems);
  const [isHowItWorksOpen, setIsHowItWorksOpen] = useState(false);
  const [isAddSectionOpen, setIsAddSectionOpen] = useState(true);
  const [activeAddTab, setActiveAddTab] = useState<VisualCatalogItemType>('pdf');
  const [linkInput, setLinkInput] = useState('');
  const [saveState, setSaveState] = useState<'saved' | 'unsaved' | 'saving'>('saved');
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [isDraggingOverDropzone, setIsDraggingOverDropzone] = useState(false);

  const howItWorksRef = useRef<HTMLDivElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const sync = () => {
      const loaded = loadWorkspaceConfig(slug).visualCatalog;
      setCatalogConfig(loaded);
      setItems(loaded.draftItems);
    };
    sync();
    window.addEventListener('lidini:workspace-cfg-changed', sync);
    return () => window.removeEventListener('lidini:workspace-cfg-changed', sync);
  }, [slug]);

  useEffect(() => {
    if (!isHowItWorksOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (howItWorksRef.current && !howItWorksRef.current.contains(e.target as Node)) {
        setIsHowItWorksOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isHowItWorksOpen]);

  const hasUnpublishedChanges =
    JSON.stringify(items) !== JSON.stringify(catalogConfig.publishedItems);

  const persistDraftItems = (nextItems: VisualCatalogItem[], nextPublished?: VisualCatalogItem[]) => {
    setSaveState('saving');
    const publishedList = nextPublished ?? catalogConfig.publishedItems;
    const nextCfg = {
      draftItems: nextItems,
      publishedItems: publishedList,
      lastPublishedAt: nextPublished ? formatPublishedTimestamp(new Date()) : catalogConfig.lastPublishedAt,
    };
    setItems(nextItems);
    setCatalogConfig(nextCfg);
    saveWorkspaceConfigSection(slug, 'visualCatalog', nextCfg);
    const dirty = JSON.stringify(nextItems) !== JSON.stringify(publishedList);
    markSellerDraftDirty(slug, dirty);
    window.setTimeout(() => setSaveState('saved'), 220);
  };

  const handlePublish = async () => {
    persistDraftItems(items, items);
    markSellerDraftDirty(slug, false);
    const ts = formatPublishedTimestamp(new Date());
    await publishAgentSnapshot(slug, ts, settings.id);
    notifyAction('Catálogo visual publicado para tu vendedor IA', 'success');
  };

  const handleDescriptionChange = (id: string, description: string) => {
    const next = items.map((item) => (item.id === id ? { ...item, description } : item));
    persistDraftItems(next);
  };

  const handleDeleteItem = (id: string) => {
    const next = items.filter((item) => item.id !== id);
    persistDraftItems(next);
  };

  const handleMoveItem = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    persistDraftItems(next);
  };

  const handleDropSort = (targetId: string) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const fromIndex = items.findIndex((i) => i.id === draggedId);
    const toIndex = items.findIndex((i) => i.id === targetId);
    if (fromIndex === -1 || toIndex === -1) return;
    const next = [...items];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    setDraggedId(null);
    setDragOverId(null);
    persistDraftItems(next);
  };

  const formatBytes = (bytes: number) => {
    if (!bytes) return '';
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const handleFilesAdded = async (files: FileList | null, expectedType: 'pdf' | 'image') => {
    if (!files || files.length === 0) return;
    const created: VisualCatalogItem[] = [];
    const storeKey = (slug || 'tienda').toLowerCase().replace(/[^a-z0-9-_]/g, '');

    for (const file of Array.from(files)) {
      if (expectedType === 'pdf') {
        const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
        if (!isPdf) {
          notifyAction(`"${file.name}" no es un archivo PDF válido.`, 'error');
          continue;
        }
        if (file.size > 100 * 1024 * 1024) {
          notifyAction(`"${file.name}" supera el límite de 100 MB.`, 'error');
          continue;
        }
        const safeName = file.name.replace(/\s+/g, '-');
        created.push({
          id: `vc-pdf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'pdf',
          title: file.name,
          url: `https://cdn.lidini.com/${storeKey || 'tienda'}/catalog/${safeName}`,
          description: '',
          fileSizeLabel: formatBytes(file.size),
        });
      } else {
        const isImg = file.type.startsWith('image/');
        if (!isImg) {
          notifyAction(`"${file.name}" no es una imagen JPG, PNG o WEBP.`, 'error');
          continue;
        }
        if (file.size > 5 * 1024 * 1024) {
          notifyAction(`"${file.name}" supera el límite de 5 MB.`, 'error');
          continue;
        }
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
          reader.onerror = () => resolve('');
          reader.readAsDataURL(file);
        });
        created.push({
          id: `vc-img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'image',
          title: file.name,
          url: dataUrl || `https://cdn.lidini.com/${storeKey || 'tienda'}/catalog/${file.name}`,
          description: '',
          fileSizeLabel: formatBytes(file.size),
        });
      }
    }

    if (created.length > 0) {
      persistDraftItems([...items, ...created]);
      notifyAction(
        created.length === 1 ? 'Archivo agregado al catálogo' : `${created.length} archivos agregados`,
        'success'
      );
    }
  };

  const handleAddLink = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = linkInput.trim();
    if (!raw) return;
    const normalizedUrl = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      new URL(normalizedUrl);
    } catch {
      notifyAction('Ingresa un enlace válido (por ejemplo, https://...)', 'error');
      return;
    }
    const newItem: VisualCatalogItem = {
      id: `vc-link-${Date.now()}`,
      type: 'link',
      title: normalizedUrl,
      url: normalizedUrl,
      description: '',
    };
    setLinkInput('');
    persistDraftItems([...items, newItem]);
    notifyAction('Enlace agregado al catálogo', 'success');
  };

  const itemTypeLabel = (type: VisualCatalogItemType) =>
    type === 'pdf' ? 'PDF' : type === 'image' ? 'Imagen' : 'Enlace';

  return (
    <div className="w-full max-w-[920px] mx-auto px-3.5 sm:px-6 pt-3 sm:pt-5 pb-20 space-y-5">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-3 relative" ref={howItWorksRef}>
            <h1 className="text-[24px] sm:text-[26px] font-bold tracking-tight text-slate-900">
              Catálogo visual
            </h1>

            <button
              type="button"
              onClick={() => setIsHowItWorksOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[13px] font-medium transition-colors cursor-pointer ${
                isHowItWorksOpen
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
              }`}
            >
              <IoHelpCircleOutline className="w-4 h-4 text-slate-500" />
              <span>¿Cómo funciona?</span>
            </button>

            {isHowItWorksOpen && (
              <div className="absolute top-full left-0 sm:left-32 mt-2 z-40 w-[340px] max-w-[calc(100vw-28px)] bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-5 space-y-4 animate-scale-in">
                <div>
                  <h3 className="text-[15px] font-bold text-slate-900">
                    Así usa tu vendedor IA este catálogo
                  </h3>
                  <p className="text-[13px] text-slate-500 mt-1 leading-relaxed">
                    Cuando un cliente pregunta «¿qué vendes?» o pide tu catálogo, le envía estos archivos automáticamente.
                  </p>
                </div>

                <div className="space-y-3 pt-1">
                  <div className="flex items-start gap-2.5 text-[12.5px] text-slate-700 leading-snug">
                    <IoSwapVerticalOutline className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <span>
                      Los envía en el orden de la lista. Arrastra un archivo o usa las flechas para cambiarlo.
                    </span>
                  </div>
                  <div className="flex items-start gap-2.5 text-[12.5px] text-slate-700 leading-snug">
                    <IoLayersOutline className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <span>Puedes combinar PDF, imágenes y enlaces en un mismo catálogo.</span>
                  </div>
                  <div className="flex items-start gap-2.5 text-[12.5px] text-slate-700 leading-snug">
                    <IoCloudUploadOutline className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <span>PDF de hasta 100 MB. Imágenes JPG, PNG o WEBP de hasta 5 MB.</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          <p className="text-[13.5px] text-slate-500">
            Tu vendedor IA envía estos archivos, en este orden, cuando un cliente pide tu catálogo.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-center shrink-0">
          <span className="text-[12.5px] font-medium text-slate-500">
            {saveState === 'saving'
              ? 'Guardando...'
              : hasUnpublishedChanges
                ? 'Cambios sin publicar'
                : 'Guardado'}
          </span>
          <button
            type="button"
            onClick={handlePublish}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13.5px] font-semibold shadow-2xs transition-colors cursor-pointer"
          >
            <IoCloudUploadOutline className="w-4 h-4 shrink-0" />
            <span>Publicar</span>
          </button>
        </div>
      </div>

      {/* Main Container Card */}
      <div className="bg-white rounded-2xl border border-slate-200/85 overflow-hidden shadow-2xs">
        {/* Card Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-bold text-slate-900">Archivos del catálogo</h2>
          <span className="px-2.5 py-0.5 rounded-full border border-slate-200 bg-slate-50 text-[12px] font-medium text-slate-600 tabular-nums">
            {items.length} {items.length === 1 ? 'archivo' : 'archivos'}
          </span>
        </div>

        {/* Ordered Items List */}
        <div className="p-5 space-y-3">
          {items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-10 px-4 text-center text-[13.5px] text-slate-400">
              Arrastra o agrega archivos a tu catálogo.
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item, idx) => {
                const isDragged = draggedId === item.id;
                const isOver = dragOverId === item.id && draggedId !== item.id;
                return (
                  <div
                    key={item.id}
                    draggable
                    onDragStart={() => setDraggedId(item.id)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverId !== item.id) setDragOverId(item.id);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDropSort(item.id);
                    }}
                    onDragEnd={() => {
                      setDraggedId(null);
                      setDragOverId(null);
                    }}
                    className={`rounded-xl border bg-white p-3.5 transition-all flex items-center gap-3 ${
                      isOver
                        ? 'border-[#164e43] ring-2 ring-[#10b981]/20'
                        : 'border-slate-200/90 hover:border-slate-300'
                    } ${isDragged ? 'opacity-50 scale-[0.99]' : ''}`}
                  >
                    {/* Drag Grip */}
                    <div
                      title="Arrastrar para reordenar"
                      className="text-slate-400 hover:text-slate-600 cursor-grab active:cursor-grabbing shrink-0 p-1"
                    >
                      <GripSixDotsIcon className="w-4 h-4" />
                    </div>

                    {/* Preview Thumbnail */}
                    <div className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200/70 flex items-center justify-center shrink-0 overflow-hidden">
                      {item.type === 'image' && item.url ? (
                        <img src={item.url} alt={item.title} className="w-full h-full object-cover" />
                      ) : item.type === 'pdf' ? (
                        <IoDocumentTextOutline className="w-5 h-5 text-slate-500" />
                      ) : (
                        <IoLinkOutline className="w-5 h-5 text-slate-500" />
                      )}
                    </div>

                    {/* Details + Inline Description */}
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold shrink-0">
                          {itemTypeLabel(item.type)}
                        </span>
                        <span className="text-[12.5px] text-slate-500 truncate">
                          {item.type === 'link' ? item.url : item.title}
                        </span>
                        {item.fileSizeLabel && (
                          <span className="text-[11px] text-slate-400 shrink-0 hidden sm:inline">
                            · {item.fileSizeLabel}
                          </span>
                        )}
                      </div>

                      <input
                        type="text"
                        value={item.description}
                        onChange={(e) => handleDescriptionChange(item.id, e.target.value)}
                        placeholder="Describe este archivo"
                        className="w-full px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200/75 focus:bg-white focus:border-[#164e43] outline-none text-[13px] text-slate-800 placeholder:text-slate-400 transition-colors"
                      />
                    </div>

                    {/* Up / Down Arrows & Delete */}
                    <div className="flex items-center gap-1.5 shrink-0 pl-1">
                      <div className="flex flex-col items-center">
                        <button
                          type="button"
                          onClick={() => handleMoveItem(idx, -1)}
                          disabled={idx === 0}
                          aria-label="Subir"
                          className="p-0.5 text-slate-400 hover:text-slate-800 disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <IoChevronUpOutline className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveItem(idx, 1)}
                          disabled={idx === items.length - 1}
                          aria-label="Bajar"
                          className="p-0.5 text-slate-400 hover:text-slate-800 disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <IoChevronDownOutline className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item.id)}
                        aria-label="Eliminar archivo"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                      >
                        <IoTrashOutline className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Add File Collapsible Box */}
          <div className="rounded-xl border border-slate-200/85 overflow-hidden bg-white mt-3">
            <button
              type="button"
              onClick={() => setIsAddSectionOpen((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-50/70 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 text-[14px] font-semibold text-slate-900">
                <IoAddOutline className="w-4 h-4 text-slate-600" />
                <span>Agregar archivo</span>
              </span>
              <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-slate-500">
                <span>{isAddSectionOpen ? 'Cerrar' : 'Abrir'}</span>
                {isAddSectionOpen ? (
                  <IoChevronUpOutline className="w-3.5 h-3.5" />
                ) : (
                  <IoChevronDownOutline className="w-3.5 h-3.5" />
                )}
              </span>
            </button>

            {isAddSectionOpen && (
              <div className="border-t border-slate-100">
                {/* Tabs: PDF | Imagen | Enlace */}
                <div className="px-4 flex items-center gap-4 border-b border-slate-100">
                  {(
                    [
                      { id: 'pdf', label: 'PDF', icon: <IoDocumentTextOutline className="w-4 h-4" /> },
                      { id: 'image', label: 'Imagen', icon: <IoImageOutline className="w-4 h-4" /> },
                      { id: 'link', label: 'Enlace', icon: <IoLinkOutline className="w-4 h-4" /> },
                    ] as Array<{ id: VisualCatalogItemType; label: string; icon: React.ReactNode }>
                  ).map((tab) => {
                    const active = activeAddTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveAddTab(tab.id)}
                        className={`inline-flex items-center gap-1.5 py-2.5 px-1 text-[13px] font-semibold border-b-2 transition-colors cursor-pointer ${
                          active
                            ? 'border-[#164e43] text-slate-900'
                            : 'border-transparent text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {tab.icon}
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Tab Body */}
                <div className="p-4">
                  {activeAddTab === 'pdf' && (
                    <>
                      <input
                        ref={pdfInputRef}
                        type="file"
                        accept=".pdf,application/pdf"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          void handleFilesAdded(e.target.files, 'pdf');
                          e.target.value = '';
                        }}
                      />
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => pdfInputRef.current?.click()}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') pdfInputRef.current?.click();
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setIsDraggingOverDropzone(true);
                        }}
                        onDragLeave={() => setIsDraggingOverDropzone(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setIsDraggingOverDropzone(false);
                          void handleFilesAdded(e.dataTransfer.files, 'pdf');
                        }}
                        className={`rounded-xl border border-dashed py-10 px-4 text-center cursor-pointer transition-colors ${
                          isDraggingOverDropzone
                            ? 'border-[#164e43] bg-[#ecfdf5]/60'
                            : 'border-slate-200 hover:border-[#164e43]/60 hover:bg-slate-50/70'
                        }`}
                      >
                        <IoCloudUploadOutline className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                        <p className="text-[14px] font-semibold text-slate-800">
                          Arrastra uno o más PDF
                        </p>
                        <p className="text-[12.5px] text-slate-400 mt-1">
                          PDF de hasta 100 MB cada uno.
                        </p>
                      </div>
                    </>
                  )}

                  {activeAddTab === 'image' && (
                    <>
                      <input
                        ref={imageInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/*"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          void handleFilesAdded(e.target.files, 'image');
                          e.target.value = '';
                        }}
                      />
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => imageInputRef.current?.click()}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') imageInputRef.current?.click();
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setIsDraggingOverDropzone(true);
                        }}
                        onDragLeave={() => setIsDraggingOverDropzone(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setIsDraggingOverDropzone(false);
                          void handleFilesAdded(e.dataTransfer.files, 'image');
                        }}
                        className={`rounded-xl border border-dashed py-10 px-4 text-center cursor-pointer transition-colors ${
                          isDraggingOverDropzone
                            ? 'border-[#164e43] bg-[#ecfdf5]/60'
                            : 'border-slate-200 hover:border-[#164e43]/60 hover:bg-slate-50/70'
                        }`}
                      >
                        <IoImageOutline className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                        <p className="text-[14px] font-semibold text-slate-800">
                          Arrastra una o más imágenes
                        </p>
                        <p className="text-[12.5px] text-slate-400 mt-1">
                          Imágenes JPG, PNG o WEBP de hasta 5 MB cada una.
                        </p>
                      </div>
                    </>
                  )}

                  {activeAddTab === 'link' && (
                    <form onSubmit={handleAddLink} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <input
                        type="text"
                        value={linkInput}
                        onChange={(e) => setLinkInput(e.target.value)}
                        placeholder="https://..."
                        className="flex-1 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 focus:border-[#164e43] focus:ring-2 focus:ring-[#10b981]/20 outline-none text-[13.5px] text-slate-900 placeholder:text-slate-400"
                      />
                      <button
                        type="submit"
                        disabled={!linkInput.trim()}
                        className="px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-50 text-white text-[13px] font-semibold transition-colors cursor-pointer shrink-0"
                      >
                        Agregar enlace
                      </button>
                    </form>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export type ExtraChannelKey =
  | 'canal-instagram'
  | 'canal-messenger'
  | 'canal-tiktok'
  | 'canal-telegram'
  | 'canal-chatweb'
  | 'canal-metaads';

interface ExtraChannelViewProps {
  channelKey: ExtraChannelKey;
  settings: StoreSettings;
  onOpenInbox: () => void;
  onOpenSellerFlow: () => void;
}

const FAQS_BY_CHANNEL: Record<'instagram' | 'messenger', Array<{ q: string; a: string }>> = {
  instagram: [
    {
      q: '¿Necesito cuenta profesional de Instagram?',
      a: 'Sí. Tu cuenta de Instagram debe estar configurada como Empresa o Creador y conectada a una Página de Facebook administrada por ti.',
    },
    {
      q: '¿Puedo seguir respondiendo manualmente desde la app de Instagram?',
      a: 'Sí. Todas tus conversaciones permanecen sincronizadas: lo que responda Maya o tu equipo desde LIDINI se reflejará en Instagram al instante.',
    },
    {
      q: '¿También responde comentarios y menciones en historias?',
      a: 'Sí, puedes activar respuestas automáticas a comentarios y DMs desde Vendedor → Comentarios.',
    },
  ],
  messenger: [
    {
      q: '¿Cuántas páginas de Facebook puedo vincular?',
      a: 'Puedes conectar una Página de Facebook principal por tienda. Si deseas cambiar de página, primero desconecta la actual.',
    },
    {
      q: '¿Qué rol necesito en Facebook?',
      a: 'Debes tener acceso de administrador en la Página de Facebook correspondiente para autorizar permisos de mensajes.',
    },
  ],
};

export const ExtraChannelView: React.FC<ExtraChannelViewProps> = ({
  channelKey,
  settings,
  onOpenInbox,
  onOpenSellerFlow,
}) => {
  const slug = settings.username || 'tutienda';
  const [wsBundle, setWsBundle] = useState(() => loadWorkspaceConfig(settings.username));

  // Shared UI states
  const [faqOpen, setFaqOpen] = useState(false);
  const [tutorialModalOpen, setTutorialModalOpen] = useState(false);
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [connectAccountInput, setConnectAccountInput] = useState('');

  // TikTok extra state
  const [tiktokHintMode, setTiktokHintMode] = useState<'none' | 'no' | 'unsure'>('none');

  // Telegram state
  const [telegramToken, setTelegramToken] = useState(
    wsBundle.integrations.extraChannels.telegram.handle || ''
  );
  const [showTelegramToken, setShowTelegramToken] = useState(false);

  // Chat web modals & state
  const chatWeb = wsBundle.integrations.extraChannels.chatweb;
  const defaultDomain = `https://store.lidini.com/${slug}`;
  const currentDomains = chatWeb.domains?.length ? chatWeb.domains : [defaultDomain];
  const currentWidgetKey = chatWeb.widgetKey || `wk_live_${slug.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'lidini'}_9xK2pQrM`;
  const currentLang = chatWeb.language || 'es';
  const currentColor = chatWeb.widgetColor || '#164e43';
  const currentPosition = chatWeb.buttonPosition || 'right';
  const currentQuestions = chatWeb.suggestedQuestions?.length
    ? chatWeb.suggestedQuestions
    : ['¿Qué productos tienen?', '¿Cuánto cuesta el envío?', '¿Dónde están ubicados?'];

  const [chatDomainsModalOpen, setChatDomainsModalOpen] = useState(false);
  const [draftDomains, setDraftDomains] = useState<string[]>(currentDomains);
  const [newDomainInput, setNewDomainInput] = useState('');

  const [chatAppearanceModalOpen, setChatAppearanceModalOpen] = useState(false);
  const [draftGreeting, setDraftGreeting] = useState(
    chatWeb.welcomeText || '¡Hola! ¿En qué te ayudo?'
  );
  const [draftQuestions, setDraftQuestions] = useState<string[]>(currentQuestions);
  const [newQuestionInput, setNewQuestionInput] = useState('');
  const [draftColor, setDraftColor] = useState(currentColor);
  const [draftPosition, setDraftPosition] = useState<'left' | 'right'>(currentPosition);
  const [draftLanguage, setDraftLanguage] = useState<'es' | 'en' | 'pt'>(currentLang);

  const [chatInstallModalOpen, setChatInstallModalOpen] = useState(false);
  const [installPlatform, setInstallPlatform] = useState<
    'shopify' | 'wordpress' | 'wix' | 'tiendanube' | 'html'
  >('html');
  const [showCspDetails, setShowCspDetails] = useState(false);

  // Meta Ads state
  const [metaAdsTab, setMetaAdsTab] = useState<'measure' | 'events'>('measure');
  const [metaAdAccountInput, setMetaAdAccountInput] = useState(
    wsBundle.integrations.metaAds.adAccountId || ''
  );
  const [metaPixelInput, setMetaPixelInput] = useState(
    wsBundle.integrations.metaAds.pixelId || ''
  );
  const [capiEnabled, setCapiEnabled] = useState(wsBundle.integrations.metaAds.capiEnabled);

  const updateChannel = (
    key: 'instagram' | 'messenger' | 'tiktok' | 'telegram' | 'chatweb' | 'metaads',
    patch: Partial<(typeof wsBundle.integrations.extraChannels)['chatweb']>,
    toastMessage?: string
  ) => {
    const nextIntegrations = {
      ...wsBundle.integrations,
      extraChannels: {
        ...wsBundle.integrations.extraChannels,
        [key]: {
          ...wsBundle.integrations.extraChannels[key],
          ...patch,
        },
      },
    };
    setWsBundle((prev) => ({ ...prev, integrations: nextIntegrations }));
    saveWorkspaceConfigSection(settings.username, 'integrations', nextIntegrations);
    if (toastMessage) notifyAction(toastMessage, 'success');
  };

  const updateMetaAds = (
    patch: Partial<typeof wsBundle.integrations.metaAds>,
    toastMessage?: string
  ) => {
    const nextIntegrations = {
      ...wsBundle.integrations,
      metaAds: {
        ...wsBundle.integrations.metaAds,
        ...patch,
      },
    };
    setWsBundle((prev) => ({ ...prev, integrations: nextIntegrations }));
    saveWorkspaceConfigSection(settings.username, 'integrations', nextIntegrations);
    if (toastMessage) notifyAction(toastMessage, 'success');
  };

  /* ==========================================================================
     1. INSTAGRAM & MESSENGER (matching screenshots 025142 & 025154)
     ========================================================================== */
  if (channelKey === 'canal-instagram' || channelKey === 'canal-messenger') {
    const isIg = channelKey === 'canal-instagram';
    const keyName = isIg ? 'instagram' : 'messenger';
    const chState = wsBundle.integrations.extraChannels[keyName];
    const faqs = FAQS_BY_CHANNEL[keyName];

    return (
      <div className="w-full max-w-[960px] mx-auto px-4 sm:px-6 pt-5 pb-14 space-y-5">
        {/* Hero Card */}
        <div className="rounded-2xl bg-[#f7f7f5] border border-slate-200/80 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-4 max-w-xl">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-[22px] sm:text-[24px] font-bold text-slate-900 tracking-tight">
                  {chState.connected
                    ? isIg
                      ? 'Instagram conectado'
                      : 'Messenger conectado'
                    : isIg
                      ? 'Conecta tu Instagram'
                      : 'Conecta tu Messenger'}
                </h1>
                {chState.connected && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11.5px] font-semibold">
                    Activo {chState.handle ? `· ${chState.handle}` : ''}
                  </span>
                )}
              </div>
              <p className="text-[14px] text-slate-600 leading-relaxed">
                {isIg
                  ? 'Recibe mensajes de Instagram en LIDINI y deja que tu vendedor IA cierre ventas automáticamente.'
                  : 'Recibe mensajes de Messenger en LIDINI y deja que tu vendedor IA cierre ventas automáticamente.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {!chState.connected ? (
                <button
                  type="button"
                  onClick={() => {
                    setConnectAccountInput(chState.handle || '');
                    setConnectModalOpen(true);
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13.5px] font-semibold transition-colors shadow-xs cursor-pointer"
                >
                  {isIg ? 'Conectar Instagram' : 'Conectar Messenger'}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onOpenInbox}
                    className="px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13.5px] font-semibold transition-colors shadow-xs cursor-pointer"
                  >
                    Ir a Conversaciones
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateChannel(keyName, { connected: false }, `${isIg ? 'Instagram' : 'Messenger'} desconectado`)
                    }
                    className="px-4 py-2.5 rounded-xl bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 text-[13px] font-semibold cursor-pointer"
                  >
                    Desconectar
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setSupportModalOpen(true)}
                className="px-5 py-2.5 rounded-xl bg-white border border-slate-200/90 hover:bg-slate-50 text-slate-800 text-[13.5px] font-semibold transition-colors cursor-pointer"
              >
                Contactar soporte
              </button>
            </div>
          </div>

          <div
            className={`w-16 h-16 rounded-2xl flex items-center justify-center shrink-0 shadow-sm ${
              isIg
                ? 'bg-gradient-to-tr from-amber-500 via-rose-500 to-fuchsia-600 text-white'
                : 'bg-[#0084ff] text-white'
            }`}
          >
            {isIg ? (
              <IoLogoInstagram className="w-9 h-9" />
            ) : (
              <MenuMessengerIcon className="w-9 h-9" />
            )}
          </div>
        </div>

        {/* Instagram Video Tutorial Banner */}
        {isIg && (
          <button
            type="button"
            onClick={() => setTutorialModalOpen(true)}
            className="w-full rounded-2xl bg-amber-50/75 hover:bg-amber-50 border border-amber-200/80 px-5 py-4 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="w-10 h-10 rounded-full bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-2xs">
                <svg className="w-4 h-4 ml-0.5" viewBox="0 0 16 16" fill="currentColor">
                  <path d="M4.5 2.8a.6.6 0 0 1 .9-.52l8 4.9a.6.6 0 0 1 0 1.04l-8 4.9a.6.6 0 0 1-.9-.52V2.8Z" />
                </svg>
              </span>
              <div className="min-w-0">
                <p className="text-[14px] font-bold text-slate-900">
                  Aprende a conectar Instagram en 2 minutos
                </p>
                <p className="text-[12.5px] text-slate-500">Video tutorial paso a paso</p>
              </div>
            </div>
            <IoOpenOutline className="w-4.5 h-4.5 text-slate-500 shrink-0" />
          </button>
        )}

        {/* Steps Card */}
        <div className="rounded-2xl bg-[#f7f7f5] border border-slate-200/80 p-6 sm:p-7 space-y-6">
          <h2 className="text-[15.5px] font-bold text-slate-900">Pasos para conectar</h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {isIg ? (
              <>
                <div className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-full bg-[#164e43] text-white text-[12.5px] font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <div>
                    <p className="text-[13.5px] font-bold text-slate-900">Haz clic en "Conectar"</p>
                    <p className="text-[12.5px] text-slate-500 mt-1 leading-relaxed">
                      Se abrirá una ventana segura para autorizar tu cuenta.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-full bg-[#164e43] text-white text-[12.5px] font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <div>
                    <p className="text-[13.5px] font-bold text-slate-900">Autoriza los permisos</p>
                    <p className="text-[12.5px] text-slate-500 mt-1 leading-relaxed">
                      Mensajes, comentarios e info básica.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-full bg-[#164e43] text-white text-[12.5px] font-bold flex items-center justify-center shrink-0">
                    3
                  </span>
                  <div>
                    <p className="text-[13.5px] font-bold text-slate-900">¡Listo!</p>
                    <p className="text-[12.5px] text-slate-500 mt-1 leading-relaxed">
                      Los mensajes llegarán a tu sección de conversaciones de LIDINI.
                    </p>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-full bg-[#164e43] text-white text-[12.5px] font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <div>
                    <p className="text-[13.5px] font-bold text-slate-900">Haz clic en "Conectar"</p>
                    <p className="text-[12.5px] text-slate-500 mt-1 leading-relaxed">
                      Se abrirá Facebook. Marca solo la página que vas a conectar: puedes conectar una por cuenta.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-full bg-[#164e43] text-white text-[12.5px] font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <div>
                    <p className="text-[13.5px] font-bold text-slate-900">Selecciona tu página</p>
                    <p className="text-[12.5px] text-slate-500 mt-1 leading-relaxed">
                      Si autorizaste más de una, elige aquí cuál. Solo esa recibirá respuestas de tu vendedor IA.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-full bg-[#164e43] text-white text-[12.5px] font-bold flex items-center justify-center shrink-0">
                    3
                  </span>
                  <div>
                    <p className="text-[13.5px] font-bold text-slate-900">¡Listo!</p>
                    <p className="text-[12.5px] text-slate-500 mt-1 leading-relaxed">
                      Los mensajes de Messenger llegarán a tu sección de conversaciones de LIDINI.
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200/80 flex items-center gap-2 text-[12.5px] text-slate-500">
            <span className="text-amber-500">💡</span>
            <span>
              {isIg
                ? 'Nota: podrás seguir viendo tus conversaciones y responderlas desde Instagram directamente.'
                : 'Nota: necesitas ser administrador de la Página de Facebook que conectas. Para cambiar de página, desconecta primero la actual.'}
            </span>
          </div>
        </div>

        {/* FAQ Accordion */}
        <div className="rounded-2xl bg-[#f7f7f5] border border-slate-200/80 overflow-hidden">
          <button
            type="button"
            onClick={() => setFaqOpen((v) => !v)}
            className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left cursor-pointer hover:bg-slate-100/50 transition-colors"
          >
            <span className="text-[15px] font-bold text-slate-900">Preguntas frecuentes</span>
            {faqOpen ? (
              <IoChevronUpOutline className="w-4.5 h-4.5 text-slate-500" />
            ) : (
              <IoChevronDownOutline className="w-4.5 h-4.5 text-slate-500" />
            )}
          </button>
          {faqOpen && (
            <div className="px-6 pb-5 space-y-3 border-t border-slate-200/70 pt-4">
              {faqs.map((item, idx) => (
                <div key={idx} className="rounded-xl bg-white border border-slate-200/70 p-3.5">
                  <p className="text-[13px] font-bold text-slate-900">{item.q}</p>
                  <p className="text-[12.5px] text-slate-600 mt-1 leading-relaxed">{item.a}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Connect Account Modal */}
        {connectModalOpen &&
          createPortal(
            <div
              className="fixed inset-0 z-[150] bg-slate-900/45 flex items-center justify-center p-4"
              onClick={() => setConnectModalOpen(false)}
            >
              <div
                className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4 animate-scale-in"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-[16px] font-bold text-slate-900">
                    {isIg ? 'Vincular cuenta de Instagram' : 'Vincular Página de Facebook'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setConnectModalOpen(false)}
                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <IoCloseOutline className="w-5 h-5" />
                  </button>
                </div>
                <div>
                  <label className="block text-[12.5px] font-semibold text-slate-800 mb-1.5">
                    {isIg ? 'Usuario de Instagram (@cuenta)' : 'Nombre de tu Página de Facebook'}
                  </label>
                  <input
                    type="text"
                    value={connectAccountInput}
                    onChange={(e) => setConnectAccountInput(e.target.value)}
                    placeholder={isIg ? '@mitienda.pe' : 'Mi Tienda Oficial'}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setConnectModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-[12.5px] font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!connectAccountInput.trim()) return;
                      updateChannel(
                        keyName,
                        { connected: true, handle: connectAccountInput.trim(), autoReply: true },
                        `${isIg ? 'Instagram' : 'Messenger'} conectado correctamente`
                      );
                      setConnectModalOpen(false);
                    }}
                    className="px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[12.5px] font-semibold cursor-pointer"
                  >
                    Confirmar conexión
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}

        {/* Tutorial & Support Modals */}
        {(tutorialModalOpen || supportModalOpen) &&
          createPortal(
            <div
              className="fixed inset-0 z-[150] bg-slate-900/45 flex items-center justify-center p-4"
              onClick={() => {
                setTutorialModalOpen(false);
                setSupportModalOpen(false);
              }}
            >
              <div
                className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-3 animate-scale-in"
                onClick={(e) => e.stopPropagation()}
              >
                <h3 className="text-[16px] font-bold text-slate-900">
                  {tutorialModalOpen
                    ? 'Cómo conectar Instagram en 2 minutos'
                    : 'Soporte de conexión de canales'}
                </h3>
                <p className="text-[13px] text-slate-600 leading-relaxed">
                  {tutorialModalOpen
                    ? '1. Cambia tu cuenta a Profesional en Instagram. 2. Vincúlala a tu Página de Facebook. 3. Presiona "Conectar Instagram" arriba y acepta permisos de mensajes.'
                    : 'Si tienes inconvenientes con permisos de Meta Business, asegúrate de ser administrador de la página y contáctanos desde tu centro de ayuda LIDINI.'}
                </p>
                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTutorialModalOpen(false);
                      setSupportModalOpen(false);
                    }}
                    className="px-4 py-2 rounded-xl bg-[#164e43] text-white text-[12.5px] font-semibold cursor-pointer"
                  >
                    Entendido
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}
      </div>
    );
  }

  /* ==========================================================================
     2. TIKTOK (matching screenshot 025205)
     ========================================================================== */
  if (channelKey === 'canal-tiktok') {
    const ttState = wsBundle.integrations.extraChannels.tiktok;
    return (
      <div className="w-full max-w-[960px] mx-auto px-4 sm:px-6 pt-5 pb-14 space-y-5">
        <div className="rounded-2xl bg-white border border-slate-200/85 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-4 max-w-xl">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5">
                <h1 className="text-[22px] sm:text-[24px] font-bold text-slate-900 tracking-tight">
                  {ttState.connected ? 'TikTok conectado' : 'Conecta tu TikTok'}
                </h1>
                {ttState.connected && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11.5px] font-semibold">
                    Activo {ttState.handle ? `· ${ttState.handle}` : ''}
                  </span>
                )}
              </div>
              <p className="text-[14px] text-slate-600 leading-relaxed">
                Recibe los mensajes directos de TikTok en LIDINI y deja que tu vendedor IA atienda a tus clientes.
              </p>
            </div>

            {!ttState.connected ? (
              <div className="space-y-2.5">
                <p className="text-[13.5px] font-bold text-slate-900">
                  ¿Tu TikTok es cuenta de empresa?
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setConnectAccountInput(ttState.handle || '');
                      setConnectModalOpen(true);
                    }}
                    className="px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13.5px] font-semibold cursor-pointer shadow-xs"
                  >
                    Sí, conectar
                  </button>
                  <button
                    type="button"
                    onClick={() => setTiktokHintMode('no')}
                    className={`px-5 py-2.5 rounded-xl border text-[13.5px] font-semibold cursor-pointer ${
                      tiktokHintMode === 'no'
                        ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                        : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    No
                  </button>
                  <button
                    type="button"
                    onClick={() => setTiktokHintMode('unsure')}
                    className={`px-5 py-2.5 rounded-xl border text-[13.5px] font-semibold cursor-pointer ${
                      tiktokHintMode === 'unsure'
                        ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                        : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    No sé
                  </button>
                </div>

                {tiktokHintMode !== 'none' && (
                  <div className="mt-2 rounded-xl bg-amber-50 border border-amber-200/80 p-3.5 text-[12.5px] text-amber-900">
                    {tiktokHintMode === 'no'
                      ? 'Para habilitar mensajería en TikTok: entra a Perfil → Menú (☰) → Ajustes y privacidad → Cuenta → Cambiar a cuenta de Empresa.'
                      : 'Verifica en Ajustes y privacidad → Cuenta en tu app de TikTok: si ves "Centro de empresas" en tu menú, ¡ya eres cuenta de empresa!'}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={onOpenInbox}
                  className="px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13.5px] font-semibold cursor-pointer"
                >
                  Ir a Conversaciones
                </button>
                <button
                  type="button"
                  onClick={() => updateChannel('tiktok', { connected: false }, 'TikTok desconectado')}
                  className="px-4 py-2.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-[13px] font-semibold cursor-pointer"
                >
                  Desconectar
                </button>
              </div>
            )}
          </div>

          <div className="w-16 h-16 rounded-2xl bg-slate-950 text-white flex items-center justify-center shrink-0 shadow-sm">
            <IoLogoTiktok className="w-9 h-9" />
          </div>
        </div>

        {/* 4 Steps Card */}
        <div className="rounded-2xl bg-white border border-slate-200/85 p-6 sm:p-7 space-y-5">
          <h2 className="text-[15.5px] font-bold text-slate-900">Pasos para conectar</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                n: 1,
                title: 'Haz clic en "Sí, conectar"',
                desc: 'Se abrirá una ventana segura para autorizar tu cuenta de TikTok.',
              },
              {
                n: 2,
                title: 'Autoriza los permisos',
                desc: 'Acepta el acceso a los mensajes directos de tu cuenta.',
              },
              {
                n: 3,
                title: 'Permite mensajes de todos',
                desc: 'En TikTok: Configuración y privacidad → Privacidad → Mensajes directos → "Todos".',
              },
              {
                n: 4,
                title: '¡Listo!',
                desc: 'Vuelve a esta página: la conexión se confirma sola.',
              },
            ].map((s) => (
              <div key={s.n} className="flex items-start gap-2.5">
                <span className="w-7 h-7 rounded-full bg-[#164e43] text-white text-[12px] font-bold flex items-center justify-center shrink-0">
                  {s.n}
                </span>
                <div>
                  <p className="text-[13px] font-bold text-slate-900">{s.title}</p>
                  <p className="text-[12px] text-slate-500 mt-1 leading-relaxed">{s.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {connectModalOpen &&
          createPortal(
            <div
              className="fixed inset-0 z-[150] bg-slate-900/45 flex items-center justify-center p-4"
              onClick={() => setConnectModalOpen(false)}
            >
              <div
                className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4 animate-scale-in"
                onClick={(e) => e.stopPropagation()}
              >
                <h3 className="text-[16px] font-bold text-slate-900">Conectar cuenta TikTok</h3>
                <div>
                  <label className="block text-[12.5px] font-semibold text-slate-800 mb-1.5">
                    Usuario de TikTok (@empresa)
                  </label>
                  <input
                    type="text"
                    value={connectAccountInput}
                    onChange={(e) => setConnectAccountInput(e.target.value)}
                    placeholder="@mitienda_pe"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConnectModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-[12.5px] font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!connectAccountInput.trim()) return;
                      updateChannel(
                        'tiktok',
                        { connected: true, handle: connectAccountInput.trim(), autoReply: true },
                        'Cuenta de TikTok conectada'
                      );
                      setConnectModalOpen(false);
                    }}
                    className="px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[12.5px] font-semibold cursor-pointer"
                  >
                    Autorizar TikTok
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}
      </div>
    );
  }

  /* ==========================================================================
     3. TELEGRAM (matching screenshot 025126)
     ========================================================================== */
  if (channelKey === 'canal-telegram') {
    const tgState = wsBundle.integrations.extraChannels.telegram;
    return (
      <div className="w-full max-w-[960px] mx-auto px-4 sm:px-6 pt-5 pb-14">
        <div className="rounded-2xl bg-white border border-slate-200/85 p-6 sm:p-8 space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-[22px] sm:text-[24px] font-bold text-slate-900 tracking-tight">
                  Conecta tu bot de Telegram
                </h1>
                {tgState.connected && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11.5px] font-semibold">
                    Bot activo
                  </span>
                )}
              </div>
              <p className="text-[14px] text-slate-600 mt-1">
                Recibe los mensajes de tu bot de Telegram en LIDINI y deja que tu vendedor IA atienda a tus clientes.
              </p>
            </div>
            <IoPaperPlaneOutline className="w-10 h-10 text-[#164e43] shrink-0" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
            <div className="flex items-start gap-3">
              <span className="w-7 h-7 rounded-full bg-[#164e43] text-white text-[12.5px] font-bold flex items-center justify-center shrink-0">
                1
              </span>
              <div>
                <p className="text-[13.5px] font-bold text-slate-900">Abre @BotFather</p>
                <p className="text-[12.5px] text-slate-500 mt-1 leading-relaxed">
                  En Telegram, busca @BotFather (con la insignia azul) y envíale <code className="font-mono text-slate-700">/newbot</code>.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <span className="w-7 h-7 rounded-full bg-[#164e43] text-white text-[12.5px] font-bold flex items-center justify-center shrink-0">
                2
              </span>
              <div>
                <p className="text-[13.5px] font-bold text-slate-900">Ponle nombre</p>
                <p className="text-[12.5px] text-slate-500 mt-1 leading-relaxed">
                  Elige un nombre y un usuario que termine en "bot", por ejemplo <code className="font-mono text-slate-700">tutienda_bot</code>.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <span className="w-7 h-7 rounded-full bg-[#164e43] text-white text-[12.5px] font-bold flex items-center justify-center shrink-0">
                3
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-bold text-slate-900">Copia el token</p>
                <p className="text-[12.5px] text-slate-500 mt-1 leading-relaxed">
                  Es la línea con números, dos puntos y letras, como esta:
                </p>
                <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-1.5">
                  <p className="text-[11px] text-slate-500">Use this token to access the HTTP API:</p>
                  <div className="px-2.5 py-1.5 rounded-lg bg-[#ecfdf5] border border-emerald-300/80 font-mono text-[11px] text-[#164e43] break-all">
                    7212345678:AAH4kQ9xZr2Lw8vBpN3tYcE6mJdF0sUqG1o
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-5 space-y-3">
            <label className="block text-[13px] font-bold text-slate-900">Token del bot</label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1 flex items-center">
                <input
                  type={showTelegramToken ? 'text' : 'password'}
                  value={telegramToken}
                  onChange={(e) => setTelegramToken(e.target.value)}
                  placeholder="Ej: 7212345678:AAH4kQ9x..."
                  className="w-full px-4 py-2.5 pr-20 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#164e43] outline-none text-[13.5px] font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowTelegramToken((v) => !v)}
                  className="absolute right-3 inline-flex items-center gap-1 text-[12px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  {showTelegramToken ? (
                    <>
                      <IoEyeOffOutline className="w-4 h-4" />
                      <span>Ocultar</span>
                    </>
                  ) : (
                    <>
                      <IoEyeOutline className="w-4 h-4" />
                      <span>Mostrar</span>
                    </>
                  )}
                </button>
              </div>
              <button
                type="button"
                disabled={!telegramToken.trim()}
                onClick={() =>
                  updateChannel(
                    'telegram',
                    { connected: true, handle: telegramToken.trim(), autoReply: true },
                    'Bot de Telegram conectado con éxito'
                  )
                }
                className="px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-45 text-white text-[13.5px] font-semibold cursor-pointer shrink-0"
              >
                {tgState.connected ? 'Actualizar bot' : 'Conectar bot'}
              </button>
              {tgState.connected && (
                <button
                  type="button"
                  onClick={() => {
                    setTelegramToken('');
                    updateChannel('telegram', { connected: false, handle: '' }, 'Bot de Telegram desconectado');
                  }}
                  className="px-4 py-2.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-[13px] font-semibold cursor-pointer shrink-0"
                >
                  Desconectar
                </button>
              )}
            </div>

            <p className="text-[12px] text-slate-500">
              Solo lo usamos para conectar tu bot. Nuestro proveedor lo guarda de forma segura y deja de usarlo cuando desconectas.
            </p>

            <div className="rounded-xl bg-amber-50 border border-amber-200/75 px-4 py-3 text-[12.5px] text-amber-900">
              Si este bot ya está conectado a otra herramienta, dejará de funcionar allí.
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ==========================================================================
     4. CHAT WEB (matching screenshots 025217, 025306, 025325, 025347)
     ========================================================================== */
  if (channelKey === 'canal-chatweb') {
    const widgetSnippet = `<script async src="https://chat.lidini.com/v1/loader.js" data-widget="${currentWidgetKey}" data-lang="${currentLang}"></script>`;

    return (
      <div className="w-full max-w-[1040px] mx-auto px-4 sm:px-6 pt-5 pb-14 space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-[22px] sm:text-[24px] font-bold text-slate-900 tracking-tight">
                Chat web
              </h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold ${
                  chatWeb.connected
                    ? 'bg-[#ecfdf5] text-[#164e43]'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {chatWeb.connected ? 'Activo' : 'Inactivo'}
              </span>
            </div>
            <p className="text-[13px] text-slate-500 mt-0.5">
              {chatWeb.autoReply ? 'Listo para recibir visitas' : 'Aún no instalado'}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[13.5px] font-medium text-slate-700">Chat encendido</span>
            <button
              type="button"
              onClick={() =>
                updateChannel(
                  'chatweb',
                  { connected: !chatWeb.connected },
                  !chatWeb.connected ? 'Chat web encendido' : 'Chat web apagado'
                )
              }
              className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                chatWeb.connected ? 'bg-[#164e43]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  chatWeb.connected ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        {/* 2-Column Main Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Card: Estado por dirección */}
          <div className="lg:col-span-6 rounded-2xl bg-white border border-slate-200/85 p-6 space-y-4">
            <h2 className="text-[15.5px] font-bold text-slate-900">Estado por dirección</h2>
            <div className="space-y-2.5">
              {currentDomains.map((dom) => (
                <div
                  key={dom}
                  className="rounded-xl border border-slate-200/85 px-4 py-3 flex items-center justify-between gap-3"
                >
                  <span className="font-mono text-[12.5px] text-slate-800 truncate">{dom}</span>
                  <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 text-[11.5px] font-semibold shrink-0">
                    Esperando la primera visita
                  </span>
                </div>
              ))}
            </div>
            <p className="text-[12.5px] text-slate-500">
              Abre el chat en tu sitio para detectarlo.
            </p>
          </div>

          {/* Right Card: Settings + Code Snippet */}
          <div className="lg:col-span-6 rounded-2xl bg-white border border-slate-200/85 p-6 space-y-4">
            <div className="divide-y divide-slate-100">
              <div className="pb-3.5 flex items-center justify-between gap-3">
                <span className="text-[14px] font-semibold text-slate-900">Direcciones</span>
                <button
                  type="button"
                  onClick={() => {
                    setDraftDomains(currentDomains);
                    setChatDomainsModalOpen(true);
                  }}
                  className="text-[13.5px] font-semibold text-slate-800 hover:text-[#164e43] cursor-pointer"
                >
                  Editar ({currentDomains.length})
                </button>
              </div>
              <div className="py-3.5 flex items-center justify-between gap-3">
                <span className="text-[14px] font-semibold text-slate-900">Apariencia</span>
                <button
                  type="button"
                  onClick={() => {
                    setDraftGreeting(chatWeb.welcomeText || '¡Hola! ¿En qué te ayudo?');
                    setDraftQuestions(currentQuestions);
                    setDraftColor(currentColor);
                    setDraftPosition(currentPosition);
                    setDraftLanguage(currentLang);
                    setChatAppearanceModalOpen(true);
                  }}
                  className="text-[13.5px] font-semibold text-slate-800 hover:text-[#164e43] cursor-pointer"
                >
                  Editar
                </button>
              </div>
              <div className="py-3.5 flex items-center justify-between gap-3">
                <span className="text-[14px] font-semibold text-slate-900">Instalación</span>
                <button
                  type="button"
                  onClick={() => setChatInstallModalOpen(true)}
                  className="text-[13.5px] font-semibold text-slate-800 hover:text-[#164e43] cursor-pointer"
                >
                  Ver pasos
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-3">
              <p className="text-[14px] font-bold text-slate-900">Código del chat</p>
              <pre className="p-3.5 rounded-xl bg-slate-100/90 border border-slate-200/70 font-mono text-[11.5px] text-slate-800 whitespace-pre-wrap break-all leading-relaxed">
                {widgetSnippet}
              </pre>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(widgetSnippet).catch(() => {});
                    notifyAction('Código del chat copiado', 'success');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer"
                >
                  Copiar código
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const rand = Math.random().toString(36).slice(2, 10);
                    updateChannel(
                      'chatweb',
                      { widgetKey: `wk_live_${slug.slice(0, 6)}_${rand}` },
                      'Se generó un código de widget nuevo'
                    );
                  }}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-[13px] font-semibold cursor-pointer"
                >
                  Generar código nuevo
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() =>
                  updateChannel(
                    'chatweb',
                    { connected: false, domains: [defaultDomain] },
                    'Chat web desactivado'
                  )
                }
                className="text-[13.5px] font-semibold text-rose-700 hover:text-rose-800 cursor-pointer"
              >
                Eliminar chat web
              </button>
            </div>
          </div>
        </div>

        {/* MODAL 1: ¿Dónde va a vivir tu chat? (025325) */}
        {chatDomainsModalOpen &&
          createPortal(
            <div
              className="fixed inset-0 z-[150] bg-slate-900/45 flex items-center justify-center p-4"
              onClick={() => setChatDomainsModalOpen(false)}
            >
              <div
                className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-5 animate-scale-in"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-[17px] font-bold text-slate-900">¿Dónde va a vivir tu chat?</h3>
                    <p className="text-[13px] text-slate-500 mt-0.5">
                      El chat solo se abre en las direcciones de esta lista.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setChatDomainsModalOpen(false)}
                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <IoCloseOutline className="w-5 h-5" />
                  </button>
                </div>

                <div>
                  <label className="block text-[12.5px] font-semibold text-slate-800 mb-1.5">
                    Dirección de tu sitio
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newDomainInput}
                      onChange={(e) => setNewDomainInput(e.target.value)}
                      placeholder="Ej: https://www.tutienda.com"
                      className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-[#164e43] outline-none text-[13px]"
                    />
                    <button
                      type="button"
                      disabled={!newDomainInput.trim() || draftDomains.length >= 20}
                      onClick={() => {
                        const clean = newDomainInput.trim();
                        if (!clean || draftDomains.includes(clean)) return;
                        setDraftDomains((d) => [...d, clean]);
                        setNewDomainInput('');
                      }}
                      className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 text-[13px] font-semibold cursor-pointer"
                    >
                      Agregar
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-[12.5px] font-semibold text-slate-800">En tu lista</p>
                  <div className="flex flex-wrap gap-2">
                    {draftDomains.map((dom) => (
                      <span
                        key={dom}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#ecfdf5] text-[#164e43] font-mono text-[12px] font-medium"
                      >
                        <span>{dom}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftDomains((d) => d.filter((item) => item !== dom))
                          }
                          className="text-[#164e43] hover:opacity-75 cursor-pointer"
                        >
                          <IoCloseOutline className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-[12.5px] font-semibold text-slate-800">Sugeridas para ti</p>
                  <button
                    type="button"
                    onClick={() => {
                      const suggested = `https://www.store.lidini.com/${slug}`;
                      if (!draftDomains.includes(suggested)) {
                        setDraftDomains((d) => [...d, suggested]);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 font-mono text-[12px] text-slate-700 cursor-pointer"
                  >
                    + https://www.store.lidini.com/{slug}
                  </button>
                  <p className="text-[12px] text-slate-400">
                    Agrega también la versión con y sin www. · {draftDomains.length} de 20 direcciones
                  </p>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setChatDomainsModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-[13px] font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      updateChannel(
                        'chatweb',
                        { domains: draftDomains.length ? draftDomains : [defaultDomain] },
                        'Direcciones permitidas guardadas'
                      );
                      setChatDomainsModalOpen(false);
                    }}
                    className="px-5 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer"
                  >
                    Guardar
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}

        {/* MODAL 2: Apariencia con Vista previa en vivo (025306) */}
        {chatAppearanceModalOpen &&
          createPortal(
            <div
              className="fixed inset-0 z-[150] bg-slate-900/45 flex items-center justify-center p-4"
              onClick={() => setChatAppearanceModalOpen(false)}
            >
              <div
                className="w-full max-w-4xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-5 animate-scale-in"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-[17px] font-bold text-slate-900">Apariencia</h3>
                    <p className="text-[13px] text-slate-500 mt-0.5">
                      Los cambios llegan a tu sitio en menos de un minuto.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setChatAppearanceModalOpen(false)}
                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <IoCloseOutline className="w-5 h-5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Left Form */}
                  <div className="lg:col-span-7 space-y-4">
                    <div>
                      <label className="block text-[13px] font-semibold text-slate-800 mb-1.5">
                        Saludo
                      </label>
                      <textarea
                        rows={3}
                        value={draftGreeting}
                        onChange={(e) => setDraftGreeting(e.target.value)}
                        placeholder="Ej: ¡Hola! ¿En qué te ayudo?"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-[#164e43] outline-none text-[13px]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center gap-2 mb-1.5">
                        <label className="text-[13px] font-semibold text-slate-800">
                          Preguntas sugeridas
                        </label>
                        <span className="text-[12px] text-slate-400 tabular-nums">
                          {draftQuestions.length} de 5
                        </span>
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newQuestionInput}
                          onChange={(e) => setNewQuestionInput(e.target.value)}
                          placeholder="Ej: ¿Hacen envíos a provincia?"
                          className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 focus:border-[#164e43] outline-none text-[13px]"
                        />
                        <button
                          type="button"
                          disabled={!newQuestionInput.trim() || draftQuestions.length >= 5}
                          onClick={() => {
                            if (!newQuestionInput.trim()) return;
                            setDraftQuestions((q) => [...q, newQuestionInput.trim()]);
                            setNewQuestionInput('');
                          }}
                          className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-45 text-[13px] font-semibold text-slate-700 cursor-pointer"
                        >
                          Agregar
                        </button>
                      </div>
                      {draftQuestions.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {draftQuestions.map((q, idx) => (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-[12px] text-slate-700"
                            >
                              <span>{q}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftQuestions((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="cursor-pointer text-slate-400 hover:text-slate-700"
                              >
                                <IoCloseOutline className="w-3.5 h-3.5" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-[13px] font-semibold text-slate-800 mb-2">
                        Color
                      </label>
                      <div className="flex flex-wrap items-center gap-2.5">
                        {['#164e43', '#1d4ed8', '#047857', '#b45309', '#be123c'].map((col) => (
                          <button
                            key={col}
                            type="button"
                            onClick={() => setDraftColor(col)}
                            style={{ backgroundColor: col }}
                            className={`w-9 h-9 rounded-full cursor-pointer transition-transform ${
                              draftColor === col
                                ? 'ring-2 ring-offset-2 ring-slate-900 scale-105'
                                : ''
                            }`}
                          />
                        ))}
                        <label className="inline-flex items-center gap-2 text-[12.5px] font-medium text-slate-600 cursor-pointer ml-1">
                          <input
                            type="color"
                            value={draftColor}
                            onChange={(e) => setDraftColor(e.target.value)}
                            className="w-8 h-8 rounded-full border border-slate-200 cursor-pointer"
                          />
                          <span>Otro color</span>
                        </label>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[13px] font-semibold text-slate-800 mb-2">
                        Posición del botón
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        {(
                          [
                            ['left', 'Abajo a la izquierda'],
                            ['right', 'Abajo a la derecha'],
                          ] as const
                        ).map(([posKey, label]) => {
                          const selected = draftPosition === posKey;
                          return (
                            <button
                              key={posKey}
                              type="button"
                              onClick={() => setDraftPosition(posKey)}
                              className={`rounded-xl border p-3 text-center space-y-2 cursor-pointer transition-all ${
                                selected
                                  ? 'border-[#164e43] bg-[#ecfdf5]/50 text-[#164e43]'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <div className="h-9 rounded-lg bg-slate-100 relative">
                                <span
                                  style={{ backgroundColor: draftColor }}
                                  className={`w-2.5 h-2.5 rounded-full absolute bottom-1.5 ${
                                    posKey === 'left' ? 'left-2' : 'right-2'
                                  }`}
                                />
                              </div>
                              <p className="text-[12px] font-semibold">{label}</p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[13px] font-semibold text-slate-800 mb-1.5">
                        Idioma
                      </label>
                      <select
                        value={draftLanguage}
                        onChange={(e) =>
                          setDraftLanguage(e.target.value as 'es' | 'en' | 'pt')
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
                      >
                        <option value="es">Español</option>
                        <option value="en">Inglés</option>
                        <option value="pt">Portugués</option>
                      </select>
                    </div>
                  </div>

                  {/* Right Live Preview */}
                  <div className="lg:col-span-5 rounded-2xl border border-slate-200/85 bg-slate-50/70 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13.5px] font-bold text-slate-900">Vista previa</span>
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[11px] font-semibold">
                        Aún no instalado
                      </span>
                    </div>

                    <div className="rounded-2xl bg-white border border-slate-200 shadow-lg overflow-hidden">
                      <div
                        style={{ backgroundColor: draftColor }}
                        className="px-4 py-3 text-white"
                      >
                        <p className="text-[13.5px] font-bold">{slug}</p>
                        <p className="text-[11px] text-white/80">Responde al instante</p>
                      </div>
                      <div className="p-3.5 space-y-2.5 bg-slate-50/40 min-h-[220px]">
                        <div className="max-w-[82%] rounded-2xl bg-slate-100 px-3 py-2 text-[12px] text-slate-800">
                          {draftGreeting || '¡Hola! ¿En qué te ayudo?'}
                        </div>
                        <div className="flex flex-col items-end gap-1.5 pt-1">
                          {draftQuestions.slice(0, 3).map((q, i) => (
                            <span
                              key={i}
                              className="px-3 py-1.5 rounded-2xl bg-white border border-slate-200 text-[11.5px] text-slate-700 shadow-2xs"
                            >
                              {q}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="px-3.5 py-2.5 border-t border-slate-100 text-[12px] text-slate-400">
                        Escribe un mensaje
                      </div>
                    </div>

                    <div
                      className={`flex ${
                        draftPosition === 'left' ? 'justify-start' : 'justify-end'
                      }`}
                    >
                      <span
                        style={{ backgroundColor: draftColor }}
                        className="w-10 h-10 rounded-full shadow-md flex items-center justify-center text-white"
                      >
                        <MenuChatWebIcon className="w-5 h-5" />
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setChatAppearanceModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-[13px] font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      updateChannel(
                        'chatweb',
                        {
                          welcomeText: draftGreeting,
                          suggestedQuestions: draftQuestions,
                          widgetColor: draftColor,
                          buttonPosition: draftPosition,
                          language: draftLanguage,
                        },
                        'Apariencia del Chat web guardada'
                      );
                      setChatAppearanceModalOpen(false);
                    }}
                    className="px-5 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer"
                  >
                    Guardar
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}

        {/* MODAL 3: Instala el chat en tu sitio (025347) */}
        {chatInstallModalOpen &&
          createPortal(
            <div
              className="fixed inset-0 z-[150] bg-slate-900/45 flex items-center justify-center p-4"
              onClick={() => setChatInstallModalOpen(false)}
            >
              <div
                className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-5 animate-scale-in"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-[17px] font-bold text-slate-900">Instala el chat en tu sitio</h3>
                    <p className="text-[13px] text-slate-500 mt-0.5">
                      Elige tu plataforma y sigue los pasos.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setChatInstallModalOpen(false)}
                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <IoCloseOutline className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-2.5">
                  <p className="text-[13px] font-bold text-slate-900">¿Dónde está tu tienda?</p>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {(
                      [
                        ['shopify', 'Shopify'],
                        ['wordpress', 'WordPress'],
                        ['wix', 'Wix'],
                        ['tiendanube', 'Tiendanube'],
                        ['html', 'Otro sitio (HTML)'],
                      ] as const
                    ).map(([id, label]) => {
                      const active = installPlatform === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setInstallPlatform(id)}
                          className={`px-3 py-2.5 rounded-xl border text-[12px] font-semibold cursor-pointer transition-all ${
                            active
                              ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3 text-[13.5px] text-slate-800">
                  <div className="flex items-center gap-3">
                    <span className="w-6 h-6 rounded-full bg-[#164e43] text-white text-[12px] font-bold flex items-center justify-center shrink-0">
                      1
                    </span>
                    <span>Copia tu código.</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-6 h-6 rounded-full bg-[#164e43] text-white text-[12px] font-bold flex items-center justify-center shrink-0">
                      2
                    </span>
                    <span>
                      {installPlatform === 'shopify'
                        ? 'En Shopify Admin ve a Tienda online → Temas → Editar código y abre theme.liquid.'
                        : installPlatform === 'wordpress'
                          ? 'Abre Apariencia → Editor de archivos del tema (footer.php) o usa tu plugin de scripts.'
                          : 'Abre la plantilla que comparten todas las páginas de tu sitio.'}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-6 h-6 rounded-full bg-[#164e43] text-white text-[12px] font-bold flex items-center justify-center shrink-0">
                      3
                    </span>
                    <span>
                      Pega el código justo antes de <code className="font-mono">&lt;/body&gt;</code> y publica los cambios.
                    </span>
                  </div>
                </div>

                <pre className="p-3.5 rounded-xl bg-slate-100 border border-slate-200/80 font-mono text-[12px] text-slate-800 whitespace-pre-wrap break-all">
                  {widgetSnippet}
                </pre>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(widgetSnippet).catch(() => {});
                      notifyAction('Código copiado al portapapeles', 'success');
                    }}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer"
                  >
                    <IoCopyOutline className="w-4 h-4" />
                    <span>Copiar código</span>
                  </button>
                </div>

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowCspDetails((v) => !v)}
                    className="text-[12.5px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    {showCspDetails ? '▾' : '▸'} ¿Tu sitio tiene política de seguridad (CSP)?
                  </button>
                  {showCspDetails && (
                    <p className="mt-2 text-[12px] text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3 font-mono">
                      script-src https://chat.lidini.com; connect-src https://chat.lidini.com;
                    </p>
                  )}
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[12.5px] text-slate-600">
                    <IoHelpCircleOutline className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>¿Te ayuda otra persona con tu tienda? Mándale el código y estos pasos.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const fullGuide = `Instala nuestro Chat web LIDINI (${installPlatform}):\n1. Copia el script:\n${widgetSnippet}\n2. Pégalo antes de </body> y guarda cambios.`;
                      navigator.clipboard?.writeText(fullGuide).catch(() => {});
                      notifyAction('Instrucciones copiadas para enviar', 'success');
                    }}
                    className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-[12.5px] font-semibold text-slate-800 cursor-pointer"
                  >
                    Enviar instrucciones
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}
      </div>
    );
  }

  /* ==========================================================================
     5. META ADS (matching screenshot 025252)
     ========================================================================== */
  const metaAds = wsBundle.integrations.metaAds;

  return (
    <div className="w-full max-w-[960px] mx-auto px-4 sm:px-6 pt-5 pb-14 space-y-5">
      <div className="space-y-3">
        <h1 className="text-[22px] sm:text-[24px] font-bold text-slate-900 tracking-tight">
          Meta Ads
        </h1>

        {/* Segmented Control */}
        <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/70">
          <button
            type="button"
            onClick={() => setMetaAdsTab('measure')}
            className={`px-4 py-1.5 rounded-lg text-[13px] font-semibold transition-all cursor-pointer ${
              metaAdsTab === 'measure'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Mide tus campañas
          </button>
          <button
            type="button"
            onClick={() => setMetaAdsTab('events')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-[13px] font-semibold transition-all cursor-pointer ${
              metaAdsTab === 'events'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Envía eventos</span>
            <span className="px-1.5 py-0.5 rounded-md bg-slate-200/80 text-slate-600 text-[10.5px] font-bold">
              Beta
            </span>
          </button>
        </div>
      </div>

      {metaAdsTab === 'measure' ? (
        <>
          {/* Tutorial Banner */}
          <button
            type="button"
            onClick={() => setTutorialModalOpen(true)}
            className="w-full rounded-2xl bg-white hover:bg-slate-50 border border-slate-200/85 px-5 py-4 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="w-10 h-10 rounded-full bg-[#164e43] text-white flex items-center justify-center shrink-0">
                <svg className="w-4 h-4 ml-0.5" viewBox="0 0 16 16" fill="currentColor">
                  <path d="M4.5 2.8a.6.6 0 0 1 .9-.52l8 4.9a.6.6 0 0 1 0 1.04l-8 4.9a.6.6 0 0 1-.9-.52V2.8Z" />
                </svg>
              </span>
              <div className="min-w-0">
                <p className="text-[14px] font-bold text-slate-900">Cómo medir tus campañas</p>
                <p className="text-[12.5px] text-slate-500">
                  Mira el paso a paso para conectar tu cuenta de anuncios y leer tu ROAS.
                </p>
              </div>
            </div>
            <IoOpenOutline className="w-4.5 h-4.5 text-slate-500 shrink-0" />
          </button>

          {/* Hero Card */}
          <div className="rounded-2xl bg-[#f7f7f5] border border-slate-200/80 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-4 max-w-xl">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-[20px] sm:text-[22px] font-bold text-slate-900 tracking-tight">
                    Mide el rendimiento de tus campañas de Meta Ads a WhatsApp
                  </h2>
                  {metaAds.connected && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11.5px] font-semibold">
                      Conectado {metaAds.adAccountId ? `· ${metaAds.adAccountId}` : ''}
                    </span>
                  )}
                </div>
                <p className="text-[14px] text-slate-600 leading-relaxed">
                  Conecta tu cuenta de anuncios y verás cuánto te devuelve cada campaña: ingresos y ROAS cruzados con los pedidos reales de tu cuenta.
                </p>
              </div>

              {!metaAds.connected ? (
                <button
                  type="button"
                  onClick={() => {
                    setConnectAccountInput(metaAds.adAccountId || '');
                    setConnectModalOpen(true);
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13.5px] font-semibold shadow-xs cursor-pointer"
                >
                  Conectar mi cuenta de anuncios
                </button>
              ) : (
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={onOpenSellerFlow}
                    className="px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13.5px] font-semibold cursor-pointer"
                  >
                    Configurar bienvenida por anuncio
                  </button>
                  <button
                    type="button"
                    onClick={() => updateMetaAds({ connected: false }, 'Cuenta publicitaria desconectada')}
                    className="px-4 py-2.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-[13px] font-semibold cursor-pointer"
                  >
                    Desconectar
                  </button>
                </div>
              )}
            </div>

            <div className="w-16 h-16 rounded-2xl bg-[#0073e6] text-white flex items-center justify-center shrink-0 shadow-sm">
              <MenuMetaAdsIcon className="w-9 h-9" />
            </div>
          </div>

          {/* Cómo funciona */}
          <div className="rounded-2xl bg-[#f7f7f5] border border-slate-200/80 p-6 sm:p-7 space-y-6">
            <h3 className="text-[15.5px] font-bold text-slate-900">Cómo funciona</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  n: 1,
                  title: 'El cliente llega desde tu anuncio',
                  desc: 'Cae directo en tu WhatsApp y tu Vendedor IA lo atiende y le vende.',
                },
                {
                  n: 2,
                  title: 'Cruzamos tu gasto con tus pedidos',
                  desc: 'Tomamos lo que invertiste en Meta y lo comparamos con las ventas registradas en tu cuenta.',
                },
                {
                  n: 3,
                  title: 'Ves qué campaña te devuelve más',
                  desc: 'ROAS, ingresos, costo por venta y ticket promedio, por campaña, conjunto de anuncios y anuncio.',
                },
              ].map((step) => (
                <div key={step.n} className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-full bg-[#164e43] text-white text-[12.5px] font-bold flex items-center justify-center shrink-0">
                    {step.n}
                  </span>
                  <div>
                    <p className="text-[13.5px] font-bold text-slate-900">{step.title}</p>
                    <p className="text-[12.5px] text-slate-500 mt-1 leading-relaxed">{step.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-slate-200/80 flex items-center gap-2 text-[12.5px] text-slate-500">
              <span className="text-amber-500">💡</span>
              <span>No tocamos tus campañas: solo leemos su gasto y sus resultados.</span>
            </div>
          </div>
        </>
      ) : (
        <div className="rounded-2xl bg-white border border-slate-200/85 p-6 sm:p-7 space-y-5">
          <div>
            <h2 className="text-[16px] font-bold text-slate-900">Conversions API (Meta Pixel)</h2>
            <p className="text-[13px] text-slate-500 mt-0.5">
              Envía eventos automáticos de compra confirmada (Purchase) y conversación iniciada (Lead) a Meta.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12.5px] font-semibold text-slate-800 mb-1.5">
                ID de Píxel de Meta
              </label>
              <input
                type="text"
                value={metaPixelInput}
                onChange={(e) => setMetaPixelInput(e.target.value)}
                placeholder="Ej: 109482756192038"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#164e43] outline-none text-[13px]"
              />
            </div>
            <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200/70">
              <div>
                <p className="text-[13.5px] font-semibold text-slate-900">Enviar eventos Purchase</p>
                <p className="text-[12px] text-slate-500">Al confirmar pago en LIDINI</p>
              </div>
              <button
                type="button"
                onClick={() => setCapiEnabled((v) => !v)}
                className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                  capiEnabled ? 'bg-[#164e43]' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    capiEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                updateMetaAds(
                  { pixelId: metaPixelInput.trim(), capiEnabled },
                  'Configuración de eventos Meta guardada'
                )
              }
              className="px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer"
            >
              Guardar eventos
            </button>
          </div>
        </div>
      )}

      {/* Ad Account Connect Modal */}
      {connectModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[150] bg-slate-900/45 flex items-center justify-center p-4"
            onClick={() => setConnectModalOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4 animate-scale-in"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-[16px] font-bold text-slate-900">
                Conectar cuenta publicitaria de Meta
              </h3>
              <div>
                <label className="block text-[12.5px] font-semibold text-slate-800 mb-1.5">
                  ID de cuenta de anuncios
                </label>
                <input
                  type="text"
                  value={metaAdAccountInput}
                  onChange={(e) => setMetaAdAccountInput(e.target.value)}
                  placeholder="act_192837465"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConnectModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-[12.5px] font-semibold text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!metaAdAccountInput.trim()) return;
                    updateMetaAds(
                      { connected: true, adAccountId: metaAdAccountInput.trim() },
                      'Cuenta de Meta Ads conectada'
                    );
                    setConnectModalOpen(false);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  Conectar cuenta
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Tutorial Modal */}
      {tutorialModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[150] bg-slate-900/45 flex items-center justify-center p-4"
            onClick={() => setTutorialModalOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-3 animate-scale-in"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-[16px] font-bold text-slate-900">
                Cómo medir tus campañas de Meta Ads
              </h3>
              <p className="text-[13px] text-slate-600 leading-relaxed">
                Vincula tu ID de cuenta publicitaria (`act_...`) para que LIDINI cruce automáticamente tus pedidos cerrados por Maya con tu gasto diario y calcule tu ROAS real por anuncio.
              </p>
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setTutorialModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[#164e43] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

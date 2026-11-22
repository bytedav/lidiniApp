import React, { useEffect, useRef, useState } from 'react';
import { Product, StoreSettings } from '../types';
import {
  IoAddOutline,
  IoChevronDownOutline,
  IoChevronUpOutline,
  IoCloudUploadOutline,
  IoDocumentTextOutline,
  IoHelpCircleOutline,
  IoImageOutline,
  IoLayersOutline,
  IoLinkOutline,
  IoSwapVerticalOutline,
  IoTrashOutline,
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
import { uploadImageToR2 } from '../services/r2Service';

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
      lastPublishedAt: nextPublished ? new Date().toISOString() : catalogConfig.lastPublishedAt,
    };
    setItems(nextItems);
    setCatalogConfig(nextCfg);
    saveWorkspaceConfigSection(slug, 'visualCatalog', nextCfg);
    const dirty = JSON.stringify(nextItems) !== JSON.stringify(publishedList);
    markSellerDraftDirty(slug, dirty);
    window.setTimeout(() => setSaveState('saved'), 220);
  };

  const handlePublish = async () => {
    const prevPublished = catalogConfig.publishedItems;
    persistDraftItems(items, items);
    markSellerDraftDirty(slug, false);
    const ts = new Date().toISOString();
    const ok = await publishAgentSnapshot(slug, ts, settings.id);
    if (!ok) {
      persistDraftItems(items, prevPublished);
      markSellerDraftDirty(slug, true);
      notifyAction('No se pudo publicar el catálogo visual en el servidor. Inténtalo de nuevo.', 'error');
      return;
    }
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

    for (const file of Array.from(files)) {
      if (expectedType === 'pdf') {
        const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
        if (!isPdf) {
          notifyAction(`"${file.name}" no es un archivo PDF válido.`, 'error');
          continue;
        }
        if (file.size > 10 * 1024 * 1024) {
          notifyAction(`"${file.name}" supera el límite de 10 MB.`, 'error');
          continue;
        }
        const uploadRes = await uploadImageToR2(file, 'catalog');
        if (!uploadRes.success || !uploadRes.url) {
          notifyAction(uploadRes.error || `No se pudo subir "${file.name}".`, 'error');
          continue;
        }
        created.push({
          id: `vc-pdf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'pdf',
          title: file.name,
          url: uploadRes.url,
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
        const uploadRes = await uploadImageToR2(file, 'catalog');
        if (!uploadRes.success || !uploadRes.url) {
          notifyAction(uploadRes.error || `No se pudo subir "${file.name}".`, 'error');
          continue;
        }
        created.push({
          id: `vc-img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'image',
          title: file.name,
          url: uploadRes.url,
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
                    <span>PDF de hasta 10 MB. Imágenes JPG, PNG o WEBP de hasta 5 MB.</span>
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

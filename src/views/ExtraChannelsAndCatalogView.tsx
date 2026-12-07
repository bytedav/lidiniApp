import React, { useEffect, useState } from 'react';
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
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../components/ui/collapsible';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Empty, EmptyHeader, EmptyTitle } from '../components/ui/empty';
import { FileUpload } from '../components/ui/file-upload';
import { Input } from '../components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '../components/ui/input-group';
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover';
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs';
import {
  loadWorkspaceConfig,
  markSellerDraftDirty,
  publishAgentSnapshot,
  saveWorkspaceConfigSection,
  VisualCatalogItem,
  VisualCatalogItemType,
} from '../services/workspaceConfigService';
import { deleteImageFromR2, uploadImageToR2 } from '../services/r2Service';
import { resolveStorePermissions } from '../utils/rolePermissions';

interface CatalogoVisualViewProps {
  products: Product[];
  categories: string[];
  settings: StoreSettings;
  onBackToProducts: () => void;
  onOpenMiWeb: () => void;
  routeSection?: string | null;
  onSectionChange?: (section: string | null) => void;
}

const mapVisualSlugToTab = (slug?: string | null): VisualCatalogItemType => {
  const lower = (slug || '').trim().toLowerCase();
  if (lower === 'imagen' || lower === 'imagenes' || lower === 'image') return 'image';
  if (lower === 'enlace' || lower === 'enlaces' || lower === 'link') return 'link';
  return 'pdf';
};

const mapVisualTabToSlug = (tab: VisualCatalogItemType): string | null => {
  if (tab === 'image') return 'imagen';
  if (tab === 'link') return 'enlace';
  return null;
};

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
  routeSection,
  onSectionChange,
}) => {
  const slug = settings.username;
  const perms = resolveStorePermissions(settings);
  const canEditVisualCatalog = perms.canManageCatalog || perms.canConfigureSellerAgent;
  const [catalogConfig, setCatalogConfig] = useState(() => loadWorkspaceConfig(slug).visualCatalog);
  const [items, setItems] = useState<VisualCatalogItem[]>(() => catalogConfig.draftItems);
  const [isHowItWorksOpen, setIsHowItWorksOpen] = useState(false);
  const [isAddSectionOpen, setIsAddSectionOpen] = useState(true);
  const [activeAddTab, setActiveAddTab] = useState<VisualCatalogItemType>(() =>
    mapVisualSlugToTab(routeSection)
  );
  const [linkInput, setLinkInput] = useState('');
  const [saveState, setSaveState] = useState<'saved' | 'unsaved' | 'saving'>('saved');
  const [isUploadingFiles, setIsUploadingFiles] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [previewImageItem, setPreviewImageItem] = useState<VisualCatalogItem | null>(null);
  const [failedImageIds, setFailedImageIds] = useState<Record<string, boolean>>({});
  const pendingUploadUrlsRef = React.useRef<Set<string>>(new Set());

  useEffect(() => {
    if (routeSection === undefined) return;
    const mapped = mapVisualSlugToTab(routeSection);
    setActiveAddTab(mapped);
    if (mapped !== 'pdf') {
      setIsAddSectionOpen(true);
    }
  }, [routeSection]);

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

  const hasUnpublishedChanges =
    JSON.stringify(items) !== JSON.stringify(catalogConfig.publishedItems);

  const persistDraftItems = (nextItems: VisualCatalogItem[], nextPublished?: VisualCatalogItem[]) => {
    if (!canEditVisualCatalog) return;
    setSaveState('saving');
    const publishedList = nextPublished ?? catalogConfig.publishedItems;
    const nextCfg = {
      draftItems: nextItems,
      publishedItems: publishedList,
      customized: true,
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
    if (!canEditVisualCatalog) {
      notifyAction('Solo administradores o propietarios pueden publicar el catálogo visual.', 'error');
      return;
    }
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
    if (!canEditVisualCatalog) return;
    const next = items.map((item) => (item.id === id ? { ...item, description } : item));
    persistDraftItems(next);
  };

  const handleDeleteItem = (id: string) => {
    if (!canEditVisualCatalog) return;
    const target = items.find((item) => item.id === id);
    const next = items.filter((item) => item.id !== id);
    if (target?.url && pendingUploadUrlsRef.current.has(target.url)) {
      const url = target.url;
      pendingUploadUrlsRef.current.delete(url);
      const stillInDraft = next.some((item) => item.url === url);
      const stillInPublished = (catalogConfig.publishedItems || []).some((item) => item.url === url);
      if (!stillInDraft && !stillInPublished) {
        void deleteImageFromR2(url);
      }
    }
    persistDraftItems(next);
  };

  const handleMoveItem = (index: number, direction: -1 | 1) => {
    if (!canEditVisualCatalog) return;
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    persistDraftItems(next);
  };

  const handleDropSort = (targetId: string) => {
    if (!canEditVisualCatalog || !draggedId || draggedId === targetId) {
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

  const handleFilesAdded = async (files: FileList | File[] | null, expectedType: 'pdf' | 'image') => {
    if (!canEditVisualCatalog) return;
    if (!files || files.length === 0) return;
    const created: VisualCatalogItem[] = [];
    setIsUploadingFiles(true);

    try {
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
          pendingUploadUrlsRef.current.add(uploadRes.url);
          created.push({
            id: `vc-pdf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            type: 'pdf',
            title: file.name,
            url: uploadRes.url,
            description: '',
            fileSizeLabel: formatBytes(file.size),
          });
        } else {
          const isImg =
            file.type.startsWith('image/') ||
            (!file.type && /\.(png|jpe?g|webp|gif|avif)$/i.test(file.name));
          if (!isImg) {
            notifyAction(`"${file.name}" no es una imagen JPG, PNG, WEBP o AVIF.`, 'error');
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
          pendingUploadUrlsRef.current.add(uploadRes.url);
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
    } finally {
      setIsUploadingFiles(false);
    }
  };

  const handleAddLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditVisualCatalog) return;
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
    <div className="w-full max-w-[92.5rem] mx-auto px-3 sm:px-4 pt-1.5 pb-28 md:pb-10 space-y-3">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2 relative">
            <h1 className="text-[1.375rem] md:text-2xl font-bold tracking-tight text-slate-900 leading-[1.25]">
              Catálogo visual
            </h1>

            <Popover open={isHowItWorksOpen} onOpenChange={setIsHowItWorksOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={`px-2.5 h-11 md:h-[1.875rem] rounded-lg text-[0.8125rem] md:text-[0.78125rem] font-medium ${
                    isHowItWorksOpen
                      ? 'bg-slate-100 text-slate-900'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                  }`}
                >
                  <IoHelpCircleOutline className="w-4 h-4 text-slate-500" />
                  <span>¿Cómo funciona?</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                className="w-80 max-w-[calc(100vw-1.5rem)] rounded-xl border-slate-200/90 shadow-2xl p-3.5 space-y-2.5"
              >
                <div>
                  <h3 className="text-[0.9375rem] font-bold text-slate-900">
                    Así usa tu vendedor IA este catálogo
                  </h3>
                  <p className="text-[0.8125rem] text-slate-500 mt-1 leading-relaxed">
                    Cuando un cliente pregunta «¿qué vendes?» o pide tu catálogo, le envía estos archivos automáticamente.
                  </p>
                </div>

                <div className="space-y-3 pt-1">
                  <div className="flex items-start gap-2.5 text-[0.8125rem] md:text-[0.78125rem] text-slate-700 leading-snug">
                    <IoSwapVerticalOutline className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <span>
                      Los envía en el orden de la lista. Arrastra un archivo o usa las flechas para cambiarlo.
                    </span>
                  </div>
                  <div className="flex items-start gap-2.5 text-[0.8125rem] md:text-[0.78125rem] text-slate-700 leading-snug">
                    <IoLayersOutline className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <span>Puedes combinar PDF, imágenes y enlaces en un mismo catálogo.</span>
                  </div>
                  <div className="flex items-start gap-2.5 text-[0.8125rem] md:text-[0.78125rem] text-slate-700 leading-snug">
                    <IoCloudUploadOutline className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <span>PDF de hasta 10 MB. Imágenes JPG, PNG o WEBP de hasta 5 MB.</span>
                  </div>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>

        <div className="w-full sm:w-auto flex items-center justify-between sm:justify-end gap-3 shrink-0">
          {canEditVisualCatalog ? (
            <>
              <span className="text-[0.8125rem] md:text-[0.78125rem] font-medium text-slate-500">
                {saveState === 'saving'
                  ? 'Guardando...'
                  : hasUnpublishedChanges
                    ? 'Cambios sin publicar'
                    : 'Guardado'}
              </span>
              <Button
                type="button"
                onClick={handlePublish}
                className="px-4 py-2 h-11 md:h-9 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.84375rem] font-semibold shadow-2xs"
              >
                <IoCloudUploadOutline className="w-4 h-4 shrink-0" />
                <span>Publicar</span>
              </Button>
            </>
          ) : (
            <span className="text-xs font-medium text-slate-500">
              Solo lectura · Rol Usuario
            </span>
          )}
        </div>
      </div>

      {/* Main Container Card */}
      <Card className="rounded-xl border-slate-200/85 overflow-hidden shadow-2xs">
        {/* Card Header */}
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2.5">
          <h2 className="text-[0.9375rem] md:text-[0.875rem] font-bold text-slate-900">Archivos del catálogo</h2>
          <span className="text-xs font-medium text-slate-500 tabular-nums">
            {items.length} {items.length === 1 ? 'archivo' : 'archivos'}
          </span>
        </div>

        {/* Ordered Items List */}
        <div className="p-3 sm:p-3.5 space-y-2.5">
          {items.length === 0 ? (
            <Empty className="rounded-xl border border-dashed border-slate-200 py-7 px-4 gap-1.5">
              <EmptyHeader>
                <EmptyTitle className="text-[0.8125rem] font-normal text-slate-400">
                  Arrastra o agrega archivos a tu catálogo.
                </EmptyTitle>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="space-y-2.5">
              {items.map((item, idx) => {
                const isDragged = draggedId === item.id;
                const isOver = dragOverId === item.id && draggedId !== item.id;
                const isImagePreviewAvailable =
                  item.type === 'image' && Boolean(item.url) && !failedImageIds[item.id];
                return (
                  <div
                    key={item.id}
                    draggable={canEditVisualCatalog}
                    onDragStart={() => canEditVisualCatalog && setDraggedId(item.id)}
                    onDragOver={(e) => {
                      if (!canEditVisualCatalog) return;
                      e.preventDefault();
                      if (dragOverId !== item.id) setDragOverId(item.id);
                    }}
                    onDrop={(e) => {
                      if (!canEditVisualCatalog) return;
                      e.preventDefault();
                      handleDropSort(item.id);
                    }}
                    onDragEnd={() => {
                      setDraggedId(null);
                      setDragOverId(null);
                    }}
                    className={`rounded-xl border bg-white p-3 sm:p-2.5 transition-all grid grid-cols-[3.5rem_minmax(0,1fr)] ${
                      canEditVisualCatalog
                        ? 'sm:grid-cols-[auto_3rem_minmax(0,1fr)_auto]'
                        : 'sm:grid-cols-[3rem_minmax(0,1fr)]'
                    } items-start sm:items-center gap-x-3 gap-y-2.5 sm:gap-y-1.5 ${
                      isOver
                        ? 'border-[#164e43] ring-2 ring-[#10b981]/20'
                        : 'border-slate-200/90 hover:border-slate-300'
                    } ${isDragged ? 'opacity-50 scale-[0.99]' : ''}`}
                  >
                    {/* Drag Grip (Desktop) */}
                    {canEditVisualCatalog && (
                      <div
                        title="Arrastrar para reordenar"
                        className="hidden sm:flex sm:row-span-2 items-center text-slate-400 hover:text-slate-600 cursor-grab active:cursor-grabbing shrink-0 p-1"
                      >
                        <GripSixDotsIcon className="w-4 h-4" />
                      </div>
                    )}

                    {/* Preview Thumbnail */}
                    {isImagePreviewAvailable ? (
                      <button
                        type="button"
                        onClick={() => setPreviewImageItem(item)}
                        title="Ver imagen completa"
                        aria-label={`Ver imagen ${item.title}`}
                        className="w-14 h-14 sm:w-12 sm:h-12 sm:row-span-2 rounded-xl sm:rounded-lg bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0 overflow-hidden cursor-pointer hover:border-[#164e43] transition-colors"
                      >
                        <img
                          src={item.url}
                          alt={item.title}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImageIds((prev) => ({ ...prev, [item.id]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ) : (
                      <div className="w-14 h-14 sm:w-12 sm:h-12 sm:row-span-2 rounded-xl sm:rounded-lg bg-slate-100 border border-slate-200/70 flex items-center justify-center shrink-0 overflow-hidden">
                        {item.type === 'image' ? (
                          <IoImageOutline className="w-5 h-5 text-slate-500" />
                        ) : item.type === 'pdf' ? (
                          <IoDocumentTextOutline className="w-5 h-5 text-slate-500" />
                        ) : (
                          <IoLinkOutline className="w-5 h-5 text-slate-500" />
                        )}
                      </div>
                    )}

                    {/* Metadata & Title / URL */}
                    <div className="min-w-0 self-center space-y-0.5">
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <span className="font-semibold text-slate-700">
                          {itemTypeLabel(item.type)}
                        </span>
                        {item.fileSizeLabel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{item.fileSizeLabel}</span>
                          </>
                        )}
                      </div>
                      <p className="text-sm sm:text-[0.8125rem] font-medium text-slate-700 break-all line-clamp-2 sm:truncate">
                        {item.type === 'link' ? item.url : item.title}
                      </p>
                    </div>

                    {/* Inline Description Input (full width on mobile, middle column on desktop) */}
                    <div
                      className={`col-span-2 sm:col-span-1 ${
                        canEditVisualCatalog ? 'sm:col-start-3' : 'sm:col-start-2'
                      }`}
                    >
                      <Input
                        type="text"
                        value={item.description}
                        disabled={!canEditVisualCatalog}
                        onChange={(e) => handleDescriptionChange(item.id, e.target.value)}
                        placeholder={canEditVisualCatalog ? 'Describe este archivo' : 'Sin descripción'}
                        className="w-full h-11 md:h-8 px-3 rounded-lg bg-slate-50 border-slate-200/75 focus-visible:bg-white text-base md:text-[0.8125rem] text-slate-800 placeholder:text-slate-400"
                      />
                    </div>

                    {/* Reorder & Delete Controls */}
                    {canEditVisualCatalog && (
                      <div className="col-span-2 sm:col-span-1 sm:col-start-4 sm:row-start-1 sm:row-span-2 flex items-center justify-between sm:justify-end gap-1.5 pt-2 border-t border-slate-100 sm:border-t-0 sm:pt-0 sm:pl-1 shrink-0">
                        <div className="flex items-center sm:flex-col gap-1 sm:gap-0">
                          <span className="text-xs font-medium text-slate-400 tabular-nums mr-1.5 sm:hidden">
                            #{idx + 1}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => handleMoveItem(idx, -1)}
                            disabled={idx === 0}
                            aria-label="Subir"
                            className="h-11 w-11 sm:h-5 sm:w-5 rounded-lg text-slate-500 sm:text-slate-400 hover:text-slate-800 hover:bg-slate-100"
                          >
                            <IoChevronUpOutline className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => handleMoveItem(idx, 1)}
                            disabled={idx === items.length - 1}
                            aria-label="Bajar"
                            className="h-11 w-11 sm:h-5 sm:w-5 rounded-lg text-slate-500 sm:text-slate-400 hover:text-slate-800 hover:bg-slate-100"
                          >
                            <IoChevronDownOutline className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                          </Button>
                        </div>

                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteItem(item.id)}
                          aria-label="Eliminar archivo"
                          className="h-11 w-auto px-3 sm:h-8 sm:w-8 sm:px-0 rounded-lg text-rose-600 sm:text-slate-400 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1.5 shrink-0"
                        >
                          <IoTrashOutline className="size-4 shrink-0" />
                          <span className="text-[0.8125rem] font-medium sm:hidden">Eliminar</span>
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Add File Collapsible Box */}
          {canEditVisualCatalog && (
          <Collapsible
            open={isAddSectionOpen}
            onOpenChange={setIsAddSectionOpen}
            className="rounded-xl border border-slate-200/85 overflow-hidden bg-white mt-2"
          >
            <CollapsibleTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                className="w-full h-auto px-3.5 py-2.5 flex items-center justify-between rounded-none text-left hover:bg-slate-50/70"
              >
                <span className="inline-flex items-center gap-2 text-[0.875rem] md:text-[0.84375rem] font-semibold text-slate-900">
                  <IoAddOutline className="w-4 h-4 text-slate-600" />
                  <span>Agregar archivo</span>
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                  <span>{isAddSectionOpen ? 'Cerrar' : 'Abrir'}</span>
                  {isAddSectionOpen ? (
                    <IoChevronUpOutline className="w-3.5 h-3.5" />
                  ) : (
                    <IoChevronDownOutline className="w-3.5 h-3.5" />
                  )}
                </span>
              </Button>
            </CollapsibleTrigger>

            <CollapsibleContent className="border-t border-slate-100">
                {/* Tabs: PDF | Imagen | Enlace */}
                <Tabs
                  value={activeAddTab}
                  onValueChange={(v) => {
                    const next = v as VisualCatalogItemType;
                    setActiveAddTab(next);
                    onSectionChange?.(mapVisualTabToSlug(next));
                  }}
                  className="px-3.5 border-b border-slate-100"
                >
                  <TabsList className="h-auto bg-transparent p-0 gap-3.5 rounded-none">
                    {(
                      [
                        { id: 'pdf', label: 'PDF', icon: <IoDocumentTextOutline className="w-4 h-4" /> },
                        { id: 'image', label: 'Imagen', icon: <IoImageOutline className="w-4 h-4" /> },
                        { id: 'link', label: 'Enlace', icon: <IoLinkOutline className="w-4 h-4" /> },
                      ] as Array<{ id: VisualCatalogItemType; label: string; icon: React.ReactNode }>
                    ).map((tab) => (
                      <TabsTrigger
                        key={tab.id}
                        value={tab.id}
                        className="inline-flex items-center gap-1.5 py-2.5 md:py-2 px-1 rounded-none border-b-2 border-transparent text-[0.8125rem] md:text-[0.78125rem] font-semibold text-slate-500 hover:text-slate-800 data-[state=active]:border-[#164e43] data-[state=active]:text-slate-900 data-[state=active]:shadow-none bg-transparent"
                      >
                        {tab.icon}
                        <span>{tab.label}</span>
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>

                {/* Tab Body */}
                <div className="p-3 sm:p-3.5">
                  {activeAddTab === 'pdf' && (
                    <FileUpload
                      accept=".pdf,application/pdf"
                      multiple
                      maxFiles={10}
                      maxSize={10 * 1024 * 1024}
                      disabled={isUploadingFiles}
                      value={[]}
                      title={isUploadingFiles ? 'Subiendo archivos...' : 'Arrastra uno o más PDF'}
                      description="PDF de hasta 10 MB cada uno."
                      browseLabel={isUploadingFiles ? 'Subiendo...' : 'Elegir PDFs'}
                      onFilesAccepted={(accepted) => void handleFilesAdded(accepted, 'pdf')}
                    />
                  )}

                  {activeAddTab === 'image' && (
                    <FileUpload
                      accept="image/png,image/jpeg,image/webp,image/avif,.avif,image/*"
                      multiple
                      maxFiles={15}
                      maxSize={5 * 1024 * 1024}
                      disabled={isUploadingFiles}
                      value={[]}
                      title={isUploadingFiles ? 'Subiendo imágenes...' : 'Arrastra una o más imágenes'}
                      description="Imágenes JPG, PNG, WEBP o AVIF de hasta 5 MB cada una."
                      browseLabel={isUploadingFiles ? 'Subiendo...' : 'Elegir imágenes'}
                      onFilesAccepted={(accepted) => void handleFilesAdded(accepted, 'image')}
                    />
                  )}

                  {activeAddTab === 'link' && (
                    <form onSubmit={handleAddLink} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <InputGroup className="flex-1 h-11 md:h-10 rounded-xl bg-white border-slate-200 shadow-none has-[[data-slot=input-group-control]:focus-visible]:border-[#164e43] has-[[data-slot=input-group-control]:focus-visible]:ring-0">
                        <InputGroupAddon align="inline-start" className="pl-3.5 text-slate-400">
                          <IoLinkOutline className="w-4 h-4" />
                        </InputGroupAddon>
                        <InputGroupInput
                          type="text"
                          value={linkInput}
                          onChange={(e) => setLinkInput(e.target.value)}
                          placeholder="https://..."
                          className="text-base md:text-[0.84375rem] text-slate-900 placeholder:text-slate-400"
                        />
                      </InputGroup>
                      <Button
                        type="submit"
                        disabled={!linkInput.trim()}
                        className="h-11 md:h-10 px-5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.8125rem] font-semibold shrink-0"
                      >
                        Agregar enlace
                      </Button>
                    </form>
                  )}
                </div>
              </CollapsibleContent>
            </Collapsible>
          )}
        </div>
      </Card>

      <Dialog
        open={Boolean(previewImageItem)}
        onOpenChange={(open) => {
          if (!open) setPreviewImageItem(null);
        }}
      >
        <DialogContent className="max-w-lg rounded-2xl p-4 sm:p-5">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold text-slate-900 truncate pr-6">
              {previewImageItem?.title || 'Vista previa'}
            </DialogTitle>
          </DialogHeader>
          {previewImageItem?.url && (
            <div className="rounded-xl overflow-hidden bg-slate-100 border border-slate-200 max-h-[70vh] flex items-center justify-center">
              <img
                src={previewImageItem.url}
                alt={previewImageItem.title}
                referrerPolicy="no-referrer"
                className="w-full h-auto max-h-[70vh] object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

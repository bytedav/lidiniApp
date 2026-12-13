import React, { useMemo, useRef, useState } from 'react';
import {
  IoVideocamOutline,
  IoAddCircleOutline,
  IoTrashOutline,
  IoRefreshOutline,
  IoCreateOutline,
  IoSearchOutline,
  IoEyeOutline,
  IoEyeOffOutline,
  IoCloudUploadOutline,
  IoPlayCircleOutline,
  IoCloseOutline,
  IoPricetagOutline,
  IoCheckmarkOutline,
} from '../../components/Icons';
import { AdminContentCategory, AdminTutorialItem } from '../../services/adminService';
import { uploadImageToR2 } from '../../services/r2Service';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { DataTable, type LidiniColumnDef } from '../../components/ui/data-table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../components/ui/alert-dialog';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '../../components/ui/empty';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import { Spinner } from '../../components/ui/spinner';
import { Switch } from '../../components/ui/switch';
import { Textarea } from '../../components/ui/textarea';

interface AdminTutorialesProps {
  tutorials: AdminTutorialItem[];
  categories?: AdminContentCategory[];
  isLoading: boolean;
  onRefresh: () => void;
  onSaveTutorial: (payload: {
    id?: string;
    title: string;
    description?: string | null;
    categoryId?: string | null;
    category?: string | null;
    videoUrl: string;
    isPublished?: boolean;
  }) => Promise<{ success: boolean; tutorial?: AdminTutorialItem; error?: string }>;
  onDeleteTutorial: (tutorialId: string) => Promise<{ success: boolean; error?: string }>;
  onSaveCategory?: (payload: {
    id?: string;
    name: string;
  }) => Promise<{
    success: boolean;
    category?: AdminContentCategory;
    categories?: AdminContentCategory[];
    error?: string;
  }>;
  onDeleteCategory?: (categoryId: string) => Promise<{
    success: boolean;
    categories?: AdminContentCategory[];
    error?: string;
  }>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

const DEFAULT_TUTORIAL_CATEGORIES: AdminContentCategory[] = [
  { id: 'primeros-pasos', slug: 'primeros-pasos', name: 'Primeros pasos', sortOrder: 0 },
  { id: 'catalogo-y-productos', slug: 'catalogo-y-productos', name: 'Catálogo y Productos', sortOrder: 1 },
  { id: 'ventas-y-caja', slug: 'ventas-y-caja', name: 'Ventas y Caja', sortOrder: 2 },
  { id: 'vendedor-ai', slug: 'vendedor-ai', name: 'Vendedor AI', sortOrder: 3 },
  { id: 'mi-web', slug: 'mi-web', name: 'Mi Web', sortOrder: 4 },
  { id: 'pagos-y-envios', slug: 'pagos-y-envios', name: 'Pagos y Envíos', sortOrder: 5 },
  { id: 'otros', slug: 'otros', name: 'Otros', sortOrder: 6 },
];

const MAX_VIDEO_BYTES = 80 * 1024 * 1024;

export function getEmbedVideoInfo(rawUrl: string): {
  type: 'youtube' | 'vimeo' | 'video';
  src: string;
} {
  const url = String(rawUrl || '').trim();
  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/
  );
  if (ytMatch?.[1]) {
    return { type: 'youtube', src: `https://www.youtube.com/embed/${ytMatch[1]}?rel=0` };
  }
  const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch?.[1]) {
    return { type: 'vimeo', src: `https://player.vimeo.com/video/${vimeoMatch[1]}` };
  }
  return { type: 'video', src: url };
}

export const AdminTutoriales: React.FC<AdminTutorialesProps> = ({
  tutorials,
  categories,
  isLoading,
  onRefresh,
  onSaveTutorial,
  onDeleteTutorial,
  onSaveCategory,
  onDeleteCategory,
  onToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('todas');

  // Editor modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTutorial, setEditingTutorial] = useState<AdminTutorialItem | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('primeros-pasos');
  const [videoUrl, setVideoUrl] = useState('');
  const [isPublished, setIsPublished] = useState(true);
  const [isUploadingVideo, setIsUploadingVideo] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Inline new category inside editor modal
  const [isAddingInlineCat, setIsAddingInlineCat] = useState(false);
  const [inlineCatName, setInlineCatName] = useState('');
  const [isSavingInlineCat, setIsSavingInlineCat] = useState(false);

  // Categories manager modal
  const [isCatManagerOpen, setIsCatManagerOpen] = useState(false);
  const [newManagerCatName, setNewManagerCatName] = useState('');
  const [isSavingManagerCat, setIsSavingManagerCat] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [deletingCatId, setDeletingCatId] = useState<string | null>(null);

  // Preview & Delete
  const [previewTutorial, setPreviewTutorial] = useState<AdminTutorialItem | null>(null);
  const [tutorialToDelete, setTutorialToDelete] = useState<AdminTutorialItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const videoFileInputRef = useRef<HTMLInputElement | null>(null);

  const availableCategories = useMemo(() => {
    const map = new Map<string, AdminContentCategory>();
    const base = categories && categories.length > 0 ? categories : DEFAULT_TUTORIAL_CATEGORIES;
    base.forEach((cat) => {
      if (cat?.id && cat?.name) map.set(cat.id, cat);
    });
    tutorials.forEach((t) => {
      if (t.categoryId && t.category && !map.has(t.categoryId)) {
        map.set(t.categoryId, { id: t.categoryId, slug: t.categoryId, name: t.category });
      }
    });
    return Array.from(map.values());
  }, [categories, tutorials]);

  const tutorialCountByCategory = useMemo(() => {
    const counts = new Map<string, number>();
    tutorials.forEach((t) => {
      const key = t.categoryId || '';
      if (key) counts.set(key, (counts.get(key) || 0) + 1);
    });
    return counts;
  }, [tutorials]);

  const filteredTutorials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tutorials.filter((item) => {
      if (
        categoryFilter !== 'todas' &&
        item.categoryId !== categoryFilter &&
        item.category !== categoryFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [tutorials, searchQuery, categoryFilter]);

  const openCreateModal = () => {
    setEditingTutorial(null);
    setTitle('');
    setDescription('');
    setCategoryId(availableCategories[0]?.id || 'primeros-pasos');
    setVideoUrl('');
    setIsPublished(true);
    setIsAddingInlineCat(false);
    setInlineCatName('');
    setIsModalOpen(true);
  };

  const openEditModal = (item: AdminTutorialItem) => {
    const matchedCat =
      availableCategories.find((c) => c.id === item.categoryId || c.name === item.category) ||
      availableCategories[0];
    setEditingTutorial(item);
    setTitle(item.title || '');
    setDescription(item.description || '');
    setCategoryId(item.categoryId || matchedCat?.id || 'primeros-pasos');
    setVideoUrl(item.videoUrl || '');
    setIsPublished(item.isPublished !== false);
    setIsAddingInlineCat(false);
    setInlineCatName('');
    setIsModalOpen(true);
  };

  const handleCreateInlineCategory = async () => {
    const clean = inlineCatName.trim();
    if (!clean) {
      onToast('Ingresa un nombre para la nueva categoría', 'error');
      return;
    }
    const existing = availableCategories.find(
      (c) => c.name.toLowerCase() === clean.toLowerCase()
    );
    if (existing) {
      setCategoryId(existing.id);
      setIsAddingInlineCat(false);
      setInlineCatName('');
      onToast(`Categoría "${existing.name}" seleccionada`);
      return;
    }
    if (!onSaveCategory) return;
    setIsSavingInlineCat(true);
    const res = await onSaveCategory({ name: clean });
    setIsSavingInlineCat(false);
    if (res.success && res.category) {
      setCategoryId(res.category.id);
      setIsAddingInlineCat(false);
      setInlineCatName('');
    }
  };

  const handleCreateManagerCategory = async () => {
    const clean = newManagerCatName.trim();
    if (!clean || !onSaveCategory) {
      onToast('Ingresa el nombre de la categoría', 'error');
      return;
    }
    setIsSavingManagerCat(true);
    const res = await onSaveCategory({ name: clean });
    setIsSavingManagerCat(false);
    if (res.success) {
      setNewManagerCatName('');
    }
  };

  const handleSaveEditedCategory = async (cat: AdminContentCategory) => {
    const clean = editingCatName.trim();
    if (!clean || !onSaveCategory) return;
    if (clean === cat.name) {
      setEditingCatId(null);
      return;
    }
    setIsSavingManagerCat(true);
    const res = await onSaveCategory({ id: cat.id, name: clean });
    setIsSavingManagerCat(false);
    if (res.success) {
      setEditingCatId(null);
    }
  };

  const handleDeleteCategoryItem = async (catId: string) => {
    if (!onDeleteCategory) return;
    setDeletingCatId(catId);
    const res = await onDeleteCategory(catId);
    setDeletingCatId(null);
    if (res.success && categoryFilter === catId) {
      setCategoryFilter('todas');
    }
  };

  const handleVideoFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      onToast('Selecciona un archivo de video válido (MP4, WebM o MOV)', 'error');
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      onToast('El video supera el límite de 80 MB. Puedes comprimirlo o pegar un enlace de YouTube/Vimeo.', 'error');
      return;
    }
    setIsUploadingVideo(true);
    const res = await uploadImageToR2(file, 'faq-media', videoUrl || undefined);
    setIsUploadingVideo(false);
    if (res.success && res.url) {
      setVideoUrl(res.url);
      onToast('Video tutorial subido correctamente');
    } else {
      onToast(res.error || 'Error al subir el video tutorial', 'error');
    }
  };

  const handleSubmit = async () => {
    if (!title.trim() || !videoUrl.trim()) {
      onToast('Completa el título y sube o ingresa la URL del video', 'error');
      return;
    }
    const selectedCat = availableCategories.find((c) => c.id === categoryId);
    setIsSaving(true);
    const res = await onSaveTutorial({
      ...(editingTutorial ? { id: editingTutorial.id } : {}),
      title: title.trim(),
      description: description.trim() || null,
      categoryId: selectedCat?.id || categoryId || null,
      category: selectedCat?.name || null,
      videoUrl: videoUrl.trim(),
      isPublished,
    });
    setIsSaving(false);

    if (res.success) {
      setIsModalOpen(false);
      setEditingTutorial(null);
    }
  };

  const handleTogglePublish = async (item: AdminTutorialItem) => {
    const nextPublished = item.isPublished === false;
    await onSaveTutorial({
      id: item.id,
      title: item.title,
      description: item.description,
      categoryId: item.categoryId,
      category: item.category,
      videoUrl: item.videoUrl,
      isPublished: nextPublished,
    });
  };

  const handleConfirmDelete = async () => {
    if (!tutorialToDelete) return;
    setIsDeleting(true);
    const res = await onDeleteTutorial(tutorialToDelete.id);
    setIsDeleting(false);
    if (res.success) {
      setTutorialToDelete(null);
    }
  };

  const columns = useMemo<LidiniColumnDef<AdminTutorialItem>[]>(
    () => [
      {
        id: 'tutorial',
        accessorFn: (row) => row.title,
        header: 'Video Tutorial',
        meta: { cellClassName: 'max-w-[24rem]' },
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-12 h-9 rounded-lg bg-emerald-50 text-[#164e43] border border-emerald-100 flex items-center justify-center shrink-0">
                <IoPlayCircleOutline className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="font-bold text-slate-900 truncate">{item.title}</div>
                <div className="text-xs text-slate-500 truncate mt-0.5">
                  {item.description || item.videoUrl}
                </div>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'category',
        header: 'Categoría',
        meta: { headerClassName: 'whitespace-nowrap', cellClassName: 'whitespace-nowrap' },
        cell: ({ row }) => (
          <Badge variant="outline" size="xs" className="bg-slate-50 text-slate-700 border-slate-200">
            {row.original.category}
          </Badge>
        ),
      },
      {
        id: 'estado',
        accessorFn: (row) => (row.isPublished !== false ? 'publicado' : 'oculto'),
        header: 'Estado',
        meta: { headerClassName: 'whitespace-nowrap', cellClassName: 'whitespace-nowrap' },
        cell: ({ row }) => {
          const isPub = row.original.isPublished !== false;
          return (
            <Badge variant={isPub ? 'success' : 'secondary'} appearance="light" size="xs">
              {isPub ? 'Publicado' : 'Oculto'}
            </Badge>
          );
        },
      },
      {
        id: 'acciones',
        enableSorting: false,
        header: () => <span className="block text-right">Acciones</span>,
        meta: {
          headerClassName: 'text-right whitespace-nowrap',
          cellClassName: 'text-right whitespace-nowrap',
        },
        cell: ({ row }) => {
          const item = row.original;
          const isPub = item.isPublished !== false;
          return (
            <div className="inline-flex items-center justify-end gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={(e) => {
                  e.stopPropagation();
                  setPreviewTutorial(item);
                }}
                title="Reproducir video"
                className="size-11 md:size-7 text-[#164e43] hover:bg-emerald-50"
              >
                <IoPlayCircleOutline className="w-4 h-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleTogglePublish(item);
                }}
                title={isPub ? 'Ocultar tutorial' : 'Publicar tutorial'}
                className="size-11 md:size-7 text-slate-500 hover:text-[#164e43]"
              >
                {isPub ? <IoEyeOutline className="w-4 h-4" /> : <IoEyeOffOutline className="w-4 h-4" />}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={(e) => {
                  e.stopPropagation();
                  openEditModal(item);
                }}
                title="Editar tutorial"
                className="size-11 md:size-7 text-slate-500 hover:text-[#164e43]"
              >
                <IoCreateOutline className="w-4 h-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={(e) => {
                  e.stopPropagation();
                  setTutorialToDelete(item);
                }}
                title="Eliminar tutorial"
                className="size-11 md:size-7 text-slate-400 hover:text-rose-600"
              >
                <IoTrashOutline className="w-4 h-4" />
              </Button>
            </div>
          );
        },
      },
    ],
    [availableCategories]
  );

  const previewMedia = previewTutorial ? getEmbedVideoInfo(previewTutorial.videoUrl) : null;
  const editorMedia = videoUrl ? getEmbedVideoInfo(videoUrl) : null;

  return (
    <div className="space-y-3">
      <Card className="p-3 rounded-xl border-slate-200/80 shadow-2xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <IoVideocamOutline className="w-5 h-5 text-[#164e43] shrink-0" />
              <span className="truncate">Tutoriales en Video</span>
              <Badge variant="secondary" size="xs" className="font-mono tabular-nums">
                {tutorials.length}
              </Badge>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Sube archivos de video (MP4/WebM/MOV hasta 80 MB) o enlaza YouTube/Vimeo para capacitar a los comercios.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-auto">
            {onSaveCategory && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsCatManagerOpen(true)}
                className="h-11 md:h-8 whitespace-nowrap"
              >
                <IoPricetagOutline className="w-4 h-4 shrink-0 text-[#164e43]" />
                <span className="hidden sm:inline">Categorías</span>
              </Button>
            )}

            <Button
              type="button"
              variant="secondary"
              size="icon-sm"
              onClick={onRefresh}
              title="Refrescar tutoriales"
              className="size-11 md:size-8"
            >
              <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </Button>

            <Button type="button" size="sm" onClick={openCreateModal} className="h-11 md:h-8 whitespace-nowrap">
              <IoAddCircleOutline className="w-4 h-4 shrink-0" />
              <span className="sm:hidden">Subir</span>
              <span className="hidden sm:inline">Subir Tutorial</span>
            </Button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-2 border-t border-slate-100">
          <div className="relative flex-1 min-w-0">
            <IoSearchOutline className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar tutorial por título o categoría..."
              className="h-11 md:h-8 pl-9 text-base md:text-xs bg-[#edf2f7] border-transparent focus-visible:bg-white"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="flex-1 sm:flex-initial sm:w-44 h-11 md:h-8 text-base md:text-xs bg-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas categorías</SelectItem>
                {availableCategories.map((cat) => (
                  <SelectItem key={cat.id} value={cat.id}>
                    {cat.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={filteredTutorials}
        isLoading={isLoading}
        loadingRows={5}
        pageSize={20}
        getRowId={(row) => row.id}
        onRowClick={(item) => openEditModal(item)}
        emptyState={
          <Empty className="py-5">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <IoVideocamOutline className="size-5 text-slate-400" />
              </EmptyMedia>
              <EmptyTitle className="text-sm font-semibold text-slate-700">
                Sin tutoriales cargados
              </EmptyTitle>
              <EmptyDescription className="text-xs text-slate-500">
                Sube el primer video tutorial para guiar a tus clientes paso a paso dentro de la plataforma.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        }
      />

      {/* Modal Subir / Editar Tutorial */}
      <Dialog
        open={isModalOpen}
        onOpenChange={(open) => {
          if (!open && !isSaving) {
            setIsModalOpen(false);
            setEditingTutorial(null);
          }
        }}
      >
        <DialogContent className="md:max-w-xl md:max-h-[92dvh] flex flex-col p-0 gap-0 overflow-hidden">
          <DialogHeader className="px-4 py-3 pr-10 border-b border-slate-100 bg-slate-50 shrink-0">
            <DialogTitle className="text-sm flex items-center gap-2">
              <IoVideocamOutline className="w-5 h-5 text-[#164e43]" />
              <span>{editingTutorial ? 'Editar Video Tutorial' : 'Subir Video Tutorial'}</span>
            </DialogTitle>
            <DialogDescription className="sr-only">
              Carga o enlaza un video tutorial visible en la sección de Tutoriales para los comercios
            </DialogDescription>
          </DialogHeader>

          <div className="p-4 space-y-3 flex-1 min-h-0 overflow-y-auto">
            <div>
              <Label className="text-xs font-bold text-slate-700 block mb-1">
                Título del Tutorial *
              </Label>
              <Input
                type="text"
                placeholder="Ej: Configura tu catálogo y variantes en 5 minutos"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="h-11 md:h-9 bg-slate-50 text-base md:text-xs"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <Label className="text-xs font-bold text-slate-700">Categoría</Label>
                {onSaveCategory && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingInlineCat((v) => !v);
                      setInlineCatName('');
                    }}
                    className="inline-flex items-center gap-0.5 text-[0.72rem] font-semibold text-[#164e43] hover:underline cursor-pointer"
                  >
                    <IoAddCircleOutline className="w-3.5 h-3.5" />
                    <span>{isAddingInlineCat ? 'Cancelar' : 'Nueva categoría'}</span>
                  </button>
                )}
              </div>
              {isAddingInlineCat ? (
                <div className="flex items-center gap-1.5">
                  <Input
                    type="text"
                    autoFocus
                    placeholder="Nombre de nueva categoría..."
                    value={inlineCatName}
                    onChange={(e) => setInlineCatName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleCreateInlineCategory();
                      }
                    }}
                    className="h-11 md:h-9 bg-slate-50 text-base md:text-xs flex-1"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={isSavingInlineCat || !inlineCatName.trim()}
                    onClick={handleCreateInlineCategory}
                    className="h-11 md:h-9 shrink-0"
                  >
                    {isSavingInlineCat ? <Spinner className="size-3.5" /> : <IoCheckmarkOutline className="w-4 h-4" />}
                    <span>Crear</span>
                  </Button>
                </div>
              ) : (
                <Select value={categoryId} onValueChange={setCategoryId}>
                  <SelectTrigger className="h-11 md:h-9 bg-slate-50 text-base md:text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {availableCategories.map((cat) => (
                      <SelectItem key={cat.id} value={cat.id}>
                        {cat.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            {/* Video upload / URL */}
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-slate-700 block">
                Archivo de Video (máx. 80 MB) o Enlace (YouTube / Vimeo / MP4) *
              </Label>
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  type="url"
                  placeholder="https://... o sube un archivo MP4/WebM"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  className="h-11 md:h-9 bg-slate-50 text-base md:text-xs flex-1"
                />
                <input
                  ref={videoFileInputRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  className="hidden"
                  onChange={handleVideoFileUpload}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isUploadingVideo}
                  onClick={() => videoFileInputRef.current?.click()}
                  className="h-11 md:h-9 whitespace-nowrap shrink-0"
                >
                  {isUploadingVideo ? (
                    <>
                      <Spinner className="size-3.5" />
                      <span>Subiendo video...</span>
                    </>
                  ) : (
                    <>
                      <IoCloudUploadOutline className="w-4 h-4" />
                      <span>Subir Video</span>
                    </>
                  )}
                </Button>
                {videoUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setVideoUrl('')}
                    title="Quitar video"
                    className="size-11 md:size-9 text-slate-400 hover:text-rose-600 shrink-0"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                  </Button>
                )}
              </div>

              {editorMedia && (
                <div className="rounded-xl overflow-hidden border border-slate-200 bg-black aspect-video">
                  {editorMedia.type === 'video' ? (
                    <video
                      src={editorMedia.src}
                      controls
                      playsInline
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <iframe
                      src={editorMedia.src}
                      title="Vista previa del tutorial"
                      className="w-full h-full border-0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  )}
                </div>
              )}
            </div>

            <div>
              <Label className="text-xs font-bold text-slate-700 block mb-1">
                Descripción
              </Label>
              <Textarea
                rows={3}
                placeholder="Explica qué aprenderá el comercio en este video..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="bg-slate-50 text-base md:text-xs leading-relaxed"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <div>
                <p className="text-xs font-bold text-slate-800">Visible en Tutoriales</p>
                <p className="text-xs text-slate-500">
                  Los comercios podrán verlo y reproducirlo en Ayuda → Tutoriales.
                </p>
              </div>
              <Switch checked={isPublished} onCheckedChange={setIsPublished} />
            </div>
          </div>

          <DialogFooter className="px-4 py-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-2.5 bg-slate-50 border-t border-slate-100 shrink-0 gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSaving}
              onClick={() => {
                setIsModalOpen(false);
                setEditingTutorial(null);
              }}
              className="w-full sm:w-auto h-12 md:h-8"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSaving || isUploadingVideo || !title.trim() || !videoUrl.trim()}
              onClick={handleSubmit}
              className="w-full sm:w-auto h-12 md:h-8"
            >
              {isSaving ? (
                <>
                  <Spinner className="size-3.5" />
                  <span>Guardando...</span>
                </>
              ) : editingTutorial ? (
                'Guardar Cambios'
              ) : (
                'Guardar Tutorial'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Gestionar Categorías de Tutoriales */}
      <Dialog
        open={isCatManagerOpen}
        onOpenChange={(open) => {
          if (!open) {
            setIsCatManagerOpen(false);
            setEditingCatId(null);
          }
        }}
      >
        <DialogContent className="md:max-w-md md:max-h-[86dvh] flex flex-col p-0 gap-0 overflow-hidden">
          <DialogHeader className="px-4 py-3 pr-10 border-b border-slate-100 bg-slate-50 shrink-0">
            <DialogTitle className="text-sm flex items-center gap-2">
              <IoPricetagOutline className="w-5 h-5 text-[#164e43]" />
              <span>Categorías de Tutoriales</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Crea, renombra o elimina categorías para organizar los tutoriales en video.
            </DialogDescription>
          </DialogHeader>

          <div className="p-4 space-y-3 flex-1 min-h-0 overflow-y-auto">
            <div className="flex items-center gap-2">
              <Input
                type="text"
                placeholder="Ej: Reportes, Automatizaciones, Envíos..."
                value={newManagerCatName}
                onChange={(e) => setNewManagerCatName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleCreateManagerCategory();
                  }
                }}
                className="h-10 md:h-9 bg-slate-50 text-base md:text-xs flex-1"
              />
              <Button
                type="button"
                size="sm"
                disabled={isSavingManagerCat || !newManagerCatName.trim()}
                onClick={handleCreateManagerCategory}
                className="h-10 md:h-9 shrink-0"
              >
                {isSavingManagerCat ? <Spinner className="size-3.5" /> : <IoAddCircleOutline className="w-4 h-4" />}
                <span>Agregar</span>
              </Button>
            </div>

            <div className="space-y-1.5 pt-1">
              {availableCategories.map((cat) => {
                const count = tutorialCountByCategory.get(cat.id) || 0;
                const isEditingThis = editingCatId === cat.id;
                return (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200/80 bg-white"
                  >
                    {isEditingThis ? (
                      <div className="flex items-center gap-1.5 flex-1 min-w-0">
                        <Input
                          type="text"
                          autoFocus
                          value={editingCatName}
                          onChange={(e) => setEditingCatName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSaveEditedCategory(cat);
                            } else if (e.key === 'Escape') {
                              setEditingCatId(null);
                            }
                          }}
                          className="h-8 text-xs bg-slate-50 flex-1"
                        />
                        <Button
                          type="button"
                          size="icon-xs"
                          disabled={isSavingManagerCat || !editingCatName.trim()}
                          onClick={() => void handleSaveEditedCategory(cat)}
                          className="size-8 shrink-0"
                        >
                          <IoCheckmarkOutline className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => setEditingCatId(null)}
                          className="size-8 shrink-0 text-slate-400"
                        >
                          <IoCloseOutline className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-800 truncate">{cat.name}</div>
                          <div className="text-[0.68rem] text-slate-400">
                            {count} tutorial{count === 1 ? '' : 'es'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => {
                              setEditingCatId(cat.id);
                              setEditingCatName(cat.name);
                            }}
                            title="Renombrar categoría"
                            className="size-8 text-slate-500 hover:text-[#164e43]"
                          >
                            <IoCreateOutline className="w-3.5 h-3.5" />
                          </Button>
                          {onDeleteCategory && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              disabled={deletingCatId === cat.id || count > 0}
                              onClick={() => void handleDeleteCategoryItem(cat.id)}
                              title={
                                count > 0
                                  ? 'No se puede eliminar porque tiene tutoriales asignados'
                                  : 'Eliminar categoría'
                              }
                              className="size-8 text-slate-400 hover:text-rose-600 disabled:opacity-40"
                            >
                              {deletingCatId === cat.id ? (
                                <Spinner className="size-3.5" />
                              ) : (
                                <IoTrashOutline className="w-3.5 h-3.5" />
                              )}
                            </Button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <DialogFooter className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsCatManagerOpen(false)}
              className="w-full sm:w-auto h-10 md:h-8"
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Reproductor Preview */}
      <Dialog open={Boolean(previewTutorial)} onOpenChange={(open) => !open && setPreviewTutorial(null)}>
        <DialogContent className="md:max-w-3xl p-0 gap-0 overflow-hidden">
          {previewTutorial && previewMedia && (
            <>
              <DialogHeader className="px-4 py-3 pr-10 border-b border-slate-100 bg-slate-50">
                <DialogTitle className="text-sm flex items-center gap-2 truncate">
                  <IoPlayCircleOutline className="w-5 h-5 text-[#164e43] shrink-0" />
                  <span className="truncate">{previewTutorial.title}</span>
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500">
                  {previewTutorial.category}
                </DialogDescription>
              </DialogHeader>
              <div className="bg-black aspect-video w-full">
                {previewMedia.type === 'video' ? (
                  <video
                    src={previewMedia.src}
                    controls
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <iframe
                    src={previewMedia.src}
                    title={previewTutorial.title}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                )}
              </div>
              {previewTutorial.description && (
                <div className="p-4 text-xs text-slate-600 leading-relaxed bg-white">
                  {previewTutorial.description}
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Confirmar eliminación */}
      <AlertDialog
        open={Boolean(tutorialToDelete)}
        onOpenChange={(open) => !open && !isDeleting && setTutorialToDelete(null)}
      >
        <AlertDialogContent className="md:max-w-md p-4">
          {tutorialToDelete && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle className="flex items-center gap-2 text-base">
                  <IoVideocamOutline className="w-5 h-5 text-rose-600" />
                  <span>¿Eliminar este tutorial?</span>
                </AlertDialogTitle>
                <AlertDialogDescription className="text-xs sm:text-sm text-slate-500">
                  El tutorial <strong>{tutorialToDelete.title}</strong> se eliminará de la sección de capacitación. Esta acción no se puede deshacer.
                </AlertDialogDescription>
              </AlertDialogHeader>

              <AlertDialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isDeleting}
                  onClick={() => setTutorialToDelete(null)}
                  className="w-full sm:w-auto h-12 md:h-8"
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                  className="w-full sm:w-auto h-12 md:h-8"
                >
                  {isDeleting ? (
                    <>
                      <Spinner className="size-3.5" />
                      <span>Eliminando...</span>
                    </>
                  ) : (
                    'Sí, eliminar'
                  )}
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

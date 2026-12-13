import React, { useMemo, useRef, useState } from 'react';
import {
  IoNewspaperOutline,
  IoAddCircleOutline,
  IoTrashOutline,
  IoRefreshOutline,
  IoCreateOutline,
  IoSearchOutline,
  IoEyeOutline,
  IoEyeOffOutline,
  IoCloudUploadOutline,
  IoImagesOutline,
  IoCloseOutline,
  IoPricetagOutline,
  IoCheckmarkOutline,
} from '../../components/Icons';
import { AdminBlogPost, AdminContentCategory } from '../../services/adminService';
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

interface AdminBlogProps {
  posts: AdminBlogPost[];
  categories?: AdminContentCategory[];
  isLoading: boolean;
  onRefresh: () => void;
  onSavePost: (payload: {
    id?: string;
    title: string;
    content: string;
    coverImageUrl?: string | null;
    categoryId?: string | null;
    category?: string | null;
    isPublished?: boolean;
  }) => Promise<{ success: boolean; post?: AdminBlogPost; error?: string }>;
  onDeletePost: (postId: string) => Promise<{ success: boolean; error?: string }>;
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

const DEFAULT_BLOG_CATEGORIES: AdminContentCategory[] = [
  { id: 'general', slug: 'general', name: 'General', sortOrder: 0 },
  { id: 'guias', slug: 'guias', name: 'Guías', sortOrder: 1 },
  { id: 'estrategia', slug: 'estrategia', name: 'Estrategia', sortOrder: 2 },
  { id: 'operaciones', slug: 'operaciones', name: 'Operaciones', sortOrder: 3 },
  { id: 'casos-de-exito', slug: 'casos-de-exito', name: 'Casos de éxito', sortOrder: 4 },
  { id: 'novedades', slug: 'novedades', name: 'Novedades', sortOrder: 5 },
  { id: 'comunidad', slug: 'comunidad', name: 'Comunidad', sortOrder: 6 },
];

function renderFormattedPreview(text: string): React.ReactNode {
  const lines = text.split('\n');
  return (
    <div className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (trimmed.startsWith('### ')) {
          return (
            <h4 key={i} className="text-sm font-bold text-slate-900 pt-1">
              {trimmed.slice(4)}
            </h4>
          );
        }
        if (trimmed.startsWith('## ')) {
          return (
            <h3 key={i} className="text-base font-bold text-slate-900 pt-2">
              {trimmed.slice(3)}
            </h3>
          );
        }
        if (trimmed.startsWith('# ')) {
          return (
            <h2 key={i} className="text-lg font-bold text-slate-900 pt-2">
              {trimmed.slice(2)}
            </h2>
          );
        }
        if (trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
          return (
            <div key={i} className="flex items-start gap-2 pl-2">
              <span className="text-[#164e43] font-bold mt-0.5">•</span>
              <span>{trimmed.slice(2)}</span>
            </div>
          );
        }
        return <p key={i}>{line}</p>;
      })}
    </div>
  );
}

export const AdminBlog: React.FC<AdminBlogProps> = ({
  posts,
  categories,
  isLoading,
  onRefresh,
  onSavePost,
  onDeletePost,
  onSaveCategory,
  onDeleteCategory,
  onToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('todas');
  const [publishFilter, setPublishFilter] = useState<'todos' | 'publicados' | 'borradores'>('todos');

  // Editor modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<AdminBlogPost | null>(null);
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('guias');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [content, setContent] = useState('');
  const [isPublished, setIsPublished] = useState(true);
  const [editorTab, setEditorTab] = useState<'edit' | 'preview'>('edit');
  const [isUploadingCover, setIsUploadingCover] = useState(false);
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

  // Delete dialog state
  const [postToDelete, setPostToDelete] = useState<AdminBlogPost | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const coverFileInputRef = useRef<HTMLInputElement | null>(null);

  const availableCategories = useMemo(() => {
    const map = new Map<string, AdminContentCategory>();
    const base = categories && categories.length > 0 ? categories : DEFAULT_BLOG_CATEGORIES;
    base.forEach((cat) => {
      if (cat?.id && cat?.name) map.set(cat.id, cat);
    });
    posts.forEach((p) => {
      if (p.categoryId && p.category && !map.has(p.categoryId)) {
        map.set(p.categoryId, { id: p.categoryId, slug: p.categoryId, name: p.category });
      }
    });
    return Array.from(map.values());
  }, [categories, posts]);

  const postCountByCategory = useMemo(() => {
    const counts = new Map<string, number>();
    posts.forEach((p) => {
      const key = p.categoryId || '';
      if (key) counts.set(key, (counts.get(key) || 0) + 1);
    });
    return counts;
  }, [posts]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((post) => {
      const isPub = post.isPublished !== false;
      if (publishFilter === 'publicados' && !isPub) return false;
      if (publishFilter === 'borradores' && isPub) return false;
      if (categoryFilter !== 'todas' && post.categoryId !== categoryFilter && post.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        post.title.toLowerCase().includes(q) ||
        post.slug.toLowerCase().includes(q) ||
        post.category.toLowerCase().includes(q)
      );
    });
  }, [posts, searchQuery, categoryFilter, publishFilter]);

  const openCreateModal = () => {
    setEditingPost(null);
    setTitle('');
    setCategoryId(availableCategories[1]?.id || availableCategories[0]?.id || 'guias');
    setCoverImageUrl('');
    setContent('');
    setIsPublished(true);
    setEditorTab('edit');
    setIsAddingInlineCat(false);
    setInlineCatName('');
    setIsModalOpen(true);
  };

  const openEditModal = (post: AdminBlogPost) => {
    const matchedCat =
      availableCategories.find((c) => c.id === post.categoryId || c.name === post.category) ||
      availableCategories[0];
    setEditingPost(post);
    setTitle(post.title || '');
    setCategoryId(post.categoryId || matchedCat?.id || 'guias');
    setCoverImageUrl(post.coverImageUrl || '');
    setContent(post.content || '');
    setIsPublished(post.isPublished !== false);
    setEditorTab('edit');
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

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast('Selecciona un archivo de imagen válido (PNG, JPG, WebP)', 'error');
      return;
    }
    setIsUploadingCover(true);
    const res = await uploadImageToR2(file, 'faq-media', coverImageUrl || undefined);
    setIsUploadingCover(false);
    if (res.success && res.url) {
      setCoverImageUrl(res.url);
      onToast('Portada subida correctamente');
    } else {
      onToast(res.error || 'No se pudo subir la imagen de portada', 'error');
    }
  };

  const handleSubmit = async () => {
    if (!title.trim() || !content.trim()) {
      onToast('Completa el título y el contenido del artículo', 'error');
      return;
    }

    const selectedCat = availableCategories.find((c) => c.id === categoryId);
    setIsSaving(true);
    const res = await onSavePost({
      ...(editingPost ? { id: editingPost.id } : {}),
      title: title.trim(),
      content: content.trim(),
      coverImageUrl: coverImageUrl.trim() || null,
      categoryId: selectedCat?.id || categoryId || null,
      category: selectedCat?.name || null,
      isPublished,
    });
    setIsSaving(false);

    if (res.success) {
      setIsModalOpen(false);
      setEditingPost(null);
    }
  };

  const handleTogglePublish = async (post: AdminBlogPost) => {
    const nextPublished = post.isPublished === false;
    await onSavePost({
      id: post.id,
      title: post.title,
      content: post.content,
      coverImageUrl: post.coverImageUrl,
      categoryId: post.categoryId,
      category: post.category,
      isPublished: nextPublished,
    });
  };

  const handleConfirmDelete = async () => {
    if (!postToDelete) return;
    setIsDeleting(true);
    const res = await onDeletePost(postToDelete.id);
    setIsDeleting(false);
    if (res.success) {
      setPostToDelete(null);
    }
  };

  const columns = useMemo<LidiniColumnDef<AdminBlogPost>[]>(
    () => [
      {
        id: 'articulo',
        accessorFn: (row) => row.title,
        header: 'Artículo',
        meta: { cellClassName: 'max-w-[22rem]' },
        cell: ({ row }) => {
          const post = row.original;
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              {post.coverImageUrl ? (
                <img
                  src={post.coverImageUrl}
                  alt={post.title}
                  className="w-12 h-9 rounded-lg object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-12 h-9 rounded-lg bg-emerald-50 text-[#164e43] border border-emerald-100 flex items-center justify-center shrink-0">
                  <IoNewspaperOutline className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0">
                <div className="font-bold text-slate-900 truncate">{post.title}</div>
                <div className="text-[0.7rem] font-mono text-slate-400 truncate">/{post.slug}</div>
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
        accessorFn: (row) => (row.isPublished !== false ? 'publicado' : 'borrador'),
        header: 'Estado',
        meta: { headerClassName: 'whitespace-nowrap', cellClassName: 'whitespace-nowrap' },
        cell: ({ row }) => {
          const isPub = row.original.isPublished !== false;
          return (
            <Badge variant={isPub ? 'success' : 'secondary'} appearance="light" size="xs">
              {isPub ? 'Publicado' : 'Borrador'}
            </Badge>
          );
        },
      },
      {
        id: 'fecha',
        accessorFn: (row) => row.createdAt || '',
        header: 'Fecha',
        meta: {
          headerClassName: 'whitespace-nowrap',
          cellClassName: 'whitespace-nowrap text-xs font-mono tabular-nums text-slate-500',
        },
        cell: ({ row }) => {
          const dt = row.original.createdAt;
          return dt ? new Date(dt).toLocaleDateString('es-PE') : '-';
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
          const post = row.original;
          const isPub = post.isPublished !== false;
          return (
            <div className="inline-flex items-center justify-end gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleTogglePublish(post);
                }}
                title={isPub ? 'Ocultar / pasar a borrador' : 'Publicar artículo'}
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
                  openEditModal(post);
                }}
                title="Editar artículo"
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
                  setPostToDelete(post);
                }}
                title="Eliminar artículo"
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

  return (
    <div className="space-y-3">
      <Card className="p-3 rounded-xl border-slate-200/80 shadow-2xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <IoNewspaperOutline className="w-5 h-5 text-[#164e43] shrink-0" />
              <span className="truncate">Blog de LIDINI</span>
              <Badge variant="secondary" size="xs" className="font-mono tabular-nums">
                {posts.length}
              </Badge>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Publica guías prácticas y artículos editoriales disponibles para el portal de landing de LIDINI.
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
              title="Refrescar artículos"
              className="size-11 md:size-8"
            >
              <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </Button>

            <Button type="button" size="sm" onClick={openCreateModal} className="h-11 md:h-8 whitespace-nowrap">
              <IoAddCircleOutline className="w-4 h-4 shrink-0" />
              <span className="sm:hidden">Nuevo</span>
              <span className="hidden sm:inline">Nuevo Artículo</span>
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
              placeholder="Buscar artículo por título o categoría..."
              className="h-11 md:h-8 pl-9 text-base md:text-xs bg-[#edf2f7] border-transparent focus-visible:bg-white"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Select value={publishFilter} onValueChange={(v) => setPublishFilter(v as any)}>
              <SelectTrigger className="flex-1 sm:flex-initial sm:w-36 h-11 md:h-8 text-base md:text-xs bg-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos estados</SelectItem>
                <SelectItem value="publicados">Publicados</SelectItem>
                <SelectItem value="borradores">Borradores</SelectItem>
              </SelectContent>
            </Select>

            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="flex-1 sm:flex-initial sm:w-40 h-11 md:h-8 text-base md:text-xs bg-white">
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
        data={filteredPosts}
        isLoading={isLoading}
        loadingRows={5}
        pageSize={20}
        getRowId={(row) => row.id}
        onRowClick={(post) => openEditModal(post)}
        emptyState={
          <Empty className="py-5">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <IoNewspaperOutline className="size-5 text-slate-400" />
              </EmptyMedia>
              <EmptyTitle className="text-sm font-semibold text-slate-700">
                Sin artículos en el blog
              </EmptyTitle>
              <EmptyDescription className="text-xs text-slate-500">
                Redacta el primer artículo para ayudar a los emprendedores a vender más con LIDINI.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        }
      />

      {/* Modal Crear / Editar Artículo */}
      <Dialog
        open={isModalOpen}
        onOpenChange={(open) => {
          if (!open && !isSaving) {
            setIsModalOpen(false);
            setEditingPost(null);
          }
        }}
      >
        <DialogContent className="md:max-w-2xl md:max-h-[92dvh] flex flex-col p-0 gap-0 overflow-hidden">
          <DialogHeader className="px-4 py-3 pr-10 border-b border-slate-100 bg-slate-50 shrink-0">
            <DialogTitle className="text-sm flex items-center gap-2">
              <IoNewspaperOutline className="w-5 h-5 text-[#164e43]" />
              <span>{editingPost ? 'Editar Artículo del Blog' : 'Nuevo Artículo del Blog'}</span>
            </DialogTitle>
            <DialogDescription className="sr-only">
              Editor de publicaciones para el blog oficial de LIDINI
            </DialogDescription>
          </DialogHeader>

          <div className="p-4 space-y-3 flex-1 min-h-0 overflow-y-auto">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <Label className="text-xs font-bold text-slate-700 block mb-1">
                  Título del Artículo *
                </Label>
                <Input
                  type="text"
                  placeholder="Ej: Cómo vender más por WhatsApp con tu catálogo"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="h-11 md:h-9 bg-slate-50 text-base md:text-xs"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <Label className="text-xs font-bold text-slate-700">Categoría</Label>
                  {onSaveCategory && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingInlineCat((v) => !v);
                        setInlineCatName('');
                      }}
                      className="inline-flex items-center gap-0.5 text-[0.7rem] font-semibold text-[#164e43] hover:underline cursor-pointer"
                    >
                      <IoAddCircleOutline className="w-3.5 h-3.5" />
                      <span>{isAddingInlineCat ? 'Cancelar' : 'Nueva'}</span>
                    </button>
                  )}
                </div>
                {isAddingInlineCat ? (
                  <div className="flex items-center gap-1.5">
                    <Input
                      type="text"
                      autoFocus
                      placeholder="Nombre de categoría..."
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
                      size="icon-sm"
                      disabled={isSavingInlineCat || !inlineCatName.trim()}
                      onClick={handleCreateInlineCategory}
                      title="Crear categoría"
                      className="size-11 md:size-9 shrink-0"
                    >
                      {isSavingInlineCat ? <Spinner className="size-3.5" /> : <IoCheckmarkOutline className="w-4 h-4" />}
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
            </div>

            {/* Portada */}
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-slate-700 block">Imagen de Portada</Label>
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  type="url"
                  placeholder="https://... o sube una imagen"
                  value={coverImageUrl}
                  onChange={(e) => setCoverImageUrl(e.target.value)}
                  className="h-11 md:h-9 bg-slate-50 text-base md:text-xs flex-1"
                />
                <input
                  ref={coverFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleCoverUpload}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isUploadingCover}
                  onClick={() => coverFileInputRef.current?.click()}
                  className="h-11 md:h-9 whitespace-nowrap shrink-0"
                >
                  {isUploadingCover ? (
                    <>
                      <Spinner className="size-3.5" />
                      <span>Subiendo...</span>
                    </>
                  ) : (
                    <>
                      <IoCloudUploadOutline className="w-4 h-4" />
                      <span>Subir Portada</span>
                    </>
                  )}
                </Button>
                {coverImageUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setCoverImageUrl('')}
                    title="Quitar portada"
                    className="size-11 md:size-9 text-slate-400 hover:text-rose-600 shrink-0"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                  </Button>
                )}
              </div>
              {coverImageUrl && (
                <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100 h-36">
                  <img
                    src={coverImageUrl}
                    alt="Vista previa de portada"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              {!coverImageUrl && (
                <div className="flex items-center gap-2 text-[0.72rem] text-slate-400">
                  <IoImagesOutline className="w-3.5 h-3.5" />
                  <span>Recomendado: 1200×630 px en formato JPG o WebP.</span>
                </div>
              )}
            </div>

            {/* Contenido + Vista previa */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-bold text-slate-700">
                  Contenido del Artículo *
                </Label>
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => setEditorTab('edit')}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition ${
                      editorTab === 'edit'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditorTab('preview')}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition ${
                      editorTab === 'preview'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    Vista previa
                  </button>
                </div>
              </div>

              {editorTab === 'edit' ? (
                <Textarea
                  rows={8}
                  placeholder={
                    'Usa # o ## para subtítulos y - para listas.\n\n## 1. Configura tu catálogo\nDescribe los pasos clave aquí...'
                  }
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className="bg-slate-50 text-base md:text-xs leading-relaxed min-h-[12rem]"
                />
              ) : (
                <div className="min-h-[12rem] max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-3.5">
                  {content.trim() ? (
                    renderFormattedPreview(content)
                  ) : (
                    <p className="text-xs text-slate-400 italic">Sin contenido todavía...</p>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <div>
                <p className="text-xs font-bold text-slate-800">Publicado en el Blog</p>
                <p className="text-xs text-slate-500">
                  Si está desactivado, quedará guardado como borrador solo para administradores.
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
                setEditingPost(null);
              }}
              className="w-full sm:w-auto h-12 md:h-8"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSaving || isUploadingCover || !title.trim() || !content.trim()}
              onClick={handleSubmit}
              className="w-full sm:w-auto h-12 md:h-8"
            >
              {isSaving ? (
                <>
                  <Spinner className="size-3.5" />
                  <span>Guardando...</span>
                </>
              ) : editingPost ? (
                'Guardar Cambios'
              ) : isPublished ? (
                'Publicar Artículo'
              ) : (
                'Guardar Borrador'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Gestionar Categorías del Blog */}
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
              <span>Categorías del Blog</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Crea, renombra o elimina categorías para organizar los artículos del blog.
            </DialogDescription>
          </DialogHeader>

          <div className="p-4 space-y-3 flex-1 min-h-0 overflow-y-auto">
            <div className="flex items-center gap-2">
              <Input
                type="text"
                placeholder="Ej: Marketing, Casos reales, Guías..."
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
                const count = postCountByCategory.get(cat.id) || 0;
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
                            {count} artículo{count === 1 ? '' : 's'}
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
                                  ? 'No se puede eliminar porque tiene artículos asignados'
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

      {/* Confirmar eliminación */}
      <AlertDialog
        open={Boolean(postToDelete)}
        onOpenChange={(open) => !open && !isDeleting && setPostToDelete(null)}
      >
        <AlertDialogContent className="md:max-w-md p-4">
          {postToDelete && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle className="flex items-center gap-2 text-base">
                  <IoNewspaperOutline className="w-5 h-5 text-rose-600" />
                  <span>¿Eliminar este artículo?</span>
                </AlertDialogTitle>
                <AlertDialogDescription className="text-xs sm:text-sm text-slate-500">
                  El artículo <strong>{postToDelete.title}</strong> dejará de estar disponible en el blog. Esta acción no se puede deshacer.
                </AlertDialogDescription>
              </AlertDialogHeader>

              <AlertDialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isDeleting}
                  onClick={() => setPostToDelete(null)}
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

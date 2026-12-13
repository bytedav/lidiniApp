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
} from '../../components/Icons';
import { AdminBlogPost } from '../../services/adminService';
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
  isLoading: boolean;
  onRefresh: () => void;
  onSavePost: (payload: {
    id?: string;
    title: string;
    slug?: string | null;
    excerpt?: string | null;
    content: string;
    coverImageUrl?: string | null;
    category?: string | null;
    tags?: string[];
    authorName?: string | null;
    isPublished?: boolean;
  }) => Promise<{ success: boolean; post?: AdminBlogPost; error?: string }>;
  onDeletePost: (postId: string) => Promise<{ success: boolean; error?: string }>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

const BLOG_CATEGORIES = [
  'Guías',
  'Estrategia',
  'Operaciones',
  'Casos de éxito',
  'Novedades',
  'Comunidad',
];

function slugifyTitle(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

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
  isLoading,
  onRefresh,
  onSavePost,
  onDeletePost,
  onToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('todas');
  const [publishFilter, setPublishFilter] = useState<'todos' | 'publicados' | 'borradores'>('todos');

  // Editor modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<AdminBlogPost | null>(null);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [category, setCategory] = useState('Guías');
  const [authorName, setAuthorName] = useState('Equipo LIDINI');
  const [tagsInput, setTagsInput] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [content, setContent] = useState('');
  const [isPublished, setIsPublished] = useState(true);
  const [editorTab, setEditorTab] = useState<'edit' | 'preview'>('edit');
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Delete dialog state
  const [postToDelete, setPostToDelete] = useState<AdminBlogPost | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const coverFileInputRef = useRef<HTMLInputElement | null>(null);

  const availableCategories = useMemo(() => {
    const set = new Set<string>(BLOG_CATEGORIES);
    posts.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [posts]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((post) => {
      const isPub = post.isPublished !== false;
      if (publishFilter === 'publicados' && !isPub) return false;
      if (publishFilter === 'borradores' && isPub) return false;
      if (categoryFilter !== 'todas' && post.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        post.title.toLowerCase().includes(q) ||
        post.slug.toLowerCase().includes(q) ||
        (post.excerpt || '').toLowerCase().includes(q) ||
        post.category.toLowerCase().includes(q) ||
        (post.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [posts, searchQuery, categoryFilter, publishFilter]);

  const openCreateModal = () => {
    setEditingPost(null);
    setTitle('');
    setSlug('');
    setSlugTouched(false);
    setCategory('Guías');
    setAuthorName('Equipo LIDINI');
    setTagsInput('');
    setExcerpt('');
    setCoverImageUrl('');
    setContent('');
    setIsPublished(true);
    setEditorTab('edit');
    setIsModalOpen(true);
  };

  const openEditModal = (post: AdminBlogPost) => {
    setEditingPost(post);
    setTitle(post.title || '');
    setSlug(post.slug || '');
    setSlugTouched(true);
    setCategory(post.category || 'Guías');
    setAuthorName(post.authorName || 'Equipo LIDINI');
    setTagsInput(Array.isArray(post.tags) ? post.tags.join(', ') : '');
    setExcerpt(post.excerpt || '');
    setCoverImageUrl(post.coverImageUrl || '');
    setContent(post.content || '');
    setIsPublished(post.isPublished !== false);
    setEditorTab('edit');
    setIsModalOpen(true);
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
    const parsedTags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    setIsSaving(true);
    const res = await onSavePost({
      ...(editingPost ? { id: editingPost.id } : {}),
      title: title.trim(),
      slug: slug.trim() || slugifyTitle(title.trim()) || null,
      excerpt: excerpt.trim() || null,
      content: content.trim(),
      coverImageUrl: coverImageUrl.trim() || null,
      category: category || 'Guías',
      tags: parsedTags,
      authorName: authorName.trim() || 'Equipo LIDINI',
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
      slug: post.slug,
      excerpt: post.excerpt,
      content: post.content,
      coverImageUrl: post.coverImageUrl,
      category: post.category,
      tags: post.tags,
      authorName: post.authorName,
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
        accessorKey: 'authorName',
        header: 'Autor',
        meta: {
          headerClassName: 'whitespace-nowrap',
          cellClassName: 'whitespace-nowrap text-xs text-slate-600',
        },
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
        accessorFn: (row) => row.publishedAt || row.createdAt || '',
        header: 'Fecha',
        meta: {
          headerClassName: 'whitespace-nowrap',
          cellClassName: 'whitespace-nowrap text-xs font-mono tabular-nums text-slate-500',
        },
        cell: ({ row }) => {
          const dt = row.original.publishedAt || row.original.createdAt;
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
    []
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
              Publica guías prácticas, estrategias de venta y novedades editoriales visibles en el portal de los comercios.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-auto">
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
              placeholder="Buscar artículo por título, slug, tag o categoría..."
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
                  <SelectItem key={cat} value={cat}>
                    {cat}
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-bold text-slate-700 block mb-1">
                  Título del Artículo *
                </Label>
                <Input
                  type="text"
                  placeholder="Ej: Cómo vender más por WhatsApp con tu catálogo"
                  value={title}
                  onChange={(e) => {
                    const next = e.target.value;
                    setTitle(next);
                    if (!slugTouched) {
                      setSlug(slugifyTitle(next));
                    }
                  }}
                  className="h-11 md:h-9 bg-slate-50 text-base md:text-xs"
                />
              </div>

              <div>
                <Label className="text-xs font-bold text-slate-700 block mb-1">
                  Slug URL
                </Label>
                <Input
                  type="text"
                  placeholder="como-vender-mas-por-whatsapp"
                  value={slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlug(slugifyTitle(e.target.value));
                  }}
                  className="h-11 md:h-9 bg-slate-50 font-mono text-base md:text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label className="text-xs font-bold text-slate-700 block mb-1">Categoría</Label>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger className="h-11 md:h-9 bg-slate-50 text-base md:text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {availableCategories.map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-bold text-slate-700 block mb-1">Autor</Label>
                <Input
                  type="text"
                  placeholder="Equipo LIDINI"
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  className="h-11 md:h-9 bg-slate-50 text-base md:text-xs"
                />
              </div>

              <div>
                <Label className="text-xs font-bold text-slate-700 block mb-1">
                  Etiquetas (separadas por coma)
                </Label>
                <Input
                  type="text"
                  placeholder="ventas, whatsapp, catálogo"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  className="h-11 md:h-9 bg-slate-50 text-base md:text-xs"
                />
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

            <div>
              <Label className="text-xs font-bold text-slate-700 block mb-1">
                Resumen / Extracto
              </Label>
              <Textarea
                rows={2}
                placeholder="Breve introducción que aparecerá en la tarjeta del blog..."
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
                className="bg-slate-50 text-base md:text-xs"
              />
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

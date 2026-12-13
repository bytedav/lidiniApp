import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IoNewspaperOutline,
  IoSearchOutline,
  IoArrowBackOutline,
  IoArrowForwardOutline,
  IoCalendarOutline,
  IoPersonOutline,
  IoTimeOutline,
  IoRefreshOutline,
} from '../components/Icons';
import {
  fetchPublicBlogPostBySlug,
  fetchPublicBlogPosts,
  type PublicBlogPost,
} from '../services/saasPublicService';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '../components/ui/empty';
import { Input } from '../components/ui/input';
import { Skeleton } from '../components/Skeleton';

interface BlogViewProps {
  selectedSlug?: string | null;
  onSelectSlug?: (slug: string | null) => void;
}

function estimateReadingMinutes(text: string): number {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 180));
}

function renderInlineFormatting(line: string): React.ReactNode {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function renderArticleBody(content: string): React.ReactNode {
  const lines = String(content || '').split('\n');
  return (
    <div className="space-y-3.5 text-sm sm:text-[0.9375rem] text-slate-700 leading-relaxed">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1.5" />;
        if (trimmed.startsWith('### ')) {
          return (
            <h4 key={i} className="text-base font-bold text-slate-900 pt-2">
              {renderInlineFormatting(trimmed.slice(4))}
            </h4>
          );
        }
        if (trimmed.startsWith('## ')) {
          return (
            <h3 key={i} className="text-lg font-bold text-slate-900 pt-3">
              {renderInlineFormatting(trimmed.slice(3))}
            </h3>
          );
        }
        if (trimmed.startsWith('# ')) {
          return (
            <h2 key={i} className="text-xl font-bold text-slate-900 pt-3">
              {renderInlineFormatting(trimmed.slice(2))}
            </h2>
          );
        }
        if (trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
          return (
            <div key={i} className="flex items-start gap-2.5 pl-2">
              <span className="text-[#164e43] font-bold mt-0.5">•</span>
              <span>{renderInlineFormatting(trimmed.slice(2))}</span>
            </div>
          );
        }
        return <p key={i}>{renderInlineFormatting(line)}</p>;
      })}
    </div>
  );
}

export const BlogView: React.FC<BlogViewProps> = ({ selectedSlug, onSelectSlug }) => {
  const [posts, setPosts] = useState<PublicBlogPost[]>([]);
  const [directSlugPost, setDirectSlugPost] = useState<PublicBlogPost | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Todas');
  const [internalSlug, setInternalSlug] = useState<string | null>(null);

  const activeSlug = selectedSlug !== undefined ? selectedSlug : internalSlug;
  const setActiveSlug = (slug: string | null) => {
    setInternalSlug(slug);
    onSelectSlug?.(slug);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const loadData = useCallback(async (silent = false, forceFresh = false) => {
    if (!silent) setIsLoading(true);
    else setIsRefreshing(true);
    const list = await fetchPublicBlogPosts(forceFresh);
    setPosts(list);
    setIsLoading(false);
    setIsRefreshing(false);
  }, []);

  useEffect(() => {
    void loadData(false, false);
  }, [loadData]);

  useEffect(() => {
    const onInvalidate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ scope?: string }>)?.detail;
      if (detail?.scope === 'blog') {
        void loadData(true, true);
      }
    };
    window.addEventListener('lidini:platform-invalidate', onInvalidate);
    return () => window.removeEventListener('lidini:platform-invalidate', onInvalidate);
  }, [loadData]);

  const activePost = useMemo(() => {
    if (!activeSlug) return null;
    return (
      posts.find((p) => p.slug === activeSlug) ||
      (directSlugPost?.slug === activeSlug ? directSlugPost : null)
    );
  }, [activeSlug, posts, directSlugPost]);

  useEffect(() => {
    if (!activeSlug || isLoading) return;
    if (posts.some((p) => p.slug === activeSlug)) {
      setDirectSlugPost(null);
      return;
    }
    let cancelled = false;
    void fetchPublicBlogPostBySlug(activeSlug).then((found) => {
      if (!cancelled && found) setDirectSlugPost(found);
    });
    return () => {
      cancelled = true;
    };
  }, [activeSlug, isLoading, posts]);

  const categories = useMemo(() => {
    const set = new Set<string>(['Todas']);
    posts.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [posts]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((post) => {
      if (selectedCategory !== 'Todas' && post.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        post.title.toLowerCase().includes(q) ||
        (post.excerpt || '').toLowerCase().includes(q) ||
        post.category.toLowerCase().includes(q) ||
        (post.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [posts, searchQuery, selectedCategory]);

  // Single article reader view
  if (activeSlug) {
    if (isLoading && !activePost) {
      return (
        <div className="max-w-3xl mx-auto space-y-4">
          <Skeleton className="h-9 w-36 rounded-xl" />
          <Card className="p-6 rounded-2xl space-y-4">
            <Skeleton className="h-64 w-full rounded-xl" />
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
          </Card>
        </div>
      );
    }

    if (!activePost) {
      return (
        <div className="max-w-3xl mx-auto space-y-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setActiveSlug(null)}
            className="h-10 md:h-8"
          >
            <IoArrowBackOutline className="w-4 h-4" />
            <span>Volver al Blog</span>
          </Button>
          <Card className="p-6 rounded-2xl">
            <Empty className="py-6">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <IoNewspaperOutline className="size-6 text-slate-400" />
                </EmptyMedia>
                <EmptyTitle>Artículo no encontrado</EmptyTitle>
                <EmptyDescription>
                  Este artículo ya no está disponible o fue movido a borradores.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </Card>
        </div>
      );
    }

    const relatedPosts = posts
      .filter((p) => p.id !== activePost.id)
      .sort((a, b) => (a.category === activePost.category ? -1 : 1) - (b.category === activePost.category ? -1 : 1))
      .slice(0, 2);

    const readMinutes = estimateReadingMinutes(activePost.content);
    const displayDate = activePost.publishedAt || activePost.createdAt;

    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setActiveSlug(null)}
          className="h-10 md:h-8"
        >
          <IoArrowBackOutline className="w-4 h-4" />
          <span>Volver al Blog</span>
        </Button>

        <Card className="overflow-hidden rounded-2xl border-slate-200/80 bg-white shadow-2xs p-0">
          {activePost.coverImageUrl && (
            <div className="aspect-[2/1] w-full bg-slate-100 overflow-hidden border-b border-slate-100">
              <img
                src={activePost.coverImageUrl}
                alt={activePost.title}
                className="w-full h-full object-cover"
              />
            </div>
          )}

          <div className="p-5 sm:p-7 space-y-5">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <Badge variant="outline" size="xs" className="bg-emerald-50 text-[#164e43] border-emerald-200">
                  {activePost.category}
                </Badge>
                <span className="inline-flex items-center gap-1">
                  <IoTimeOutline className="w-3.5 h-3.5" />
                  {readMinutes} min de lectura
                </span>
                {displayDate && (
                  <span className="inline-flex items-center gap-1 font-mono">
                    <IoCalendarOutline className="w-3.5 h-3.5" />
                    {new Date(displayDate).toLocaleDateString('es-PE', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <IoPersonOutline className="w-3.5 h-3.5" />
                  {activePost.authorName}
                </span>
              </div>

              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 leading-tight">
                {activePost.title}
              </h1>

              {activePost.excerpt && (
                <p className="text-sm sm:text-base text-slate-500 leading-relaxed">
                  {activePost.excerpt}
                </p>
              )}
            </div>

            <div className="border-t border-slate-100 pt-5">
              {renderArticleBody(activePost.content)}
            </div>

            {Array.isArray(activePost.tags) && activePost.tags.length > 0 && (
              <div className="pt-4 border-t border-slate-100 flex items-center gap-1.5 flex-wrap">
                {activePost.tags.map((tag) => (
                  <Badge key={tag} variant="secondary" appearance="light" size="xs">
                    #{tag}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </Card>

        {relatedPosts.length > 0 && (
          <div className="space-y-2.5 pt-2">
            <h3 className="text-sm font-bold text-slate-800">También te puede interesar</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {relatedPosts.map((rel) => (
                <Card
                  key={rel.id}
                  onClick={() => setActiveSlug(rel.slug)}
                  className="p-3.5 rounded-2xl border-slate-200/80 hover:border-[#164e43]/40 transition cursor-pointer space-y-1.5 bg-white"
                >
                  <Badge variant="outline" size="xs" className="bg-slate-50 text-slate-700 border-slate-200">
                    {rel.category}
                  </Badge>
                  <h4 className="font-bold text-sm text-slate-900 line-clamp-2">{rel.title}</h4>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#164e43]">
                    <span>Leer artículo</span>
                    <IoArrowForwardOutline className="w-3.5 h-3.5" />
                  </span>
                </Card>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Listing View
  const leadPost = filtered.length > 0 && !searchQuery.trim() && selectedCategory === 'Todas' ? filtered[0] : null;
  const gridPosts = leadPost ? filtered.slice(1) : filtered;

  return (
    <div className="space-y-4">
      <Card className="p-4 sm:p-5 rounded-2xl border-slate-200/80 bg-gradient-to-br from-white via-white to-emerald-50/40 shadow-2xs space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#164e43] text-white flex items-center justify-center shrink-0 shadow-xs">
              <IoNewspaperOutline className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                  Blog de LIDINI
                </h1>
                <Badge variant="secondary" size="xs" className="font-mono tabular-nums">
                  {posts.length} artículo{posts.length === 1 ? '' : 's'}
                </Badge>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Guías, casos reales y consejos prácticos para escalar las ventas de tu negocio digital.
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadData(true, true)}
            disabled={isLoading || isRefreshing}
            className="h-10 md:h-8 self-start sm:self-auto shrink-0"
          >
            <IoRefreshOutline className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </Button>
        </div>

        <div className="relative pt-2 border-t border-slate-100">
          <IoSearchOutline className="absolute left-3 top-[calc(50%+4px)] -translate-y-1/2 text-slate-400 w-4 h-4" />
          <Input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar artículos por tema, título o etiqueta..."
            className="h-11 md:h-9 pl-9 text-base md:text-xs bg-[#edf2f7] border-transparent focus-visible:bg-white"
          />
        </div>

        {categories.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {categories.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                    active
                      ? 'bg-[#164e43] text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        )}
      </Card>

      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Card key={idx} className="overflow-hidden rounded-2xl border-slate-200/80 p-0">
              <Skeleton className="w-full h-44" />
              <div className="p-4 space-y-2">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-5 w-4/5" />
                <Skeleton className="h-3.5 w-full" />
              </div>
            </Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-6 rounded-2xl border-slate-200/80">
          <Empty className="py-6">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <IoNewspaperOutline className="size-6 text-slate-400" />
              </EmptyMedia>
              <EmptyTitle className="text-base font-semibold text-slate-700">
                {posts.length === 0
                  ? 'Aún no hay publicaciones en el blog'
                  : 'No encontramos artículos con ese criterio'}
              </EmptyTitle>
              <EmptyDescription className="text-xs text-slate-500">
                {posts.length === 0
                  ? 'Muy pronto compartiremos guías y novedades para impulsar tus ventas.'
                  : 'Intenta con otro término o selecciona otra categoría.'}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </Card>
      ) : (
        <div className="space-y-4">
          {leadPost && (
            <Card
              onClick={() => setActiveSlug(leadPost.slug)}
              className="group overflow-hidden rounded-2xl border-slate-200/80 hover:border-[#164e43]/40 hover:shadow-md transition-all cursor-pointer p-0 grid grid-cols-1 md:grid-cols-2 bg-white"
            >
              <div className="aspect-[16/10] md:aspect-auto md:h-full bg-slate-100 overflow-hidden">
                {leadPost.coverImageUrl ? (
                  <img
                    src={leadPost.coverImageUrl}
                    alt={leadPost.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full min-h-48 bg-gradient-to-br from-[#164e43] to-[#1b4d3e] flex items-center justify-center">
                    <IoNewspaperOutline className="w-12 h-12 text-emerald-100/70" />
                  </div>
                )}
              </div>

              <div className="p-5 sm:p-6 flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 flex-wrap text-xs text-slate-500">
                    <Badge variant="outline" size="xs" className="bg-emerald-50 text-[#164e43] border-emerald-200">
                      {leadPost.category}
                    </Badge>
                    <span className="inline-flex items-center gap-1">
                      <IoTimeOutline className="w-3.5 h-3.5" />
                      {estimateReadingMinutes(leadPost.content)} min
                    </span>
                  </div>
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug group-hover:text-[#164e43] transition-colors">
                    {leadPost.title}
                  </h2>
                  {leadPost.excerpt && (
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed line-clamp-3">
                      {leadPost.excerpt}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                  <span className="text-slate-500">
                    {leadPost.authorName} ·{' '}
                    {leadPost.publishedAt || leadPost.createdAt
                      ? new Date(leadPost.publishedAt || leadPost.createdAt || '').toLocaleDateString('es-PE')
                      : ''}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[#164e43]">
                    <span>Leer más</span>
                    <IoArrowForwardOutline className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </div>
              </div>
            </Card>
          )}

          {gridPosts.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {gridPosts.map((post) => (
                <Card
                  key={post.id}
                  onClick={() => setActiveSlug(post.slug)}
                  className="group overflow-hidden rounded-2xl border-slate-200/80 hover:border-[#164e43]/40 hover:shadow-md transition-all cursor-pointer p-0 flex flex-col bg-white"
                >
                  <div className="aspect-[16/10] bg-slate-100 overflow-hidden">
                    {post.coverImageUrl ? (
                      <img
                        src={post.coverImageUrl}
                        alt={post.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-emerald-50 to-slate-100 flex items-center justify-center">
                        <IoNewspaperOutline className="w-9 h-9 text-[#164e43]/40" />
                      </div>
                    )}
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <Badge variant="outline" size="xs" className="bg-slate-50 text-slate-700 border-slate-200">
                          {post.category}
                        </Badge>
                        <span className="inline-flex items-center gap-1">
                          <IoTimeOutline className="w-3 h-3" />
                          {estimateReadingMinutes(post.content)} min
                        </span>
                      </div>
                      <h3 className="font-bold text-slate-900 text-sm sm:text-[0.9375rem] leading-snug group-hover:text-[#164e43] transition-colors line-clamp-2">
                        {post.title}
                      </h3>
                      {post.excerpt && (
                        <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">
                          {post.excerpt}
                        </p>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                      <span className="text-slate-400 truncate">
                        {post.publishedAt || post.createdAt
                          ? new Date(post.publishedAt || post.createdAt || '').toLocaleDateString('es-PE')
                          : post.authorName}
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-[#164e43] shrink-0">
                        <span>Leer</span>
                        <IoArrowForwardOutline className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

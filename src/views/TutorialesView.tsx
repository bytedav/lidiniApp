import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IoVideocamOutline,
  IoPlayCircleOutline,
  IoSearchOutline,
  IoTimeOutline,
  IoRefreshOutline,
  IoArrowForwardOutline,
  IoSchoolOutline,
} from '../components/Icons';
import {
  fetchPublicTutorials,
  type PublicTutorialItem,
} from '../services/saasPublicService';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '../components/ui/empty';
import { Input } from '../components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { Skeleton } from '../components/Skeleton';

interface TutorialesViewProps {
  selectedTutorialId?: string | null;
  onSelectTutorial?: (tutorialId: string | null) => void;
}

function getEmbedInfo(rawUrl: string): {
  type: 'youtube' | 'vimeo' | 'video';
  src: string;
} {
  const url = String(rawUrl || '').trim();
  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/
  );
  if (ytMatch?.[1]) {
    return { type: 'youtube', src: `https://www.youtube.com/embed/${ytMatch[1]}?rel=0&autoplay=1` };
  }
  const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch?.[1]) {
    return { type: 'vimeo', src: `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1` };
  }
  return { type: 'video', src: url };
}

function getLevelBadgeClass(level: string): string {
  const norm = level.toLowerCase();
  if (norm.includes('avanzado')) return 'bg-purple-50 text-purple-800 border-purple-200';
  if (norm.includes('intermedio')) return 'bg-sky-50 text-sky-800 border-sky-200';
  return 'bg-emerald-50 text-[#164e43] border-emerald-200';
}

export const TutorialesView: React.FC<TutorialesViewProps> = ({
  selectedTutorialId,
  onSelectTutorial,
}) => {
  const [tutorials, setTutorials] = useState<PublicTutorialItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todas');
  const [selectedLevel, setSelectedLevel] = useState<string>('todos');
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(null);

  const activeId = selectedTutorialId !== undefined ? selectedTutorialId : internalSelectedId;
  const setActiveId = (id: string | null) => {
    setInternalSelectedId(id);
    onSelectTutorial?.(id);
  };

  const loadData = useCallback(async (silent = false, forceFresh = false) => {
    if (!silent) setIsLoading(true);
    else setIsRefreshing(true);
    const list = await fetchPublicTutorials(forceFresh);
    setTutorials(list);
    setIsLoading(false);
    setIsRefreshing(false);
  }, []);

  useEffect(() => {
    void loadData(false, false);
  }, [loadData]);

  useEffect(() => {
    const onInvalidate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ scope?: string }>)?.detail;
      if (detail?.scope === 'tutorials') {
        void loadData(true, true);
      }
    };
    window.addEventListener('lidini:platform-invalidate', onInvalidate);
    return () => window.removeEventListener('lidini:platform-invalidate', onInvalidate);
  }, [loadData]);

  const categories = useMemo(() => {
    const set = new Set<string>(['Todas']);
    tutorials.forEach((t) => {
      if (t.category) set.add(t.category);
    });
    return Array.from(set);
  }, [tutorials]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tutorials.filter((item) => {
      if (selectedCategory !== 'Todas' && item.category !== selectedCategory) return false;
      if (selectedLevel !== 'todos' && item.level !== selectedLevel) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.level.toLowerCase().includes(q)
      );
    });
  }, [tutorials, searchQuery, selectedCategory, selectedLevel]);

  const activeTutorial = useMemo(
    () => (activeId ? tutorials.find((t) => t.id === activeId) || null : null),
    [tutorials, activeId]
  );

  const nextTutorial = useMemo(() => {
    if (!activeTutorial) return null;
    const list = filtered.length > 0 ? filtered : tutorials;
    const idx = list.findIndex((t) => t.id === activeTutorial.id);
    if (idx >= 0 && idx + 1 < list.length) return list[idx + 1];
    return null;
  }, [activeTutorial, filtered, tutorials]);

  const activeMedia = activeTutorial ? getEmbedInfo(activeTutorial.videoUrl) : null;

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <Card className="p-4 sm:p-5 rounded-2xl border-slate-200/80 bg-gradient-to-br from-white via-white to-emerald-50/40 shadow-2xs space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#164e43] text-white flex items-center justify-center shrink-0 shadow-xs">
              <IoSchoolOutline className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                  Tutoriales LIDINI
                </h1>
                <Badge variant="secondary" size="xs" className="font-mono tabular-nums">
                  {tutorials.length} video{tutorials.length === 1 ? '' : 's'}
                </Badge>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Aprende paso a paso a configurar tu catálogo, vender más con WhatsApp, usar Caja y potenciar tu tienda.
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

        {/* Search & Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-2 border-t border-slate-100">
          <div className="relative flex-1 min-w-0">
            <IoSearchOutline className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar tutorial (ej: catálogo, whatsapp, caja, envíos...)"
              className="h-11 md:h-9 pl-9 text-base md:text-xs bg-[#edf2f7] border-transparent focus-visible:bg-white"
            />
          </div>

          <Select value={selectedLevel} onValueChange={setSelectedLevel}>
            <SelectTrigger className="w-full sm:w-40 h-11 md:h-9 text-base md:text-xs bg-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los niveles</SelectItem>
              <SelectItem value="Básico">Básico</SelectItem>
              <SelectItem value="Intermedio">Intermedio</SelectItem>
              <SelectItem value="Avanzado">Avanzado</SelectItem>
            </SelectContent>
          </Select>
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

      {/* Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Card key={idx} className="overflow-hidden rounded-2xl border-slate-200/80 p-0">
              <Skeleton className="w-full aspect-video" />
              <div className="p-3.5 space-y-2">
                <Skeleton className="h-4 w-24" />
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
                <IoVideocamOutline className="size-6 text-slate-400" />
              </EmptyMedia>
              <EmptyTitle className="text-base font-semibold text-slate-700">
                {tutorials.length === 0
                  ? 'Pronto subiremos nuevos tutoriales'
                  : 'No hay tutoriales con ese filtro'}
              </EmptyTitle>
              <EmptyDescription className="text-xs text-slate-500">
                {tutorials.length === 0
                  ? 'Nuestro equipo está preparando guías en video para ayudarte a sacarle el máximo provecho a tu negocio.'
                  : 'Prueba limpiando el buscador o cambiando la categoría seleccionada.'}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((item) => (
            <Card
              key={item.id}
              onClick={() => setActiveId(item.id)}
              className="group overflow-hidden rounded-2xl border-slate-200/80 hover:border-[#164e43]/40 hover:shadow-md transition-all cursor-pointer p-0 flex flex-col bg-white"
            >
              <div className="relative aspect-video bg-slate-900 overflow-hidden">
                {item.thumbnailUrl ? (
                  <img
                    src={item.thumbnailUrl}
                    alt={item.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    loading="lazy"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#164e43] via-[#1b4d3e] to-slate-900 flex items-center justify-center">
                    <IoVideocamOutline className="w-10 h-10 text-emerald-200/70" />
                  </div>
                )}

                <div className="absolute inset-0 bg-slate-950/20 group-hover:bg-slate-950/35 transition-colors flex items-center justify-center">
                  <div className="w-12 h-12 rounded-full bg-white/95 text-[#164e43] shadow-lg flex items-center justify-center group-hover:scale-110 transition-transform">
                    <IoPlayCircleOutline className="w-7 h-7" />
                  </div>
                </div>

                {item.durationLabel && (
                  <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950/80 text-white text-[0.7rem] font-mono font-semibold">
                    <IoTimeOutline className="w-3 h-3" />
                    {item.durationLabel}
                  </span>
                )}
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Badge variant="outline" size="xs" className="bg-slate-50 text-slate-700 border-slate-200">
                      {item.category}
                    </Badge>
                    <Badge
                      variant="outline"
                      size="xs"
                      className={getLevelBadgeClass(item.level)}
                    >
                      {item.level}
                    </Badge>
                  </div>
                  <h3 className="font-bold text-slate-900 text-sm sm:text-[0.9375rem] leading-snug group-hover:text-[#164e43] transition-colors line-clamp-2">
                    {item.title}
                  </h3>
                  {item.description && (
                    <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">
                      {item.description}
                    </p>
                  )}
                </div>

                <div className="pt-1 flex items-center justify-between text-xs font-semibold text-[#164e43]">
                  <span>Ver tutorial</span>
                  <IoArrowForwardOutline className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Theater Video Player Modal */}
      <Dialog open={Boolean(activeTutorial)} onOpenChange={(open) => !open && setActiveId(null)}>
        <DialogContent className="md:max-w-4xl p-0 gap-0 overflow-hidden">
          {activeTutorial && activeMedia && (
            <>
              <div className="bg-black aspect-video w-full">
                {activeMedia.type === 'video' ? (
                  <video
                    key={activeTutorial.id}
                    src={activeMedia.src}
                    controls
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <iframe
                    key={activeTutorial.id}
                    src={activeMedia.src}
                    title={activeTutorial.title}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                )}
              </div>

              <div className="p-4 sm:p-5 bg-white space-y-3">
                <DialogHeader className="text-left space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="outline" size="xs" className="bg-slate-50 text-slate-700 border-slate-200">
                      {activeTutorial.category}
                    </Badge>
                    <Badge
                      variant="outline"
                      size="xs"
                      className={getLevelBadgeClass(activeTutorial.level)}
                    >
                      {activeTutorial.level}
                    </Badge>
                    {activeTutorial.durationLabel && (
                      <span className="inline-flex items-center gap-1 text-xs font-mono text-slate-500">
                        <IoTimeOutline className="w-3.5 h-3.5" />
                        {activeTutorial.durationLabel}
                      </span>
                    )}
                  </div>
                  <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                    {activeTutorial.title}
                  </DialogTitle>
                  <DialogDescription className="sr-only">
                    Reproductor de video tutorial {activeTutorial.title}
                  </DialogDescription>
                </DialogHeader>

                {activeTutorial.description && (
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                    {activeTutorial.description}
                  </p>
                )}

                {nextTutorial && (
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-[0.7rem] font-bold uppercase tracking-wider text-slate-400 block">
                        Siguiente tutorial
                      </span>
                      <span className="text-xs font-semibold text-slate-800 truncate block">
                        {nextTutorial.title}
                      </span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setActiveId(nextTutorial.id)}
                      className="h-9 shrink-0"
                    >
                      <span>Siguiente</span>
                      <IoArrowForwardOutline className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

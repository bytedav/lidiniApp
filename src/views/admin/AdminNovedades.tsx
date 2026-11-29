import React, { useMemo, useState } from 'react';
import {
  IoMegaphoneOutline,
  IoAddCircleOutline,
  IoTrashOutline,
  IoRefreshOutline,
  IoPeopleOutline,
  IoCalendarOutline,
  IoStorefrontOutline,
  IoChevronForwardOutline,
  IoCreateOutline,
  IoSearchOutline,
  IoEyeOutline,
  IoEyeOffOutline,
} from '../../components/Icons';
import { AdminNewsItem, NEWS_BADGE_CONFIG } from '../../services/adminService';
import { getCanonicalPlanMeta } from '../../utils/planMeta';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { DataTable, type LidiniColumnDef } from '../../components/ui/data-table';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '../../components/ui/empty';
import { Input } from '../../components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '../../components/ui/sheet';

interface AdminNovedadesProps {
  newsList: AdminNewsItem[];
  isLoading: boolean;
  onRefresh: () => void;
  onOpenCreate: () => void;
  onEditNews: (news: AdminNewsItem) => void;
  onTogglePublish: (news: AdminNewsItem) => void;
  onDeleteNews: (news: AdminNewsItem) => void;
}

export const AdminNovedades: React.FC<AdminNovedadesProps> = ({
  newsList,
  isLoading,
  onRefresh,
  onOpenCreate,
  onEditNews,
  onTogglePublish,
  onDeleteNews,
}) => {
  const [selectedNewsId, setSelectedNewsId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [publishFilter, setPublishFilter] = useState<'todas' | 'publicadas' | 'borradores'>('todas');
  const [badgeFilter, setBadgeFilter] = useState<string>('todos');

  const selectedNews = selectedNewsId ? newsList.find((n) => n.id === selectedNewsId) || null : null;

  const availableFilterBadges = useMemo(() => {
    const set = new Set<string>();
    newsList.forEach((n) => {
      if (n.badge) set.add(n.badge);
    });
    return Array.from(set);
  }, [newsList]);

  const filteredNews = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return newsList.filter((item) => {
      const isPub = item.isPublished !== false;
      if (publishFilter === 'publicadas' && !isPub) return false;
      if (publishFilter === 'borradores' && isPub) return false;
      if (badgeFilter !== 'todos' && item.badge !== badgeFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        (item.storeName || '').toLowerCase().includes(q) ||
        item.badge.toLowerCase().includes(q)
      );
    });
  }, [newsList, searchQuery, publishFilter, badgeFilter]);

  const columns = useMemo<LidiniColumnDef<AdminNewsItem>[]>(
    () => [
      {
        accessorKey: 'badge',
        header: 'Tipo',
        meta: { headerClassName: 'whitespace-nowrap', cellClassName: 'whitespace-nowrap' },
        cell: ({ row }) => {
          const item = row.original;
          const cfg = NEWS_BADGE_CONFIG[item.badge] || {
            bg: 'bg-emerald-100',
            text: 'text-emerald-800',
            border: 'border-emerald-200',
          };
          return (
            <Badge
              size="xs"
              className={`uppercase rounded border ${cfg.bg} ${cfg.text} ${cfg.border}`}
            >
              {item.badge}
            </Badge>
          );
        },
      },
      {
        accessorKey: 'title',
        header: 'Título',
        meta: { cellClassName: 'max-w-[17.5rem]' },
        cell: ({ row }) => (
          <div>
            <div className="font-bold text-slate-900 truncate">{row.original.title}</div>
            <div className="text-xs text-slate-500 truncate mt-0.5">{row.original.description}</div>
          </div>
        ),
      },
      {
        id: 'audience',
        accessorFn: (row) => row.storeName || row.targetAudience || '',
        header: 'Audiencia',
        meta: { headerClassName: 'whitespace-nowrap', cellClassName: 'whitespace-nowrap' },
        cell: ({ row }) => {
          const item = row.original;
          if (item.storeName) {
            return (
              <Badge variant="warning" size="xs" className="gap-1">
                <IoStorefrontOutline className="w-3 h-3 shrink-0" />
                <span>{item.storeName}</span>
              </Badge>
            );
          }
          if (item.targetAudience === 'todos') {
            return (
              <span className="inline-flex items-center gap-1 text-xs text-slate-600 font-medium whitespace-nowrap">
                <IoPeopleOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Todas las empresas</span>
              </span>
            );
          }
          const planMeta = getCanonicalPlanMeta(item.targetAudience);
          return (
            <Badge
              appearance="solid"
              className={`px-2 py-0.5 rounded-md text-xs md:text-[0.625rem] font-bold tracking-wider uppercase border-transparent ${planMeta.badgeClass}`}
            >
              {planMeta.name}
            </Badge>
          );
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
        accessorFn: (row) => row.createdAt || row.dateStr || '',
        header: 'Fecha',
        meta: {
          headerClassName: 'whitespace-nowrap',
          cellClassName: 'whitespace-nowrap text-xs font-mono tabular-nums text-slate-500',
        },
        cell: ({ row }) => {
          const item = row.original;
          return item.createdAt
            ? new Date(item.createdAt).toLocaleDateString('es-PE')
            : item.dateStr;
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
                  onTogglePublish(item);
                }}
                title={isPub ? 'Pausar / pasar a borrador' : 'Publicar comunicado'}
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
                  onEditNews(item);
                }}
                title="Editar comunicado"
                className="size-11 md:size-7 text-slate-500 hover:text-[#164e43]"
              >
                <IoCreateOutline className="w-4 h-4" />
              </Button>
              <Button
                type="button"
                variant="soft"
                size="xs"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedNewsId(item.id);
                }}
                className="h-11 md:h-7 px-3 md:px-2.5"
              >
                <span>Ver</span>
                <IoChevronForwardOutline className="w-3.5 h-3.5" />
              </Button>
            </div>
          );
        },
      },
    ],
    [onEditNews, onTogglePublish]
  );

  return (
    <div className="space-y-3">
      {/* Barra superior y filtros */}
      <Card className="p-3 rounded-xl border-slate-200/80 shadow-2xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h3 className="font-bold text-slate-900 text-base flex items-center gap-2 min-w-0 flex-1">
            <IoMegaphoneOutline className="w-5 h-5 text-[#164e43] shrink-0" />
            <span className="truncate">Novedades y Anuncios</span>
            <Badge variant="secondary" size="xs" className="font-mono tabular-nums">
              {newsList.length}
            </Badge>
          </h3>

          <div className="flex items-center gap-2 shrink-0 ml-auto">
            <Button
              type="button"
              variant="secondary"
              size="icon-sm"
              onClick={onRefresh}
              title="Refrescar novedades"
              className="size-11 md:size-8"
            >
              <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </Button>

            <Button type="button" size="sm" onClick={onOpenCreate} className="h-11 md:h-8 whitespace-nowrap">
              <IoAddCircleOutline className="w-4 h-4 shrink-0" />
              <span className="sm:hidden">Nueva</span>
              <span className="hidden sm:inline">Nueva Novedad</span>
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
              placeholder="Buscar comunicado, mensaje o empresa destino..."
              className="h-11 md:h-8 pl-9 text-base md:text-xs bg-[#edf2f7] border-transparent focus-visible:bg-white"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Select value={publishFilter} onValueChange={(v) => setPublishFilter(v as any)}>
              <SelectTrigger className="flex-1 sm:flex-initial sm:w-36 h-11 md:h-8 text-base md:text-xs bg-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todos estados</SelectItem>
                <SelectItem value="publicadas">Publicadas</SelectItem>
                <SelectItem value="borradores">Borradores</SelectItem>
              </SelectContent>
            </Select>

            <Select value={badgeFilter} onValueChange={setBadgeFilter}>
              <SelectTrigger className="flex-1 sm:flex-initial sm:w-36 h-11 md:h-8 text-base md:text-xs bg-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todas etiquetas</SelectItem>
                {availableFilterBadges.map((b) => (
                  <SelectItem key={b} value={b}>
                    {b}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </Card>

      {/* Tabla ordenable y paginada */}
      <DataTable
        columns={columns}
        data={filteredNews}
        isLoading={isLoading}
        loadingRows={5}
        pageSize={20}
        getRowId={(row) => row.id}
        onRowClick={(item) => setSelectedNewsId(item.id)}
        emptyState={
          <Empty className="py-5">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <IoMegaphoneOutline className="size-5 text-slate-400" />
              </EmptyMedia>
              <EmptyTitle className="text-sm font-semibold text-slate-700">
                Sin novedades coincidentes
              </EmptyTitle>
              <EmptyDescription className="text-xs text-slate-500">
                Publica un comunicado para avisar novedades o mejoras a los comercios.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        }
      />

      {/* Drawer de Detalle de Novedad */}
      <Sheet open={Boolean(selectedNews)} onOpenChange={(open) => !open && setSelectedNewsId(null)}>
        <SheetContent side="right" className="w-full sm:max-w-lg p-0 overflow-y-auto flex flex-col justify-between">
          {selectedNews && (
            <>
              <SheetHeader className="px-3.5 sm:px-4 py-2.5 pr-11 border-b border-slate-200 sticky top-0 bg-white z-20">
                <div className="flex items-center gap-2 min-w-0">
                  <IoMegaphoneOutline className="w-5 h-5 text-[#164e43] shrink-0" />
                  <SheetTitle className="text-lg md:text-xl truncate">Detalle del Comunicado</SheetTitle>
                </div>
                <SheetDescription className="sr-only">
                  Información completa del comunicado {selectedNews.title}
                </SheetDescription>
              </SheetHeader>

              <div className="px-3.5 sm:px-4 py-3 divide-y divide-slate-100 flex-1 text-xs">
                <div className="pb-3 space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    {(() => {
                      const cfg = NEWS_BADGE_CONFIG[selectedNews.badge] || {
                        bg: 'bg-emerald-100',
                        text: 'text-emerald-800',
                        border: 'border-emerald-200',
                      };
                      return (
                        <Badge
                          size="sm"
                          className={`uppercase rounded border ${cfg.bg} ${cfg.text} ${cfg.border}`}
                        >
                          {selectedNews.badge}
                        </Badge>
                      );
                    })()}
                    <Badge
                      variant={selectedNews.isPublished !== false ? 'success' : 'secondary'}
                      appearance="light"
                      size="sm"
                    >
                      {selectedNews.isPublished !== false ? 'Publicado' : 'Borrador'}
                    </Badge>
                    {selectedNews.storeName ? (
                      <Badge variant="warning" size="sm" className="gap-1">
                        <IoStorefrontOutline className="w-3.5 h-3.5" />
                        <span>{selectedNews.storeName}</span>
                      </Badge>
                    ) : selectedNews.targetAudience === 'todos' ? (
                      <Badge variant="secondary" size="sm" className="gap-1">
                        <IoPeopleOutline className="w-3.5 h-3.5" />
                        <span>Todas las empresas</span>
                      </Badge>
                    ) : (
                      (() => {
                        const planMeta = getCanonicalPlanMeta(selectedNews.targetAudience);
                        return (
                          <Badge
                            appearance="solid"
                            className={`px-2.5 py-0.5 rounded-md text-xs font-bold tracking-wider uppercase border-transparent ${planMeta.badgeClass}`}
                          >
                            {planMeta.name}
                          </Badge>
                        );
                      })()
                    )}
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-slate-900 leading-snug">{selectedNews.title}</h3>
                    <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-1.5 font-mono tabular-nums">
                      <IoCalendarOutline className="w-3.5 h-3.5" />
                      <span>
                        {selectedNews.createdAt
                          ? new Date(selectedNews.createdAt).toLocaleString('es-PE', {
                              timeZone: 'America/Lima',
                            })
                          : selectedNews.dateStr}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                    Contenido del mensaje
                  </span>
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {selectedNews.description}
                  </p>
                </div>
              </div>

              <SheetFooter className="px-3.5 sm:px-4 py-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-slate-50 border-t border-slate-200 sticky bottom-0 flex-col gap-2">
                <div className="grid grid-cols-2 gap-2 w-full">
                  <Button
                    type="button"
                    onClick={() => {
                      const target = selectedNews;
                      setSelectedNewsId(null);
                      onEditNews(target);
                    }}
                    className="w-full min-h-11 md:min-h-9"
                  >
                    <IoCreateOutline className="w-4 h-4 shrink-0" />
                    <span>Editar</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onTogglePublish(selectedNews)}
                    className="w-full min-h-11 md:min-h-9"
                  >
                    {selectedNews.isPublished !== false ? (
                      <>
                        <IoEyeOffOutline className="w-4 h-4 shrink-0" />
                        <span>Pasar a borrador</span>
                      </>
                    ) : (
                      <>
                        <IoEyeOutline className="w-4 h-4 shrink-0" />
                        <span>Publicar</span>
                      </>
                    )}
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2 w-full">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      const target = selectedNews;
                      setSelectedNewsId(null);
                      onDeleteNews(target);
                    }}
                    className="w-full min-h-11 md:min-h-9 text-rose-700 border-rose-200 hover:bg-rose-50 hover:text-rose-800"
                  >
                    <IoTrashOutline className="w-4 h-4 shrink-0" />
                    <span>Eliminar</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setSelectedNewsId(null)}
                    className="w-full min-h-11 md:min-h-9"
                  >
                    Cerrar
                  </Button>
                </div>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
};

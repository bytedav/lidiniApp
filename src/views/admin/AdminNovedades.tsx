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
  onDeleteNews: (news: AdminNewsItem) => void;
}

export const AdminNovedades: React.FC<AdminNovedadesProps> = ({
  newsList,
  isLoading,
  onRefresh,
  onOpenCreate,
  onDeleteNews,
}) => {
  const [selectedNewsId, setSelectedNewsId] = useState<string | null>(null);
  const selectedNews = selectedNewsId ? newsList.find((n) => n.id === selectedNewsId) || null : null;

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
        meta: { cellClassName: 'max-w-[300px]' },
        cell: ({ row }) => (
          <div className="font-bold text-slate-900 truncate">{row.original.title}</div>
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
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wider uppercase border-transparent ${planMeta.badgeClass}`}
            >
              {planMeta.name}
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
          cellClassName: 'whitespace-nowrap text-xs text-slate-500',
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
        header: () => <span className="block text-right">Detalle</span>,
        meta: {
          headerClassName: 'text-right whitespace-nowrap',
          cellClassName: 'text-right whitespace-nowrap',
        },
        cell: ({ row }) => (
          <Button
            type="button"
            variant="soft"
            size="xs"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedNewsId(row.original.id);
            }}
          >
            <span>Ver</span>
            <IoChevronForwardOutline className="w-3.5 h-3.5" />
          </Button>
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-6">
      {/* Barra superior */}
      <Card className="p-4 rounded-xl border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5 sm:gap-4">
        <h3 className="font-bold text-slate-900 text-base flex items-center gap-2 min-w-0 flex-1">
          <IoMegaphoneOutline className="w-5 h-5 text-[#164e43] shrink-0" />
          <span className="truncate">Novedades y Anuncios</span>
        </h3>

        <div className="flex items-center gap-2 shrink-0 ml-auto">
          <Button
            type="button"
            variant="secondary"
            size="icon-sm"
            onClick={onRefresh}
            title="Refrescar novedades"
          >
            <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </Button>

          <Button type="button" size="sm" onClick={onOpenCreate} className="whitespace-nowrap">
            <IoAddCircleOutline className="w-4 h-4 shrink-0" />
            <span className="sm:hidden">Nueva</span>
            <span className="hidden sm:inline">Nueva Novedad</span>
          </Button>
        </div>
      </Card>

      {/* Tabla ordenable y paginada */}
      <DataTable
        columns={columns}
        data={newsList}
        isLoading={isLoading}
        loadingRows={5}
        pageSize={20}
        getRowId={(row) => row.id}
        onRowClick={(item) => setSelectedNewsId(item.id)}
        emptyState={
          <Empty className="py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <IoMegaphoneOutline className="size-5 text-slate-400" />
              </EmptyMedia>
              <EmptyTitle className="text-sm font-semibold text-slate-700">
                Sin novedades publicadas
              </EmptyTitle>
              <EmptyDescription className="text-xs text-slate-500">
                Publica un comunicado para avisar novedades o mejoras a los comercios.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        }
      />

      {/* Ventana lateral (Drawer) de Detalle de Novedad */}
      <Sheet open={Boolean(selectedNews)} onOpenChange={(open) => !open && setSelectedNewsId(null)}>
        <SheetContent side="right" className="p-0 overflow-y-auto">
          {selectedNews && (
            <>
              <SheetHeader className="p-5 sm:p-6 pr-12 sticky top-0 bg-white z-20">
                <div className="flex items-center gap-2 min-w-0">
                  <IoMegaphoneOutline className="w-5 h-5 text-[#164e43] shrink-0" />
                  <SheetTitle className="text-lg md:text-xl truncate">Detalle del Comunicado</SheetTitle>
                </div>
                <SheetDescription className="sr-only">
                  Información completa del comunicado {selectedNews.title}
                </SheetDescription>
              </SheetHeader>

              <div className="p-5 sm:p-6 space-y-5 flex-1 text-xs">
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
                          className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold tracking-wider uppercase border-transparent ${planMeta.badgeClass}`}
                        >
                          {planMeta.name}
                        </Badge>
                      );
                    })()
                  )}
                </div>

                <div>
                  <h3 className="text-base font-bold text-slate-900 leading-snug">{selectedNews.title}</h3>
                  <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-1.5">
                    <IoCalendarOutline className="w-3.5 h-3.5" />
                    <span>
                      Publicado el{' '}
                      {selectedNews.createdAt
                        ? new Date(selectedNews.createdAt).toLocaleString('es-PE', {
                            timeZone: 'America/Lima',
                          })
                        : selectedNews.dateStr}
                    </span>
                  </div>
                </div>

                <div className="bg-slate-50 rounded-xl border border-slate-200/80 p-4">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-2">
                    Contenido del mensaje
                  </span>
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {selectedNews.description}
                  </p>
                </div>
              </div>

              <SheetFooter className="p-4 sm:p-5 bg-slate-50 sticky bottom-0 flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const target = selectedNews;
                    setSelectedNewsId(null);
                    onDeleteNews(target);
                  }}
                  className="w-full sm:flex-1 text-rose-700 border-rose-200 hover:bg-rose-50 hover:text-rose-800"
                >
                  <IoTrashOutline className="w-4 h-4 shrink-0" />
                  <span>Eliminar Comunicado</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedNewsId(null)}
                  className="w-full sm:flex-1"
                >
                  Cerrar
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
};

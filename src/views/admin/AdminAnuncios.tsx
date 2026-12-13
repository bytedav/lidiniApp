import React, { useMemo, useState } from 'react';
import {
  IoMegaphoneOutline,
  IoAddCircleOutline,
  IoTrashOutline,
  IoRefreshOutline,
  IoCalendarOutline,
  IoChevronForwardOutline,
  IoCreateOutline,
  IoSearchOutline,
  IoEyeOutline,
  IoEyeOffOutline,
  IoStorefrontOutline,
  IoOpenOutline,
} from '../../components/Icons';
import { AdminAnnouncementItem, NEWS_BADGE_CONFIG } from '../../services/adminService';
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

interface AdminAnunciosProps {
  announcements: AdminAnnouncementItem[];
  isLoading: boolean;
  onRefresh: () => void;
  onOpenCreate: () => void;
  onEdit: (item: AdminAnnouncementItem) => void;
  onTogglePublish: (item: AdminAnnouncementItem) => void;
  onDelete: (item: AdminAnnouncementItem) => void;
}

const ANNOUNCEMENT_BADGES = ['AVISO', 'PROMO', 'IMPORTANTE', 'MANTENIMIENTO'];

function getAnnouncementRecipients(item: AdminAnnouncementItem) {
  if (Array.isArray(item.recipients) && item.recipients.length > 0) {
    return item.recipients;
  }
  if (item.storeId) {
    return [
      {
        storeId: item.storeId,
        storeName: item.storeName,
        storeUsername: item.storeUsername,
      },
    ];
  }
  return [];
}

export const AdminAnuncios: React.FC<AdminAnunciosProps> = ({
  announcements,
  isLoading,
  onRefresh,
  onOpenCreate,
  onEdit,
  onTogglePublish,
  onDelete,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | 'activos' | 'borradores'>('todos');
  const [badgeFilter, setBadgeFilter] = useState<string>('todos');

  const selectedAnnouncement = selectedId
    ? announcements.find((a) => a.id === selectedId) || null
    : null;

  const availableBadges = useMemo(() => {
    const set = new Set<string>(ANNOUNCEMENT_BADGES);
    announcements.forEach((a) => {
      if (a.badge) set.add(a.badge);
    });
    return Array.from(set);
  }, [announcements]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return announcements.filter((item) => {
      const isPub = item.isPublished !== false;
      if (statusFilter === 'activos' && !isPub) return false;
      if (statusFilter === 'borradores' && isPub) return false;
      if (badgeFilter !== 'todos' && item.badge !== badgeFilter) return false;
      if (!q) return true;
      const recipients = getAnnouncementRecipients(item);
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.badge.toLowerCase().includes(q) ||
        recipients.some(
          (r) =>
            (r.storeName || '').toLowerCase().includes(q) ||
            (r.storeUsername || '').toLowerCase().includes(q)
        )
      );
    });
  }, [announcements, searchQuery, statusFilter, badgeFilter]);

  const columns = useMemo<LidiniColumnDef<AdminAnnouncementItem>[]>(
    () => [
      {
        accessorKey: 'badge',
        header: 'Tipo',
        meta: { headerClassName: 'whitespace-nowrap', cellClassName: 'whitespace-nowrap' },
        cell: ({ row }) => {
          const item = row.original;
          const cfg = NEWS_BADGE_CONFIG[item.badge] || NEWS_BADGE_CONFIG.AVISO;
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
        header: 'Anuncio / Notificación',
        meta: { cellClassName: 'max-w-[19rem]' },
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div>
              <div className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                <span className="truncate">{item.title}</span>
                {item.ctaUrl ? (
                  <Badge variant="outline" size="xs" className="text-[0.65rem] text-[#164e43] shrink-0">
                    CTA
                  </Badge>
                ) : null}
              </div>
              <div className="text-xs text-slate-500 truncate mt-0.5">{item.description}</div>
            </div>
          );
        },
      },
      {
        id: 'audience',
        accessorFn: (row) => {
          const recips = getAnnouncementRecipients(row);
          if (recips.length === 0) return 'todas';
          if (recips.length === 1) return recips[0].storeName || recips[0].storeUsername || recips[0].storeId;
          return `${recips.length} empresas`;
        },
        header: 'Destinatario',
        meta: { headerClassName: 'whitespace-nowrap', cellClassName: 'whitespace-nowrap' },
        cell: ({ row }) => {
          const item = row.original;
          const recips = getAnnouncementRecipients(item);
          if (item.isGlobal !== false && recips.length === 0) {
            return (
              <Badge variant="secondary" appearance="light" size="xs">
                Todas las empresas
              </Badge>
            );
          }
          if (recips.length === 1) {
            const first = recips[0];
            return (
              <Badge
                variant="outline"
                size="xs"
                className="bg-amber-50 text-amber-800 border-amber-200 max-w-[11rem]"
              >
                <IoStorefrontOutline className="w-3 h-3 shrink-0" />
                <span className="truncate">
                  {first.storeName ||
                    (first.storeUsername ? `/${first.storeUsername}` : first.storeId.slice(0, 8))}
                </span>
              </Badge>
            );
          }
          return (
            <Badge
              variant="outline"
              size="xs"
              className="bg-amber-50 text-amber-800 border-amber-200"
            >
              <IoStorefrontOutline className="w-3 h-3 shrink-0" />
              <span>{recips.length} empresas seleccionadas</span>
            </Badge>
          );
        },
      },
      {
        id: 'estado',
        accessorFn: (row) => (row.isPublished !== false ? 'activo' : 'borrador'),
        header: 'Estado',
        meta: { headerClassName: 'whitespace-nowrap', cellClassName: 'whitespace-nowrap' },
        cell: ({ row }) => {
          const isPub = row.original.isPublished !== false;
          return (
            <Badge variant={isPub ? 'success' : 'secondary'} appearance="light" size="xs">
              {isPub ? 'Activo' : 'Borrador'}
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
                title={isPub ? 'Pausar anuncio' : 'Activar anuncio'}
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
                  onEdit(item);
                }}
                title="Editar anuncio"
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
                  setSelectedId(item.id);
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
    [onEdit, onTogglePublish]
  );

  return (
    <div className="space-y-3">
      <Card className="p-3 rounded-xl border-slate-200/80 shadow-2xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <IoMegaphoneOutline className="w-5 h-5 text-[#164e43] shrink-0" />
              <span className="truncate">Anuncios y Notificaciones</span>
              <Badge variant="secondary" size="xs" className="font-mono tabular-nums">
                {announcements.length}
              </Badge>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Promociones, campañas comerciales y avisos directos o globales del superadministrador hacia las empresas.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-auto">
            <Button
              type="button"
              variant="secondary"
              size="icon-sm"
              onClick={onRefresh}
              title="Refrescar anuncios"
              className="size-11 md:size-8"
            >
              <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </Button>

            <Button type="button" size="sm" onClick={onOpenCreate} className="h-11 md:h-8 whitespace-nowrap">
              <IoAddCircleOutline className="w-4 h-4 shrink-0" />
              <span className="sm:hidden">Nuevo</span>
              <span className="hidden sm:inline">Nuevo Anuncio</span>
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
              placeholder="Buscar anuncio, promoción o empresa destino..."
              className="h-11 md:h-8 pl-9 text-base md:text-xs bg-[#edf2f7] border-transparent focus-visible:bg-white"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as any)}>
              <SelectTrigger className="flex-1 sm:flex-initial sm:w-36 h-11 md:h-8 text-base md:text-xs bg-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos estados</SelectItem>
                <SelectItem value="activos">Activos</SelectItem>
                <SelectItem value="borradores">Borradores</SelectItem>
              </SelectContent>
            </Select>

            <Select value={badgeFilter} onValueChange={setBadgeFilter}>
              <SelectTrigger className="flex-1 sm:flex-initial sm:w-40 h-11 md:h-8 text-base md:text-xs bg-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todas etiquetas</SelectItem>
                {availableBadges.map((b) => (
                  <SelectItem key={b} value={b}>
                    {b}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </Card>

      <DataTable
        columns={columns}
        data={filtered}
        isLoading={isLoading}
        loadingRows={5}
        pageSize={20}
        getRowId={(row) => row.id}
        onRowClick={(item) => setSelectedId(item.id)}
        emptyState={
          <Empty className="py-5">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <IoMegaphoneOutline className="size-5 text-slate-400" />
              </EmptyMedia>
              <EmptyTitle className="text-sm font-semibold text-slate-700">
                Sin anuncios publicados
              </EmptyTitle>
              <EmptyDescription className="text-xs text-slate-500">
                Envía promociones, avisos importantes o notificaciones dirigidas a tus comercios.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        }
      />

      <Sheet open={Boolean(selectedAnnouncement)} onOpenChange={(open) => !open && setSelectedId(null)}>
        <SheetContent side="right" className="w-full sm:max-w-lg p-0 overflow-y-auto flex flex-col justify-between">
          {selectedAnnouncement && (
            <>
              <SheetHeader className="px-3.5 sm:px-4 py-2.5 pr-11 border-b border-slate-200 sticky top-0 bg-white z-20">
                <div className="flex items-center gap-2 min-w-0">
                  <IoMegaphoneOutline className="w-5 h-5 text-[#164e43] shrink-0" />
                  <SheetTitle className="text-lg md:text-xl truncate">Detalle de Anuncio</SheetTitle>
                </div>
                <SheetDescription className="sr-only">
                  Detalle del anuncio {selectedAnnouncement.title}
                </SheetDescription>
              </SheetHeader>

              <div className="px-3.5 sm:px-4 py-3 divide-y divide-slate-100 flex-1 text-xs">
                <div className="pb-3 space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    {(() => {
                      const cfg = NEWS_BADGE_CONFIG[selectedAnnouncement.badge] || NEWS_BADGE_CONFIG.AVISO;
                      return (
                        <Badge
                          size="sm"
                          className={`uppercase rounded border ${cfg.bg} ${cfg.text} ${cfg.border}`}
                        >
                          {selectedAnnouncement.badge}
                        </Badge>
                      );
                    })()}
                    <Badge
                      variant={selectedAnnouncement.isPublished !== false ? 'success' : 'secondary'}
                      appearance="light"
                      size="sm"
                    >
                      {selectedAnnouncement.isPublished !== false ? 'Activo' : 'Borrador'}
                    </Badge>
                    {(() => {
                      const recips = getAnnouncementRecipients(selectedAnnouncement);
                      if (selectedAnnouncement.isGlobal !== false && recips.length === 0) {
                        return (
                          <Badge variant="secondary" appearance="light" size="sm">
                            Todas las empresas
                          </Badge>
                        );
                      }
                      if (recips.length === 1) {
                        const first = recips[0];
                        return (
                          <Badge variant="outline" size="sm" className="bg-amber-50 text-amber-800 border-amber-200">
                            <IoStorefrontOutline className="w-3.5 h-3.5" />
                            <span>
                              Exclusivo:{' '}
                              {first.storeName ||
                                (first.storeUsername ? `/${first.storeUsername}` : first.storeId)}
                            </span>
                          </Badge>
                        );
                      }
                      return (
                        <Badge variant="outline" size="sm" className="bg-amber-50 text-amber-800 border-amber-200">
                          <IoStorefrontOutline className="w-3.5 h-3.5" />
                          <span>{recips.length} empresas seleccionadas</span>
                        </Badge>
                      );
                    })()}
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-slate-900 leading-snug">
                      {selectedAnnouncement.title}
                    </h3>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 mt-1.5 font-mono tabular-nums">
                      <span className="inline-flex items-center gap-1.5">
                        <IoCalendarOutline className="w-3.5 h-3.5" />
                        <span>
                          {selectedAnnouncement.createdAt
                            ? new Date(selectedAnnouncement.createdAt).toLocaleString('es-PE', {
                                timeZone: 'America/Lima',
                              })
                            : selectedAnnouncement.dateStr}
                        </span>
                      </span>
                    </div>
                  </div>
                </div>

                {(() => {
                  const recips = getAnnouncementRecipients(selectedAnnouncement);
                  if (recips.length <= 1) return null;
                  return (
                    <div className="py-3 space-y-1.5">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                        Empresas destinatarias ({recips.length})
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {recips.map((r) => (
                          <Badge
                            key={r.storeId}
                            variant="outline"
                            size="xs"
                            className="bg-amber-50 text-amber-800 border-amber-200"
                          >
                            {r.storeName || (r.storeUsername ? `/${r.storeUsername}` : r.storeId)}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                <div className="py-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                    Mensaje
                  </span>
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {selectedAnnouncement.description}
                  </p>
                </div>

                {selectedAnnouncement.ctaUrl && (
                  <div className="pt-3 space-y-1.5">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                      Enlace de Acción
                    </span>
                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">Ver más</div>
                        <div className="text-[0.7rem] font-mono text-slate-500 truncate">
                          {selectedAnnouncement.ctaUrl}
                        </div>
                      </div>
                      <a
                        href={selectedAnnouncement.ctaUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#164e43] text-white text-xs font-semibold shrink-0 hover:bg-[#123f36]"
                      >
                        <span>Abrir enlace</span>
                        <IoOpenOutline className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                )}
              </div>

              <SheetFooter className="px-3.5 sm:px-4 py-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-slate-50 border-t border-slate-200 sticky bottom-0 flex-col gap-2">
                <div className="grid grid-cols-2 gap-2 w-full">
                  <Button
                    type="button"
                    onClick={() => {
                      const target = selectedAnnouncement;
                      setSelectedId(null);
                      onEdit(target);
                    }}
                    className="w-full min-h-11 md:min-h-9"
                  >
                    <IoCreateOutline className="w-4 h-4 shrink-0" />
                    <span>Editar</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onTogglePublish(selectedAnnouncement)}
                    className="w-full min-h-11 md:min-h-9"
                  >
                    {selectedAnnouncement.isPublished !== false ? (
                      <>
                        <IoEyeOffOutline className="w-4 h-4 shrink-0" />
                        <span>Pausar</span>
                      </>
                    ) : (
                      <>
                        <IoEyeOutline className="w-4 h-4 shrink-0" />
                        <span>Activar</span>
                      </>
                    )}
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2 w-full">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      const target = selectedAnnouncement;
                      setSelectedId(null);
                      onDelete(target);
                    }}
                    className="w-full min-h-11 md:min-h-9 text-rose-700 border-rose-200 hover:bg-rose-50 hover:text-rose-800"
                  >
                    <IoTrashOutline className="w-4 h-4 shrink-0" />
                    <span>Eliminar</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setSelectedId(null)}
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

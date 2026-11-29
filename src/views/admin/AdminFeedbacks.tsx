import React, { useMemo, useState } from 'react';
import {
  IoChatbubbleEllipsesOutline,
  IoRefreshOutline,
  IoStorefrontOutline,
  IoCalendarOutline,
  IoChevronForwardOutline,
  IoSearchOutline,
  IoDownloadOutline,
  IoMegaphoneOutline,
  IoTrashOutline,
} from '../../components/Icons';
import { AdminFeedbackItem, downloadCsv } from '../../services/adminService';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../components/ui/alert-dialog';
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '../../components/ui/sheet';
import { Spinner } from '../../components/ui/spinner';

interface AdminFeedbacksProps {
  feedbacks: AdminFeedbackItem[];
  isLoading: boolean;
  onRefresh: () => void;
  onInspectStore?: (storeId: string) => void;
  onNotifyStore?: (store: { id: string; businessName: string; username?: string }) => void;
  onDeleteFeedback?: (feedbackId: string) => Promise<boolean>;
}

export const AdminFeedbacks: React.FC<AdminFeedbacksProps> = ({
  feedbacks,
  isLoading,
  onRefresh,
  onInspectStore,
  onNotifyStore,
  onDeleteFeedback,
}) => {
  const [selectedFeedback, setSelectedFeedback] = useState<AdminFeedbackItem | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [feedbackToDelete, setFeedbackToDelete] = useState<AdminFeedbackItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const filteredFeedbacks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return feedbacks;
    return feedbacks.filter(
      (f) =>
        (f.storeName || '').toLowerCase().includes(q) ||
        (f.storeUsername || '').toLowerCase().includes(q) ||
        (f.message || '').toLowerCase().includes(q)
    );
  }, [feedbacks, searchQuery]);

  const handleExportCsv = () => {
    downloadCsv(
      `lidini-feedbacks-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Comercio', 'Slug', 'Correo', 'WhatsApp', 'Mensaje', 'Fecha'],
      filteredFeedbacks.map((f) => [
        f.storeName || '',
        f.storeUsername ? `/${f.storeUsername}` : '',
        f.storeEmail || '',
        f.storeWhatsapp || '',
        f.message || '',
        f.createdAt || '',
      ])
    );
  };

  const handleConfirmDelete = async () => {
    if (!feedbackToDelete || !onDeleteFeedback) return;
    setIsDeleting(true);
    const ok = await onDeleteFeedback(feedbackToDelete.id);
    setIsDeleting(false);
    if (ok) {
      if (selectedFeedback?.id === feedbackToDelete.id) {
        setSelectedFeedback(null);
      }
      setFeedbackToDelete(null);
    }
  };

  const columns = useMemo<LidiniColumnDef<AdminFeedbackItem>[]>(
    () => [
      {
        accessorKey: 'storeName',
        header: 'Comercio',
        meta: { headerClassName: 'whitespace-nowrap', cellClassName: 'whitespace-nowrap' },
        cell: ({ row }) => {
          const f = row.original;
          return (
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-emerald-50 text-[#164e43] flex items-center justify-center shrink-0">
                <IoStorefrontOutline className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-slate-900">{f.storeName}</div>
                {f.storeUsername && (
                  <div className="text-xs font-mono text-slate-500">/{f.storeUsername}</div>
                )}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'message',
        header: 'Mensaje',
        meta: { cellClassName: 'max-w-[23.75rem]' },
        cell: ({ row }) => (
          <div className="text-slate-600 truncate">{row.original.message}</div>
        ),
      },
      {
        accessorKey: 'createdAt',
        header: 'Fecha',
        meta: {
          headerClassName: 'whitespace-nowrap',
          cellClassName: 'whitespace-nowrap text-xs font-mono tabular-nums text-slate-500',
        },
        cell: ({ row }) => row.original.createdAt,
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
          const f = row.original;
          return (
            <div className="inline-flex items-center justify-end gap-1">
              {onDeleteFeedback && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFeedbackToDelete(f);
                  }}
                  title="Eliminar feedback"
                  className="size-11 md:size-7 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                >
                  <IoTrashOutline className="w-3.5 h-3.5" />
                </Button>
              )}
              <Button
                type="button"
                variant="soft"
                size="xs"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedFeedback(f);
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
    [onDeleteFeedback]
  );

  return (
    <div className="space-y-3">
      {/* Cabecera */}
      <Card className="p-3 rounded-xl border-slate-200/80 shadow-2xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h3 className="font-bold text-slate-900 text-base flex items-center gap-2 min-w-0 flex-1">
            <IoChatbubbleEllipsesOutline className="w-5 h-5 text-rose-600 shrink-0" />
            <span className="truncate">Buzón de Sugerencias y Feedbacks</span>
            <Badge variant="secondary" size="xs" className="font-mono tabular-nums">
              {feedbacks.length}
            </Badge>
          </h3>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              disabled={filteredFeedbacks.length === 0}
              className="h-11 md:h-8 text-[#1b4d3e] hover:bg-emerald-50"
            >
              <IoDownloadOutline className="w-4 h-4" />
              <span>CSV ({filteredFeedbacks.length})</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="icon-sm"
              onClick={onRefresh}
              title="Refrescar feedbacks"
              className="size-11 md:size-8 shrink-0"
            >
              <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100">
          <div className="relative w-full sm:w-80">
            <IoSearchOutline className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por comercio, slug o mensaje..."
              className="h-11 md:h-8 pl-9 text-base md:text-xs bg-[#edf2f7] border-transparent focus-visible:bg-white"
            />
          </div>
        </div>
      </Card>

      {/* Tabla */}
      <DataTable
        columns={columns}
        data={filteredFeedbacks}
        isLoading={isLoading}
        loadingRows={5}
        pageSize={20}
        getRowId={(row) => row.id}
        onRowClick={(f) => setSelectedFeedback(f)}
        emptyState={
          <Empty className="py-5">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <IoChatbubbleEllipsesOutline className="size-5 text-slate-400" />
              </EmptyMedia>
              <EmptyTitle className="text-sm font-semibold text-slate-700">
                Sin feedbacks registrados
              </EmptyTitle>
              <EmptyDescription className="text-xs text-slate-500">
                Cuando los comercios envíen sugerencias o comentarios aparecerán aquí.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        }
      />

      {/* Drawer de Detalle */}
      <Sheet open={Boolean(selectedFeedback)} onOpenChange={(open) => !open && setSelectedFeedback(null)}>
        <SheetContent side="right" className="w-full sm:max-w-lg p-0 overflow-y-auto flex flex-col justify-between">
          {selectedFeedback && (
            <>
              <SheetHeader className="px-3.5 sm:px-4 py-2.5 pr-11 border-b border-slate-200 sticky top-0 bg-white z-20">
                <div className="flex items-center gap-2 min-w-0">
                  <IoChatbubbleEllipsesOutline className="w-5 h-5 text-rose-600 shrink-0" />
                  <SheetTitle className="text-lg md:text-xl truncate">Detalle de Feedback</SheetTitle>
                </div>
                <SheetDescription className="sr-only">
                  Mensaje enviado por {selectedFeedback.storeName}
                </SheetDescription>
              </SheetHeader>

              <div className="px-3.5 sm:px-4 py-3 divide-y divide-slate-100 flex-1 text-xs">
                <div className="pb-3 flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-emerald-50 text-[#164e43] flex items-center justify-center shrink-0">
                    <IoStorefrontOutline className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-slate-900 truncate">{selectedFeedback.storeName}</div>
                    {selectedFeedback.storeUsername && (
                      <div className="text-xs font-mono text-[#164e43]">/{selectedFeedback.storeUsername}</div>
                    )}
                    <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5 font-mono tabular-nums">
                      <IoCalendarOutline className="w-3.5 h-3.5" />
                      <span>{selectedFeedback.createdAt}</span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 space-y-1.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                    Sugerencia o comentario completo
                  </span>
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    &ldquo;{selectedFeedback.message}&rdquo;
                  </p>
                </div>
              </div>

              <SheetFooter className="px-3.5 sm:px-4 py-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-slate-50 border-t border-slate-200 sticky bottom-0 flex-col gap-2">
                {(onInspectStore || onNotifyStore) && selectedFeedback.storeId && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
                    {onInspectStore && (
                      <Button
                        type="button"
                        onClick={() => {
                          const sid = selectedFeedback.storeId!;
                          setSelectedFeedback(null);
                          onInspectStore(sid);
                        }}
                        className="w-full min-h-11 md:min-h-9"
                      >
                        <IoStorefrontOutline className="w-4 h-4 shrink-0" />
                        <span>Ver empresa</span>
                      </Button>
                    )}
                    {onNotifyStore && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          const target = {
                            id: selectedFeedback.storeId!,
                            businessName: selectedFeedback.storeName || 'Empresa',
                            username: selectedFeedback.storeUsername,
                          };
                          setSelectedFeedback(null);
                          onNotifyStore(target);
                        }}
                        className="w-full min-h-11 md:min-h-9 text-[#164e43] border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100"
                      >
                        <IoMegaphoneOutline className="w-4 h-4 shrink-0" />
                        <span>Enviar aviso</span>
                      </Button>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2 w-full">
                  {onDeleteFeedback && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setFeedbackToDelete(selectedFeedback)}
                      className="w-full min-h-11 md:min-h-9 text-rose-700 border-rose-200 hover:bg-rose-50"
                    >
                      <IoTrashOutline className="w-4 h-4 shrink-0" />
                      <span>Eliminar</span>
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setSelectedFeedback(null)}
                    className={onDeleteFeedback ? 'w-full min-h-11 md:min-h-9' : 'w-full col-span-2 min-h-11 md:min-h-9'}
                  >
                    Cerrar
                  </Button>
                </div>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>

      <AlertDialog
        open={Boolean(feedbackToDelete)}
        onOpenChange={(open) => !open && !isDeleting && setFeedbackToDelete(null)}
      >
        <AlertDialogContent className="max-w-md p-4">
          {feedbackToDelete && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle className="text-base">
                  ¿Eliminar este feedback?
                </AlertDialogTitle>
                <AlertDialogDescription className="text-xs sm:text-sm text-slate-500">
                  Se eliminará permanentemente la sugerencia enviada por{' '}
                  <span className="font-semibold text-slate-800">{feedbackToDelete.storeName}</span>.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isDeleting}
                  onClick={() => setFeedbackToDelete(null)}
                  className="h-11 md:h-8"
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                  className="h-11 md:h-8"
                >
                  {isDeleting ? (
                    <>
                      <Spinner className="size-3.5" />
                      <span>Eliminando...</span>
                    </>
                  ) : (
                    <span>Sí, eliminar</span>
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

import React, { useMemo, useState } from 'react';
import {
  IoChatbubbleEllipsesOutline,
  IoRefreshOutline,
  IoStorefrontOutline,
  IoCalendarOutline,
  IoChevronForwardOutline,
} from '../../components/Icons';
import { AdminFeedbackItem } from '../../services/adminService';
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

interface AdminFeedbacksProps {
  feedbacks: AdminFeedbackItem[];
  isLoading: boolean;
  onRefresh: () => void;
}

export const AdminFeedbacks: React.FC<AdminFeedbacksProps> = ({
  feedbacks,
  isLoading,
  onRefresh,
}) => {
  const [selectedFeedback, setSelectedFeedback] = useState<AdminFeedbackItem | null>(null);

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
              <span className="font-bold text-slate-900">{f.storeName}</span>
            </div>
          );
        },
      },
      {
        accessorKey: 'message',
        header: 'Mensaje',
        meta: { cellClassName: 'max-w-[360px]' },
        cell: ({ row }) => (
          <div className="text-slate-600 truncate">{row.original.message}</div>
        ),
      },
      {
        accessorKey: 'createdAt',
        header: 'Fecha',
        meta: {
          headerClassName: 'whitespace-nowrap',
          cellClassName: 'whitespace-nowrap text-xs text-slate-500',
        },
        cell: ({ row }) => row.original.createdAt,
      },
      {
        id: 'acciones',
        enableSorting: false,
        header: () => <span className="block text-right">Detalle</span>,
        meta: {
          headerClassName: 'text-right whitespace-nowrap',
          cellClassName: 'text-right whitespace-nowrap',
        },
        cell: ({ row }) => {
          const f = row.original;
          return (
            <Button
              type="button"
              variant="soft"
              size="xs"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedFeedback(f);
              }}
            >
              <span>Ver</span>
              <IoChevronForwardOutline className="w-3.5 h-3.5" />
            </Button>
          );
        },
      },
    ],
    []
  );

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <Card className="p-4 flex flex-row items-center justify-between gap-3 rounded-xl border-slate-200/80">
        <h3 className="font-bold text-slate-900 text-base flex items-center gap-2 min-w-0 flex-1">
          <IoChatbubbleEllipsesOutline className="w-5 h-5 text-rose-600 shrink-0" />
          <span className="truncate">Buzón de Sugerencias y Feedbacks</span>
        </h3>

        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          onClick={onRefresh}
          title="Refrescar feedbacks"
          className="shrink-0"
        >
          <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
        </Button>
      </Card>

      {/* Tabla paginada y ordenable */}
      <DataTable
        columns={columns}
        data={feedbacks}
        isLoading={isLoading}
        loadingRows={5}
        pageSize={20}
        getRowId={(row) => row.id}
        onRowClick={(f) => setSelectedFeedback(f)}
        emptyState={
          <Empty className="py-8">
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

      {/* Ventana lateral (Drawer) de Detalle de Feedback */}
      <Sheet open={Boolean(selectedFeedback)} onOpenChange={(open) => !open && setSelectedFeedback(null)}>
        <SheetContent side="right" className="p-0 overflow-y-auto">
          {selectedFeedback && (
            <>
              <SheetHeader className="p-5 sm:p-6 pr-12 sticky top-0 bg-white z-20">
                <div className="flex items-center gap-2 min-w-0">
                  <IoChatbubbleEllipsesOutline className="w-5 h-5 text-rose-600 shrink-0" />
                  <SheetTitle className="text-lg md:text-xl truncate">Detalle de Feedback</SheetTitle>
                </div>
                <SheetDescription className="sr-only">
                  Mensaje enviado por {selectedFeedback.storeName}
                </SheetDescription>
              </SheetHeader>

              <div className="p-5 sm:p-6 space-y-5 flex-1 text-xs">
                <div className="bg-slate-50 rounded-xl border border-slate-200/80 p-4 space-y-2.5">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#164e43] flex items-center justify-center shrink-0">
                      <IoStorefrontOutline className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-bold text-sm text-slate-900">{selectedFeedback.storeName}</div>
                      <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                        <IoCalendarOutline className="w-3.5 h-3.5" />
                        <span>{selectedFeedback.createdAt}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                    Sugerencia o comentario completo
                  </span>
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    "{selectedFeedback.message}"
                  </p>
                </div>
              </div>

              <SheetFooter className="p-4 sm:p-5 bg-slate-50 sticky bottom-0">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedFeedback(null)}
                  className="w-full"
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

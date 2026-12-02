import React, { useMemo, useState } from 'react';
import {
  IoReceiptOutline,
  IoCheckmarkCircleOutline,
  IoCloseCircleOutline,
  IoEyeOutline,
  IoTimeOutline,
  IoRefreshOutline,
  IoCloseOutline,
  IoChevronForwardOutline,
  IoCalendarOutline,
  IoCardOutline,
  IoOpenOutline,
  IoDownloadOutline,
  IoSearchOutline,
} from '../../components/Icons';
import { downloadCsv } from '../../services/adminService';
import {
  isPrivateMediaUrl,
  triggerPrivateMediaAction,
  usePrivateMediaStatus,
} from '../../utils/privateMedia';
import { formatPriceNumber } from '../../utils/formatMoney';
import { Skeleton } from '../../components/Skeleton';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '../../components/ui/empty';
import { Input } from '../../components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '../../components/ui/toggle-group';
import { DataTable, type LidiniColumnDef } from '../../components/ui/data-table';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '../../components/ui/sheet';

interface AdminRecargasProps {
  recharges: any[];
  isLoading: boolean;
  statusFilter: string;
  setStatusFilter: (f: string) => void;
  onRefresh: () => void;
  onViewReceipt: (receiptUrl: string, title: string) => void;
  onReview: (tx: any, isApprove: boolean) => void;
}

const getMethodLabel = (type: string) => {
  if (type === 'recarga_yape') return 'Yape / Plin';
  if (type === 'recarga_transferencia') return 'Transferencia BCP';
  if (type === 'recarga_manual_admin') return 'Recarga Admin';
  if (type === 'ajuste_admin') return 'Ajuste Admin';
  if (type === 'pago_plan') return 'Pago de Plan';
  return type;
};

const getTotalCredit = (tx: any) => Number(tx.amount || 0) + Number(tx.bonusAmount || 0);

export const AdminRecargas: React.FC<AdminRecargasProps> = ({
  recharges,
  isLoading,
  statusFilter,
  setStatusFilter,
  onRefresh,
  onViewReceipt,
  onReview,
}) => {
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');

  const filteredRecharges = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return recharges.filter((tx) => {
      if (q) {
        const matchesQuery =
          String(tx.storeName || '').toLowerCase().includes(q) ||
          String(tx.storeUsername || '').toLowerCase().includes(q) ||
          String(tx.storeEmail || '').toLowerCase().includes(q) ||
          String(tx.operationCode || '').toLowerCase().includes(q);
        if (!matchesQuery) return false;
      }
      if (!dateFrom && !dateTo) return true;
      const rawDate = tx.createdAt ? new Date(tx.createdAt) : null;
      if (!rawDate || isNaN(rawDate.getTime())) return false;
      if (dateFrom) {
        const fromMs = new Date(`${dateFrom}T00:00:00`).getTime();
        if (rawDate.getTime() < fromMs) return false;
      }
      if (dateTo) {
        const toMs = new Date(`${dateTo}T23:59:59.999`).getTime();
        if (rawDate.getTime() > toMs) return false;
      }
      return true;
    });
  }, [recharges, searchQuery, dateFrom, dateTo]);

  const kpiSummary = useMemo(() => {
    let pendingCount = 0;
    let pendingAmount = 0;
    let approvedAmount = 0;
    for (const tx of filteredRecharges) {
      const credit = getTotalCredit(tx);
      if (tx.status === 'pendiente_verificacion') {
        pendingCount += 1;
        pendingAmount += Number(tx.amount || 0);
      } else if (tx.status === 'completado' && credit > 0) {
        approvedAmount += credit;
      }
    }
    return {
      totalCount: filteredRecharges.length,
      pendingCount,
      pendingAmount,
      approvedAmount,
    };
  }, [filteredRecharges]);

  const columns = useMemo<LidiniColumnDef<any>[]>(
    () => [
      {
        id: 'storeName',
        accessorFn: (row) => row.storeName || '',
        header: 'Comercio',
        meta: { cellClassName: 'max-w-[16.25rem]' },
        cell: ({ row }) => {
          const tx = row.original;
          return (
            <>
              <div className="font-bold text-slate-900 truncate">{tx.storeName}</div>
              <div className="text-xs font-mono text-slate-500 truncate mt-0.5">
                /{tx.storeUsername}
                {tx.operationCode ? ` · Op: ${tx.operationCode}` : ''}
              </div>
            </>
          );
        },
      },
      {
        id: 'method',
        accessorFn: (row) => getMethodLabel(row.type),
        header: 'Método',
        meta: { cellClassName: 'whitespace-nowrap font-medium text-slate-800' },
        cell: ({ row }) => getMethodLabel(row.original.type),
      },
      {
        id: 'total',
        accessorFn: (row) => getTotalCredit(row),
        header: () => <span className="ml-auto">Total</span>,
        meta: { headerClassName: 'text-right', cellClassName: 'text-right whitespace-nowrap' },
        cell: ({ row }) => (
          <span className="font-bold font-mono tabular-nums text-slate-900 text-sm whitespace-nowrap">
            S/ {formatPriceNumber(getTotalCredit(row.original))}
          </span>
        ),
      },
      {
        id: 'status',
        accessorFn: (row) => row.status || '',
        header: 'Estado',
        meta: { headerClassName: 'text-center', cellClassName: 'text-center whitespace-nowrap' },
        cell: ({ row }) => {
          const tx = row.original;
          if (tx.status === 'pendiente_verificacion') {
            return (
              <Badge variant="warning" appearance="light" size="md">
                <IoTimeOutline className="w-3.5 h-3.5 shrink-0" />
                Por Auditar
              </Badge>
            );
          }
          if (tx.status === 'completado') {
            return (
              <Badge variant="success" appearance="light" size="md">
                <IoCheckmarkCircleOutline className="w-3.5 h-3.5 shrink-0" />
                Acreditado
              </Badge>
            );
          }
          return (
            <Badge variant="destructive" appearance="light" size="md">
              <IoCloseCircleOutline className="w-3.5 h-3.5 shrink-0" />
              Rechazado
            </Badge>
          );
        },
      },
      {
        id: 'actions',
        enableSorting: false,
        header: 'Acciones',
        meta: { headerClassName: 'text-right', cellClassName: 'text-right whitespace-nowrap' },
        cell: ({ row }) => {
          const tx = row.original;
          return (
            <div className="inline-flex items-center justify-end gap-1">
              {tx.status === 'pendiente_verificacion' && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-xs"
                    title="Aprobar y acreditar"
                    onClick={(e) => {
                      e.stopPropagation();
                      onReview(tx, true);
                    }}
                    className="size-11 md:size-7 text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                  >
                    <IoCheckmarkCircleOutline className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-xs"
                    title="Rechazar comprobante"
                    onClick={(e) => {
                      e.stopPropagation();
                      onReview(tx, false);
                    }}
                    className="size-11 md:size-7 text-rose-700 border-rose-200 hover:bg-rose-50"
                  >
                    <IoCloseCircleOutline className="w-3.5 h-3.5" />
                  </Button>
                </>
              )}
              <Button
                type="button"
                variant="soft"
                size="xs"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedTxId(tx.id);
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
    [onReview]
  );

  const selectedTx = selectedTxId
    ? filteredRecharges.find((r) => r.id === selectedTxId) ||
      recharges.find((r) => r.id === selectedTxId) ||
      null
    : null;
  const { url: resolvedSelectedReceiptUrl, status: selectedReceiptStatus } = usePrivateMediaStatus(
    selectedTx?.receiptUrl
  );

  const handleExportCsv = () => {
    const today = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `lidini-recargas-${statusFilter}-${today}.csv`,
      [
        'ID',
        'Comercio',
        'Slug',
        'Correo',
        'Metodo',
        'Codigo Operacion',
        'Monto (S/)',
        'Bono (S/)',
        'Total Acreditado (S/)',
        'Estado',
        'Fecha Solicitud',
        'Fecha Revision',
        'Notas Admin',
      ],
      filteredRecharges.map((tx) => [
        tx.id,
        tx.storeName || '',
        tx.storeUsername || '',
        tx.storeEmail || '',
        getMethodLabel(tx.type),
        tx.operationCode || '',
        Number(tx.amount || 0).toFixed(2),
        Number(tx.bonusAmount || 0).toFixed(2),
        getTotalCredit(tx).toFixed(2),
        tx.status || '',
        tx.createdAt ? new Date(tx.createdAt).toLocaleString('es-PE', { timeZone: 'America/Lima' }) : '',
        tx.approvedAt && !isNaN(new Date(tx.approvedAt).getTime())
          ? new Date(tx.approvedAt).toLocaleString('es-PE', { timeZone: 'America/Lima' })
          : tx.approvedAt || '',
        tx.adminNotes || '',
      ])
    );
  };

  return (
    <div className="space-y-2.5">
      {/* KPI Summary Strip */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
        <div className="p-2.5 sm:px-3">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Registros en vista
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {kpiSummary.totalCount}
          </div>
        </div>
        <div className="p-2.5 sm:px-3">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Por auditar
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-0.5">
            {kpiSummary.pendingCount}
          </div>
        </div>
        <div className="p-2.5 sm:px-3">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Monto pendiente
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            S/ {formatPriceNumber(kpiSummary.pendingAmount)}
          </div>
        </div>
        <div className="p-2.5 sm:px-3">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Acreditado en vista
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-[#164e43] mt-0.5">
            S/ {formatPriceNumber(kpiSummary.approvedAmount)}
          </div>
        </div>
      </div>

      {/* Barra superior */}
      <div className="bg-white border border-slate-200/80 rounded-xl shadow-2xs p-2.5 sm:p-3 space-y-2">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="relative w-full lg:w-80">
            <IoSearchOutline className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar comercio, slug, correo o código Op..."
              className="w-full h-11 md:h-9 pl-9 pr-3 text-base md:text-xs bg-[#edf2f7] rounded-md border-transparent focus-visible:border-slate-300 focus-visible:bg-white focus-visible:ring-0 text-slate-800 shadow-none"
            />
          </div>

          <div className="flex items-center justify-between lg:justify-end gap-2 w-full lg:w-auto flex-wrap">
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={statusFilter}
              onValueChange={(v) => {
                if (v) setStatusFilter(v);
              }}
              className="rounded-md shadow-2xs max-w-full overflow-x-auto shrink-0 bg-white"
            >
              {[
                { value: 'pendientes', label: 'Pendientes' },
                { value: 'completados', label: 'Completados' },
                { value: 'rechazados', label: 'Rechazados' },
                { value: 'todas', label: 'Todas' },
              ].map((opt) => (
                <ToggleGroupItem
                  key={opt.value}
                  value={opt.value}
                  className="px-3 py-1.5 min-h-11 md:min-h-8 h-auto text-xs font-semibold whitespace-nowrap shrink-0 border-slate-300 text-slate-700 hover:bg-slate-50 data-[state=on]:bg-[#1b4d3e] data-[state=on]:text-white data-[state=on]:border-[#1b4d3e]"
                >
                  {opt.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExportCsv}
                disabled={filteredRecharges.length === 0}
                title="Exportar lista filtrada a CSV (Excel)"
                className="h-11 md:h-8 text-[#1b4d3e] hover:bg-emerald-50"
              >
                <IoDownloadOutline className="w-4 h-4" />
                <span>CSV ({filteredRecharges.length})</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={onRefresh}
                title="Refrescar comprobantes"
                className="size-11 md:size-8"
              >
                <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              </Button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 text-xs font-medium text-slate-700 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-1.5 flex-1 sm:flex-initial min-w-[8.75rem]">
            <span className="text-slate-500 shrink-0">Desde</span>
            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full h-11 md:h-8 bg-white border-slate-200 rounded px-2 text-base md:text-xs text-slate-800 min-w-0 font-mono"
            />
          </div>
          <div className="flex items-center gap-1.5 flex-1 sm:flex-initial min-w-[8.75rem]">
            <span className="text-slate-500 shrink-0">Hasta</span>
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full h-11 md:h-8 bg-white border-slate-200 rounded px-2 text-base md:text-xs text-slate-800 min-w-0 font-mono"
            />
          </div>
          {(dateFrom || dateTo) && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
              }}
              title="Limpiar fechas"
              className="size-11 md:size-7 p-1 text-slate-400 hover:text-slate-700 shrink-0"
            >
              <IoCloseOutline className="w-4 h-4" />
            </Button>
          )}
        </div>
      </div>

      {/* Tabla */}
      <DataTable
        columns={columns}
        data={filteredRecharges}
        isLoading={isLoading}
        loadingRows={6}
        pageSize={20}
        getRowId={(row) => row.id}
        onRowClick={(tx) => setSelectedTxId(tx.id)}
        emptyState={
          <Empty className="p-2 md:p-4 gap-2">
            <EmptyHeader>
              <EmptyMedia className="mb-0">
                <IoReceiptOutline className="w-10 h-10 text-slate-300" />
              </EmptyMedia>
              <EmptyTitle className="text-xs font-normal text-slate-500">
                No hay recargas registradas bajo este filtro.
              </EmptyTitle>
            </EmptyHeader>
          </Empty>
        }
      />

      {/* Drawer de Detalle de Recarga (divisores limpios, sin card-in-card) */}
      <Sheet
        open={Boolean(selectedTx)}
        onOpenChange={(open) => {
          if (!open) setSelectedTxId(null);
        }}
      >
        {selectedTx && (
          <SheetContent
            side="right"
            showCloseButton={false}
            className="w-full max-w-lg p-0 flex flex-col justify-between overflow-y-auto overflow-x-hidden"
          >
            {/* Header sticky */}
            <div className="px-3.5 sm:px-4 py-2.5 border-b border-slate-200 flex items-start justify-between gap-2.5 sticky top-0 bg-white z-20">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <SheetTitle className="text-lg md:text-xl font-bold text-slate-900 truncate">
                    Detalle de Recarga
                  </SheetTitle>
                  {selectedTx.status === 'pendiente_verificacion' ? (
                    <Badge variant="warning" appearance="light" size="sm">
                      <IoTimeOutline className="w-3.5 h-3.5" />
                      Por Auditar
                    </Badge>
                  ) : selectedTx.status === 'completado' ? (
                    <Badge variant="success" appearance="light" size="sm">
                      <IoCheckmarkCircleOutline className="w-3.5 h-3.5" />
                      Acreditado
                    </Badge>
                  ) : (
                    <Badge variant="destructive" appearance="light" size="sm">
                      <IoCloseCircleOutline className="w-3.5 h-3.5" />
                      Rechazado
                    </Badge>
                  )}
                </div>
                <SheetDescription className="sr-only">
                  Detalle de la recarga de {selectedTx.storeName}
                </SheetDescription>
                <p className="text-xs text-slate-500 mt-1">
                  {selectedTx.storeName}{' '}
                  <span className="font-mono text-[#164e43]">/{selectedTx.storeUsername}</span>
                </p>
              </div>

              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setSelectedTxId(null)}
                className="size-11 md:size-8 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 shrink-0"
                title="Cerrar ventana"
              >
                <IoCloseOutline className="w-6 h-6" />
              </Button>
            </div>

            {/* Body */}
            <div className="px-3.5 sm:px-4 divide-y divide-slate-100 flex-1 text-xs">
              {/* Desglose de montos */}
              <div className="py-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Monto principal:</span>
                  <span className="font-bold font-mono tabular-nums text-slate-900">
                    S/ {formatPriceNumber(selectedTx.amount || 0)}
                  </span>
                </div>
                {Number(selectedTx.bonusAmount || 0) > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Bono promocional:</span>
                    <span className="font-bold font-mono tabular-nums text-emerald-700">
                      + S/ {formatPriceNumber(selectedTx.bonusAmount)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <span className="font-bold text-slate-700">Total a acreditar:</span>
                  <span className="text-lg font-bold font-mono tabular-nums text-[#164e43]">
                    S/ {formatPriceNumber(getTotalCredit(selectedTx))}
                  </span>
                </div>
              </div>

              {/* Datos de la operación */}
              <div className="py-3 space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Información de Operación
                </h4>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <IoCardOutline className="w-4 h-4 text-slate-400" />
                    Método:
                  </span>
                  <span className="font-semibold text-slate-900">{getMethodLabel(selectedTx.type)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Código de operación:</span>
                  <span className="font-mono font-bold text-slate-900">
                    {selectedTx.operationCode || 'Sin código'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <IoCalendarOutline className="w-4 h-4 text-slate-400" />
                    Fecha solicitud:
                  </span>
                  <span className="text-slate-800 font-mono tabular-nums">
                    {selectedTx.createdAt
                      ? new Date(selectedTx.createdAt).toLocaleString('es-PE', { timeZone: 'America/Lima' })
                      : '-'}
                  </span>
                </div>
                {selectedTx.approvedAt && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Revisado el:</span>
                    <span className="text-slate-800 font-mono tabular-nums">
                      {!isNaN(new Date(selectedTx.approvedAt).getTime())
                        ? new Date(selectedTx.approvedAt).toLocaleString('es-PE', { timeZone: 'America/Lima' })
                        : selectedTx.approvedAt}
                    </span>
                  </div>
                )}
                {selectedTx.storeEmail && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Correo comercio:</span>
                    <span className="text-slate-800 break-all">{selectedTx.storeEmail}</span>
                  </div>
                )}
              </div>

              {/* Notas del administrador */}
              {selectedTx.adminNotes && (
                <div className="py-3 space-y-1.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                    Notas del Administrador
                  </span>
                  <p className="text-slate-700 bg-slate-50 rounded-lg p-2.5 leading-relaxed">
                    {selectedTx.adminNotes}
                  </p>
                </div>
              )}

              {/* Comprobante adjunto */}
              <div className="py-3 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Comprobante de Pago
                  </h4>
                  {selectedTx.receiptUrl && (
                    <div className="flex items-center gap-3">
                      <Button
                        type="button"
                        variant="link"
                        size="xs"
                        onClick={() => onViewReceipt(selectedTx.receiptUrl, selectedTx.storeName)}
                        className="h-auto min-h-11 md:min-h-0 -my-2 py-2 md:my-0 md:py-0 p-0 gap-1 text-xs font-bold text-[#164e43]"
                      >
                        <IoEyeOutline className="w-4 h-4" />
                        Ampliar
                      </Button>
                      <a
                        href={resolvedSelectedReceiptUrl || selectedTx.receiptUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => {
                          if (isPrivateMediaUrl(selectedTx.receiptUrl)) {
                            e.preventDefault();
                            void triggerPrivateMediaAction(selectedTx.receiptUrl);
                          }
                        }}
                        className="inline-flex items-center gap-1 py-2 -my-2 md:py-0 md:my-0 text-xs font-bold text-slate-500 hover:text-slate-800"
                      >
                        Abrir <IoOpenOutline className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  )}
                </div>

                {selectedTx.receiptUrl ? (
                  <div
                    onClick={() => onViewReceipt(selectedTx.receiptUrl, selectedTx.storeName)}
                    className="rounded-lg bg-slate-100 border border-slate-200 overflow-hidden cursor-pointer flex items-center justify-center max-h-72"
                  >
                    {resolvedSelectedReceiptUrl || !isPrivateMediaUrl(selectedTx.receiptUrl) ? (
                      <img
                        src={resolvedSelectedReceiptUrl || selectedTx.receiptUrl}
                        alt="Comprobante de recarga"
                        className="max-h-72 w-auto object-contain"
                      />
                    ) : selectedReceiptStatus === 'expired' || selectedReceiptStatus === 'error' ? (
                      <div className="py-6 text-xs text-slate-500">
                        Comprobante no disponible
                      </div>
                    ) : (
                      <Skeleton className="w-44 h-52 rounded-lg my-3" />
                    )}
                  </div>
                ) : (
                  <div className="py-5 text-center text-slate-400 italic bg-slate-50 rounded-lg border border-dashed border-slate-200">
                    Sin comprobante adjunto
                  </div>
                )}
              </div>
            </div>

            {/* Footer sticky */}
            <div className="px-3.5 sm:px-4 py-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-slate-50 border-t border-slate-200 sticky bottom-0">
              {selectedTx.status === 'pendiente_verificacion' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onReview(selectedTx, false)}
                    className="h-auto min-h-11 md:min-h-9 py-2.5 px-4 text-xs font-bold text-rose-700 bg-white hover:bg-rose-50 border-rose-200 rounded-lg"
                  >
                    Rechazar
                  </Button>
                  <Button
                    type="button"
                    onClick={() => onReview(selectedTx, true)}
                    className="h-auto min-h-11 md:min-h-9 py-2.5 px-4 text-xs font-bold text-white bg-[#164e43] hover:bg-[#123e35] rounded-lg shadow-2xs"
                  >
                    Aprobar y Acreditar
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedTxId(null)}
                  className="w-full h-auto min-h-11 md:min-h-9 py-2.5 px-4 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border-slate-200 rounded-lg"
                >
                  Cerrar
                </Button>
              )}
            </div>
          </SheetContent>
        )}
      </Sheet>
    </div>
  );
};

import React, { useState } from 'react';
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
} from '../../components/Icons';
import { downloadCsv } from '../../services/adminService';
import {
  isPrivateMediaUrl,
  triggerPrivateMediaAction,
  usePrivateMediaStatus,
} from '../../utils/privateMedia';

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
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [visibleLimit, setVisibleLimit] = useState<number>(20);

  const filteredRecharges = recharges.filter((tx) => {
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

  const visibleRecharges = filteredRecharges.slice(0, visibleLimit);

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
    <div className="space-y-5">
      {/* Barra superior estilo ReportsView */}
      <div className="bg-[#f8fafc] border border-slate-200/80 rounded-xl p-3 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 shadow-2xs">
        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3 w-full md:w-auto">
          <div className="inline-flex rounded-md shadow-2xs max-w-full overflow-x-auto shrink-0 bg-white">
            <button
              onClick={() => {
                setStatusFilter('pendientes');
                setVisibleLimit(20);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-l-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === 'pendientes'
                  ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Pendientes
            </button>
            <button
              onClick={() => {
                setStatusFilter('completados');
                setVisibleLimit(20);
              }}
              className={`px-3 py-1.5 text-xs font-semibold border-t border-b border-r transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === 'completados'
                  ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Completados
            </button>
            <button
              onClick={() => {
                setStatusFilter('rechazados');
                setVisibleLimit(20);
              }}
              className={`px-3 py-1.5 text-xs font-semibold border-t border-b border-r transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === 'rechazados'
                  ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Rechazados
            </button>
            <button
              onClick={() => {
                setStatusFilter('todas');
                setVisibleLimit(20);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-r-md border-t border-b border-r transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === 'todas'
                  ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Todas
            </button>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 text-xs font-medium text-slate-700 w-full sm:w-auto">
            <div className="flex items-center gap-1.5 flex-1 min-w-[130px]">
              <span className="text-slate-500 shrink-0">Desde</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setVisibleLimit(20);
                }}
                className="w-full bg-white border border-slate-300 rounded px-2 py-1 md:text-xs text-slate-800 outline-none min-w-0"
              />
            </div>
            <div className="flex items-center gap-1.5 flex-1 min-w-[130px]">
              <span className="text-slate-500 shrink-0">Hasta</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setVisibleLimit(20);
                }}
                className="w-full bg-white border border-slate-300 rounded px-2 py-1 md:text-xs text-slate-800 outline-none min-w-0"
              />
            </div>
            {(dateFrom || dateTo) && (
              <button
                type="button"
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                }}
                title="Limpiar fechas"
                className="p-1 text-slate-400 hover:text-slate-700 shrink-0 cursor-pointer"
              >
                <IoCloseOutline className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 w-full md:w-auto shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredRecharges.length === 0}
            title="Exportar lista filtrada a CSV (Excel)"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1b4d3e] bg-white hover:bg-emerald-50 border border-slate-300 rounded-md transition disabled:opacity-50 cursor-pointer shrink-0"
          >
            <IoDownloadOutline className="w-4 h-4" />
            <span>CSV ({filteredRecharges.length})</span>
          </button>

          <button
            onClick={onRefresh}
            title="Refrescar comprobantes"
            className="p-2 text-slate-600 hover:text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition shrink-0 cursor-pointer"
          >
            <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Tabla resumida: solo datos importantes */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs md:text-sm border-collapse tabular-nums">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-xs font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Comercio</th>
                <th className="py-3 px-4 whitespace-nowrap">Método</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Total</th>
                <th className="py-3 px-4 text-center whitespace-nowrap">Estado</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <IoRefreshOutline className="w-5 h-5 animate-spin text-[#1b4d3e]" />
                      <span>Cargando comprobantes de recarga...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredRecharges.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <IoReceiptOutline className="w-10 h-10 mx-auto mb-2 text-slate-300" />
                    <span>No hay recargas registradas bajo este filtro.</span>
                  </td>
                </tr>
              ) : (
                visibleRecharges.map((tx) => (
                  <tr
                    key={tx.id}
                    onClick={() => setSelectedTxId(tx.id)}
                    className="cursor-pointer hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3.5 px-4 max-w-[240px]">
                      <div className="font-bold text-slate-900 truncate">{tx.storeName}</div>
                      <div className="text-xs font-mono text-slate-500 truncate mt-0.5">
                        /{tx.storeUsername}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap font-medium text-slate-800">
                      {getMethodLabel(tx.type)}
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <span className="font-bold font-mono tabular-nums text-slate-900 text-sm whitespace-nowrap">
                        S/ {getTotalCredit(tx).toFixed(2)}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      {tx.status === 'pendiente_verificacion' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 whitespace-nowrap">
                          <IoTimeOutline className="w-3.5 h-3.5 shrink-0" />
                          Por Auditar
                        </span>
                      ) : tx.status === 'completado' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 whitespace-nowrap">
                          <IoCheckmarkCircleOutline className="w-3.5 h-3.5 shrink-0" />
                          Acreditado
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 whitespace-nowrap">
                          <IoCloseCircleOutline className="w-3.5 h-3.5 shrink-0" />
                          Rechazado
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedTxId(tx.id);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-[#164e43] bg-emerald-50 hover:bg-emerald-100 rounded-lg transition whitespace-nowrap"
                      >
                        <span>Ver</span>
                        <IoChevronForwardOutline className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {filteredRecharges.length > visibleLimit && (
          <div className="p-3 border-t border-slate-100 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500">
              Mostrando {visibleRecharges.length} de {filteredRecharges.length} recargas
            </span>
            <button
              type="button"
              onClick={() => setVisibleLimit((v) => v + 20)}
              className="px-3.5 py-1.5 font-bold text-[#1b4d3e] bg-white border border-slate-300 hover:bg-emerald-50 rounded-md transition cursor-pointer"
            >
              Mostrar más ({filteredRecharges.length - visibleLimit} restantes)
            </button>
          </div>
        )}
      </div>

      {/* Ventana lateral (Drawer) de Detalle de Recarga */}
      {selectedTx && (
        <div
          onClick={() => setSelectedTxId(null)}
          className="fixed inset-0 z-[100] overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white h-full shadow-2xl flex flex-col justify-between overflow-y-auto overflow-x-hidden"
          >
            {/* Header sticky */}
            <div className="p-5 sm:p-6 border-b border-slate-200 flex items-start justify-between gap-3 sticky top-0 bg-white z-20">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg md:text-xl font-bold text-slate-900 truncate">
                    Detalle de Recarga
                  </h2>
                  {selectedTx.status === 'pendiente_verificacion' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 whitespace-nowrap">
                      <IoTimeOutline className="w-3.5 h-3.5" />
                      Por Auditar
                    </span>
                  ) : selectedTx.status === 'completado' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 whitespace-nowrap">
                      <IoCheckmarkCircleOutline className="w-3.5 h-3.5" />
                      Acreditado
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 whitespace-nowrap">
                      <IoCloseCircleOutline className="w-3.5 h-3.5" />
                      Rechazado
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {selectedTx.storeName}{' '}
                  <span className="font-mono text-[#164e43]">/{selectedTx.storeUsername}</span>
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedTxId(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer p-1.5 rounded-lg hover:bg-slate-100 transition shrink-0"
                title="Cerrar ventana"
              >
                <IoCloseOutline className="w-6 h-6" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 sm:p-6 space-y-5 flex-1 text-xs">
              {/* Desglose de montos */}
              <div className="bg-slate-50 rounded-xl border border-slate-200/80 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Monto principal:</span>
                  <span className="font-bold font-mono tabular-nums text-slate-900">
                    S/ {Number(selectedTx.amount || 0).toFixed(2)}
                  </span>
                </div>
                {Number(selectedTx.bonusAmount || 0) > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Bono promocional:</span>
                    <span className="font-bold font-mono tabular-nums text-emerald-700">
                      + S/ {Number(selectedTx.bonusAmount).toFixed(2)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between pt-2 border-t border-slate-200/80">
                  <span className="font-bold text-slate-700">Total a acreditar:</span>
                  <span className="text-lg font-bold font-mono tabular-nums text-[#164e43]">
                    S/ {getTotalCredit(selectedTx).toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Datos de la operación */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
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
                  <span className="text-slate-800">
                    {selectedTx.createdAt
                      ? new Date(selectedTx.createdAt).toLocaleString('es-PE', { timeZone: 'America/Lima' })
                      : '-'}
                  </span>
                </div>
                {selectedTx.approvedAt && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Revisado el:</span>
                    <span className="text-slate-800">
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
                <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-1">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                    Notas del Administrador
                  </span>
                  <p className="text-slate-700 leading-relaxed">{selectedTx.adminNotes}</p>
                </div>
              )}

              {/* Comprobante adjunto */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Comprobante de Pago
                  </h4>
                  {selectedTx.receiptUrl && (
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onViewReceipt(selectedTx.receiptUrl, selectedTx.storeName)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#164e43] hover:underline cursor-pointer"
                      >
                        <IoEyeOutline className="w-4 h-4" />
                        Ampliar
                      </button>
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
                        className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-slate-800"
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
                    ) : (
                      <div className="py-10 text-xs text-slate-500">
                        {selectedReceiptStatus === 'expired' || selectedReceiptStatus === 'error'
                          ? 'Comprobante no disponible'
                          : 'Cargando comprobante...'}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="py-8 text-center text-slate-400 italic bg-slate-50 rounded-lg border border-dashed border-slate-200">
                    Sin comprobante adjunto
                  </div>
                )}
              </div>
            </div>

            {/* Footer sticky */}
            <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 sticky bottom-0">
              {selectedTx.status === 'pendiente_verificacion' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onReview(selectedTx, false)}
                    className="py-2.5 px-4 text-xs font-bold text-rose-700 bg-white hover:bg-rose-50 border border-rose-200 rounded-lg transition cursor-pointer"
                  >
                    Rechazar
                  </button>
                  <button
                    type="button"
                    onClick={() => onReview(selectedTx, true)}
                    className="py-2.5 px-4 text-xs font-bold text-white bg-[#164e43] hover:bg-[#123e35] rounded-lg transition shadow-2xs cursor-pointer"
                  >
                    Aprobar y Acreditar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setSelectedTxId(null)}
                  className="w-full py-2.5 px-4 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition cursor-pointer"
                >
                  Cerrar
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

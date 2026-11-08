import React, { useState } from 'react';
import {
  IoReceiptOutline,
  IoCheckmarkCircleOutline,
  IoCloseCircleOutline,
  IoEyeOutline,
  IoImageOutline,
  IoTimeOutline,
  IoRefreshOutline,
  IoAlertCircleOutline
} from 'react-icons/io5';

interface AdminRecargasProps {
  recharges: any[];
  isLoading: boolean;
  statusFilter: string;
  setStatusFilter: (f: string) => void;
  onRefresh: () => void;
  onViewReceipt: (receiptUrl: string, title: string) => void;
  onReview: (tx: any, isApprove: boolean) => void;
}

export const AdminRecargas: React.FC<AdminRecargasProps> = ({
  recharges,
  isLoading,
  statusFilter,
  setStatusFilter,
  onRefresh,
  onViewReceipt,
  onReview,
}) => {
  return (
    <div className="space-y-6">
      {/* Barra superior de filtros y actualización */}
      <div className="bg-white rounded-xl border border-slate-100 p-4 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-4">
        {/* Filtros de Estado */}
        <div className="flex bg-slate-100 p-1 rounded-lg text-xs font-semibold w-full sm:w-auto overflow-x-auto">
          <button
            onClick={() => setStatusFilter('pendientes')}
            className={`px-3 py-1.5 rounded-md transition whitespace-nowrap ${
              statusFilter === 'pendientes'
                ? 'bg-white text-amber-800 shadow-2xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Pendientes de Verificación
          </button>
          <button
            onClick={() => setStatusFilter('completados')}
            className={`px-3 py-1.5 rounded-md transition whitespace-nowrap ${
              statusFilter === 'completados'
                ? 'bg-white text-emerald-800 shadow-2xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Completados
          </button>
          <button
            onClick={() => setStatusFilter('rechazados')}
            className={`px-3 py-1.5 rounded-md transition whitespace-nowrap ${
              statusFilter === 'rechazados'
                ? 'bg-white text-rose-800 shadow-2xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Rechazados
          </button>
          <button
            onClick={() => setStatusFilter('todas')}
            className={`px-3 py-1.5 rounded-md transition whitespace-nowrap ${
              statusFilter === 'todas'
                ? 'bg-white text-slate-900 shadow-2xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Todas
          </button>
        </div>

        <button
          onClick={onRefresh}
          title="Refrescar comprobantes"
          className="p-2 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition self-end sm:self-auto"
        >
          <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Tabla de Comprobantes */}
      <div className="bg-white rounded-xl border border-slate-100 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs md:text-sm border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Comercio / Solicitante</th>
                <th className="py-3 px-4">Método & Operación</th>
                <th className="py-3 px-4 text-right">Monto Recarga</th>
                <th className="py-3 px-4 text-center">Comprobante</th>
                <th className="py-3 px-4 text-center">Estado</th>
                <th className="py-3 px-4 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <IoRefreshOutline className="w-5 h-5 animate-spin text-[#164e43]" />
                      <span>Cargando comprobantes de recarga...</span>
                    </div>
                  </td>
                </tr>
              ) : recharges.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <IoReceiptOutline className="w-10 h-10 mx-auto mb-2 text-slate-300" />
                    <span>No hay recargas registradas bajo este filtro.</span>
                  </td>
                </tr>
              ) : (
                recharges.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/60 transition-colors">
                    {/* Comercio */}
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{tx.storeName}</div>
                      <div className="text-[11px] text-slate-500">/{tx.storeUsername}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {tx.createdAt ? new Date(tx.createdAt).toLocaleString('es-PE') : tx.date}
                      </div>
                    </td>

                    {/* Método & Operación */}
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-800">
                        {tx.type === 'recarga_yape'
                          ? 'Yape'
                          : tx.type === 'recarga_transferencia'
                          ? 'Transferencia BCP'
                          : tx.type}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        Op: {tx.operationCode || 'Sin código'}
                      </div>
                    </td>

                    {/* Monto & Bono */}
                    <td className="py-3.5 px-4 text-right">
                      <div className="font-bold font-mono text-slate-900 text-sm">
                        S/ {Number(tx.amount || 0).toFixed(2)}
                      </div>
                      {Number(tx.bonusAmount || 0) > 0 && (
                        <div className="text-[10px] text-emerald-600 font-bold">
                          + Bono: S/ {Number(tx.bonusAmount).toFixed(2)}
                        </div>
                      )}
                      <div className="text-[10px] text-slate-400 font-mono">
                        Total: S/ {Number(tx.totalCredit || tx.amount || 0).toFixed(2)}
                      </div>
                    </td>

                    {/* Comprobante / Voucher */}
                    <td className="py-3.5 px-4 text-center">
                      {tx.receiptUrl ? (
                        <button
                          onClick={() => onViewReceipt(tx.receiptUrl, tx.storeName)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold text-[#164e43] bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/60 rounded-lg transition"
                        >
                          <IoEyeOutline className="w-3.5 h-3.5" />
                          <span>Ver Voucher</span>
                        </button>
                      ) : (
                        <span className="text-slate-400 text-xs italic">Sin adjunto</span>
                      )}
                    </td>

                    {/* Estado */}
                    <td className="py-3.5 px-4 text-center">
                      {tx.status === 'pendiente_verificacion' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                          <IoTimeOutline className="w-3.5 h-3.5" />
                          Por Auditar
                        </span>
                      ) : tx.status === 'completado' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                          <IoCheckmarkCircleOutline className="w-3.5 h-3.5" />
                          Acreditado
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800">
                          <IoCloseCircleOutline className="w-3.5 h-3.5" />
                          Rechazado
                        </span>
                      )}
                    </td>

                    {/* Acciones */}
                    <td className="py-3.5 px-4 text-right">
                      {tx.status === 'pendiente_verificacion' ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => onReview(tx, true)}
                            title="Aprobar y acreditar saldo"
                            className="px-2.5 py-1 text-xs font-bold text-white bg-[#164e43] hover:bg-[#123e35] rounded-lg transition shadow-2xs"
                          >
                            Aprobar
                          </button>
                          <button
                            onClick={() => onReview(tx, false)}
                            title="Rechazar comprobante"
                            className="px-2.5 py-1 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition"
                          >
                            Rechazar
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">Auditado</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

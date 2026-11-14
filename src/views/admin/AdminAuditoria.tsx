import React, { useState } from 'react';
import {
  IoShieldCheckmarkOutline,
  IoRefreshOutline,
  IoCodeWorkingOutline,
  IoCloseOutline,
  IoChevronForwardOutline,
} from 'react-icons/io5';
import { AdminAuditLogItem } from '../../services/adminService';

interface AdminAuditoriaProps {
  logs: AdminAuditLogItem[];
  isLoading: boolean;
  onRefresh: () => void;
}

export const AdminAuditoria: React.FC<AdminAuditoriaProps> = ({
  logs,
  isLoading,
  onRefresh,
}) => {
  const [selectedLog, setSelectedLog] = useState<AdminAuditLogItem | null>(null);

  const getActionBadgeClass = (action: string) => {
    if (action.includes('AGREGAR_SALDO') || action.includes('APROBAR')) {
      return 'bg-emerald-100 text-emerald-800';
    }
    if (action.includes('RECHAZAR') || action.includes('DESACTIVAR') || action.includes('ELIMINAR')) {
      return 'bg-rose-100 text-rose-800';
    }
    if (action.includes('GESTIONAR_ROL')) {
      return 'bg-purple-100 text-purple-800';
    }
    if (action.includes('MODIFICAR_SUSCRIPCION') || action.includes('AJUSTAR_SALDO')) {
      return 'bg-sky-100 text-sky-800';
    }
    if (
      action.includes('EDITAR') ||
      action.includes('ACTIVAR') ||
      action.includes('GESTIONAR_RUBRO')
    ) {
      return 'bg-amber-100 text-amber-800';
    }
    return 'bg-slate-100 text-slate-800';
  };

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="bg-white rounded-xl border border-slate-100 p-4 shadow-2xs flex items-center justify-between gap-3">
        <h3 className="font-bold text-slate-900 text-sm md:text-base flex items-center gap-2 min-w-0 flex-1">
          <IoShieldCheckmarkOutline className="w-5 h-5 text-[#164e43] shrink-0" />
          <span className="truncate">Bitácora de Auditoría</span>
        </h3>

        <button
          onClick={onRefresh}
          title="Refrescar auditoría"
          className="p-2 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition shrink-0"
        >
          <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Tabla resumida: solo datos importantes */}
      <div className="bg-white rounded-xl border border-slate-100 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs md:text-sm border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4 whitespace-nowrap">Fecha (PE)</th>
                <th className="py-3 px-4 whitespace-nowrap">Acción</th>
                <th className="py-3 px-4">Objetivo</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {isLoading ? (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <IoRefreshOutline className="w-5 h-5 animate-spin text-[#164e43]" />
                      <span>Cargando registros de auditoría...</span>
                    </div>
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-slate-400">
                    <IoShieldCheckmarkOutline className="w-10 h-10 mx-auto mb-2 text-slate-300" />
                    <span>Aún no hay registros de auditoría almacenados.</span>
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr
                    key={log.id}
                    onClick={() => setSelectedLog(log)}
                    className="cursor-pointer hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3.5 px-4 whitespace-nowrap font-medium text-slate-900">
                      {log.createdAt
                        ? new Date(log.createdAt).toLocaleString('es-PE', {
                            timeZone: 'America/Lima',
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '-'}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-extrabold tracking-wider whitespace-nowrap ${getActionBadgeClass(
                          log.action
                        )}`}
                      >
                        {log.action}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 max-w-[260px]">
                      <div className="font-semibold text-slate-900 truncate">
                        {log.targetName || log.targetId || '-'}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 truncate">
                        {log.targetEntity}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedLog(log);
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
      </div>

      {/* Ventana lateral (Drawer) de Detalle de Auditoría */}
      {selectedLog && (
        <div
          onClick={() => setSelectedLog(null)}
          className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white h-full shadow-2xl flex flex-col justify-between overflow-y-auto overflow-x-hidden"
          >
            {/* Header sticky */}
            <div className="p-5 sm:p-6 border-b border-slate-200 flex items-center justify-between gap-3 sticky top-0 bg-white z-20">
              <div className="flex items-center gap-2 min-w-0">
                <IoCodeWorkingOutline className="w-5 h-5 text-[#164e43] shrink-0" />
                <h2 className="text-lg font-bold text-slate-900 truncate">
                  Detalle de Auditoría
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer p-1.5 rounded-lg hover:bg-slate-100 transition shrink-0"
                title="Cerrar ventana"
              >
                <IoCloseOutline className="w-6 h-6" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 sm:p-6 space-y-5 flex-1 text-xs">
              <div>
                <span
                  className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-extrabold tracking-wider ${getActionBadgeClass(
                    selectedLog.action
                  )}`}
                >
                  {selectedLog.action}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200/70">
                <div>
                  <span className="text-[11px] text-slate-400 block">Entidad</span>
                  <span className="font-bold text-slate-800">{selectedLog.targetEntity}</span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">Objetivo</span>
                  <span className="font-bold text-slate-800 break-all">
                    {selectedLog.targetName || selectedLog.targetId || '-'}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">ID Objetivo</span>
                  <span className="font-mono text-slate-700 break-all">{selectedLog.targetId || '-'}</span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">IP Origen</span>
                  <span className="font-mono text-slate-800">{selectedLog.ip || 'No registrada'}</span>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-[11px] text-slate-400 block">Fecha y Hora (PE)</span>
                  <span className="text-slate-800 font-medium">
                    {selectedLog.createdAt
                      ? new Date(selectedLog.createdAt).toLocaleString('es-PE', {
                          timeZone: 'America/Lima',
                        })
                      : '-'}
                  </span>
                </div>
                {selectedLog.userAgent && (
                  <div className="sm:col-span-2">
                    <span className="text-[11px] text-slate-400 block">Dispositivo / User-Agent</span>
                    <span className="font-mono text-[11px] text-slate-600 break-all">
                      {selectedLog.userAgent}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-2">
                  Payload JSON
                </span>
                {selectedLog.details ? (
                  <pre className="p-4 bg-slate-900 text-emerald-400 text-xs rounded-xl overflow-x-auto max-h-96 font-mono leading-relaxed">
                    {JSON.stringify(selectedLog.details, null, 2)}
                  </pre>
                ) : (
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-slate-400 italic">
                    Sin payload adicional registrado.
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 sticky bottom-0 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="w-full py-2.5 px-4 text-xs font-bold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState } from 'react';
import {
  IoShieldCheckmarkOutline,
  IoRefreshOutline,
  IoCodeWorkingOutline,
  IoTimeOutline,
  IoGlobeOutline,
  IoPersonOutline,
  IoCloseOutline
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
    if (action.includes('EDITAR') || action.includes('ACTIVAR')) {
      return 'bg-amber-100 text-amber-800';
    }
    return 'bg-slate-100 text-slate-800';
  };

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="bg-white rounded-xl border border-slate-100 p-4 shadow-2xs flex items-center justify-between">
        <div>
          <h3 className="font-bold text-slate-900 text-sm md:text-base flex items-center gap-2">
            <IoShieldCheckmarkOutline className="w-5 h-5 text-[#164e43]" />
            Bitácora de Auditoría (Logs Inmutables)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Registro cronológico inmutable de todas las intervenciones administrativas realizadas en la plataforma.
          </p>
        </div>

        <button
          onClick={onRefresh}
          title="Refrescar auditoría"
          className="p-2 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
        >
          <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Tabla de Registros */}
      <div className="bg-white rounded-xl border border-slate-100 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs md:text-sm border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Fecha y Hora (PE)</th>
                <th className="py-3 px-4">Acción</th>
                <th className="py-3 px-4">Entidad Afectada</th>
                <th className="py-3 px-4">Objetivo / Nombre</th>
                <th className="py-3 px-4 text-center">IP Origen</th>
                <th className="py-3 px-4 text-right">Detalle JSON</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <IoRefreshOutline className="w-5 h-5 animate-spin text-[#164e43]" />
                      <span>Cargando registros de auditoría...</span>
                    </div>
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <IoShieldCheckmarkOutline className="w-10 h-10 mx-auto mb-2 text-slate-300" />
                    <span>Aún no hay registros de auditoría almacenados.</span>
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/60 transition-colors">
                    {/* Fecha y Hora */}
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-medium text-slate-900">
                        {log.createdAt
                          ? new Date(log.createdAt).toLocaleString('es-PE', {
                              timeZone: 'America/Lima',
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })
                          : 'Fecha desconocida'}
                      </div>
                    </td>

                    {/* Acción */}
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-extrabold tracking-wider ${getActionBadgeClass(
                          log.action
                        )}`}
                      >
                        {log.action}
                      </span>
                    </td>

                    {/* Entidad */}
                    <td className="py-3.5 px-4 font-mono text-slate-600">
                      {log.targetEntity}
                    </td>

                    {/* Objetivo / Nombre */}
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">
                        {log.targetName || log.targetId || '-'}
                      </div>
                    </td>

                    {/* IP Origen */}
                    <td className="py-3.5 px-4 text-center font-mono text-[11px] text-slate-500">
                      {log.ip || '-'}
                    </td>

                    {/* Botón Ver Detalle */}
                    <td className="py-3.5 px-4 text-right">
                      {log.details ? (
                        <button
                          onClick={() => setSelectedLog(log)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-[#164e43] bg-emerald-50 hover:bg-emerald-100 rounded-lg transition"
                        >
                          <IoCodeWorkingOutline className="w-3.5 h-3.5" />
                          <span>Ver</span>
                        </button>
                      ) : (
                        <span className="text-slate-400 text-xs">-</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Visor JSON de Auditoría */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-2xs animate-fade-in">
          <div className="bg-white rounded-xl shadow-xl border border-slate-100 w-full max-w-xl overflow-hidden animate-scale-up">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <IoCodeWorkingOutline className="w-5 h-5 text-[#164e43]" />
                <h4 className="font-bold text-slate-800 text-sm">
                  Detalles del Registro: {selectedLog.action}
                </h4>
              </div>
              <button
                onClick={() => setSelectedLog(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div>
                  <span className="text-slate-400 block">Entidad:</span>
                  <span className="font-bold text-slate-800">{selectedLog.targetEntity}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Objetivo:</span>
                  <span className="font-bold text-slate-800">{selectedLog.targetName || selectedLog.targetId}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">IP:</span>
                  <span className="font-mono text-slate-800">{selectedLog.ip || 'No registrada'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Fecha:</span>
                  <span className="text-slate-800">{new Date(selectedLog.createdAt).toLocaleString('es-PE')}</span>
                </div>
              </div>

              <div>
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">
                  Payload JSON
                </span>
                <pre className="p-3 bg-slate-900 text-emerald-400 text-xs rounded-lg overflow-x-auto max-h-64 font-mono leading-relaxed">
                  {JSON.stringify(selectedLog.details, null, 2)}
                </pre>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setSelectedLog(null)}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition shadow-2xs"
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

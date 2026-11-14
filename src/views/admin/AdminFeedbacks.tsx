import React, { useState } from 'react';
import {
  IoChatbubbleEllipsesOutline,
  IoRefreshOutline,
  IoStorefrontOutline,
  IoCalendarOutline,
  IoCloseOutline,
  IoChevronForwardOutline,
} from 'react-icons/io5';
import { AdminFeedbackItem } from '../../services/adminService';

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

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="bg-white rounded-xl border border-slate-100 p-4 shadow-2xs flex items-center justify-between gap-3">
        <h3 className="font-bold text-slate-900 text-sm md:text-base flex items-center gap-2 min-w-0 flex-1">
          <IoChatbubbleEllipsesOutline className="w-5 h-5 text-rose-600 shrink-0" />
          <span className="truncate">Buzón de Sugerencias y Feedbacks</span>
        </h3>

        <button
          onClick={onRefresh}
          title="Refrescar feedbacks"
          className="p-2 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition shrink-0"
        >
          <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Tabla resumida: comercio, extracto, fecha y botón Ver */}
      <div className="bg-white rounded-xl border border-slate-100 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs md:text-sm border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4 whitespace-nowrap">Comercio</th>
                <th className="py-3 px-4">Mensaje</th>
                <th className="py-3 px-4 whitespace-nowrap">Fecha</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {isLoading ? (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <IoRefreshOutline className="w-5 h-5 animate-spin text-[#164e43]" />
                      <span>Cargando feedbacks...</span>
                    </div>
                  </td>
                </tr>
              ) : feedbacks.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-slate-400">
                    <IoChatbubbleEllipsesOutline className="w-10 h-10 mx-auto mb-2 text-slate-300" />
                    <span>Sin feedbacks registrados.</span>
                  </td>
                </tr>
              ) : (
                feedbacks.map((f) => (
                  <tr
                    key={f.id}
                    onClick={() => setSelectedFeedback(f)}
                    className="cursor-pointer hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-emerald-50 text-[#164e43] flex items-center justify-center shrink-0">
                          <IoStorefrontOutline className="w-4 h-4" />
                        </div>
                        <span className="font-bold text-slate-900">{f.storeName}</span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 max-w-[360px]">
                      <div className="text-slate-600 truncate">{f.message}</div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap text-xs text-slate-500">
                      {f.createdAt}
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedFeedback(f);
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

      {/* Ventana lateral (Drawer) de Detalle de Feedback */}
      {selectedFeedback && (
        <div
          onClick={() => setSelectedFeedback(null)}
          className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white h-full shadow-2xl flex flex-col justify-between overflow-y-auto overflow-x-hidden"
          >
            {/* Header */}
            <div className="p-5 sm:p-6 border-b border-slate-200 flex items-center justify-between gap-3 sticky top-0 bg-white z-20">
              <div className="flex items-center gap-2 min-w-0">
                <IoChatbubbleEllipsesOutline className="w-5 h-5 text-rose-600 shrink-0" />
                <h2 className="text-lg font-bold text-slate-900 truncate">Detalle de Feedback</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedFeedback(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer p-1.5 rounded-lg hover:bg-slate-100 transition shrink-0"
                title="Cerrar ventana"
              >
                <IoCloseOutline className="w-6 h-6" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 sm:p-6 space-y-5 flex-1 text-xs">
              <div className="bg-slate-50 rounded-xl border border-slate-200/80 p-4 space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#164e43] flex items-center justify-center shrink-0">
                    <IoStorefrontOutline className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-bold text-sm text-slate-900">{selectedFeedback.storeName}</div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                      <IoCalendarOutline className="w-3.5 h-3.5" />
                      <span>{selectedFeedback.createdAt}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                  Sugerencia o comentario completo
                </span>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  "{selectedFeedback.message}"
                </p>
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 sticky bottom-0">
              <button
                type="button"
                onClick={() => setSelectedFeedback(null)}
                className="w-full py-2.5 px-4 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition cursor-pointer"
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

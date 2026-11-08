import React from 'react';
import {
  IoChatbubbleEllipsesOutline,
  IoRefreshOutline,
  IoStorefrontOutline,
  IoCalendarOutline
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
  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="bg-white rounded-xl border border-slate-100 p-4 shadow-2xs flex items-center justify-between">
        <div>
          <h3 className="font-bold text-slate-900 text-sm md:text-base flex items-center gap-2">
            <IoChatbubbleEllipsesOutline className="w-5 h-5 text-rose-600" />
            Buzón de Sugerencias y Feedbacks
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Mensajes, recomendaciones y consultas remitidas directamente por los usuarios desde sus tiendas.
          </p>
        </div>

        <button
          onClick={onRefresh}
          title="Refrescar feedbacks"
          className="p-2 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
        >
          <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Grid de Feedbacks */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {isLoading ? (
          <div className="col-span-2 bg-white rounded-xl border border-slate-100 p-12 text-center text-slate-400">
            <IoRefreshOutline className="w-6 h-6 animate-spin mx-auto mb-2 text-[#164e43]" />
            <span>Cargando mensajes de feedback...</span>
          </div>
        ) : feedbacks.length === 0 ? (
          <div className="col-span-2 bg-white rounded-xl border border-slate-100 p-12 text-center text-slate-400">
            <IoChatbubbleEllipsesOutline className="w-10 h-10 mx-auto mb-2 text-slate-300" />
            <p className="text-sm font-medium">Buzón vacío.</p>
            <p className="text-xs text-slate-400 mt-1">
              Aún no se han recibido comentarios de las tiendas.
            </p>
          </div>
        ) : (
          feedbacks.map((f) => (
            <div
              key={f.id}
              className="bg-white rounded-xl border border-slate-100 p-5 shadow-2xs hover:shadow-sm transition flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-emerald-50 text-[#164e43] flex items-center justify-center shrink-0">
                      <IoStorefrontOutline className="w-4 h-4" />
                    </div>
                    <span className="font-bold text-slate-900 text-xs md:text-sm">
                      {f.storeName}
                    </span>
                  </div>

                  <span className="text-[11px] text-slate-400 flex items-center gap-1">
                    <IoCalendarOutline className="w-3 h-3" />
                    {f.createdAt}
                  </span>
                </div>

                <div className="p-3 bg-slate-50/80 rounded-lg border border-slate-100 text-xs text-slate-700 leading-relaxed italic">
                  "{f.message}"
                </div>
              </div>

              {f.storeId && (
                <div className="text-[10px] text-slate-400 font-mono mt-3">
                  ID Tienda: {f.storeId}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

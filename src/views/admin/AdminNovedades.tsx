import React from 'react';
import {
  IoMegaphoneOutline,
  IoAddCircleOutline,
  IoTrashOutline,
  IoRefreshOutline,
  IoPeopleOutline,
  IoCalendarOutline,
  IoStorefrontOutline
} from 'react-icons/io5';
import { AdminNewsItem, NEWS_BADGE_CONFIG } from '../../services/adminService';

interface AdminNovedadesProps {
  newsList: AdminNewsItem[];
  isLoading: boolean;
  onRefresh: () => void;
  onOpenCreate: () => void;
  onDeleteNews: (news: AdminNewsItem) => void;
}

export const AdminNovedades: React.FC<AdminNovedadesProps> = ({
  newsList,
  isLoading,
  onRefresh,
  onOpenCreate,
  onDeleteNews,
}) => {
  return (
    <div className="space-y-6">
      {/* Barra superior */}
      <div className="bg-white rounded-xl border border-slate-100 p-4 shadow-2xs flex items-center justify-between gap-4">
        <h3 className="font-bold text-slate-900 text-sm md:text-base flex items-center gap-2">
          <IoMegaphoneOutline className="w-5 h-5 text-[#164e43]" />
          Novedades y Anuncios
        </h3>

        <div className="flex items-center gap-2">
          <button
            onClick={onRefresh}
            title="Refrescar novedades"
            className="p-2 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
          >
            <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={onOpenCreate}
            className="px-3.5 py-2 text-xs font-bold text-white bg-[#164e43] hover:bg-[#123e35] rounded-lg transition flex items-center gap-1.5 shadow-2xs"
          >
            <IoAddCircleOutline className="w-4 h-4" />
            <span>Nueva Novedad</span>
          </button>
        </div>
      </div>

      {/* Lista de Novedades */}
      <div className="space-y-3">
        {isLoading ? (
          <div className="bg-white rounded-xl border border-slate-100 p-12 text-center text-slate-400">
            <IoRefreshOutline className="w-6 h-6 animate-spin mx-auto mb-2 text-[#164e43]" />
            <span>Cargando...</span>
          </div>
        ) : newsList.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-100 p-12 text-center text-slate-400">
            <IoMegaphoneOutline className="w-10 h-10 mx-auto mb-2 text-slate-300" />
            <p className="text-sm font-medium">Sin novedades.</p>
          </div>
        ) : (
          newsList.map((item) => (
            <div
              key={item.id}
              className="bg-white rounded-xl border border-slate-100 p-4 shadow-2xs hover:shadow-sm transition flex items-start justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  {(() => {
                    const cfg = NEWS_BADGE_CONFIG[item.badge] || {
                      bg: 'bg-emerald-100',
                      text: 'text-emerald-800',
                      border: 'border-emerald-200',
                    };
                    return (
                      <span
                        className={`px-2 py-0.5 text-[10px] font-extrabold uppercase rounded border ${cfg.bg} ${cfg.text} ${cfg.border}`}
                      >
                        {item.badge}
                      </span>
                    );
                  })()}
                  <span className="text-xs font-bold text-slate-800">{item.title}</span>
                  <span className="text-slate-300">•</span>
                  {item.storeName ? (
                    <span className="inline-flex items-center gap-1 text-[10px] text-amber-800 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded font-bold">
                      <IoStorefrontOutline className="w-3 h-3" />
                      <span>{item.storeName}</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 font-medium">
                      <IoPeopleOutline className="w-3.5 h-3.5" />
                      <span className="capitalize">{item.targetAudience === 'todos' ? 'Todas las empresas' : item.targetAudience}</span>
                    </span>
                  )}
                </div>

                <p className="text-xs text-slate-600 leading-relaxed max-w-3xl whitespace-pre-line">
                  {item.description}
                </p>

                <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                  <IoCalendarOutline className="w-3 h-3" />
                  <span>
                    {item.createdAt ? new Date(item.createdAt).toLocaleDateString('es-PE') : item.dateStr}
                  </span>
                </div>
              </div>

              <button
                onClick={() => onDeleteNews(item)}
                title="Eliminar comunicado"
                className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition shrink-0 cursor-pointer"
              >
                <IoTrashOutline className="w-4 h-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

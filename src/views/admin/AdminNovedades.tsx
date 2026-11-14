import React, { useState } from 'react';
import {
  IoMegaphoneOutline,
  IoAddCircleOutline,
  IoTrashOutline,
  IoRefreshOutline,
  IoPeopleOutline,
  IoCalendarOutline,
  IoStorefrontOutline,
  IoCloseOutline,
  IoChevronForwardOutline,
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
  const [selectedNewsId, setSelectedNewsId] = useState<string | null>(null);
  const selectedNews = selectedNewsId ? newsList.find((n) => n.id === selectedNewsId) || null : null;

  return (
    <div className="space-y-6">
      {/* Barra superior */}
      <div className="bg-white rounded-xl border border-slate-100 p-4 shadow-2xs flex flex-wrap items-center justify-between gap-2.5 sm:gap-4">
        <h3 className="font-bold text-slate-900 text-sm md:text-base flex items-center gap-2 min-w-0 flex-1">
          <IoMegaphoneOutline className="w-5 h-5 text-[#164e43] shrink-0" />
          <span className="truncate">Novedades y Anuncios</span>
        </h3>

        <div className="flex items-center gap-2 shrink-0 ml-auto">
          <button
            onClick={onRefresh}
            title="Refrescar novedades"
            className="p-2 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
          >
            <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={onOpenCreate}
            className="px-3 sm:px-3.5 py-2 text-xs font-bold text-white bg-[#164e43] hover:bg-[#123e35] rounded-lg transition flex items-center gap-1.5 shadow-2xs whitespace-nowrap"
          >
            <IoAddCircleOutline className="w-4 h-4 shrink-0" />
            <span className="sm:hidden">Nueva</span>
            <span className="hidden sm:inline">Nueva Novedad</span>
          </button>
        </div>
      </div>

      {/* Tabla resumida: solo datos clave, cuerpo completo en ventana lateral */}
      <div className="bg-white rounded-xl border border-slate-100 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs md:text-sm border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4 whitespace-nowrap">Tipo</th>
                <th className="py-3 px-4">Título</th>
                <th className="py-3 px-4 whitespace-nowrap">Audiencia</th>
                <th className="py-3 px-4 whitespace-nowrap">Fecha</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <IoRefreshOutline className="w-5 h-5 animate-spin text-[#164e43]" />
                      <span>Cargando novedades...</span>
                    </div>
                  </td>
                </tr>
              ) : newsList.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <IoMegaphoneOutline className="w-10 h-10 mx-auto mb-2 text-slate-300" />
                    <span>Sin novedades publicadas.</span>
                  </td>
                </tr>
              ) : (
                newsList.map((item) => {
                  const cfg = NEWS_BADGE_CONFIG[item.badge] || {
                    bg: 'bg-emerald-100',
                    text: 'text-emerald-800',
                    border: 'border-emerald-200',
                  };
                  return (
                    <tr
                      key={item.id}
                      onClick={() => setSelectedNewsId(item.id)}
                      className="cursor-pointer hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 text-[10px] font-extrabold uppercase rounded border whitespace-nowrap ${cfg.bg} ${cfg.text} ${cfg.border}`}
                        >
                          {item.badge}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 max-w-[300px]">
                        <div className="font-bold text-slate-900 truncate">{item.title}</div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {item.storeName ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-amber-800 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded font-bold whitespace-nowrap">
                            <IoStorefrontOutline className="w-3 h-3 shrink-0" />
                            <span>{item.storeName}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-slate-600 font-medium capitalize whitespace-nowrap">
                            <IoPeopleOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{item.targetAudience === 'todos' ? 'Todas las empresas' : item.targetAudience}</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-xs text-slate-500">
                        {item.createdAt ? new Date(item.createdAt).toLocaleDateString('es-PE') : item.dateStr}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedNewsId(item.id);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-[#164e43] bg-emerald-50 hover:bg-emerald-100 rounded-lg transition whitespace-nowrap"
                        >
                          <span>Ver</span>
                          <IoChevronForwardOutline className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Ventana lateral (Drawer) de Detalle de Novedad */}
      {selectedNews && (
        <div
          onClick={() => setSelectedNewsId(null)}
          className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white h-full shadow-2xl flex flex-col justify-between overflow-y-auto overflow-x-hidden"
          >
            {/* Header */}
            <div className="p-5 sm:p-6 border-b border-slate-200 flex items-center justify-between gap-3 sticky top-0 bg-white z-20">
              <div className="flex items-center gap-2 min-w-0">
                <IoMegaphoneOutline className="w-5 h-5 text-[#164e43] shrink-0" />
                <h2 className="text-lg font-bold text-slate-900 truncate">Detalle del Comunicado</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNewsId(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer p-1.5 rounded-lg hover:bg-slate-100 transition shrink-0"
                title="Cerrar ventana"
              >
                <IoCloseOutline className="w-6 h-6" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 sm:p-6 space-y-5 flex-1 text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                {(() => {
                  const cfg = NEWS_BADGE_CONFIG[selectedNews.badge] || {
                    bg: 'bg-emerald-100',
                    text: 'text-emerald-800',
                    border: 'border-emerald-200',
                  };
                  return (
                    <span
                      className={`px-2.5 py-0.5 text-[11px] font-extrabold uppercase rounded border ${cfg.bg} ${cfg.text} ${cfg.border}`}
                    >
                      {selectedNews.badge}
                    </span>
                  );
                })()}
                {selectedNews.storeName ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-amber-800 bg-amber-50 border border-amber-200/80 px-2.5 py-0.5 rounded font-bold">
                    <IoStorefrontOutline className="w-3.5 h-3.5" />
                    <span>{selectedNews.storeName}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded font-semibold capitalize">
                    <IoPeopleOutline className="w-3.5 h-3.5" />
                    <span>
                      {selectedNews.targetAudience === 'todos'
                        ? 'Todas las empresas'
                        : `Plan ${selectedNews.targetAudience}`}
                    </span>
                  </span>
                )}
              </div>

              <div>
                <h3 className="text-base font-bold text-slate-900 leading-snug">{selectedNews.title}</h3>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-1.5">
                  <IoCalendarOutline className="w-3.5 h-3.5" />
                  <span>
                    Publicado el{' '}
                    {selectedNews.createdAt
                      ? new Date(selectedNews.createdAt).toLocaleString('es-PE', {
                          timeZone: 'America/Lima',
                        })
                      : selectedNews.dateStr}
                  </span>
                </div>
              </div>

              <div className="bg-slate-50 rounded-xl border border-slate-200/80 p-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-2">
                  Contenido del mensaje
                </span>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  {selectedNews.description}
                </p>
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 sticky bottom-0 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const target = selectedNews;
                  setSelectedNewsId(null);
                  onDeleteNews(target);
                }}
                className="w-full sm:flex-1 py-2.5 px-4 text-xs font-bold text-rose-700 bg-white hover:bg-rose-50 border border-rose-200 rounded-lg transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <IoTrashOutline className="w-4 h-4 shrink-0" />
                <span>Eliminar Comunicado</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedNewsId(null)}
                className="w-full sm:flex-1 py-2.5 px-4 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition cursor-pointer"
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

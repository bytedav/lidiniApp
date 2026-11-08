import React from 'react';
import {
  IoStorefrontOutline,
  IoWalletOutline,
  IoReceiptOutline,
  IoTrendingUpOutline,
  IoAlertCircleOutline,
  IoArrowForwardOutline,
  IoChatbubbleEllipsesOutline,
  IoMegaphoneOutline
} from 'react-icons/io5';

interface AdminResumenProps {
  metrics: {
    totalStores: number;
    activeStores: number;
    disabledStores: number;
    totalCirculatingBalance: number;
    activeSubs: number;
    commercialSubs: number;
    premiumSubs: number;
    pendingRecharges: number;
    totalNews: number;
  };
  feedbacks: any[];
  onNavigateTab: (tabId: string) => void;
  onOpenCreateNews: () => void;
}

export const AdminResumen: React.FC<AdminResumenProps> = ({
  metrics,
  feedbacks,
  onNavigateTab,
  onOpenCreateNews,
}) => {
  return (
    <div className="space-y-6">
      {/* Banner de alerta de recargas pendientes */}
      {metrics.pendingRecharges > 0 && (
        <div
          onClick={() => onNavigateTab('recargas')}
          className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center justify-between cursor-pointer hover:bg-amber-100/80 transition-colors shadow-2xs"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-amber-500 text-white flex items-center justify-center shrink-0">
              <IoAlertCircleOutline className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <h4 className="font-bold text-amber-900 text-sm sm:text-base">
                Tienes {metrics.pendingRecharges} comprobante(s) de recarga pendiente(s) de evaluación
              </h4>
              <p className="text-xs text-amber-700">
                Haz clic aquí para revisar los vouchers de Yape, Plin y BCP y acreditar los saldos.
              </p>
            </div>
          </div>
          <span className="text-xs font-bold text-amber-800 flex items-center gap-1">
            Revisar <IoArrowForwardOutline className="w-4 h-4" />
          </span>
        </div>
      )}

      {/* Grid de Métricas Principales */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card: Tiendas */}
        <div className="bg-white rounded-xl border border-slate-100 p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Tiendas Registradas
            </span>
            <div className="w-9 h-9 rounded-lg bg-emerald-50 text-[#164e43] flex items-center justify-center">
              <IoStorefrontOutline className="w-5 h-5" />
            </div>
          </div>
          <div className="text-3xl font-extrabold text-slate-900">{metrics.totalStores}</div>
          <div className="flex items-center gap-2 mt-2 text-xs font-medium">
            <span className="text-emerald-700 font-bold">{metrics.activeStores} activas</span>
            <span className="text-slate-300">•</span>
            <span className="text-rose-600 font-bold">{metrics.disabledStores} suspendidas</span>
          </div>
        </div>

        {/* Card: Saldo Circulante */}
        <div className="bg-white rounded-xl border border-slate-100 p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Saldo Circulante
            </span>
            <div className="w-9 h-9 rounded-lg bg-emerald-50 text-[#164e43] flex items-center justify-center">
              <IoWalletOutline className="w-5 h-5" />
            </div>
          </div>
          <div className="text-3xl font-extrabold text-slate-900 font-mono">
            S/ {Number(metrics.totalCirculatingBalance || 0).toFixed(2)}
          </div>
          <p className="text-xs text-slate-500 mt-2">
            Monto total activo en billeteras de comercios
          </p>
        </div>

        {/* Card: Recargas Pendientes */}
        <div className="bg-white rounded-xl border border-slate-100 p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Recargas por Auditar
            </span>
            <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
              <IoReceiptOutline className="w-5 h-5" />
            </div>
          </div>
          <div className="text-3xl font-extrabold text-slate-900">{metrics.pendingRecharges}</div>
          <div className="text-xs text-slate-500 mt-2 flex items-center justify-between">
            <span>Comprobantes de pago</span>
            <button
              onClick={() => onNavigateTab('recargas')}
              className="text-[#164e43] hover:underline font-bold"
            >
              Ver lista →
            </button>
          </div>
        </div>

        {/* Card: Suscripciones */}
        <div className="bg-white rounded-xl border border-slate-100 p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Suscripciones Activas
            </span>
            <div className="w-9 h-9 rounded-lg bg-purple-50 text-purple-700 flex items-center justify-center">
              <IoTrendingUpOutline className="w-5 h-5" />
            </div>
          </div>
          <div className="text-3xl font-extrabold text-slate-900">{metrics.activeSubs}</div>
          <div className="flex items-center gap-2 mt-2 text-xs font-medium">
            <span className="text-amber-700">{metrics.commercialSubs} Comercial</span>
            <span className="text-slate-300">•</span>
            <span className="text-purple-700">{metrics.premiumSubs} Premium</span>
          </div>
        </div>
      </div>

      {/* Accesos Rápidos y Últimos Feedbacks */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Acciones directas */}
        <div className="bg-white rounded-xl border border-slate-100 p-5 shadow-2xs space-y-3">
          <h3 className="text-base font-bold text-slate-900 mb-2 flex items-center gap-2">
            <IoStorefrontOutline className="w-5 h-5 text-[#164e43]" />
            Acciones Centrales
          </h3>

          <button
            onClick={() => onNavigateTab('tiendas')}
            className="w-full p-3 bg-slate-50 hover:bg-slate-100 rounded-lg border border-slate-200/80 flex items-center justify-between text-left transition-colors cursor-pointer"
          >
            <div>
              <span className="text-sm font-bold text-slate-800 block">Gestionar Empresas</span>
              <span className="text-xs text-slate-500">Activar, suspender o agregar saldo manual</span>
            </div>
            <IoArrowForwardOutline className="w-4 h-4 text-slate-400" />
          </button>

          <button
            onClick={() => onNavigateTab('recargas')}
            className="w-full p-3 bg-slate-50 hover:bg-slate-100 rounded-lg border border-slate-200/80 flex items-center justify-between text-left transition-colors cursor-pointer"
          >
            <div>
              <span className="text-sm font-bold text-slate-800 block">Auditar Vouchers</span>
              <span className="text-xs text-slate-500">Aprobar o rechazar recargas de saldo</span>
            </div>
            <IoArrowForwardOutline className="w-4 h-4 text-slate-400" />
          </button>

          <button
            onClick={onOpenCreateNews}
            className="w-full p-3 bg-slate-50 hover:bg-slate-100 rounded-lg border border-slate-200/80 flex items-center justify-between text-left transition-colors cursor-pointer"
          >
            <div>
              <span className="text-sm font-bold text-slate-800 block">Publicar Novedad</span>
              <span className="text-xs text-slate-500">Difundir aviso a los catálogos</span>
            </div>
            <IoMegaphoneOutline className="w-4 h-4 text-[#164e43]" />
          </button>
        </div>

        {/* Últimos Feedbacks Recibidos */}
        <div className="bg-white rounded-xl border border-slate-100 p-5 shadow-2xs lg:col-span-2 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <IoChatbubbleEllipsesOutline className="w-5 h-5 text-rose-600" />
              Últimos Feedbacks Recibidos
            </h3>
            <button
              onClick={() => onNavigateTab('feedbacks')}
              className="text-xs text-[#164e43] font-bold hover:underline"
            >
              Ver todos ({feedbacks.length}) →
            </button>
          </div>

          {feedbacks.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              No se han recibido mensajes de feedback aún.
            </div>
          ) : (
            <div className="space-y-2.5">
              {feedbacks.slice(0, 3).map((f) => (
                <div
                  key={f.id}
                  className="p-3 bg-slate-50/70 rounded-lg border border-slate-100 flex flex-col gap-1 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">{f.storeName}</span>
                    <span className="text-slate-400">{f.createdAt}</span>
                  </div>
                  <p className="text-slate-600 italic leading-relaxed">
                    "{f.message}"
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

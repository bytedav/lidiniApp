import React from 'react';
import {
  IoStorefrontOutline,
  IoWalletOutline,
  IoReceiptOutline,
  IoTrendingUpOutline,
  IoAlertCircleOutline,
  IoArrowForwardOutline,
  IoChatbubbleEllipsesOutline,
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
}

const MetricCard: React.FC<{
  label: string;
  icon: React.ReactNode;
  iconClass: string;
  value: React.ReactNode;
  footer?: React.ReactNode;
}> = ({ label, icon, iconClass, value, footer }) => (
  <div className="bg-white rounded-xl border border-slate-100 p-5 shadow-2xs">
    <div className="flex items-center justify-between mb-3">
      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">{label}</span>
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${iconClass}`}>{icon}</div>
    </div>
    <div className="text-3xl font-extrabold text-slate-900">{value}</div>
    {footer && <div className="flex items-center gap-2 mt-2 text-xs font-medium">{footer}</div>}
  </div>
);

export const AdminResumen: React.FC<AdminResumenProps> = ({ metrics, feedbacks, onNavigateTab }) => {
  return (
    <div className="space-y-6">
      {metrics.pendingRecharges > 0 && (
        <button
          onClick={() => onNavigateTab('recargas')}
          className="w-full text-left bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center justify-between hover:bg-amber-100/80 transition-colors shadow-2xs"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-amber-500 text-white flex items-center justify-center shrink-0">
              <IoAlertCircleOutline className="w-6 h-6" />
            </div>
            <h4 className="font-bold text-amber-900 text-sm sm:text-base">
              {metrics.pendingRecharges} recarga(s) pendiente(s) de verificación
            </h4>
          </div>
          <span className="text-xs font-bold text-amber-800 flex items-center gap-1">
            Revisar <IoArrowForwardOutline className="w-4 h-4" />
          </span>
        </button>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          label="Empresas"
          icon={<IoStorefrontOutline className="w-5 h-5" />}
          iconClass="bg-emerald-50 text-[#164e43]"
          value={metrics.totalStores}
          footer={
            <>
              <span className="text-emerald-700 font-bold">{metrics.activeStores} activas</span>
              <span className="text-slate-300">•</span>
              <span className="text-rose-600 font-bold">{metrics.disabledStores} suspendidas</span>
            </>
          }
        />

        <MetricCard
          label="Saldo circulante"
          icon={<IoWalletOutline className="w-5 h-5" />}
          iconClass="bg-emerald-50 text-[#164e43]"
          value={<span className="font-mono">S/ {Number(metrics.totalCirculatingBalance || 0).toFixed(2)}</span>}
        />

        <MetricCard
          label="Recargas pendientes"
          icon={<IoReceiptOutline className="w-5 h-5" />}
          iconClass="bg-amber-50 text-amber-700"
          value={metrics.pendingRecharges}
          footer={
            <button
              onClick={() => onNavigateTab('recargas')}
              className="text-[#164e43] hover:underline font-bold"
            >
              Ver lista →
            </button>
          }
        />

        <MetricCard
          label="Suscripciones activas"
          icon={<IoTrendingUpOutline className="w-5 h-5" />}
          iconClass="bg-purple-50 text-purple-700"
          value={metrics.activeSubs}
          footer={
            <>
              <span className="text-amber-700">{metrics.commercialSubs} Comercial</span>
              <span className="text-slate-300">•</span>
              <span className="text-purple-700">{metrics.premiumSubs} Premium</span>
            </>
          }
        />
      </div>

      <div className="bg-white rounded-xl border border-slate-100 p-5 shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <IoChatbubbleEllipsesOutline className="w-5 h-5 text-rose-600" />
            Últimos feedbacks
          </h3>
          <button
            onClick={() => onNavigateTab('feedbacks')}
            className="text-xs text-[#164e43] font-bold hover:underline"
          >
            Ver todos ({feedbacks.length}) →
          </button>
        </div>

        {feedbacks.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">Sin feedbacks.</div>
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
                <p className="text-slate-600 leading-relaxed">{f.message}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

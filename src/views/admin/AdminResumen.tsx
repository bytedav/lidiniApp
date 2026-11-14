import React, { useState } from 'react';
import {
  IoStorefrontOutline,
  IoWalletOutline,
  IoReceiptOutline,
  IoTrendingUpOutline,
  IoAlertCircleOutline,
  IoArrowForwardOutline,
  IoChatbubbleEllipsesOutline,
  IoCloseOutline,
  IoCalendarOutline,
  IoChevronForwardOutline,
  IoCashOutline,
  IoTimeOutline,
  IoLogoWhatsapp,
  IoPeopleOutline,
} from 'react-icons/io5';
import { SaaSMetrics } from '../../services/adminService';

interface AdminResumenProps {
  metrics: SaaSMetrics;
  feedbacks: any[];
  onNavigateTab: (tabId: string) => void;
  onInspectStore?: (storeId: string) => void;
}

const MetricCard: React.FC<{
  label: string;
  icon: React.ReactNode;
  iconClass: string;
  value: React.ReactNode;
  footer?: React.ReactNode;
}> = ({ label, icon, iconClass, value, footer }) => (
  <div className="bg-white rounded-xl border border-slate-100 p-5 shadow-2xs">
    <div className="flex items-center justify-between gap-2 mb-3">
      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">{label}</span>
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${iconClass}`}>{icon}</div>
    </div>
    <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 whitespace-nowrap">{value}</div>
    {footer && <div className="flex items-center gap-2 mt-2 text-xs font-medium flex-wrap">{footer}</div>}
  </div>
);

const cleanWhatsappDigits = (raw: string) => {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 9 && digits.startsWith('9')) return `51${digits}`;
  return digits;
};

const formatPlanShort = (planName: string) => {
  const upper = (planName || '').toUpperCase();
  if (upper.includes('PREMIUM')) return 'Premium';
  if (upper.includes('COMERCIAL')) return 'Comercial';
  if (upper.includes('INICIAL')) return 'Inicial';
  return 'Gratuito';
};

export const AdminResumen: React.FC<AdminResumenProps> = ({
  metrics,
  feedbacks,
  onNavigateTab,
  onInspectStore,
}) => {
  const [selectedFeedback, setSelectedFeedback] = useState<any | null>(null);

  const revenueDelta =
    metrics.revenueLastMonth > 0
      ? (((metrics.revenueThisMonth - metrics.revenueLastMonth) / metrics.revenueLastMonth) * 100).toFixed(0)
      : null;

  const expiringAll = [
    ...(metrics.expiredSubs || []).map((x) => ({ ...x, isExpired: true })),
    ...(metrics.expiringSoonSubs || []).map((x) => ({ ...x, isExpired: false })),
  ];

  return (
    <div className="space-y-6">
      {/* Alerta de recargas pendientes */}
      {metrics.pendingRecharges > 0 && (
        <button
          onClick={() => onNavigateTab('recargas')}
          className="w-full text-left bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center justify-between gap-3 hover:bg-amber-100/80 transition-colors shadow-2xs cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-amber-500 text-white flex items-center justify-center shrink-0">
              <IoAlertCircleOutline className="w-6 h-6" />
            </div>
            <h4 className="font-bold text-amber-900 text-sm sm:text-base">
              {metrics.pendingRecharges} recarga(s) pendiente(s) de verificación
            </h4>
          </div>
          <span className="text-xs font-bold text-amber-800 flex items-center gap-1 whitespace-nowrap shrink-0">
            Revisar <IoArrowForwardOutline className="w-4 h-4" />
          </span>
        </button>
      )}

      {/* Fila 1: Visibilidad financiera inmediata */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          label="Ingresos reales (mes)"
          icon={<IoCashOutline className="w-5 h-5" />}
          iconClass="bg-emerald-50 text-[#164e43]"
          value={<span className="font-mono whitespace-nowrap">S/ {Number(metrics.revenueThisMonth || 0).toFixed(2)}</span>}
          footer={
            <>
              <span className="text-slate-500 whitespace-nowrap">
                Mes ant: <b className="font-mono text-slate-700">S/ {Number(metrics.revenueLastMonth || 0).toFixed(2)}</b>
              </span>
              {revenueDelta !== null && (
                <span
                  className={`font-bold whitespace-nowrap ${
                    Number(revenueDelta) >= 0 ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  ({Number(revenueDelta) >= 0 ? `+${revenueDelta}%` : `${revenueDelta}%`})
                </span>
              )}
            </>
          }
        />

        <MetricCard
          label="Ingresos históricos"
          icon={<IoTrendingUpOutline className="w-5 h-5" />}
          iconClass="bg-sky-50 text-sky-700"
          value={<span className="font-mono whitespace-nowrap">S/ {Number(metrics.revenueTotal || 0).toFixed(2)}</span>}
          footer={
            <>
              <span className="text-slate-500 whitespace-nowrap">
                Últ. 30d: <b className="font-mono text-slate-700">S/ {Number(metrics.revenueLast30Days || 0).toFixed(2)}</b>
              </span>
              <span className="text-slate-300">•</span>
              <span className="text-emerald-700 whitespace-nowrap">
                Planes mes: <b className="font-mono">S/ {Number(metrics.planSalesThisMonth || 0).toFixed(2)}</b>
              </span>
            </>
          }
        />

        <MetricCard
          label="Saldo circulante"
          icon={<IoWalletOutline className="w-5 h-5" />}
          iconClass="bg-emerald-50 text-[#164e43]"
          value={<span className="font-mono whitespace-nowrap">S/ {Number(metrics.totalCirculatingBalance || 0).toFixed(2)}</span>}
          footer={
            <span className="text-slate-500 whitespace-nowrap">
              Bonos otorgados: <b className="font-mono text-slate-700">S/ {Number(metrics.bonusesGrantedTotal || 0).toFixed(2)}</b>
            </span>
          }
        />

        <MetricCard
          label="Recargas pendientes"
          icon={<IoReceiptOutline className="w-5 h-5" />}
          iconClass="bg-amber-50 text-amber-700"
          value={metrics.pendingRecharges}
          footer={
            <button
              onClick={() => onNavigateTab('recargas')}
              className="text-[#164e43] hover:underline font-bold whitespace-nowrap cursor-pointer"
            >
              Ver lista →
            </button>
          }
        />
      </div>

      {/* Fila 2: Empresas, Crecimiento y Suscripciones */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <MetricCard
          label="Empresas"
          icon={<IoStorefrontOutline className="w-5 h-5" />}
          iconClass="bg-emerald-50 text-[#164e43]"
          value={metrics.totalStores}
          footer={
            <>
              <span className="text-emerald-700 font-bold whitespace-nowrap">{metrics.activeStores} activas</span>
              <span className="text-slate-300">•</span>
              <span className="text-rose-600 font-bold whitespace-nowrap">{metrics.disabledStores} suspendidas</span>
            </>
          }
        />

        <MetricCard
          label="Crecimiento y Adopción"
          icon={<IoPeopleOutline className="w-5 h-5" />}
          iconClass="bg-indigo-50 text-indigo-700"
          value={
            <span>
              +{metrics.newStoresThisMonth}{' '}
              <span className="text-sm font-semibold text-slate-500">este mes</span>
            </span>
          }
          footer={
            <>
              <span className="text-emerald-700 font-bold whitespace-nowrap">+{metrics.newStoresThisWeek} últimos 7 días</span>
              <span className="text-slate-300">•</span>
              <span className="text-amber-700 font-semibold whitespace-nowrap">
                {metrics.storesWithoutProducts} sin productos
              </span>
            </>
          }
        />

        <MetricCard
          label="Suscripciones"
          icon={<IoTrendingUpOutline className="w-5 h-5" />}
          iconClass="bg-purple-50 text-purple-700"
          value={
            <span>
              {metrics.paidSubs}{' '}
              <span className="text-sm font-semibold text-slate-500">
                de pago ({metrics.conversionRate}%)
              </span>
            </span>
          }
          footer={
            <>
              <span className="text-emerald-700 whitespace-nowrap">{metrics.inicialSubs} Inicial</span>
              <span className="text-slate-300">•</span>
              <span className="text-amber-700 whitespace-nowrap">{metrics.commercialSubs} Comercial</span>
              <span className="text-slate-300">•</span>
              <span className="text-purple-700 whitespace-nowrap">{metrics.premiumSubs} Premium</span>
            </>
          }
        />
      </div>

      {/* Alertas de Vencimiento de Planes */}
      <div className="bg-white rounded-xl border border-slate-100 p-5 shadow-2xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <IoTimeOutline className="w-5 h-5 text-amber-600" />
            Alertas de vencimiento de planes (próximos 7 días y vencidos)
          </h3>
          <button
            onClick={() => onNavigateTab('tiendas')}
            className="text-xs text-[#164e43] font-bold hover:underline whitespace-nowrap cursor-pointer"
          >
            Ir a Empresas →
          </button>
        </div>

        {expiringAll.length === 0 ? (
          <div className="py-6 text-center text-sm text-slate-500 bg-slate-50/60 rounded-lg border border-dashed border-slate-200">
            Sin suscripciones pagas vencidas o por vencer en los próximos 7 días.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {expiringAll.map((item) => {
              const waDigits = cleanWhatsappDigits(item.whatsappNumber);
              const waText = encodeURIComponent(
                `Hola ${item.businessName}, te escribimos de LIDINI para recordarte que tu Plan ${formatPlanShort(
                  item.planName
                )} ${item.isExpired ? 'venció recientemente' : `vence pronto (${new Date(item.planExpiryDate).toLocaleDateString('es-PE')})`}. ¿Te ayudamos con la renovación?`
              );
              return (
                <div
                  key={item.storeId}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-slate-900">{item.businessName}</span>
                      <span className="font-mono text-[#164e43]">/{item.username}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          item.isExpired
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {item.isExpired
                          ? `Vencido hace ${Math.abs(item.daysRemaining)} d`
                          : item.daysRemaining <= 0
                          ? 'Vence hoy'
                          : `Vence en ${item.daysRemaining} d`}
                      </span>
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      Plan <b>{formatPlanShort(item.planName)}</b> ({item.billingCycle}) • Fecha límite:{' '}
                      {new Date(item.planExpiryDate).toLocaleDateString('es-PE')}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {waDigits && (
                      <a
                        href={`https://wa.me/${waDigits}?text=${waText}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold border border-emerald-200 transition whitespace-nowrap"
                      >
                        <IoLogoWhatsapp className="w-4 h-4 text-emerald-600" />
                        <span>Contactar</span>
                      </a>
                    )}
                    {onInspectStore && (
                      <button
                        type="button"
                        onClick={() => onInspectStore(item.storeId)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold transition whitespace-nowrap cursor-pointer"
                      >
                        <span>Gestionar</span>
                        <IoChevronForwardOutline className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Últimos feedbacks: solo resumen, clic abre detalle en ventana lateral */}
      <div className="bg-white rounded-xl border border-slate-100 p-5 shadow-2xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <IoChatbubbleEllipsesOutline className="w-5 h-5 text-rose-600" />
            Últimos feedbacks
          </h3>
          <button
            onClick={() => onNavigateTab('feedbacks')}
            className="text-xs text-[#164e43] font-bold hover:underline whitespace-nowrap cursor-pointer"
          >
            Ver todos ({feedbacks.length}) →
          </button>
        </div>

        {feedbacks.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">Sin feedbacks.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {feedbacks.slice(0, 3).map((f) => (
              <div
                key={f.id}
                onClick={() => setSelectedFeedback(f)}
                className="py-3 px-2 -mx-2 rounded-lg hover:bg-slate-50 transition flex items-center justify-between gap-3 cursor-pointer text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900 truncate">{f.storeName}</span>
                    <span className="text-[11px] text-slate-400 whitespace-nowrap">{f.createdAt}</span>
                  </div>
                  <p className="text-slate-600 truncate mt-0.5">{f.message}</p>
                </div>
                <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
              </div>
            ))}
          </div>
        )}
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

            <div className="p-5 sm:p-6 space-y-5 flex-1 text-xs">
              <div className="bg-slate-50 rounded-xl border border-slate-200/80 p-4 flex items-center gap-2.5">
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

              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                  Sugerencia o comentario completo
                </span>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  "{selectedFeedback.message}"
                </p>
              </div>
            </div>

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

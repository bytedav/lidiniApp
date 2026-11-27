import React, { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from 'recharts';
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
} from '../../components/Icons';
import {
  ONBOARDING_ACQUISITION_LABELS,
  ONBOARDING_MODEL_LABELS,
  SaaSMetrics,
} from '../../services/adminService';
import { CANONICAL_PLAN_META, getCanonicalPlanMeta } from '../../utils/planMeta';
import { SubTabsNav } from '../../components/SubTabsNav';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '../../components/ui/chart';
import { AnimatedNumber } from '../../components/dashboardblocks/animated-number';
import { BreakdownBar, BreakdownLegend } from '../../components/dashboardblocks/breakdown';
import { Badge } from '../../components/ui/badge';
import { Card } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Empty, EmptyDescription, EmptyHeader } from '../../components/ui/empty';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '../../components/ui/sheet';

interface AdminResumenProps {
  metrics: SaaSMetrics;
  feedbacks: any[];
  onNavigateTab: (tabId: string) => void;
  onInspectStore?: (storeId: string) => void;
}

type ResumenSubTab = 'general' | 'finanzas' | 'vencimientos';

const MetricCard: React.FC<{
  label: string;
  icon: React.ReactNode;
  iconClass: string;
  value: React.ReactNode;
  footer?: React.ReactNode;
}> = ({ label, icon, iconClass, value, footer }) => (
  <Card className="rounded-xl border-slate-200/80 p-5 shadow-2xs gap-0">
    <div className="flex items-center justify-between gap-2 mb-3">
      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">{label}</span>
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${iconClass}`}>{icon}</div>
    </div>
    <div className="text-2xl sm:text-3xl font-bold tabular-nums text-slate-900 whitespace-nowrap">{value}</div>
    {footer && <div className="flex items-center gap-2 mt-2 text-xs font-medium flex-wrap">{footer}</div>}
  </Card>
);

const cleanWhatsappDigits = (raw: string) => {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 9 && digits.startsWith('9')) return `51${digits}`;
  return digits;
};

const formatPlanShort = (planName: string) => getCanonicalPlanMeta(planName).name;

export const AdminResumen: React.FC<AdminResumenProps> = ({
  metrics,
  feedbacks,
  onNavigateTab,
  onInspectStore,
}) => {
  const [subTab, setSubTab] = useState<ResumenSubTab>('general');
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
    <div className="space-y-6 animate-fade-in">
      {/* SubTabs estilo Admin Clientes */}
      <SubTabsNav<ResumenSubTab>
        tabs={[
          { id: 'general', label: 'Resumen' },
          { id: 'finanzas', label: 'Ingresos y Crecimiento' },
          {
            id: 'vencimientos',
            label: 'Vencimientos',
            badge:
              expiringAll.length > 0 ? (
                <Badge variant="warning" appearance="light" size="xs" className="px-1.5 py-0.5 font-bold tabular-nums rounded-full">
                  {expiringAll.length}
                </Badge>
              ) : undefined,
          },
        ]}
        activeTab={subTab}
        onChange={setSubTab}
        labelClassName="text-sm sm:text-base"
      />

      {/* ===================================================================== */}
      {/* SUB-TAB 1: RESUMEN GENERAL (Limpio y ligero)                          */}
      {/* ===================================================================== */}
      {subTab === 'general' && (
        <div className="space-y-6">
          {metrics.pendingRecharges > 0 && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => onNavigateTab('recargas')}
              className="w-full h-auto text-left bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-amber-100/80 shadow-2xs"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-amber-500 text-white flex items-center justify-center shrink-0">
                  <IoAlertCircleOutline className="w-5 h-5" />
                </div>
                <h4 className="font-bold text-amber-900 text-sm">
                  {metrics.pendingRecharges} recarga(s) pendiente(s) de verificación
                </h4>
              </div>
              <span className="text-xs font-bold text-amber-800 flex items-center gap-1 whitespace-nowrap shrink-0">
                Revisar <IoArrowForwardOutline className="w-4 h-4" />
              </span>
            </Button>
          )}

          {/* 4 KPIs esenciales */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              label="Empresas"
              icon={<IoStorefrontOutline className="w-5 h-5" />}
              iconClass="bg-emerald-50 text-[#1b4d3e]"
              value={<AnimatedNumber value={Number(metrics.totalStores || 0)} formatter={(v) => Math.round(v)} />}
              footer={
                <>
                  <span className="text-emerald-700 font-bold whitespace-nowrap">{metrics.activeStores} activas</span>
                  <span className="text-slate-300">•</span>
                  <span className="text-rose-600 font-bold whitespace-nowrap">{metrics.disabledStores} suspendidas</span>
                  {(metrics.pausedStores || 0) > 0 && (
                    <>
                      <span className="text-slate-300">•</span>
                      <span className="text-amber-700 font-bold whitespace-nowrap">{metrics.pausedStores} deshabilitadas</span>
                    </>
                  )}
                </>
              }
            />

            <MetricCard
              label="Saldo circulante"
              icon={<IoWalletOutline className="w-5 h-5" />}
              iconClass="bg-emerald-50 text-[#1b4d3e]"
              value={
                <span className="font-mono tabular-nums whitespace-nowrap">
                  <AnimatedNumber
                    value={Number(metrics.totalCirculatingBalance || 0)}
                    formatter={(v) => `S/ ${v.toFixed(2)}`}
                  />
                </span>
              }
              footer={
                <span className="text-slate-500 whitespace-nowrap">
                  Ingresos mes: <b className="font-mono tabular-nums text-slate-800">S/ {Number(metrics.revenueThisMonth || 0).toFixed(2)}</b>
                </span>
              }
            />

            <MetricCard
              label="Recargas pendientes"
              icon={<IoReceiptOutline className="w-5 h-5" />}
              iconClass="bg-amber-50 text-amber-700"
              value={<AnimatedNumber value={Number(metrics.pendingRecharges || 0)} formatter={(v) => Math.round(v)} />}
              footer={
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  onClick={() => onNavigateTab('recargas')}
                  className="h-auto p-0 text-[#1b4d3e] font-bold whitespace-nowrap"
                >
                  Ver lista →
                </Button>
              }
            />

            <MetricCard
              label="Suscripciones activas"
              icon={<IoTrendingUpOutline className="w-5 h-5" />}
              iconClass="bg-purple-50 text-purple-700"
              value={<AnimatedNumber value={Number(metrics.activeSubs || 0)} formatter={(v) => Math.round(v)} />}
              footer={
                <>
                  <span className="text-[#e05248] font-bold whitespace-nowrap">{metrics.commercialSubs} {CANONICAL_PLAN_META.comercial.name}</span>
                  <span className="text-slate-300">•</span>
                  <span className="text-[#a855f7] font-bold whitespace-nowrap">{metrics.premiumSubs} {CANONICAL_PLAN_META.premium.name}</span>
                </>
              }
            />
          </div>

          {/* Últimos feedbacks */}
          <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 min-w-0">
                <IoChatbubbleEllipsesOutline className="w-5 h-5 text-rose-600 shrink-0" />
                <span>Últimos feedbacks</span>
              </h3>
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={() => onNavigateTab('feedbacks')}
                className="h-auto p-0 text-xs text-[#1b4d3e] font-bold whitespace-nowrap"
              >
                Ver todos ({feedbacks.length}) →
              </Button>
            </div>

            {feedbacks.length === 0 ? (
              <Empty className="py-8 md:py-8 p-4 gap-2">
                <EmptyHeader>
                  <EmptyDescription className="text-sm text-slate-500">Sin feedbacks.</EmptyDescription>
                </EmptyHeader>
              </Empty>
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
                        <span className="text-xs text-slate-400 whitespace-nowrap">{f.createdAt}</span>
                      </div>
                      <p className="text-slate-600 truncate mt-0.5">{f.message}</p>
                    </div>
                    <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 2: INGRESOS REALES Y CRECIMIENTO                              */}
      {/* ===================================================================== */}
      {subTab === 'finanzas' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight">
                Ingresos y Adopción del SaaS
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Recargas aprobadas reales, ventas de planes, bonos otorgados y conversión de comercios.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              label="Ingresos reales (mes)"
              icon={<IoCashOutline className="w-5 h-5" />}
              iconClass="bg-emerald-50 text-[#1b4d3e]"
              value={
                <span className="font-mono tabular-nums whitespace-nowrap">
                  <AnimatedNumber
                    value={Number(metrics.revenueThisMonth || 0)}
                    formatter={(v) => `S/ ${v.toFixed(2)}`}
                  />
                </span>
              }
              footer={
                <>
                  <span className="text-slate-500 whitespace-nowrap">
                    Mes ant: <b className="font-mono tabular-nums text-slate-700">S/ {Number(metrics.revenueLastMonth || 0).toFixed(2)}</b>
                  </span>
                  {revenueDelta !== null && (
                    <span
                      className={`font-bold tabular-nums whitespace-nowrap ${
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
              value={
                <span className="font-mono tabular-nums whitespace-nowrap">
                  <AnimatedNumber
                    value={Number(metrics.revenueTotal || 0)}
                    formatter={(v) => `S/ ${v.toFixed(2)}`}
                  />
                </span>
              }
              footer={
                <span className="text-slate-500 whitespace-nowrap">
                  Últ. 30d: <b className="font-mono tabular-nums text-slate-700">S/ {Number(metrics.revenueLast30Days || 0).toFixed(2)}</b>
                </span>
              }
            />

            <MetricCard
              label="Planes vendidos (mes)"
              icon={<IoReceiptOutline className="w-5 h-5" />}
              iconClass="bg-emerald-50 text-[#1b4d3e]"
              value={
                <span className="font-mono tabular-nums whitespace-nowrap">
                  <AnimatedNumber
                    value={Number(metrics.planSalesThisMonth || 0)}
                    formatter={(v) => `S/ ${v.toFixed(2)}`}
                  />
                </span>
              }
              footer={
                <span className="text-slate-500 whitespace-nowrap">
                  Bonos totales: <b className="font-mono tabular-nums text-slate-700">S/ {Number(metrics.bonusesGrantedTotal || 0).toFixed(2)}</b>
                </span>
              }
            />

            <MetricCard
              label="Crecimiento y Adopción"
              icon={<IoPeopleOutline className="w-5 h-5" />}
              iconClass="bg-indigo-50 text-indigo-700"
              value={
                <span>
                  +<AnimatedNumber value={Number(metrics.newStoresThisMonth || 0)} formatter={(v) => Math.round(v)} />{' '}
                  <span className="text-sm font-semibold text-slate-500">este mes</span>
                </span>
              }
              footer={
                <>
                  <span className="text-emerald-700 font-bold whitespace-nowrap">+{metrics.newStoresThisWeek} últimos 7d</span>
                  <span className="text-slate-300">•</span>
                  <span className="text-amber-700 font-semibold whitespace-nowrap">
                    {metrics.storesWithoutProducts} sin productos
                  </span>
                </>
              }
            />
          </div>

          {/* Distribución de planes */}
          <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-2xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
              <h3 className="text-base font-bold text-slate-900">Distribución de Suscripciones</h3>
              <span className="text-xs font-bold text-[#1b4d3e] tabular-nums">
                Conversión a pago: {metrics.conversionRate}% ({metrics.paidSubs} de pago)
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3.5 rounded-lg bg-emerald-50/70 border border-emerald-200/80">
                <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wider uppercase ${CANONICAL_PLAN_META.gratuito.badgeClass}`}>
                  {CANONICAL_PLAN_META.gratuito.name}
                </span>
                <div className="text-xl font-bold tabular-nums text-emerald-950 mt-2">{metrics.freeSubs}</div>
              </div>
              <div className="p-3.5 rounded-lg bg-[#86efac]/20 border border-[#86efac]">
                <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wider uppercase ${CANONICAL_PLAN_META.inicial.badgeClass}`}>
                  {CANONICAL_PLAN_META.inicial.name}
                </span>
                <div className="text-xl font-bold tabular-nums text-slate-900 mt-2">{metrics.inicialSubs}</div>
              </div>
              <div className="p-3.5 rounded-lg bg-[#ff7b72]/10 border border-[#ff7b72]/40">
                <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wider uppercase ${CANONICAL_PLAN_META.comercial.badgeClass}`}>
                  {CANONICAL_PLAN_META.comercial.name}
                </span>
                <div className="text-xl font-bold tabular-nums text-slate-900 mt-2">{metrics.commercialSubs}</div>
              </div>
              <div className="p-3.5 rounded-lg bg-[#a855f7]/10 border border-[#a855f7]/35">
                <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wider uppercase ${CANONICAL_PLAN_META.premium.badgeClass}`}>
                  {CANONICAL_PLAN_META.premium.name}
                </span>
                <div className="text-xl font-bold tabular-nums text-slate-900 mt-2">{metrics.premiumSubs}</div>
              </div>
            </div>

            {(() => {
              const breakdownSegments = [
                { label: CANONICAL_PLAN_META.gratuito.name, value: Number(metrics.freeSubs || 0), color: CANONICAL_PLAN_META.gratuito.hex },
                { label: CANONICAL_PLAN_META.inicial.name, value: Number(metrics.inicialSubs || 0), color: CANONICAL_PLAN_META.inicial.hex },
                { label: CANONICAL_PLAN_META.comercial.name, value: Number(metrics.commercialSubs || 0), color: CANONICAL_PLAN_META.comercial.hex },
                { label: CANONICAL_PLAN_META.premium.name, value: Number(metrics.premiumSubs || 0), color: CANONICAL_PLAN_META.premium.hex },
              ];
              return (
                <div className="space-y-2">
                  <BreakdownBar segments={breakdownSegments} />
                  <BreakdownLegend items={breakdownSegments} />
                </div>
              );
            })()}

            {(() => {
              const tierData = [
                { name: CANONICAL_PLAN_META.gratuito.name, count: Number(metrics.freeSubs || 0), fill: CANONICAL_PLAN_META.gratuito.hex },
                { name: CANONICAL_PLAN_META.inicial.name, count: Number(metrics.inicialSubs || 0), fill: CANONICAL_PLAN_META.inicial.hex },
                { name: CANONICAL_PLAN_META.comercial.name, count: Number(metrics.commercialSubs || 0), fill: CANONICAL_PLAN_META.comercial.hex },
                { name: CANONICAL_PLAN_META.premium.name, count: Number(metrics.premiumSubs || 0), fill: CANONICAL_PLAN_META.premium.hex },
              ];
              const totalTierCount = Math.max(
                1,
                tierData.reduce((acc, item) => acc + item.count, 0)
              );

              return (
                <ChartContainer
                  config={{ count: { label: 'Tiendas', color: '#1b4d3e' } }}
                  className="h-[190px] pt-1"
                >
                  <BarChart data={tierData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} tickMargin={8} />
                    <YAxis allowDecimals={false} axisLine={false} tickLine={false} width={40} />
                    <ChartTooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const entry = (payload[0] as any)?.payload;
                        const pct = Math.round(((entry?.count || 0) / totalTierCount) * 100);
                        return (
                          <ChartTooltipContent
                            active={active}
                            label={label}
                            payload={[
                              {
                                name: 'Tiendas',
                                value: `${entry?.count ?? 0} (${pct}%)`,
                                color: entry?.fill || '#1b4d3e',
                                dataKey: 'count',
                              } as any,
                            ]}
                          />
                        );
                      }}
                    />
                    <Bar dataKey="count" name="Tiendas" radius={[6, 6, 0, 0]} maxBarSize={48}>
                      {tierData.map((entry) => (
                        <Cell key={entry.name} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ChartContainer>
              );
            })()}
          </div>

          {/* Adquisición y Perfil de Comercios (Onboarding) */}
          {(() => {
            const onb = metrics.onboardingMetrics;
            const acqList = onb?.acquisitionBreakdown || [];
            const totalAcq = Math.max(
              1,
              acqList.reduce((acc, item) => acc + Number(item.count || 0), 0)
            );
            const modelsList = onb?.businessModels || [];
            const otherDetails = onb?.otherAcquisitionDetails || [];

            return (
              <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-2xs space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      ¿Cómo llegaron a Lidini? (Adquisición y Perfil)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Datos recopilados en el formulario inicial de registro y personalización de tienda.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-semibold tabular-nums flex-wrap">
                    <span className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700">
                      {onb?.completedProfiles ?? 0} cuestionarios completos
                    </span>
                    <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-[#1b4d3e]">
                      {onb?.whatsappOptInCount ?? 0} opt-in WhatsApp
                    </span>
                  </div>
                </div>

                {acqList.length === 0 ? (
                  <Empty className="py-6 md:py-6 p-4 gap-1">
                    <EmptyHeader>
                      <EmptyDescription className="text-xs text-slate-500">
                        Aún no hay respuestas de origen de adquisición registradas.
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="space-y-3">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                        Canales de descubrimiento
                      </h4>
                      <div className="space-y-2.5">
                        {acqList.map((item) => {
                          const pct = Math.round((item.count / totalAcq) * 100);
                          const label =
                            ONBOARDING_ACQUISITION_LABELS[item.source] || item.source;
                          return (
                            <div key={item.source} className="space-y-1 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-medium text-slate-800 truncate">
                                  {label}
                                </span>
                                <span className="font-bold tabular-nums text-slate-900 shrink-0">
                                  {item.count} ({pct}%)
                                </span>
                              </div>
                              <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[#164e43]"
                                  style={{ width: `${Math.max(4, pct)}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-4">
                      {modelsList.length > 0 && (
                        <div className="space-y-2.5">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                            Modelos de negocio declarados
                          </h4>
                          <div className="grid grid-cols-2 gap-2.5 text-xs">
                            {modelsList.map((m) => (
                              <div
                                key={m.model}
                                className="p-3 rounded-lg bg-slate-50 border border-slate-200/80"
                              >
                                <div className="text-slate-600 font-medium truncate">
                                  {ONBOARDING_MODEL_LABELS[m.model] || m.model}
                                </div>
                                <div className="text-lg font-bold tabular-nums text-slate-900 mt-0.5">
                                  {m.count}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {otherDetails.length > 0 && (
                        <div className="space-y-2">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                            Respuestas en &ldquo;Otro&rdquo;
                          </h4>
                          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200/80 bg-slate-50/50 max-h-36 overflow-y-auto">
                            {otherDetails.map((od, idx) => (
                              <div
                                key={`${od.detail}-${idx}`}
                                className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="text-slate-800 font-medium truncate">
                                  {od.detail}
                                </span>
                                <span className="text-slate-400 shrink-0 tabular-nums">
                                  {od.storeName ? `${od.storeName} · ` : ''}
                                  {od.createdAt}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 3: VENCIMIENTOS DE PLANES DE PAGO                             */}
      {/* ===================================================================== */}
      {subTab === 'vencimientos' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
                <IoTimeOutline className="w-5 h-5 text-amber-600" />
                <span>Suscripciones vencidas o por vencer</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Comercios con plan de pago que vencen en los próximos 7 días o ya vencieron.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onNavigateTab('tiendas')}
              className="px-3.5 py-2 text-xs font-bold text-[#1b4d3e] bg-white border-slate-300 hover:bg-slate-50 rounded-md self-start sm:self-auto"
            >
              Ir a Empresas →
            </Button>
          </div>

          <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-2xs">
            {expiringAll.length === 0 ? (
              <Empty className="py-10 md:py-10 p-4 gap-2">
                <EmptyHeader>
                  <EmptyDescription className="text-sm text-slate-500">
                    Sin suscripciones de pago vencidas o por vencer en los próximos 7 días.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <div className="divide-y divide-slate-100">
                {expiringAll.map((item) => {
                  const waDigits = cleanWhatsappDigits(item.whatsappNumber);
                  const planMeta = getCanonicalPlanMeta(item.planName);
                  const waText = encodeURIComponent(
                    `Hola ${item.businessName}, te escribimos de LIDINI para recordarte que tu ${formatPlanShort(
                      item.planName
                    )} ${item.isExpired ? 'venció recientemente' : `vence pronto (${new Date(item.planExpiryDate).toLocaleDateString('es-PE')})`}. ¿Te ayudamos con la renovación?`
                  );
                  return (
                    <div
                      key={item.storeId}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900 text-sm">{item.businessName}</span>
                          <span className="font-mono text-[#1b4d3e]">/{item.username}</span>
                          <Badge
                            variant={item.isExpired ? 'destructive' : 'warning'}
                            appearance="light"
                            size="xs"
                            className="px-2 py-0.5 rounded-full font-bold"
                          >
                            {item.isExpired
                              ? `Vencido hace ${Math.abs(item.daysRemaining)} d`
                              : item.daysRemaining <= 0
                              ? 'Vence hoy'
                              : `Vence en ${item.daysRemaining} d`}
                          </Badge>
                        </div>
                        <div className="text-slate-500 mt-1.5 flex items-center gap-1.5 flex-wrap">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wider uppercase ${planMeta.badgeClass}`}>
                            {planMeta.name}
                          </span>
                          <span>({item.billingCycle}) • Fecha límite: {new Date(item.planExpiryDate).toLocaleDateString('es-PE')}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {waDigits && (
                          <Button
                            asChild
                            variant="outline"
                            size="xs"
                            className="px-3 py-1.5 h-auto rounded-md bg-emerald-50 hover:bg-emerald-100 text-[#1b4d3e] font-bold border-emerald-300 whitespace-nowrap"
                          >
                            <a
                              href={`https://wa.me/${waDigits}?text=${waText}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <IoLogoWhatsapp className="w-4 h-4 text-emerald-600" />
                              <span>Contactar</span>
                            </a>
                          </Button>
                        )}
                        {onInspectStore && (
                          <Button
                            type="button"
                            size="xs"
                            onClick={() => onInspectStore(item.storeId)}
                            className="px-3 py-1.5 h-auto rounded-md bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold whitespace-nowrap"
                          >
                            <span>Gestionar</span>
                            <IoChevronForwardOutline className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Ventana lateral (Drawer) de Detalle de Feedback */}
      <Sheet open={Boolean(selectedFeedback)} onOpenChange={(open) => { if (!open) setSelectedFeedback(null); }}>
        <SheetContent side="right" className="w-full sm:max-w-lg p-0 gap-0">
          {selectedFeedback && (
            <>
              <SheetHeader className="p-5 sm:p-6 pr-14 border-b border-slate-200 bg-white">
                <div className="flex items-center gap-2 min-w-0">
                  <IoChatbubbleEllipsesOutline className="w-5 h-5 text-rose-600 shrink-0" />
                  <SheetTitle className="text-lg md:text-xl font-bold text-slate-900 truncate">
                    Detalle de Feedback
                  </SheetTitle>
                </div>
                <SheetDescription className="sr-only">
                  Mensaje enviado por la tienda {selectedFeedback.storeName}
                </SheetDescription>
              </SheetHeader>

              <div className="p-5 sm:p-6 space-y-5 flex-1 overflow-y-auto text-xs">
                <div className="bg-slate-50 rounded-xl border border-slate-200/80 p-4 flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#1b4d3e] flex items-center justify-center shrink-0">
                    <IoStorefrontOutline className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-bold text-sm text-slate-900">{selectedFeedback.storeName}</div>
                    <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                      <IoCalendarOutline className="w-3.5 h-3.5" />
                      <span>{selectedFeedback.createdAt}</span>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                    Sugerencia o comentario completo
                  </span>
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    "{selectedFeedback.message}"
                  </p>
                </div>
              </div>

              <SheetFooter className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedFeedback(null)}
                  className="w-full py-2.5 text-xs font-bold text-slate-700 rounded-lg"
                >
                  Cerrar
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
};

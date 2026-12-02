import React, { useState } from 'react';
import {
  IoCheckmarkCircleOutline,
  IoCreateOutline,
  IoRefreshOutline,
  IoLayersOutline,
  IoChevronForwardOutline,
} from '../../components/Icons';
import { AdminPlanItem, SaaSMetrics } from '../../services/adminService';
import { getCanonicalPlanMeta } from '../../utils/planMeta';
import { formatPriceNumber } from '../../utils/formatMoney';
import { Skeleton } from '../../components/Skeleton';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '../../components/ui/sheet';

interface AdminPlanesProps {
  plans: AdminPlanItem[];
  metrics?: SaaSMetrics;
  isLoading: boolean;
  onRefresh: () => void;
  onEditPlan: (plan: AdminPlanItem) => void;
}

const getPlanBadgeStyle = (planKey: string) => getCanonicalPlanMeta(planKey).badgeClass;

const getActiveStoresForPlan = (planKey: string, metrics?: SaaSMetrics): number | null => {
  if (!metrics) return null;
  const key = String(planKey || '').toLowerCase();
  if (key === 'gratuito') return Number(metrics.freeSubs || 0);
  if (key === 'inicial') return Number(metrics.inicialSubs || 0);
  if (key === 'comercial') return Number(metrics.commercialSubs || 0);
  if (key === 'premium') return Number(metrics.premiumSubs || 0);
  return null;
};

export const AdminPlanes: React.FC<AdminPlanesProps> = ({
  plans,
  metrics,
  isLoading,
  onRefresh,
  onEditPlan,
}) => {
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const selectedPlan = selectedPlanId ? plans.find((p) => p.id === selectedPlanId) || null : null;

  return (
    <div className="space-y-3">
      {/* Cabecera */}
      <Card className="p-3 rounded-xl border-slate-200/80 shadow-2xs flex items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
            <IoLayersOutline className="w-5 h-5 text-[#164e43] shrink-0" />
            <span className="truncate">Tarifas y Planes</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Configura precios, límites de catálogo y beneficios incluidos visibles para los comercios.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          onClick={onRefresh}
          title="Refrescar planes"
          className="size-11 md:size-8 shrink-0"
        >
          <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
        </Button>
      </Card>

      {/* Tarjetas resumidas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
        {isLoading ? (
          [0, 1, 2, 3].map((i) => (
            <Card key={i} className="rounded-xl border-slate-200/80 shadow-2xs p-3 sm:p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="w-24 h-6 rounded-md" />
                <Skeleton className="w-16 h-5 rounded-full" />
              </div>
              <Skeleton className="w-28 h-8 rounded-lg" />
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <Skeleton className="w-full h-3 rounded" />
                <Skeleton className="w-5/6 h-3 rounded" />
                <Skeleton className="w-2/3 h-3 rounded" />
              </div>
            </Card>
          ))
        ) : (
          plans.map((plan) => {
            const isFreePlan = plan.planKey === 'gratuito' || Number(plan.monthlyRatePEN || 0) === 0;
            const activeCount = getActiveStoresForPlan(plan.planKey, metrics);
            return (
              <Card
                key={plan.id}
                onClick={() => setSelectedPlanId(plan.id)}
                className={`rounded-xl border-slate-200/80 shadow-2xs p-3 sm:p-3.5 flex flex-col justify-between hover:border-emerald-300/80 transition cursor-pointer ${
                  plan.isActive === false ? 'opacity-75 bg-slate-50/60' : 'bg-white'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Badge
                        appearance="solid"
                        className={`px-2.5 py-1 rounded-md text-xs font-bold tracking-wider uppercase border-transparent ${getPlanBadgeStyle(
                          plan.planKey
                        )}`}
                      >
                        {getCanonicalPlanMeta(plan.planKey).name}
                      </Badge>
                      {plan.isActive === false && (
                        <Badge variant="secondary" size="xs">
                          Oculto
                        </Badge>
                      )}
                    </div>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditPlan(plan);
                      }}
                      className="size-11 md:size-8 text-slate-500 hover:text-[#164e43] hover:bg-emerald-50 shrink-0"
                      title="Editar tarifas y beneficios"
                    >
                      <IoCreateOutline className="w-4 h-4" />
                    </Button>
                  </div>

                  <div className="space-y-2 pb-2.5 border-b border-slate-100">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                        {isFreePlan ? 'Plan Permanente' : 'Tarifa Mensual'}
                      </span>
                      {isFreePlan ? (
                        <div className="text-2xl font-bold text-emerald-700 font-mono tabular-nums whitespace-nowrap mt-0.5">
                          Gratis
                          <span className="text-xs font-medium text-slate-500 font-sans ml-1.5">
                            para siempre
                          </span>
                        </div>
                      ) : (
                        <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums whitespace-nowrap mt-0.5">
                          S/ {formatPriceNumber(plan.monthlyRatePEN || 0)}
                          <span className="text-xs font-normal text-slate-500 font-sans ml-1">/ mes</span>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5 text-xs text-slate-600">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-slate-500 font-medium">Capacidad:</span>
                        <span className="font-bold text-slate-800">{plan.maxProducts}</span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-slate-500 font-medium">Negocios:</span>
                        <span className="font-bold text-slate-800">
                          {plan.storeLimit ? `Hasta ${plan.storeLimit}` : 'Sin límite'}
                        </span>
                      </div>
                      {activeCount !== null && (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-slate-500 font-medium">Suscripciones:</span>
                          <span className="font-bold font-mono tabular-nums text-[#164e43]">
                            {activeCount} tienda(s)
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="link"
                    size="xs"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedPlanId(plan.id);
                    }}
                    className="px-0 h-auto min-h-11 md:min-h-0 -my-2 py-2 md:my-0 md:py-0 text-xs font-bold text-[#164e43]"
                  >
                    <span>Ver detalles ({plan.features.length})</span>
                    <IoChevronForwardOutline className="w-3.5 h-3.5" />
                  </Button>

                  <Button
                    type="button"
                    variant="soft"
                    size="xs"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditPlan(plan);
                    }}
                    className="h-11 md:h-7"
                  >
                    Modificar
                  </Button>
                </div>
              </Card>
            );
          })
        )}
      </div>

      {/* Drawer de Detalle de Plan */}
      <Sheet open={Boolean(selectedPlan)} onOpenChange={(open) => !open && setSelectedPlanId(null)}>
        <SheetContent side="right" className="w-full sm:max-w-lg p-0 overflow-y-auto flex flex-col justify-between">
          {selectedPlan && (
            <>
              <SheetHeader className="px-3.5 sm:px-4 py-2.5 pr-11 border-b border-slate-200 sticky top-0 bg-white z-20">
                <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
                  <Badge
                    appearance="solid"
                    className={`px-2.5 py-1 rounded-md text-xs font-bold tracking-wider uppercase border-transparent ${getPlanBadgeStyle(
                      selectedPlan.planKey
                    )}`}
                  >
                    {getCanonicalPlanMeta(selectedPlan.planKey).name}
                  </Badge>
                  <Badge variant={selectedPlan.isActive !== false ? 'success' : 'secondary'} appearance="light" size="xs">
                    {selectedPlan.isActive !== false ? 'Público' : 'Oculto'}
                  </Badge>
                  <SheetTitle className="sr-only">Detalle del plan {getCanonicalPlanMeta(selectedPlan.planKey).name}</SheetTitle>
                </div>
                <SheetDescription className="sr-only">
                  Tarifas y beneficios incluidos en {getCanonicalPlanMeta(selectedPlan.planKey).name}
                </SheetDescription>
              </SheetHeader>

              <div className="px-3.5 sm:px-4 py-3 divide-y divide-slate-100 flex-1 text-xs">
                {(() => {
                  const isFreePlan =
                    selectedPlan.planKey === 'gratuito' || Number(selectedPlan.monthlyRatePEN || 0) === 0;
                  const activeCount = getActiveStoresForPlan(selectedPlan.planKey, metrics);
                  return (
                    <>
                      <div className="pb-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 font-medium">Nombre comercial:</span>
                          <span className="font-bold text-slate-900">{selectedPlan.name}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 font-medium">Capacidad de catálogo:</span>
                          <span className="font-bold text-slate-900">{selectedPlan.maxProducts}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 font-medium">Negocios permitidos:</span>
                          <span className="font-bold text-slate-900">
                            {selectedPlan.storeLimit
                              ? `Hasta ${selectedPlan.storeLimit} negocio${selectedPlan.storeLimit === 1 ? '' : 's'}`
                              : 'Sin límite'}
                          </span>
                        </div>
                        {activeCount !== null && (
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500 font-medium">Empresas en este plan:</span>
                            <span className="font-bold font-mono tabular-nums text-[#164e43]">
                              {activeCount}
                            </span>
                          </div>
                        )}
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 font-medium">Tarifa mensual:</span>
                          <span className="font-bold font-mono tabular-nums text-slate-900">
                            {isFreePlan ? 'Gratis (Permanente)' : `S/ ${formatPriceNumber(selectedPlan.monthlyRatePEN || 0)} / mes`}
                          </span>
                        </div>
                        {!isFreePlan && (
                          <>
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                              <span className="text-slate-600">Ciclo Trimestral:</span>
                              <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
                                <span className="font-bold font-mono tabular-nums text-slate-900">
                                  S/ {formatPriceNumber(selectedPlan.trimestralTotalPricePEN || 0)}
                                </span>
                                <span className="text-xs text-slate-500 font-mono tabular-nums">
                                  (S/ {formatPriceNumber(selectedPlan.trimestralMonthlyRatePEN || 0)}/mes)
                                </span>
                                {selectedPlan.trimestralDiscountPercent > 0 && (
                                  <Badge variant="success" size="xs">
                                    {selectedPlan.trimestralDiscountPercent}% OFF
                                  </Badge>
                                )}
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                              <span className="text-slate-600">Ciclo Anual:</span>
                              <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
                                <span className="font-bold font-mono tabular-nums text-slate-900">
                                  S/ {formatPriceNumber(selectedPlan.anualTotalPricePEN || 0)}
                                </span>
                                <span className="text-xs text-slate-500 font-mono tabular-nums">
                                  (S/ {formatPriceNumber(selectedPlan.anualMonthlyRatePEN || 0)}/mes)
                                </span>
                                {selectedPlan.anualDiscountPercent > 0 && (
                                  <Badge variant="success" size="xs">
                                    {selectedPlan.anualDiscountPercent}% OFF
                                  </Badge>
                                )}
                              </div>
                            </div>
                          </>
                        )}
                      </div>

                      <div className="pt-3 space-y-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                          Beneficios incluidos ({selectedPlan.features.length})
                        </span>
                        {selectedPlan.features.map((feat, idx) => (
                          <div key={idx} className="flex items-start gap-2 text-xs text-slate-700">
                            <IoCheckmarkCircleOutline className="w-4 h-4 text-[#164e43] shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </div>
                        ))}
                      </div>
                    </>
                  );
                })()}
              </div>

              <SheetFooter className="px-3.5 sm:px-4 py-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-slate-50 border-t border-slate-200 sticky bottom-0 flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <Button
                  type="button"
                  onClick={() => {
                    const target = selectedPlan;
                    setSelectedPlanId(null);
                    onEditPlan(target);
                  }}
                  className="w-full min-h-11 md:min-h-9 sm:flex-1"
                >
                  <IoCreateOutline className="w-4 h-4 shrink-0" />
                  <span>Modificar Tarifas y Beneficios</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedPlanId(null)}
                  className="w-full min-h-11 md:min-h-9 sm:w-auto"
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

import React, { useState } from 'react';
import {
  IoCheckmarkCircleOutline,
  IoCreateOutline,
  IoRefreshOutline,
  IoLayersOutline,
  IoChevronForwardOutline,
} from '../../components/Icons';
import { AdminPlanItem } from '../../services/adminService';
import { getCanonicalPlanMeta } from '../../utils/planMeta';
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
  isLoading: boolean;
  onRefresh: () => void;
  onEditPlan: (plan: AdminPlanItem) => void;
}

const getPlanBadgeStyle = (planKey: string) => getCanonicalPlanMeta(planKey).badgeClass;

export const AdminPlanes: React.FC<AdminPlanesProps> = ({
  plans,
  isLoading,
  onRefresh,
  onEditPlan,
}) => {
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const selectedPlan = selectedPlanId ? plans.find((p) => p.id === selectedPlanId) || null : null;

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <Card className="p-4 rounded-xl border-slate-200/80 flex items-center justify-between gap-3">
        <h3 className="font-bold text-slate-900 text-base flex items-center gap-2 min-w-0 flex-1">
          <IoLayersOutline className="w-5 h-5 text-[#164e43] shrink-0" />
          <span className="truncate">Tarifas y Planes</span>
        </h3>
        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          onClick={onRefresh}
          title="Refrescar planes"
          className="shrink-0"
        >
          <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
        </Button>
      </Card>

      {/* Tarjetas resumidas: solo datos importantes, detalle completo y beneficios en ventana lateral */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {isLoading ? (
          [0, 1, 2, 3].map((i) => (
            <Card key={i} className="rounded-xl border-slate-200/80 p-5 space-y-4">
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
            return (
              <Card
                key={plan.id}
                onClick={() => setSelectedPlanId(plan.id)}
                className="rounded-xl border-slate-200/80 p-5 flex flex-col justify-between hover:shadow-md hover:border-emerald-200/80 transition cursor-pointer"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <Badge
                      appearance="solid"
                      className={`px-2.5 py-1.5 rounded-md text-xs font-bold tracking-wider uppercase border-transparent ${getPlanBadgeStyle(
                        plan.planKey
                      )}`}
                    >
                      {getCanonicalPlanMeta(plan.planKey).name}
                    </Badge>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditPlan(plan);
                      }}
                      className="text-slate-500 hover:text-[#164e43] hover:bg-emerald-50 shrink-0"
                      title="Editar tarifas y beneficios"
                    >
                      <IoCreateOutline className="w-4 h-4" />
                    </Button>
                  </div>

                  <div className="space-y-3 pb-4 border-b border-slate-100">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                        {isFreePlan ? 'Plan Permanente' : 'Tarifa Mensual'}
                      </span>
                      {isFreePlan ? (
                        <div className="text-2xl font-bold text-emerald-700 font-mono whitespace-nowrap mt-0.5">
                          Gratis
                          <span className="text-xs font-medium text-slate-500 font-sans ml-1.5">
                            para siempre
                          </span>
                        </div>
                      ) : (
                        <div className="text-2xl font-bold text-slate-900 font-mono whitespace-nowrap mt-0.5">
                          S/ {Number(plan.monthlyRatePEN || 0).toFixed(2)}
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
                    </div>
                  </div>
                </div>

                <div className="pt-3 flex flex-wrap items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="link"
                    size="xs"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedPlanId(plan.id);
                    }}
                    className="px-0 h-auto text-xs font-bold text-[#164e43]"
                  >
                    <span>Ver detalles</span>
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
                  >
                    Modificar
                  </Button>
                </div>
              </Card>
            );
          })
        )}
      </div>

      {/* Ventana lateral (Drawer) de Detalle de Plan */}
      <Sheet open={Boolean(selectedPlan)} onOpenChange={(open) => !open && setSelectedPlanId(null)}>
        <SheetContent side="right" className="p-0 overflow-y-auto">
          {selectedPlan && (
            <>
              <SheetHeader className="p-5 sm:p-6 pr-12 sticky top-0 bg-white z-20">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Badge
                    appearance="solid"
                    className={`px-2.5 py-1 rounded-md text-xs font-bold tracking-wider uppercase border-transparent ${getPlanBadgeStyle(
                      selectedPlan.planKey
                    )}`}
                  >
                    {getCanonicalPlanMeta(selectedPlan.planKey).name}
                  </Badge>
                  <SheetTitle className="sr-only">Detalle del plan {getCanonicalPlanMeta(selectedPlan.planKey).name}</SheetTitle>
                </div>
                <SheetDescription className="sr-only">
                  Tarifas y beneficios incluidos en {getCanonicalPlanMeta(selectedPlan.planKey).name}
                </SheetDescription>
              </SheetHeader>

              <div className="p-5 sm:p-6 space-y-5 flex-1 text-xs">
                {(() => {
                  const isFreePlan =
                    selectedPlan.planKey === 'gratuito' || Number(selectedPlan.monthlyRatePEN || 0) === 0;
                  return (
                    <>
                      <div className="bg-slate-50 rounded-xl border border-slate-200/80 p-4 space-y-3">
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
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 font-medium">Tarifa mensual:</span>
                          <span className="font-bold font-mono text-slate-900">
                            {isFreePlan ? 'Gratis (Permanente)' : `S/ ${Number(selectedPlan.monthlyRatePEN || 0).toFixed(2)} / mes`}
                          </span>
                        </div>
                        {!isFreePlan && (
                          <>
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
                              <span className="text-slate-600">Ciclo Trimestral:</span>
                              <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
                                <span className="font-bold font-mono text-slate-900">
                                  S/ {Number(selectedPlan.trimestralTotalPricePEN || 0).toFixed(2)}
                                </span>
                                <span className="text-xs text-slate-500 font-mono">
                                  (S/ {Number(selectedPlan.trimestralMonthlyRatePEN || 0).toFixed(2)}/mes)
                                </span>
                                {selectedPlan.trimestralDiscountPercent > 0 && (
                                  <Badge variant="success" size="xs">
                                    {selectedPlan.trimestralDiscountPercent}% OFF
                                  </Badge>
                                )}
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
                              <span className="text-slate-600">Ciclo Anual:</span>
                              <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
                                <span className="font-bold font-mono text-slate-900">
                                  S/ {Number(selectedPlan.anualTotalPricePEN || 0).toFixed(2)}
                                </span>
                                <span className="text-xs text-slate-500 font-mono">
                                  (S/ {Number(selectedPlan.anualMonthlyRatePEN || 0).toFixed(2)}/mes)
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

                      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                          Beneficios incluidos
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

              <SheetFooter className="p-4 sm:p-5 bg-slate-50 sticky bottom-0 flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <Button
                  type="button"
                  onClick={() => {
                    const target = selectedPlan;
                    setSelectedPlanId(null);
                    onEditPlan(target);
                  }}
                  className="w-full sm:flex-1"
                >
                  <IoCreateOutline className="w-4 h-4 shrink-0" />
                  <span>Modificar Tarifas</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedPlanId(null)}
                  className="w-full sm:w-auto"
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


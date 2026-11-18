import React, { useState } from 'react';
import {
  IoCheckmarkCircleOutline,
  IoCreateOutline,
  IoRefreshOutline,
  IoLayersOutline,
  IoCloseOutline,
  IoChevronForwardOutline,
} from '../../components/Icons';
import { AdminPlanItem } from '../../services/adminService';
import { Skeleton } from '../../components/Skeleton';

interface AdminPlanesProps {
  plans: AdminPlanItem[];
  isLoading: boolean;
  onRefresh: () => void;
  onEditPlan: (plan: AdminPlanItem) => void;
}

const getPlanBadgeStyle = (planKey: string) => {
  if (planKey === 'premium') return 'bg-[#a855f7] text-white';
  if (planKey === 'comercial') return 'bg-[#ff7b72] text-white';
  if (planKey === 'gratuito') return 'bg-emerald-100 text-emerald-800';
  return 'bg-[#86efac] text-slate-800';
};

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
      <div className="bg-white rounded-xl border border-slate-100 p-4 shadow-2xs flex items-center justify-between gap-3">
        <h3 className="font-bold text-slate-900 text-base flex items-center gap-2 min-w-0 flex-1">
          <IoLayersOutline className="w-5 h-5 text-[#164e43] shrink-0" />
          <span className="truncate">Tarifas y Planes</span>
        </h3>
        <button
          onClick={onRefresh}
          title="Refrescar planes"
          className="p-2 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition shrink-0"
        >
          <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Tarjetas resumidas: solo datos importantes, detalle completo y beneficios en ventana lateral */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {isLoading ? (
          [0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="bg-white rounded-xl border border-slate-100 shadow-2xs p-5 space-y-4"
            >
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
            </div>
          ))
        ) : (
          plans.map((plan) => {
            const isFreePlan = plan.planKey === 'gratuito' || Number(plan.monthlyRatePEN || 0) === 0;
            return (
              <div
                key={plan.id}
                onClick={() => setSelectedPlanId(plan.id)}
                className="bg-white rounded-xl border border-slate-100 shadow-2xs p-5 flex flex-col justify-between hover:shadow-md hover:border-emerald-200/80 transition cursor-pointer"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <span
                      className={`px-2.5 py-1.5 rounded-md text-xs font-bold tracking-wider uppercase whitespace-nowrap ${getPlanBadgeStyle(
                        plan.planKey
                      )}`}
                    >
                      {plan.name}
                    </span>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditPlan(plan);
                      }}
                      className="p-1.5 text-slate-500 hover:text-[#164e43] hover:bg-emerald-50 rounded-lg transition shrink-0"
                      title="Editar tarifas y beneficios"
                    >
                      <IoCreateOutline className="w-4 h-4" />
                    </button>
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

                    <div className="text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-slate-500 font-medium">Capacidad:</span>
                      <span className="font-bold text-slate-800">{plan.maxProducts}</span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedPlanId(plan.id);
                    }}
                    className="text-xs font-bold text-[#164e43] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <span>Ver detalles</span>
                    <IoChevronForwardOutline className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditPlan(plan);
                    }}
                    className="px-2.5 py-1.5 text-xs font-bold text-[#164e43] bg-emerald-50 hover:bg-emerald-100 rounded-lg border border-emerald-200/60 transition whitespace-nowrap"
                  >
                    Modificar
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Ventana lateral (Drawer) de Detalle de Plan */}
      {selectedPlan && (
        <div
          onClick={() => setSelectedPlanId(null)}
          className="fixed inset-0 z-[100] overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white h-full shadow-2xl flex flex-col justify-between overflow-y-auto overflow-x-hidden"
          >
            {/* Header */}
            <div className="p-5 sm:p-6 border-b border-slate-200 flex items-center justify-between gap-3 sticky top-0 bg-white z-20">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`px-2.5 py-1 rounded-md text-xs font-bold tracking-wider uppercase whitespace-nowrap ${getPlanBadgeStyle(
                    selectedPlan.planKey
                  )}`}
                >
                  {selectedPlan.name}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPlanId(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer p-1.5 rounded-lg hover:bg-slate-100 transition shrink-0"
                title="Cerrar ventana"
              >
                <IoCloseOutline className="w-6 h-6" />
              </button>
            </div>

            {/* Body */}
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
                                <span className="text-xs font-bold text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded">
                                  {selectedPlan.trimestralDiscountPercent}% OFF
                                </span>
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
                                <span className="text-xs font-bold text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded">
                                  {selectedPlan.anualDiscountPercent}% OFF
                                </span>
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

            {/* Footer */}
            <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 sticky bottom-0 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const target = selectedPlan;
                  setSelectedPlanId(null);
                  onEditPlan(target);
                }}
                className="w-full sm:flex-1 py-2.5 px-4 text-xs font-bold text-white bg-[#164e43] hover:bg-[#123e35] rounded-lg transition flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
              >
                <IoCreateOutline className="w-4 h-4 shrink-0" />
                <span>Modificar Tarifas</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedPlanId(null)}
                className="w-full sm:w-auto py-2.5 px-4 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition cursor-pointer"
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

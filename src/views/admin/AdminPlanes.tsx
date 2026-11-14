import React, { useState } from 'react';
import {
  IoPricetagOutline,
  IoCheckmarkCircleOutline,
  IoCreateOutline,
  IoRefreshOutline,
  IoLayersOutline,
  IoCloseOutline,
  IoAddOutline,
  IoCheckmarkOutline
} from 'react-icons/io5';
import { AdminPlanItem } from '../../services/adminService';

interface AdminPlanesProps {
  plans: AdminPlanItem[];
  isLoading: boolean;
  onRefresh: () => void;
  onEditPlan: (plan: AdminPlanItem) => void;
}

export const AdminPlanes: React.FC<AdminPlanesProps> = ({
  plans,
  isLoading,
  onRefresh,
  onEditPlan,
}) => {
  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="bg-white rounded-xl border border-slate-100 p-4 shadow-2xs flex items-center justify-between">
        <h3 className="font-bold text-slate-900 text-sm md:text-base flex items-center gap-2">
          <IoLayersOutline className="w-5 h-5 text-[#164e43]" />
          Tarifas y Planes
        </h3>
        <button
          onClick={onRefresh}
          title="Refrescar planes"
          className="p-2 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
        >
          <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Grid de Tarjetas de Planes */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
        {isLoading ? (
          <div className="col-span-full py-16 text-center text-slate-400">
            <IoRefreshOutline className="w-6 h-6 animate-spin mx-auto mb-2 text-[#164e43]" />
            <span>Cargando...</span>
          </div>
        ) : (
          plans.map((plan) => {
            const isFreePlan = plan.planKey === 'gratuito' || Number(plan.monthlyRatePEN || 0) === 0;
            return (
            <div
              key={plan.id}
              className="bg-white rounded-xl border border-slate-100 shadow-2xs p-5 flex flex-col justify-between hover:shadow-md transition relative overflow-hidden"
            >
              {/* Badge superior */}
              <div className="flex items-center justify-between mb-4">
                <span
                  className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                    plan.planKey === 'premium'
                      ? 'bg-[#a855f7] text-white font-extrabold text-[11px] sm:text-xs py-2 rounded-md tracking-wider uppercase text-center shadow-xs'
                      : plan.planKey === 'comercial'
                      ? 'bg-[#ff7b72] text-white font-extrabold text-[11px] sm:text-xs py-2 rounded-md tracking-wider uppercase text-center shadow-xs'
                      : plan.planKey === 'gratuito'
                      ? 'bg-emerald-100 text-emerald-800 font-extrabold text-[11px] sm:text-xs py-2 rounded-md tracking-wider uppercase text-center shadow-xs'
                      : 'bg-[#86efac] text-slate-800 font-extrabold text-[11px] sm:text-xs py-2 rounded-md tracking-wider uppercase text-center shadow-xs'
                  }`}
                >
                  {plan.name}
                </span>

                <button
                  onClick={() => onEditPlan(plan)}
                  className="p-1.5 text-slate-500 hover:text-[#164e43] hover:bg-emerald-50 rounded-lg transition"
                  title="Editar tarifas y beneficios"
                >
                  <IoCreateOutline className="w-5 h-5" />
                </button>
              </div>

              {/* Tarifas */}
              <div className="space-y-3 mb-5 border-b border-slate-100 pb-4">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                    {isFreePlan ? 'Plan Permanente' : 'Tarifa Mensual'}
                  </span>
                  {isFreePlan ? (
                    <div className="text-2xl font-black text-emerald-700 font-mono">
                      Gratis
                      <span className="text-xs font-medium text-slate-500 font-sans ml-1.5">para siempre</span>
                    </div>
                  ) : (
                    <div className="text-2xl font-black text-slate-900 font-mono">
                      S/ {Number(plan.monthlyRatePEN || 0).toFixed(2)}
                      <span className="text-xs font-normal text-slate-500 font-sans ml-1">/ mes</span>
                    </div>
                  )}
                </div>

                {!isFreePlan ? (
                  <div className="bg-slate-50 rounded-lg p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600 font-medium">Trimestral</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-900 font-mono">
                          S/ {Number(plan.trimestralTotalPricePEN || 0).toFixed(2)}
                        </span>
                        {plan.trimestralDiscountPercent > 0 && (
                          <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded">
                            {plan.trimestralDiscountPercent}% OFF
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1.5 border-t border-slate-200/60">
                      <span className="text-slate-600 font-medium">Anual</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-900 font-mono">
                          S/ {Number(plan.anualTotalPricePEN || 0).toFixed(2)}
                        </span>
                        {plan.anualDiscountPercent > 0 && (
                          <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded">
                            {plan.anualDiscountPercent}% OFF
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="bg-emerald-50/70 border border-emerald-100 rounded-lg p-3 text-xs text-emerald-800">
                    Sin costo mensual ni fecha de vencimiento. Se asigna automáticamente al registrarse.
                  </div>
                )}

                <div className="text-xs text-slate-600 flex items-center justify-between">
                  <span className="text-slate-500 font-medium">Capacidad:</span>
                  <span className="font-bold text-slate-800">{plan.maxProducts}</span>
                </div>
              </div>

              {/* Lista de Características */}
              <div className="space-y-2 mb-5 grow">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Beneficios incluidos
                </span>
                {plan.features
                  .filter((feat) => {
                    const lower = feat.toLowerCase();
                    // Evitar duplicar la capacidad que ya está listada arriba
                    if (lower.includes('productos') && (lower.includes('hasta') || lower.includes('ilimitad'))) {
                      return false;
                    }
                    return true;
                  })
                  .map((feat, idx) => (
                    <div key={idx} className="flex items-start gap-2 text-xs text-slate-700">
                      <IoCheckmarkCircleOutline className="w-4 h-4 text-[#164e43] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </div>
                  ))}
              </div>

              {/* Botón Editar al pie */}
              <button
                onClick={() => onEditPlan(plan)}
                className="w-full py-2 px-3 text-xs font-bold text-[#164e43] bg-emerald-50 hover:bg-emerald-100 rounded-lg border border-emerald-200/60 transition flex items-center justify-center gap-1.5"
              >
                <IoCreateOutline className="w-4 h-4" />
                <span>Modificar Tarifas</span>
              </button>
            </div>
            );
          })
        )}
      </div>
    </div>
  );
};

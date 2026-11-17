import React from 'react';
import { OrderWorkflowStage } from '../../types';
import {
  IoCarOutline,
  IoCheckmarkCircleOutline,
  IoCloseOutline,
  IoCubeOutline,
} from '../../components/Icons';
import { STAGE_META } from './orderHelpers';

export const StageIcon: React.FC<{
  stage: OrderWorkflowStage;
  className?: string;
}> = ({ stage, className = 'w-3.5 h-3.5' }) => {
  switch (stage) {
    case 'listo_para_envio':
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.9}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l2-1.14" />
          <path d="m3.3 7 8.7 5 8.7-5" />
          <path d="M12 22V12" />
          <path d="m16 19 2 2 4-4" />
        </svg>
      );
    case 'enviado':
      return <IoCarOutline className={className} />;
    case 'entregado':
    case 'finalizado':
      return <IoCheckmarkCircleOutline className={className} />;
    case 'rechazado':
    case 'cancelado':
      return <IoCloseOutline className={className} />;
    case 'en_validacion':
    case 'en_preparacion':
    default:
      return <IoCubeOutline className={className} />;
  }
};

interface StageStatusMenuProps {
  currentStage: OrderWorkflowStage;
  onSelectStage: (stage: OrderWorkflowStage) => void;
  className?: string;
}

const EN_CURSO_STAGES: OrderWorkflowStage[] = [
  'en_preparacion',
  'listo_para_envio',
  'enviado',
];

const COMPLETADO_STAGES: OrderWorkflowStage[] = ['entregado', 'finalizado'];

export const StageStatusMenu: React.FC<StageStatusMenuProps> = ({
  currentStage,
  onSelectStage,
  className = '',
}) => {
  return (
    <div
      className={`w-60 bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-3 text-left z-50 ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* En curso */}
      <div className="px-1.5 pb-2 text-xs font-medium text-slate-500 border-b border-slate-100">
        En curso
      </div>
      <div className="py-2 space-y-1.5">
        {currentStage === 'en_validacion' && (
          <button
            type="button"
            onClick={() => onSelectStage('en_validacion')}
            className="w-full px-1.5 py-1 rounded-xl bg-slate-50 flex items-center cursor-pointer"
          >
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${STAGE_META.en_validacion.badgeClass}`}
            >
              <StageIcon stage="en_validacion" className="w-3.5 h-3.5" />
              <span>{STAGE_META.en_validacion.label}</span>
            </span>
          </button>
        )}
        {EN_CURSO_STAGES.map((stKey) => {
          const meta = STAGE_META[stKey];
          const isCurrent = currentStage === stKey;
          return (
            <button
              key={stKey}
              type="button"
              onClick={() => onSelectStage(stKey)}
              className={`w-full px-1.5 py-1 rounded-xl flex items-center transition-colors cursor-pointer ${
                isCurrent ? 'bg-slate-100/80' : 'hover:bg-slate-50'
              }`}
            >
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${meta.badgeClass}`}
              >
                <StageIcon stage={stKey} className="w-3.5 h-3.5" />
                <span>{meta.label}</span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Completado */}
      <div className="px-1.5 py-2 text-xs font-medium text-slate-500 border-y border-slate-100 mt-0.5">
        Completado
      </div>
      <div className="py-2 space-y-1.5">
        {COMPLETADO_STAGES.map((stKey) => {
          const meta = STAGE_META[stKey];
          const isCurrent = currentStage === stKey;
          return (
            <button
              key={stKey}
              type="button"
              onClick={() => onSelectStage(stKey)}
              className={`w-full px-1.5 py-1 rounded-xl flex items-center transition-colors cursor-pointer ${
                isCurrent ? 'bg-slate-100/80' : 'hover:bg-slate-50'
              }`}
            >
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${meta.badgeClass}`}
              >
                <StageIcon stage={stKey} className="w-3.5 h-3.5" />
                <span>{meta.label}</span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Cancelar pedido */}
      <div className="pt-2 border-t border-slate-100 mt-0.5">
        <button
          type="button"
          onClick={() => onSelectStage('cancelado')}
          className="w-full py-2 px-3 rounded-xl border border-[#d88982] bg-white hover:bg-[#fdf0ef] text-[#a94438] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <IoCloseOutline className="w-3.5 h-3.5" />
          <span>Cancelar pedido</span>
        </button>
      </div>
    </div>
  );
};

import React from 'react';
import { OrderWorkflowStage } from '../../types';
import {
  IoCarOutline,
  IoCheckmarkCircleOutline,
  IoCloseOutline,
  IoCubeOutline,
} from '../../components/Icons';
import { STAGE_META } from './orderHelpers';
import { Card } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Separator } from '../../components/ui/separator';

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
    <Card
      className={`w-60 rounded-2xl border-slate-200/90 shadow-2xl p-3 text-left z-50 gap-0 ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* En curso */}
      <div className="px-1.5 pb-2 text-xs font-medium text-slate-500">
        En curso
      </div>
      <Separator className="bg-slate-100" />
      <div className="py-2 space-y-1.5">
        {currentStage === 'en_validacion' && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => onSelectStage('en_validacion')}
            className="w-full min-h-11 md:min-h-0 h-auto px-1.5 py-1 rounded-xl bg-slate-50 justify-start"
          >
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${STAGE_META.en_validacion.badgeClass}`}
            >
              <StageIcon stage="en_validacion" className="w-3.5 h-3.5" />
              <span>{STAGE_META.en_validacion.label}</span>
            </span>
          </Button>
        )}
        {EN_CURSO_STAGES.map((stKey) => {
          const meta = STAGE_META[stKey];
          const isCurrent = currentStage === stKey;
          return (
            <Button
              key={stKey}
              type="button"
              variant="ghost"
              onClick={() => onSelectStage(stKey)}
              className={`w-full min-h-11 md:min-h-0 h-auto px-1.5 py-1 rounded-xl justify-start ${
                isCurrent ? 'bg-slate-100/80 hover:bg-slate-100/80' : 'hover:bg-slate-50'
              }`}
            >
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${meta.badgeClass}`}
              >
                <StageIcon stage={stKey} className="w-3.5 h-3.5" />
                <span>{meta.label}</span>
              </span>
            </Button>
          );
        })}
      </div>

      {/* Completado */}
      <Separator className="bg-slate-100 mt-0.5" />
      <div className="px-1.5 py-2 text-xs font-medium text-slate-500">
        Completado
      </div>
      <Separator className="bg-slate-100" />
      <div className="py-2 space-y-1.5">
        {COMPLETADO_STAGES.map((stKey) => {
          const meta = STAGE_META[stKey];
          const isCurrent = currentStage === stKey;
          return (
            <Button
              key={stKey}
              type="button"
              variant="ghost"
              onClick={() => onSelectStage(stKey)}
              className={`w-full min-h-11 md:min-h-0 h-auto px-1.5 py-1 rounded-xl justify-start ${
                isCurrent ? 'bg-slate-100/80 hover:bg-slate-100/80' : 'hover:bg-slate-50'
              }`}
            >
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${meta.badgeClass}`}
              >
                <StageIcon stage={stKey} className="w-3.5 h-3.5" />
                <span>{meta.label}</span>
              </span>
            </Button>
          );
        })}
      </div>

      {/* Cancelar pedido */}
      <Separator className="bg-slate-100 mt-0.5" />
      <div className="pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => onSelectStage('cancelado')}
          className="w-full h-11 md:h-9 rounded-xl border-[#d88982] bg-white hover:bg-[#fdf0ef] text-[#a94438] hover:text-[#a94438] text-xs font-bold gap-1.5 select-none active:scale-[0.98]"
        >
          <IoCloseOutline className="w-3.5 h-3.5" />
          <span>Cancelar pedido</span>
        </Button>
      </div>
    </Card>
  );
};

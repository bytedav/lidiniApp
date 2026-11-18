import React from 'react';
import { createPortal } from 'react-dom';
import { IoCloseOutline } from '../../components/Icons';
import {
  BLANK_TEMPLATE_DRAFT,
  TEMPLATE_PRESETS,
  TemplatePresetDefinition,
} from './templatePresets';

interface TemplateStartModalProps {
  open: boolean;
  onClose: () => void;
  onSelectPreset: (preset: TemplatePresetDefinition) => void;
}

export const TemplateStartModal: React.FC<TemplateStartModalProps> = ({
  open,
  onClose,
  onSelectPreset,
}) => {
  if (!open || typeof document === 'undefined') return null;

  const cards: TemplatePresetDefinition[] = [BLANK_TEMPLATE_DRAFT, ...TEMPLATE_PRESETS];

  return createPortal(
    <div
      className="fixed inset-0 z-[120] bg-slate-950/45 backdrop-blur-[1px] flex items-end sm:items-center justify-center sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="¿Con qué quieres empezar?"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[700px] max-h-[92dvh] bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200/90 shadow-2xl flex flex-col overflow-hidden animate-scale-in"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 pt-5 pb-3.5 border-b border-slate-100 flex items-center justify-between shrink-0">
          <h2 className="text-[18px] sm:text-[19px] font-bold text-slate-900 tracking-tight">
            ¿Con qué quieres empezar?
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <IoCloseOutline className="w-5 h-5" />
          </button>
        </div>

        {/* Grid of starter cards */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {cards.map((preset) => (
              <button
                key={preset.presetKey}
                type="button"
                onClick={() => onSelectPreset(preset)}
                className="group text-left p-4 rounded-xl border border-slate-200/90 bg-white hover:border-[#164e43] hover:bg-[#f0fdf4]/40 transition-all cursor-pointer flex flex-col justify-between gap-1.5"
              >
                <div>
                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#164e43] mb-1">
                    {preset.tag}
                  </div>
                  <div className="text-[14.5px] font-bold text-slate-900 group-hover:text-[#164e43] transition-colors leading-snug">
                    {preset.title}
                  </div>
                </div>
                <p className="text-[12.5px] text-slate-500 leading-relaxed line-clamp-2">
                  {preset.description || preset.bodyText}
                </p>
              </button>
            ))}
          </div>

          <p className="mt-4 pt-3 border-t border-slate-100 text-[12px] text-slate-500 leading-relaxed">
            Al usar un ejemplo de automatización, sus mensajes se crean como borradores. Revísalos, envíalos a Meta y espera su aprobación antes de activar la automatización.
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
};

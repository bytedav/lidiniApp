import React from 'react';
import { IoCloseOutline } from 'react-icons/io5';

interface UnsavedChangesModalProps {
  open: boolean;
  /** Cierra el modal y se queda donde estaba (botón X, clic fuera o Esc). */
  onStay: () => void;
  /** Sale sin guardar. */
  onDiscard: () => void;
  /** Guarda y sale. */
  onSave: () => void;
  isSaving?: boolean;
}

/**
 * Modal único de "Cambios sin guardar".
 * Úsalo siempre a través de useUnsavedChanges / useUnsavedGuard, nunca directamente en las vistas.
 */
export const UnsavedChangesModal: React.FC<UnsavedChangesModalProps> = ({
  open,
  onStay,
  onDiscard,
  onSave,
  isSaving = false,
}) => {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) onStay();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isSaving, onStay]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isSaving) onStay();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="unsaved-changes-title"
    >
      <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 relative space-y-4 animate-scale-in text-xs">
        <button
          type="button"
          onClick={onStay}
          disabled={isSaving}
          aria-label="Cerrar"
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer p-1 rounded border border-slate-200 disabled:opacity-50"
        >
          <IoCloseOutline className="w-4 h-4" />
        </button>

        <h3 id="unsaved-changes-title" className="text-base sm:text-lg font-bold text-slate-900 pr-8">
          Cambios sin guardar
        </h3>
        <p className="text-xs text-slate-700 leading-relaxed">
          Si sales ahora, perderás los últimos cambios realizados. ¡Guarda los cambios para no perder tu trabajo!
        </p>

        <div className="flex items-center justify-end gap-2 pt-3">
          <button
            type="button"
            onClick={onDiscard}
            disabled={isSaving}
            className="px-4 py-2 bg-[#edf2f7] text-slate-700 font-bold rounded hover:bg-slate-200 active:scale-95 cursor-pointer text-xs transition-all duration-150 disabled:opacity-50 disabled:active:scale-100"
          >
            Descartar
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={isSaving}
            aria-busy={isSaving}
            className={`relative overflow-hidden inline-flex items-center justify-center gap-2 min-w-[116px] px-5 py-2 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded cursor-pointer text-xs transition-all duration-150 shadow-2xs hover:shadow-md active:scale-95 disabled:cursor-not-allowed ${
              isSaving ? 'scale-[0.98] opacity-90' : ''
            }`}
          >
            {isSaving && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-white/25 to-transparent animate-btn-shimmer"
              />
            )}
            {isSaving ? (
              <span className="relative inline-flex items-center gap-2">
                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin shrink-0" />
                <span className="animate-pulse">Guardando...</span>
              </span>
            ) : (
              <span className="relative">Aceptar</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

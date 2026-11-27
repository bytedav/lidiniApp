import React from 'react';
import { X } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './ui/alert-dialog';
import { Button } from './ui/button';
import { Spinner } from './ui/spinner';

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
  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isSaving) {
          onStay();
        }
      }}
    >
      <AlertDialogContent className="p-5 md:p-4 text-sm md:text-xs gap-3 md:gap-2.5">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={onStay}
          disabled={isSaving}
          aria-label="Cerrar"
          className="absolute top-3 right-3 size-9 md:size-7 text-slate-400 hover:text-slate-600 rounded border border-slate-200 after:content-[''] after:absolute after:-inset-1 md:after:hidden"
        >
          <X className="w-4 h-4" />
        </Button>

        <AlertDialogHeader>
          <AlertDialogTitle>Cambios sin guardar</AlertDialogTitle>
          <AlertDialogDescription>
            Si sales ahora, perderás los últimos cambios realizados. ¡Guarda los cambios para no perder tu trabajo!
          </AlertDialogDescription>
        </AlertDialogHeader>

        <AlertDialogFooter className="pt-1">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onDiscard}
            disabled={isSaving}
            className="h-11 md:h-8 bg-[#edf2f7] text-slate-700 font-bold hover:bg-slate-200 rounded"
          >
            Descartar
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={onSave}
            disabled={isSaving}
            aria-busy={isSaving}
            className="relative overflow-hidden h-11 md:h-8 min-w-[7.25rem] px-5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded shadow-2xs"
          >
            {isSaving && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-white/25 to-transparent animate-btn-shimmer"
              />
            )}
            {isSaving ? (
              <span className="relative inline-flex items-center gap-2">
                <Spinner className="size-3.5 text-white shrink-0" />
                <span className="animate-pulse">Guardando...</span>
              </span>
            ) : (
              <span className="relative">Aceptar</span>
            )}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

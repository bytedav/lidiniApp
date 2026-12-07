import React, { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { Textarea } from '../../components/ui/textarea';
import { notifyAction } from '../../components/ActionToast';
import { DEFAULT_ORDER_SUMMARY_TEMPLATE } from './flowHelpers';
import {
  IoCopyOutline,
  IoDocumentTextOutline,
  IoSchoolOutline,
  IoSparklesOutline,
} from '../../components/Icons';

interface TextRulesModalProps {
  open: boolean;
  rulesText: string;
  customRulesOverride?: string | null;
  onSaveOverride?: (nextText: string) => void;
  onResetOverride?: () => void;
  onClose: () => void;
}

export const TextRulesModal: React.FC<TextRulesModalProps> = ({
  open,
  rulesText,
  customRulesOverride,
  onSaveOverride,
  onResetOverride,
  onClose,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(rulesText);

  useEffect(() => {
    if (open) {
      setDraft(rulesText);
      setIsEditing(false);
    }
  }, [open, rulesText]);

  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <DialogContent className="sm:max-w-2xl rounded-2xl p-0 overflow-hidden gap-0 flex flex-col max-h-[86dvh]">
        <DialogHeader className="px-4 py-3 md:px-3.5 md:py-2.5 border-b border-slate-100 flex-row items-center justify-between gap-2 flex-wrap space-y-0 pr-12 text-left">
          <div className="flex items-center gap-2 min-w-0">
            <IoDocumentTextOutline className="w-4.5 h-4.5 text-[#164e43] shrink-0" />
            <DialogTitle className="text-base md:text-[0.9375rem] font-bold text-slate-900 truncate">
              Tus reglas en texto
            </DialogTitle>
            {Boolean(customRulesOverride?.trim()) && (
              <span className="text-xs md:text-[0.6875rem] font-semibold text-[#164e43] whitespace-nowrap">
                · Editado manualmente
              </span>
            )}
            <DialogDescription className="sr-only">
              Visualiza, copia o edita en texto plano las reglas generadas por tu flujo.
            </DialogDescription>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {Boolean(customRulesOverride?.trim()) && onResetOverride && !isEditing && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  onResetOverride();
                  notifyAction('Reglas restauradas desde el flujo visual', 'info');
                }}
                className="rounded-xl border-slate-200 hover:border-[#164e43] text-xs font-semibold text-slate-600 hover:text-[#164e43]"
              >
                Restaurar automático
              </Button>
            )}
            {onSaveOverride && !isEditing && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setDraft(rulesText);
                  setIsEditing(true);
                }}
                className="rounded-xl border-slate-200 hover:border-[#164e43] text-xs font-semibold text-slate-700 hover:text-[#164e43]"
              >
                Editar
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                navigator.clipboard?.writeText(isEditing ? draft : rulesText).catch(() => {});
                notifyAction('Reglas copiadas al portapapeles', 'success');
              }}
              className="rounded-xl border-slate-200 hover:border-[#164e43] text-xs font-semibold text-slate-700 hover:text-[#164e43]"
            >
              <IoCopyOutline className="w-3.5 h-3.5" />
              <span>Copiar</span>
            </Button>
          </div>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto p-4 md:p-3.5 bg-slate-50/70">
          {isEditing ? (
            <Textarea
              rows={18}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="w-full h-full min-h-[16.25rem] px-3 py-2 rounded-xl border-slate-200 bg-white font-sans text-base md:text-[0.78125rem] text-slate-800 leading-relaxed shadow-none focus-visible:border-[#164e43] resize-y"
            />
          ) : (
            <pre className="whitespace-pre-wrap font-sans text-xs md:text-[0.78125rem] text-slate-800 leading-relaxed">
              {rulesText}
            </pre>
          )}
        </div>
        {isEditing && onSaveOverride && (
          <DialogFooter className="px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-3.5 md:py-2 border-t border-slate-100 bg-white flex-row items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setDraft(rulesText);
                setIsEditing(false);
              }}
              className="flex-1 min-w-0 md:flex-none h-12 md:h-9 rounded-xl border-slate-200 text-sm md:text-[0.78125rem] font-semibold text-slate-700"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={() => {
                onSaveOverride(draft);
                setIsEditing(false);
                notifyAction('Reglas en texto guardadas en borrador', 'success');
              }}
              className="flex-1 min-w-0 md:flex-none h-12 md:h-9 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem] font-semibold"
            >
              Guardar
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
};

interface OrderSummaryEditModalProps {
  open: boolean;
  template: string;
  onSave: (nextTemplate: string) => void;
  onClose: () => void;
}

export const OrderSummaryEditModal: React.FC<OrderSummaryEditModalProps> = ({
  open,
  template,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState(template || DEFAULT_ORDER_SUMMARY_TEMPLATE);

  useEffect(() => {
    if (open) {
      setDraft(template || DEFAULT_ORDER_SUMMARY_TEMPLATE);
    }
  }, [open, template]);

  const vars = [
    '{{productos}}',
    '{{modalidad}}',
    '{{envio}}',
    '{{subtotal}}',
    '{{descuento}}',
    '{{total}}',
    '{{contacto}}',
    '{{direccion}}',
    '{{metodo_pago}}',
    '{{validez}}',
  ];

  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <DialogContent className="md:max-w-[37.5rem] rounded-2xl p-4 md:p-3.5 space-y-3 md:space-y-2.5 gap-0 pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-3.5">
        <DialogHeader className="text-left">
          <DialogTitle className="text-base md:text-[0.9375rem] font-bold text-slate-900">
            Editar resumen del pedido
          </DialogTitle>
          <DialogDescription className="hidden md:block text-xs text-slate-600">
            Personaliza cómo se presenta el resumen de la orden en WhatsApp. Puedes insertar variables dinámicas:
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-1.5 md:gap-1">
          {vars.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setDraft((prev) => `${prev}${prev.endsWith('\n') || !prev ? '' : ' '}${v}`)}
              className="px-2.5 py-1.5 md:px-2 md:py-0.5 min-h-9 md:min-h-0 rounded-md bg-[#ecfdf5] border border-[#bbf7d0] text-[#164e43] text-xs md:text-[0.6875rem] font-semibold cursor-pointer hover:bg-[#d1fae5]"
            >
              {v}
            </button>
          ))}
        </div>

        <Textarea
          rows={7}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className="px-3 py-2 rounded-xl border-slate-200 text-base md:text-[0.78125rem] text-slate-900 shadow-none focus-visible:border-[#164e43] leading-relaxed"
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => setDraft(DEFAULT_ORDER_SUMMARY_TEMPLATE)}
            className="min-h-10 md:min-h-0 text-left text-xs md:text-[0.78125rem] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            Restaurar plantilla original
          </button>
          <div className="flex flex-col-reverse sm:flex-row gap-2 w-full sm:w-auto">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="w-full sm:w-auto h-12 md:h-9 rounded-xl border-slate-200 text-sm md:text-[0.8125rem] font-semibold text-slate-700"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={() => {
                onSave(draft);
                onClose();
              }}
              className="w-full sm:w-auto h-12 md:h-9 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.8125rem] font-semibold"
            >
              Guardar plantilla
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

interface GuideAndTutorialsModalsProps {
  guideOpen: boolean;
  tutorialsOpen: boolean;
  onCloseGuide: () => void;
  onCloseTutorials: () => void;
}

export const GuideAndTutorialsModals: React.FC<GuideAndTutorialsModalsProps> = ({
  guideOpen,
  tutorialsOpen,
  onCloseGuide,
  onCloseTutorials,
}) => {
  return (
    <>
      <Dialog open={guideOpen} onOpenChange={(isOpen) => { if (!isOpen) onCloseGuide(); }}>
        <DialogContent className="md:max-w-[32rem] rounded-2xl p-4 md:p-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-3.5 space-y-3 md:space-y-2.5 gap-0">
          <DialogHeader className="text-left">
            <DialogTitle className="text-base md:text-[0.9375rem] font-bold text-slate-900">
              Cómo diseñar tus Flujos y Reglas
            </DialogTitle>
            <DialogDescription className="sr-only">
              Guía de referencia rápida para editar el lienzo visual de flujos y rutas.
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-1.5 text-xs md:text-[0.78125rem] text-slate-600 list-disc pl-4 leading-snug">
            <li>
              Cada tarjeta representa una etapa de atención (Saludo, Catálogo, Carrito y Checkout, Entrega/flete, Confirmación o un flujo propio).
            </li>
            <li>
              Haz clic en el botón <strong>+</strong> inferior de cualquier tarjeta para añadir un paso prearmado o crear un flujo custom conectado automáticamente.
            </li>
            <li>
              Haz clic en cualquier etiqueta de ruta para definir cuándo avanza el vendedor o activar reglas de salto automático.
            </li>
          </ul>
          <DialogFooter>
            <Button
              type="button"
              onClick={onCloseGuide}
              className="w-full md:w-auto h-12 md:h-9 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem] font-semibold"
            >
              Entendido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={tutorialsOpen} onOpenChange={(isOpen) => { if (!isOpen) onCloseTutorials(); }}>
        <DialogContent className="md:max-w-[28rem] rounded-2xl p-4 md:p-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-3.5 space-y-3 md:space-y-2.5 gap-0">
          <DialogHeader className="text-left">
            <div className="flex items-center gap-2">
              <IoSchoolOutline className="w-4.5 h-4.5 text-[#164e43]" />
              <DialogTitle className="text-base md:text-[0.9375rem] font-bold text-slate-900">
                Tutoriales rápidos
              </DialogTitle>
            </div>
            <DialogDescription className="sr-only">
              Tutoriales breves para configurar y publicar tu vendedor IA.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-xl border border-slate-200 p-3 space-y-1 bg-slate-50/70">
            <p className="text-sm md:text-[0.8125rem] font-bold text-slate-900 flex items-center gap-1.5">
              <IoSparklesOutline className="w-4 h-4 text-[#164e43]" />
              1. Cómo armar tu flujo de ventas con Maya
            </p>
            <p className="text-xs text-slate-600 leading-snug">
              Configura tu saludo de bienvenida, conecta Catálogo y Carrito y Checkout, prueba la conversación en la pestaña Chat y publica cuando esté listo.
            </p>
          </div>
          <DialogFooter>
            <Button
              type="button"
              onClick={onCloseTutorials}
              className="w-full md:w-auto h-12 md:h-9 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem] font-semibold"
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

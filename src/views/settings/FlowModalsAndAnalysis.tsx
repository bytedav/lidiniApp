import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { notifyAction } from '../../components/ActionToast';
import type { ConfiguracionSubTab } from '../../types';
import type { FlowDiagnosticItem } from './flowHelpers';
import { DEFAULT_ORDER_SUMMARY_TEMPLATE } from './flowHelpers';
import {
  IoCheckmarkCircleOutline,
  IoChevronDownOutline,
  IoCloseOutline,
  IoCopyOutline,
  IoDocumentTextOutline,
  IoSchoolOutline,
  IoSparklesOutline,
  IoWarningOutline,
} from '../../components/Icons';

interface FlowAnalysisDrawerProps {
  open: boolean;
  diagnostics: FlowDiagnosticItem[];
  onClose: () => void;
  onSelectNode: (nodeId: string) => void;
  onSelectEdge: (edgeId: string) => void;
  onNavigateSubTab: (tab: ConfiguracionSubTab) => void;
}

export const FlowAnalysisDrawer: React.FC<FlowAnalysisDrawerProps> = ({
  open,
  diagnostics,
  onClose,
  onSelectNode,
  onSelectEdge,
  onNavigateSubTab,
}) => {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  if (!open) return null;

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="fixed inset-0 md:inset-auto md:top-0 md:right-0 md:bottom-0 z-[75] md:z-40 w-full md:max-w-[400px] bg-white md:border-l border-slate-200 shadow-2xl flex flex-col animate-fade-in">
      <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
        <h3 className="text-[15.5px] font-bold text-slate-900">Análisis del asistente</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar análisis"
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
        >
          <IoCloseOutline className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 pb-8 md:pb-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold tracking-wider uppercase text-slate-500">
            Avisos ({diagnostics.length})
          </span>
        </div>

        {diagnostics.length === 0 ? (
          <div className="rounded-2xl border border-[#bbf7d0] bg-[#ecfdf5]/70 p-4 flex items-start gap-3">
            <IoCheckmarkCircleOutline className="w-5 h-5 text-[#164e43] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-[13.5px] font-bold text-[#164e43]">Todo en orden</p>
              <p className="text-[12.5px] text-[#14532d] leading-relaxed">
                Tu flujo conversacional, métodos de pago, zonas de envío y catálogo están configurados sin bloqueos.
              </p>
            </div>
          </div>
        ) : (
          diagnostics.map((item) => {
            const expanded = Boolean(expandedIds[item.id]);
            return (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2.5 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <IoWarningOutline className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <p className="text-[13.5px] font-bold text-slate-900 leading-snug">
                      {item.title}
                    </p>
                  </div>
                  {item.outsideCanvas && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10.5px] font-semibold whitespace-nowrap shrink-0">
                      Fuera del canvas
                    </span>
                  )}
                </div>

                <p className="text-[12.5px] text-slate-600 leading-relaxed pl-6">
                  {item.description}
                </p>

                <div className="pl-6 space-y-2">
                  <button
                    type="button"
                    onClick={() => toggleExpand(item.id)}
                    className="inline-flex items-center gap-1 text-[12px] font-semibold text-slate-600 hover:text-[#164e43] cursor-pointer"
                  >
                    <span>Sugerencia</span>
                    <IoChevronDownOutline
                      className={`w-3.5 h-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {expanded && (
                    <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-2.5">
                      <p className="text-[12px] text-slate-700 leading-relaxed">{item.suggestion}</p>
                      {(item.nodeId || item.edgeId || item.subTab) && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            if (item.subTab) {
                              onNavigateSubTab(item.subTab);
                            } else if (item.nodeId) {
                              onSelectNode(item.nodeId);
                            } else if (item.edgeId) {
                              onSelectEdge(item.edgeId);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-[12px] font-semibold cursor-pointer"
                        >
                          <span>{item.actionLabel || 'Resolver ahora'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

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

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[150] bg-slate-900/45 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[84dvh] animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <IoDocumentTextOutline className="w-5 h-5 text-[#164e43] shrink-0" />
            <h3 className="text-[16px] font-bold text-slate-900 truncate">Tus reglas en texto</h3>
            {Boolean(customRulesOverride?.trim()) && (
              <span className="text-[11px] font-semibold text-[#164e43] whitespace-nowrap">
                · Editado manualmente
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {Boolean(customRulesOverride?.trim()) && onResetOverride && !isEditing && (
              <button
                type="button"
                onClick={() => {
                  onResetOverride();
                  notifyAction('Reglas restauradas desde el flujo visual', 'info');
                }}
                className="px-3 py-1.5 rounded-xl border border-slate-200 hover:border-[#164e43] text-[12px] font-semibold text-slate-600 hover:text-[#164e43] cursor-pointer"
              >
                Restaurar automático
              </button>
            )}
            {onSaveOverride && !isEditing && (
              <button
                type="button"
                onClick={() => {
                  setDraft(rulesText);
                  setIsEditing(true);
                }}
                className="px-3 py-1.5 rounded-xl border border-slate-200 hover:border-[#164e43] text-[12px] font-semibold text-slate-700 hover:text-[#164e43] cursor-pointer"
              >
                Editar
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(isEditing ? draft : rulesText).catch(() => {});
                notifyAction('Reglas copiadas al portapapeles', 'success');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 hover:border-[#164e43] text-[12px] font-semibold text-slate-700 hover:text-[#164e43] cursor-pointer"
            >
              <IoCopyOutline className="w-3.5 h-3.5" />
              <span>Copiar</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <IoCloseOutline className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-5 bg-slate-50/70">
          {isEditing ? (
            <textarea
              rows={18}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="w-full h-full min-h-[340px] px-3.5 py-3 rounded-xl border border-slate-200 bg-white font-sans text-[13px] text-slate-800 leading-relaxed outline-none focus:border-[#164e43] resize-y"
            />
          ) : (
            <pre className="whitespace-pre-wrap font-sans text-[13px] text-slate-800 leading-relaxed">
              {rulesText}
            </pre>
          )}
        </div>
        {isEditing && onSaveOverride && (
          <div className="px-5 py-3 border-t border-slate-100 bg-white flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setDraft(rulesText);
                setIsEditing(false);
              }}
              className="px-4 py-1.5 rounded-xl border border-slate-200 text-[12.5px] font-semibold text-slate-700 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                onSaveOverride(draft);
                setIsEditing(false);
                notifyAction('Reglas en texto guardadas en borrador', 'success');
              }}
              className="px-4 py-1.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[12.5px] font-semibold cursor-pointer"
            >
              Guardar
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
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

  if (!open) return null;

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

  return createPortal(
    <div
      className="fixed inset-0 z-[150] bg-slate-900/45 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl p-5 space-y-4 animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-[16px] font-bold text-slate-900">Editar resumen del pedido</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <IoCloseOutline className="w-4 h-4" />
          </button>
        </div>

        <p className="text-[12.5px] text-slate-600">
          Personaliza cómo se presenta el resumen de la orden en WhatsApp. Puedes insertar variables dinámicas:
        </p>

        <div className="flex flex-wrap gap-1.5">
          {vars.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setDraft((prev) => `${prev}${prev.endsWith('\n') || !prev ? '' : ' '}${v}`)}
              className="px-2.5 py-1 rounded-lg bg-[#ecfdf5] border border-[#bbf7d0] text-[#164e43] text-[11.5px] font-semibold cursor-pointer hover:bg-[#d1fae5]"
            >
              {v}
            </button>
          ))}
        </div>

        <textarea
          rows={8}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-[13px] text-slate-900 outline-none focus:border-[#164e43] leading-relaxed"
        />

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setDraft(DEFAULT_ORDER_SUMMARY_TEMPLATE)}
            className="text-[12.5px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            Restaurar plantilla original
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-[13px] font-semibold text-slate-700 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(draft);
                onClose();
              }}
              className="px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer"
            >
              Guardar plantilla
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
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
      {guideOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[150] bg-slate-900/45 flex items-center justify-center p-4"
            onClick={onCloseGuide}
          >
            <div
              className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4 animate-scale-in"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-bold text-slate-900">
                  Cómo diseñar tus Flujos y Reglas
                </h3>
                <button
                  type="button"
                  onClick={onCloseGuide}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </button>
              </div>
              <ul className="space-y-2.5 text-[13px] text-slate-600 list-disc pl-5 leading-relaxed">
                <li>
                  Cada tarjeta representa una etapa de atención (Saludo, Catálogo, Carrito y Checkout, Entrega/flete, Confirmación o un flujo propio).
                </li>
                <li>
                  Haz clic en el botón <strong>+</strong> inferior de cualquier tarjeta para añadir un paso prearmado o crear un flujo custom conectado automáticamente.
                </li>
                <li>
                  Haz clic en cualquier etiqueta de ruta para definir cuándo avanza el vendedor o activar reglas de salto automático.
                </li>
                <li>
                  Usa <strong>Analizar</strong> para detectar rutas sin condición, datos obligatorios faltantes o métodos de pago sin configurar.
                </li>
              </ul>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onCloseGuide}
                  className="px-4 py-2 rounded-xl bg-[#164e43] text-white text-[13px] font-semibold cursor-pointer"
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {tutorialsOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[150] bg-slate-900/45 flex items-center justify-center p-4"
            onClick={onCloseTutorials}
          >
            <div
              className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4 animate-scale-in"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <IoSchoolOutline className="w-5 h-5 text-[#164e43]" />
                  <h3 className="text-[16px] font-bold text-slate-900">Tutoriales rápidos</h3>
                </div>
                <button
                  type="button"
                  onClick={onCloseTutorials}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </button>
              </div>
              <div className="rounded-xl border border-slate-200 p-4 space-y-1.5 bg-slate-50/70">
                <p className="text-[13.5px] font-bold text-slate-900 flex items-center gap-1.5">
                  <IoSparklesOutline className="w-4 h-4 text-[#164e43]" />
                  1. Cómo armar tu flujo de ventas con Maya
                </p>
                <p className="text-[12.5px] text-slate-600 leading-relaxed">
                  Configura tu saludo de bienvenida, conecta Catálogo y Carrito y Checkout, prueba la conversación en la pestaña Chat y publica cuando esté listo.
                </p>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onCloseTutorials}
                  className="px-4 py-2 rounded-xl bg-[#164e43] text-white text-[13px] font-semibold cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

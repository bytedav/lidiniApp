import React, { useMemo, useRef, useState } from 'react';
import { notifyAction } from '../../components/ActionToast';
import {
  PREARMADO_FLOW_PRESETS,
  type AutoRuleAction,
  type AutoRuleItem,
  type CheckoutVariationConfig,
  type EdgeAutoSkipRule,
  type FlowConditionType,
  type FlowEdgeItem,
  type FlowNodeItem,
  type FlowStructuredRule,
  type GreetingMessageItem,
  type GreetingSendMode,
  type NodeMediaItem,
  type ProductPresentationConfig,
  type StructuredDataSlot,
  type StructuredDataSlotType,
} from '../../services/workspaceConfigService';
import type { ConfiguracionSubTab, Product, StoreSettings } from '../../types';
import {
  AVAILABLE_FLOW_TOOLS,
  DEFAULT_ORDER_SUMMARY_TEMPLATE,
  extractOrderCreationRequirements,
  extractStoreDeliveries,
  getNormalizedCheckoutVariations,
  getNormalizedGreetingItems,
  getNormalizedMediaAttachments,
  getNormalizedStructuredSlots,
  isCatalogNode,
  isCheckoutNode,
  isDeliveryAssignedToVariation,
  isEdgeMissingCondition,
  isGreetingNode,
  normalizeProductPresentation,
  normalizeToolId,
} from './flowHelpers';
import { OrderSummaryEditModal } from './FlowModalsAndAnalysis';
import {
  IoAddOutline,
  IoCardOutline,
  IoChevronDownOutline,
  IoCloseOutline,
  IoCloudUploadOutline,
  IoCopyOutline,
  IoDocumentTextOutline,
  IoEllipsisVerticalOutline,
  IoHelpCircleOutline,
  IoImageOutline,
  IoLinkOutline,
  IoLocationOutline,
  IoMicOutline,
  IoOpenOutline,
  IoRefreshOutline,
  IoTrashOutline,
  IoWarningOutline,
  IoCheckmarkOutline,
} from '../../components/Icons';

/* ============================================================================
   1. READ-ONLY ORDER CREATION DRAWER
   ============================================================================ */

interface OrderCreationDrawerProps {
  settings: StoreSettings;
  onClose: () => void;
}

export const OrderCreationReadOnlyDrawer: React.FC<OrderCreationDrawerProps> = ({
  settings,
  onClose,
}) => {
  const requirements = extractOrderCreationRequirements(settings);

  return (
    <div className="fixed inset-0 md:inset-auto md:top-0 md:right-0 md:bottom-0 z-[75] md:z-40 w-full md:max-w-[400px] bg-white md:border-l border-slate-200 shadow-2xl flex flex-col animate-fade-in">
      <div className="px-5 py-4 border-b border-slate-100 shrink-0 flex items-center justify-between gap-2">
        <h3 className="text-[16px] font-bold text-slate-900 truncate">Creación del pedido</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
        >
          <IoCloseOutline className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 pb-8 md:pb-4 space-y-5">
        <p className="text-[12.5px] text-slate-500 pb-3 border-b border-slate-100">
          Etapa automática · solo lectura
        </p>

        <div className="space-y-2">
          <h4 className="text-[13.5px] font-bold text-slate-900">Datos</h4>
          <div className="divide-y divide-slate-100">
            {requirements.map((req) => (
              <div key={req.key} className="py-2.5 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-slate-900">{req.label}</span>
                  {req.universal && (
                    <span className="text-[12px] text-slate-400">Obligatorio</span>
                  )}
                </div>
                {!req.universal && (
                  <p className="text-[12px] text-slate-500">
                    Obligatorio en las modalidades: {req.modalities.join(', ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 space-y-2">
          <h4 className="text-[13.5px] font-bold text-slate-900">Instrucciones</h4>
          <p className="text-[13px] text-slate-900 leading-relaxed">
            Guarda los productos y los datos confirmados del cliente.
          </p>
          <p className="text-[12.5px] text-slate-500 leading-relaxed">
            Disponible en la pantalla de Pedidos.
          </p>
        </div>
      </div>

      <div className="px-5 py-3 border-t border-slate-100 bg-white shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer"
        >
          <IoCheckmarkOutline className="w-4 h-4" />
          <span>Listo</span>
        </button>
      </div>
    </div>
  );
};

/* ============================================================================
   2. EDGE / ROUTE INSPECTOR DRAWER
   ============================================================================ */

interface EdgeInspectorDrawerProps {
  edge: FlowEdgeItem;
  nodes: FlowNodeItem[];
  sourceNode: FlowNodeItem | null;
  targetNode: FlowNodeItem | null;
  onUpdateEdge: (edgeId: string, updater: (edge: FlowEdgeItem) => FlowEdgeItem) => void;
  onDeleteEdge: (edgeId: string) => void;
  onSelectNode: (nodeId: string) => void;
  onClose: () => void;
}

export const EdgeInspectorDrawer: React.FC<EdgeInspectorDrawerProps> = ({
  edge,
  nodes,
  sourceNode,
  targetNode,
  onUpdateEdge,
  onDeleteEdge,
  onSelectNode,
  onClose,
}) => {
  const [edgeMenuOpen, setEdgeMenuOpen] = useState(false);
  const [conditionDropdownOpen, setConditionDropdownOpen] = useState(false);

  const renderConditionTypeLabel = (type?: FlowConditionType) => {
    if (type === 'all_instructions') return 'Cuando el agente cumple todas las instrucciones del paso';
    if (type === 'structured_conditions')
      return 'Cuando se cumplen ciertas condiciones (datos, acciones, valores)';
    return 'El vendedor decide en base a la conversación';
  };

  const sourceStructuredSlots = useMemo(
    () => (sourceNode ? getNormalizedStructuredSlots(sourceNode) : []),
    [sourceNode]
  );
  const sourceRequiredSlots = useMemo(
    () => sourceStructuredSlots.filter((s) => s.required),
    [sourceStructuredSlots]
  );
  const sourceExposesConditions = Boolean(
    sourceNode &&
      (sourceStructuredSlots.length > 0 ||
        sourceNode.prompt?.trim() ||
        sourceNode.stepsInstructions?.trim())
  );

  const autoSkipRules = edge.autoSkipRules || [];
  const hasRequiredFieldsSkip = autoSkipRules.some((r) => r.kind === 'required_fields_filled');
  const toolsSkipRule = autoSkipRules.find((r) => r.kind === 'tools_used');

  const addAutoSkipRule = (kind: EdgeAutoSkipRule['kind']) => {
    onUpdateEdge(edge.id, (ed) => {
      const prev = ed.autoSkipRules || [];
      if (prev.some((r) => r.kind === kind)) return ed;
      const newRule: EdgeAutoSkipRule =
        kind === 'tools_used'
          ? { id: `skip-${Date.now()}`, kind: 'tools_used', tools: [] }
          : { id: `skip-${Date.now()}`, kind: 'required_fields_filled' };
      return {
        ...ed,
        autoSkipMatch: ed.autoSkipMatch || 'all',
        autoSkipRules: [...prev, newRule],
      };
    });
  };

  const removeAutoSkipRule = (kind: EdgeAutoSkipRule['kind']) => {
    onUpdateEdge(edge.id, (ed) => ({
      ...ed,
      autoSkipRules: (ed.autoSkipRules || []).filter((r) => r.kind !== kind),
    }));
  };

  const toggleToolInSkip = (toolId: string) => {
    const normTarget = normalizeToolId(toolId);
    onUpdateEdge(edge.id, (ed) => ({
      ...ed,
      autoSkipRules: (ed.autoSkipRules || []).map((r) => {
        if (r.kind !== 'tools_used') return r;
        const cur = (r.tools || []).map(normalizeToolId);
        const next = cur.includes(normTarget)
          ? cur.filter((t) => t !== normTarget)
          : [...cur, normTarget];
        return { ...r, tools: next };
      }),
    }));
  };

  const targetDisplayTitle =
    edge.to === '__end__' ? 'Terminar conversación' : targetNode?.title || 'Destino';

  return (
    <div className="fixed inset-0 md:inset-auto md:top-0 md:right-0 md:bottom-0 z-[75] md:z-40 w-full md:max-w-[400px] bg-white md:border-l border-slate-200 shadow-2xl flex flex-col animate-fade-in">
      <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h3 className="text-[15.5px] font-bold text-slate-900 truncate">
            {sourceNode?.title || 'Flujo'}
          </h3>
          <p className="text-[12.5px] text-slate-500 truncate">
            {sourceNode?.title || 'Origen'} → {targetDisplayTitle}
          </p>
        </div>

        <div className="flex items-center gap-1.5 relative shrink-0">
          <button
            type="button"
            onClick={() => setEdgeMenuOpen((v) => !v)}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <IoEllipsisVerticalOutline className="w-4 h-4" />
          </button>
          {edgeMenuOpen && (
            <div className="absolute right-0 top-9 z-40 w-44 rounded-xl border border-slate-200 bg-white shadow-xl py-1">
              <button
                type="button"
                onClick={() => {
                  setEdgeMenuOpen(false);
                  onUpdateEdge(edge.id, (ed) => ({ ...ed, from: ed.to, to: ed.from }));
                  notifyAction('Dirección de la ruta invertida');
                }}
                className="w-full text-left px-3 py-2 text-[12.5px] text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Invertir dirección
              </button>
              <button
                type="button"
                onClick={() => {
                  setEdgeMenuOpen(false);
                  onDeleteEdge(edge.id);
                }}
                className="w-full text-left px-3 py-2 text-[12.5px] text-rose-600 hover:bg-rose-50 cursor-pointer"
              >
                Eliminar ruta
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[12.5px] font-semibold cursor-pointer"
          >
            <IoCheckmarkOutline className="w-3.5 h-3.5" />
            <span>Listo</span>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 pb-8 md:pb-4 space-y-4">
        {isEdgeMissingCondition(edge) && (
          <div className="rounded-xl bg-[#fde68a]/70 border border-amber-300/80 px-3.5 py-3 flex items-start gap-2.5 text-[12.5px] text-[#78350f]">
            <IoWarningOutline className="w-4 h-4 shrink-0 mt-0.5 text-[#92400e]" />
            <span className="leading-snug">
              Esta ruta no tiene condición, así que tu vendedor nunca la va a tomar. Escribe abajo cuándo debería pasar.
            </span>
          </div>
        )}

        <div>
          <label className="block text-[12.5px] font-semibold text-slate-700 mb-1.5">Hacia</label>
          <div className="relative">
            <select
              value={edge.to}
              onChange={(e) => onUpdateEdge(edge.id, (ed) => ({ ...ed, to: e.target.value }))}
              className="w-full appearance-none px-3.5 py-2.5 pr-9 rounded-xl border border-slate-200 bg-white text-[13px] font-medium text-slate-900 outline-none focus:border-[#164e43] cursor-pointer"
            >
              {nodes
                .filter((n) => n.kind !== 'start' && n.id !== edge.from)
                .map((node) => {
                  const hasDupTitle = nodes.filter((x) => x.title === node.title).length > 1;
                  return (
                    <option key={node.id} value={node.id}>
                      {hasDupTitle ? `${node.title} (${node.id})` : node.title}
                    </option>
                  );
                })}
              <option value="__end__">Terminar conversación</option>
            </select>
            <IoChevronDownOutline className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        <div className="relative">
          <label className="block text-[12.5px] font-semibold text-slate-800 mb-1.5">
            ¿Cuándo pasa esta ruta?
          </label>
          <button
            type="button"
            onClick={() => setConditionDropdownOpen((v) => !v)}
            className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border bg-white text-[13px] text-slate-900 text-left cursor-pointer transition-colors ${
              conditionDropdownOpen
                ? 'border-[#164e43] ring-2 ring-[#164e43]/15'
                : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <span className="truncate">{renderConditionTypeLabel(edge.conditionType)}</span>
            <IoChevronDownOutline className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          {conditionDropdownOpen && (
            <div className="absolute left-0 right-0 top-full mt-1.5 rounded-xl border border-slate-200 bg-white shadow-xl py-1.5 z-40">
              {(
                [
                  {
                    id: 'ai_conversation' as FlowConditionType,
                    label: 'El vendedor decide en base a la conversación',
                    recommended: true,
                  },
                  {
                    id: 'all_instructions' as FlowConditionType,
                    label: 'Cuando el agente cumple todas las instrucciones del paso',
                    recommended: false,
                  },
                  {
                    id: 'structured_conditions' as FlowConditionType,
                    label: 'Cuando se cumplen ciertas condiciones (datos, acciones, valores)',
                    recommended: false,
                  },
                ]
              ).map((opt) => {
                const selected = (edge.conditionType || 'ai_conversation') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setConditionDropdownOpen(false);
                      onUpdateEdge(edge.id, (ed) => ({ ...ed, conditionType: opt.id }));
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-[12.5px] cursor-pointer transition-colors ${
                      selected
                        ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span className="leading-snug">{opt.label}</span>
                      {opt.recommended && (
                        <span className="px-2 py-0.5 rounded-full bg-[#164e43]/10 text-[#164e43] text-[10.5px] font-semibold shrink-0">
                          Recomendado
                        </span>
                      )}
                    </div>
                    {selected && <IoCheckmarkOutline className="w-4 h-4 text-[#164e43] shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {(edge.conditionType || 'ai_conversation') === 'ai_conversation' && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <label className="text-[12.5px] font-semibold text-slate-800">Condición</label>
              {!edge.condition?.trim() && <span className="w-2 h-2 rounded-full bg-amber-600" />}
            </div>
            <textarea
              rows={3}
              value={edge.condition}
              onChange={(e) => onUpdateEdge(edge.id, (ed) => ({ ...ed, condition: e.target.value }))}
              placeholder="cuando el cliente ya eligió qué comprar"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-[13px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43] resize-y"
            />
            {!edge.condition?.trim() && (
              <p className="text-[12px] text-[#92400e] leading-snug">
                Esta ruta no tiene ni intención ni una condición automática, así que nunca se activará.
              </p>
            )}
          </div>
        )}

        {edge.conditionType === 'all_instructions' && (
          <div className="rounded-xl border border-[#bbf7d0] bg-[#ecfdf5]/60 p-3.5 text-[12.5px] text-[#164e43] leading-relaxed">
            Maya avanzará automáticamente por esta ruta apenas complete todas las instrucciones definidas en{' '}
            <strong>{sourceNode?.title || 'el paso anterior'}</strong>.
          </div>
        )}

        {edge.conditionType === 'structured_conditions' && (
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-bold text-slate-900">Condiciones</span>
              {sourceExposesConditions && (
                <button
                  type="button"
                  onClick={() => {
                    const newRule: FlowStructuredRule = {
                      id: `rule-${Date.now()}`,
                      field: sourceStructuredSlots[0]?.name || 'Mensaje del cliente',
                      operator: 'contains',
                      value: '',
                    };
                    onUpdateEdge(edge.id, (ed) => ({
                      ...ed,
                      structuredRules: [...(ed.structuredRules || []), newRule],
                    }));
                  }}
                  className="text-[12px] font-semibold text-[#164e43] hover:underline cursor-pointer"
                >
                  + Agregar regla
                </button>
              )}
            </div>

            {!sourceExposesConditions ? (
              <div className="space-y-2.5">
                <p className="text-[12.5px] text-slate-500 leading-relaxed">
                  Este paso aún no expone datos, acciones ni objetivo — configura el paso para habilitar auto-transiciones.
                </p>
                {sourceNode && sourceNode.kind !== 'start' && (
                  <button
                    type="button"
                    onClick={() => onSelectNode(sourceNode.id)}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 hover:border-[#164e43] text-[12px] font-semibold text-[#164e43] cursor-pointer"
                  >
                    Configurar "{sourceNode.title}"
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {(edge.structuredRules || []).length === 0 && (
                  <p className="text-[12px] text-slate-500">
                    Agrega una regla usando los datos recopilados o palabras clave del cliente.
                  </p>
                )}
                {(edge.structuredRules || []).map((rule) => (
                  <div
                    key={rule.id}
                    className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2"
                  >
                    <div className="flex items-center gap-1.5">
                      <select
                        value={rule.field}
                        onChange={(e) =>
                          onUpdateEdge(edge.id, (ed) => ({
                            ...ed,
                            structuredRules: (ed.structuredRules || []).map((r) =>
                              r.id === rule.id ? { ...r, field: e.target.value } : r
                            ),
                          }))
                        }
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[12px]"
                      >
                        {sourceStructuredSlots.map((slot) => (
                          <option key={slot.id} value={slot.name}>
                            Dato: {slot.name}
                          </option>
                        ))}
                        <option value="Mensaje del cliente">Mensaje del cliente</option>
                        <option value="Objetivo cumplido">Objetivo cumplido</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateEdge(edge.id, (ed) => ({
                            ...ed,
                            structuredRules: (ed.structuredRules || []).filter(
                              (r) => r.id !== rule.id
                            ),
                          }))
                        }
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <IoCloseOutline className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={rule.operator}
                        onChange={(e) =>
                          onUpdateEdge(edge.id, (ed) => ({
                            ...ed,
                            structuredRules: (ed.structuredRules || []).map((r) =>
                              r.id === rule.id
                                ? { ...r, operator: e.target.value as FlowStructuredRule['operator'] }
                                : r
                            ),
                          }))
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[12px]"
                      >
                        <option value="contains">Contiene</option>
                        <option value="equals">Es igual a</option>
                        <option value="exists">Existe / definido</option>
                      </select>
                      {rule.operator !== 'exists' && (
                        <input
                          type="text"
                          value={rule.value}
                          onChange={(e) =>
                            onUpdateEdge(edge.id, (ed) => ({
                              ...ed,
                              structuredRules: (ed.structuredRules || []).map((r) =>
                                r.id === rule.id ? { ...r, value: e.target.value } : r
                              ),
                            }))
                          }
                          placeholder="Valor o palabra clave..."
                          className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[12px] outline-none focus:border-[#164e43]"
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div>
          <label className="block text-[12px] font-semibold text-slate-700 mb-1">
            Nota interna de ruta <span className="font-normal text-slate-400">(opcional)</span>
          </label>
          <input
            type="text"
            value={edge.description || ''}
            onChange={(e) =>
              onUpdateEdge(edge.id, (ed) => ({ ...ed, description: e.target.value }))
            }
            placeholder="Ej: Priorizar si el cliente ya indicó su distrito o talla"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-[12.5px] text-slate-800 placeholder:text-slate-400 outline-none focus:border-[#164e43]"
          />
        </div>

        {/* Además, saltar automáticamente en... */}
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[12.5px] font-semibold text-slate-800 leading-snug">
              Además, saltar automáticamente en...
            </p>
            {(hasRequiredFieldsSkip || Boolean(toolsSkipRule)) && (
              <select
                value={edge.autoSkipMatch || 'all'}
                onChange={(e) =>
                  onUpdateEdge(edge.id, (ed) => ({
                    ...ed,
                    autoSkipMatch: e.target.value as 'all' | 'any',
                  }))
                }
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[12px] font-medium text-slate-800 outline-none focus:border-[#164e43] cursor-pointer shrink-0"
              >
                <option value="all">todas las condiciones</option>
                <option value="any">cualquiera de las condiciones</option>
              </select>
            )}
          </div>

          {hasRequiredFieldsSkip && (
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-semibold text-slate-900">
                  Campos requeridos llenados
                </span>
                <button
                  type="button"
                  onClick={() => removeAutoSkipRule('required_fields_filled')}
                  className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </button>
              </div>
              {sourceRequiredSlots.length === 0 ? (
                <p className="text-[11.5px] text-rose-700 leading-snug">
                  Este paso ya no marca datos como requeridos — la condición se cumple de inmediato y el paso saltará al instante, sin capturar datos.
                </p>
              ) : (
                <p className="text-[11.5px] text-slate-500">
                  Se activa cuando el cliente complete:{' '}
                  <span className="font-semibold text-slate-700">
                    {sourceRequiredSlots.map((s) => s.name).join(', ')}
                  </span>
                </p>
              )}
            </div>
          )}

          {toolsSkipRule && (
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-semibold text-slate-900">
                  Herramientas usadas
                </span>
                <button
                  type="button"
                  onClick={() => removeAutoSkipRule('tools_used')}
                  className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </button>
              </div>
              <div className="max-h-24 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-50">
                {AVAILABLE_FLOW_TOOLS.map((tool) => {
                  const active = (toolsSkipRule.tools || []).some(
                    (t) => normalizeToolId(t) === tool.id
                  );
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => toggleToolInSkip(tool.id)}
                      className={`w-full text-left px-2.5 py-1 text-[12px] cursor-pointer transition-colors ${
                        active
                          ? 'bg-slate-200 font-semibold text-slate-900'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {tool.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {!sourceExposesConditions && hasRequiredFieldsSkip && !toolsSkipRule && (
            <p className="text-[11.5px] text-slate-500 leading-snug">
              Este paso aún no expone datos, acciones ni objetivo — configura el paso para habilitar auto-transiciones.
            </p>
          )}

          {(!toolsSkipRule || !hasRequiredFieldsSkip) && (
            <div className="flex flex-wrap gap-2 pt-0.5">
              {!toolsSkipRule && (
                <button
                  type="button"
                  onClick={() => addAutoSkipRule('tools_used')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-slate-200 hover:border-[#164e43] text-[12px] font-medium text-slate-700 hover:text-[#164e43] cursor-pointer"
                >
                  <IoAddOutline className="w-3.5 h-3.5" />
                  <span>Herramientas usadas</span>
                </button>
              )}
              {!hasRequiredFieldsSkip && (
                <button
                  type="button"
                  onClick={() => addAutoSkipRule('required_fields_filled')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-slate-200 hover:border-[#164e43] text-[12px] font-medium text-slate-700 hover:text-[#164e43] cursor-pointer"
                >
                  <IoAddOutline className="w-3.5 h-3.5" />
                  <span>Campos requeridos llenados</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
   3. NODE INSPECTOR DRAWER (SALUDO / CATÁLOGO / CHECKOUT / STANDARD)
   ============================================================================ */

interface NodeInspectorDrawerProps {
  node: FlowNodeItem;
  settings: StoreSettings;
  products: Product[];
  isWide: boolean;
  onToggleWide: () => void;
  onUpdateNode: (nodeId: string, updater: (node: FlowNodeItem) => FlowNodeItem) => void;
  onDuplicateNode: (node: FlowNodeItem) => void;
  onDeleteNode: (nodeId: string) => void;
  onAddGreetingLinkToCatalog: (url: string) => void;
  onNavigateSubTab: (tab: ConfiguracionSubTab) => void;
  onClose: () => void;
}

export const NodeInspectorDrawer: React.FC<NodeInspectorDrawerProps> = ({
  node,
  settings,
  products,
  isWide,
  onToggleWide,
  onUpdateNode,
  onDuplicateNode,
  onDeleteNode,
  onAddGreetingLinkToCatalog,
  onNavigateSubTab,
  onClose,
}) => {
  const [nodeMenuOpen, setNodeMenuOpen] = useState(false);
  const [openHelpTooltip, setOpenHelpTooltip] = useState<string | null>(null);

  // Saludo state
  const [addGreetingMenuOpen, setAddGreetingMenuOpen] = useState(false);
  const [addingLinkInline, setAddingLinkInline] = useState(false);
  const [linkDraft, setLinkDraft] = useState('');
  const greetingFileInputRef = useRef<HTMLInputElement>(null);

  // Shared audio recorder state
  const [recordingFor, setRecordingFor] = useState<'greeting' | 'multimedia' | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Multimedia file input
  const nodeMediaInputRef = useRef<HTMLInputElement>(null);

  // Collapsible optional sections for standard/catalog flows
  const [forceShowSlots, setForceShowSlots] = useState(false);
  const [forceShowRules, setForceShowRules] = useState(false);
  const [forceShowMedia, setForceShowMedia] = useState(false);

  // Product / category search dropdowns inside Reglas automáticas
  const [openRuleSearchId, setOpenRuleSearchId] = useState<string | null>(null);
  const [ruleSearchTerm, setRuleSearchTerm] = useState('');

  // Checkout UI states
  const [previewTab, setPreviewTab] = useState<'contra_entrega' | 'con_adelantado' | 'pago_anticipado'>(
    'contra_entrega'
  );
  const [expandedDeliveryIds, setExpandedDeliveryIds] = useState<Record<string, boolean>>({});
  const [summaryModalOpen, setSummaryModalOpen] = useState(false);
  const [exampleEditing, setExampleEditing] = useState(false);
  const [slotOptionDrafts, setSlotOptionDrafts] = useState<Record<string, string>>({});

  const greetingMode = isGreetingNode(node);
  const catalogMode = isCatalogNode(node);
  const checkoutMode = isCheckoutNode(node);

  const greetingItems = useMemo(() => getNormalizedGreetingItems(node), [node]);
  const structuredSlots = useMemo(() => getNormalizedStructuredSlots(node), [node]);
  const mediaAttachments = useMemo(() => getNormalizedMediaAttachments(node), [node]);
  const autoRules = useMemo(() => node.autoRules || [], [node.autoRules]);
  const productPres: ProductPresentationConfig = useMemo(
    () => normalizeProductPresentation(node.productPresentation),
    [node.productPresentation]
  );

  const storeDeliveries = useMemo(() => extractStoreDeliveries(settings), [settings]);
  const checkoutVariations = useMemo(
    () => getNormalizedCheckoutVariations(node, settings),
    [node, settings]
  );
  const activeVariation: CheckoutVariationConfig =
    checkoutVariations.find((v) => v.id === node.activeCheckoutVariationId) || checkoutVariations[0];

  const categoriesList = useMemo(() => {
    const set = new Set<string>();
    (settings.categoriesFull || []).forEach((c) => c.name && set.add(c.name));
    products.forEach((p) => p.category && set.add(p.category));
    return Array.from(set);
  }, [settings.categoriesFull, products]);

  const presetOriginal = useMemo(() => {
    if (!node.presetKey && !node.id.includes('-')) return null;
    const key = node.presetKey || node.id.split('-')[0];
    return PREARMADO_FLOW_PRESETS.find((p) => p.key === key) || null;
  }, [node.presetKey, node.id]);

  const stepsModifiedFromPreset = Boolean(
    presetOriginal && node.stepsInstructions?.trim() !== presetOriginal.stepsInstructions.trim()
  );

  // ---- Audio Recorder helper ----
  const handleToggleAudioRecording = async (target: 'greeting' | 'multimedia') => {
    if (recordingFor === target) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      } else {
        setRecordingFor(null);
      }
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      // Graceful local audio stub when microphone API isn't available in restricted iframe
      const audioName = `Nota de voz (${new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })})`;
      if (target === 'greeting') {
        const nextItem: GreetingMessageItem = {
          id: `gaudio-${Date.now()}`,
          kind: 'audio',
          name: audioName,
          durationSec: 4,
        };
        onUpdateNode(node.id, (n) => ({
          ...n,
          greetingItems: [...getNormalizedGreetingItems(n), nextItem],
          messages: [...n.messages, `[Audio: ${audioName}]`],
        }));
      } else {
        const nextMedia: NodeMediaItem = {
          id: `maudio-${Date.now()}`,
          name: audioName,
          kind: 'audio',
          durationSec: 4,
        };
        onUpdateNode(node.id, (n) => ({
          ...n,
          mediaAttachments: [...getNormalizedMediaAttachments(n), nextMedia],
          mediaItems: [...n.mediaItems, audioName],
        }));
      }
      notifyAction('Audio adjuntado al flujo', 'success');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      const startedAt = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const dur = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : undefined;
          const label = `Audio ${dur}s`;
          if (target === 'greeting') {
            const item: GreetingMessageItem = {
              id: `gaudio-${Date.now()}`,
              kind: 'audio',
              name: label,
              dataUrl,
              mimeType: 'audio/webm',
              durationSec: dur,
            };
            onUpdateNode(node.id, (n) => ({
              ...n,
              greetingItems: [...getNormalizedGreetingItems(n), item],
              messages: [...n.messages, `[Audio ${dur}s]`],
            }));
          } else {
            const media: NodeMediaItem = {
              id: `maudio-${Date.now()}`,
              name: label,
              kind: 'audio',
              dataUrl,
              mimeType: 'audio/webm',
              durationSec: dur,
            };
            onUpdateNode(node.id, (n) => ({
              ...n,
              mediaAttachments: [...getNormalizedMediaAttachments(n), media],
              mediaItems: [...n.mediaItems, label],
            }));
          }
          setRecordingFor(null);
          notifyAction('Nota de voz guardada', 'success');
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingFor(target);
    } catch {
      setRecordingFor(null);
      notifyAction('No se pudo acceder al micrófono. Revisa los permisos del navegador.', 'error');
    }
  };

  // ---- File Upload handlers ----
  const handleGreetingFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files).slice(0, 3);
    list.forEach((file) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : undefined;
        const kind: GreetingMessageItem['kind'] = file.type.startsWith('audio/') ? 'audio' : 'media';
        const newItem: GreetingMessageItem = {
          id: `gfile-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind,
          name: file.name,
          mimeType: file.type,
          dataUrl,
        };
        onUpdateNode(node.id, (n) => ({
          ...n,
          greetingItems: [...getNormalizedGreetingItems(n), newItem],
          messages: [...n.messages, file.name],
        }));
      };
      reader.readAsDataURL(file);
    });
    setAddGreetingMenuOpen(false);
    notifyAction(`${list.length} archivo(s) agregado(s) al saludo`, 'success');
  };

  const handleNodeMediaUpload = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files).slice(0, 5);
    list.forEach((file) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : undefined;
        const kind: NodeMediaItem['kind'] = file.type.includes('pdf')
          ? 'pdf'
          : file.type.startsWith('video/')
            ? 'video'
            : file.type.startsWith('audio/')
              ? 'audio'
              : 'image';
        const item: NodeMediaItem = {
          id: `nmedia-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          kind,
          mimeType: file.type,
          sizeLabel: `${Math.max(1, Math.round(file.size / 1024))} KB`,
          dataUrl,
        };
        onUpdateNode(node.id, (n) => ({
          ...n,
          mediaAttachments: [...getNormalizedMediaAttachments(n), item],
          mediaItems: [...n.mediaItems, file.name],
        }));
      };
      reader.readAsDataURL(file);
    });
    notifyAction('Archivo multimedia adjuntado al flujo', 'success');
  };

  // ---- Checkout helpers ----
  const updateActiveVariation = (updater: (v: CheckoutVariationConfig) => CheckoutVariationConfig) => {
    onUpdateNode(node.id, (n) => {
      const list = getNormalizedCheckoutVariations(n, settings);
      const activeId = n.activeCheckoutVariationId || list[0].id;
      return {
        ...n,
        checkoutVariations: list.map((v) => (v.id === activeId ? updater(v) : v)),
        activeCheckoutVariationId: activeId,
      };
    });
  };

  const moveDeliveryToVariation = (deliveryId: string, targetVarId: string) => {
    const bareId = deliveryId.includes('::') ? deliveryId.split('::')[1] : deliveryId;
    const matchesDelivery = (id: string) => id === deliveryId || id === bareId;

    if (targetVarId === '__new__') {
      const customIdx = checkoutVariations.filter((v) => !v.isSystem).length + 1;
      const newVarId = `var-custom-${Date.now()}`;
      const newVar: CheckoutVariationConfig = {
        id: newVarId,
        name: `Variación ${customIdx}`,
        isSystem: false,
        assignedDeliveryIds: [deliveryId],
        onlinePaymentEnabled: false,
        paymentTimeoutValue: 1,
        paymentTimeoutUnit: 'Horas',
        orderSummaryTemplate: DEFAULT_ORDER_SUMMARY_TEMPLATE,
        responseExample: '',
      };
      onUpdateNode(node.id, (n) => {
        const list = getNormalizedCheckoutVariations(n, settings).map((v) => ({
          ...v,
          assignedDeliveryIds: v.assignedDeliveryIds.filter((id) => !matchesDelivery(id)),
        }));
        return {
          ...n,
          checkoutVariations: [...list, newVar],
          activeCheckoutVariationId: newVarId,
        };
      });
      notifyAction(`Modalidad movida a "${newVar.name}"`, 'success');
      return;
    }

    onUpdateNode(node.id, (n) => {
      const list = getNormalizedCheckoutVariations(n, settings).map((v) => {
        const without = v.assignedDeliveryIds.filter((id) => !matchesDelivery(id));
        return v.id === targetVarId
          ? { ...v, assignedDeliveryIds: [...without, deliveryId] }
          : { ...v, assignedDeliveryIds: without };
      });
      return {
        ...n,
        checkoutVariations: list,
      };
    });
    notifyAction('Modalidad de envío reasignada', 'info');
  };

  // ---- Structured Slots helper ----
  const syncStructuredSlots = (nextSlots: StructuredDataSlot[]) => {
    onUpdateNode(node.id, (n) => ({
      ...n,
      structuredSlots: nextSlots,
      dataSlots: nextSlots.map((s) => s.name),
    }));
  };

  const showSlotsSection = forceShowSlots || structuredSlots.length > 0;
  const showRulesSection = forceShowRules || autoRules.length > 0;
  const showMediaSection = forceShowMedia || mediaAttachments.length > 0;

  return (
    <div
      className={`fixed inset-0 md:inset-auto md:top-0 md:right-0 md:bottom-0 z-[75] md:z-40 w-full ${
        isWide ? 'md:max-w-[520px]' : 'md:max-w-[410px]'
      } bg-white md:border-l border-slate-200 shadow-2xl flex flex-col animate-fade-in transition-all`}
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
        {greetingMode ? (
          <h3 className="text-[15.5px] font-bold text-slate-900 truncate flex-1">
            {node.title}
          </h3>
        ) : (
          <input
            type="text"
            value={node.title}
            onChange={(e) =>
              onUpdateNode(node.id, (n) => ({ ...n, title: e.target.value }))
            }
            className="text-[15.5px] font-bold text-slate-900 outline-none bg-transparent min-w-0 flex-1"
          />
        )}

        <div className="flex items-center gap-1 relative shrink-0">
          <span className="w-2 h-2 rounded-full bg-amber-500 mr-1" title="Cambios en borrador" />
          <button
            type="button"
            onClick={onToggleWide}
            title={isWide ? 'Vista compacta' : 'Ampliar panel'}
            className="hidden md:inline-flex p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
          >
            <svg
              className="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M14 4v16" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => setNodeMenuOpen((v) => !v)}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <IoEllipsisVerticalOutline className="w-4 h-4" />
          </button>
          {nodeMenuOpen && (
            <div className="absolute right-0 top-9 z-40 w-44 rounded-xl border border-slate-200 bg-white shadow-xl py-1">
              <button
                type="button"
                onClick={() => {
                  setNodeMenuOpen(false);
                  onUpdateNode(node.id, (n) => ({ ...n, active: !n.active }));
                }}
                className="w-full text-left px-3 py-2 text-[12.5px] text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {node.active ? 'Desactivar' : 'Activar'}
              </button>
              {!greetingMode && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setNodeMenuOpen(false);
                      onDuplicateNode(node);
                    }}
                    className="w-full text-left px-3 py-2 text-[12.5px] text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Duplicar flujo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNodeMenuOpen(false);
                      onDeleteNode(node.id);
                    }}
                    className="w-full text-left px-3 py-2 text-[12.5px] text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    Eliminar flujo
                  </button>
                </>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[12.5px] font-semibold cursor-pointer"
          >
            <IoCheckmarkOutline className="w-3.5 h-3.5" />
            <span>Listo</span>
          </button>
        </div>
      </div>

      {/* Sticky Variation Tabs for Checkout */}
      {checkoutMode && (
        <div className="shrink-0 border-b border-slate-100 px-4 py-2.5 bg-white space-y-1.5">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {checkoutVariations.map((v) => {
              const isActiveTab = v.id === activeVariation.id;
              const count =
                storeDeliveries.length > 0
                  ? storeDeliveries.filter((d) =>
                      isDeliveryAssignedToVariation(v.assignedDeliveryIds, d)
                    ).length
                  : v.assignedDeliveryIds.length;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() =>
                    onUpdateNode(node.id, (n) => ({
                      ...n,
                      activeCheckoutVariationId: v.id,
                    }))
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[12px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    isActiveTab
                      ? 'bg-[#ecfdf5]/50 border-[#164e43] text-[#164e43]'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span>{v.name}</span>
                  {count === 0 ? (
                    <span className="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[10px] font-semibold">
                      Inactiva
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500 font-medium">
                      {count} {count === 1 ? 'tipo' : 'tipos'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {!activeVariation.isSystem && (
            <button
              type="button"
              onClick={() => {
                const fallbackId = checkoutVariations[0].id;
                const orphanIds = activeVariation.assignedDeliveryIds;
                onUpdateNode(node.id, (n) => ({
                  ...n,
                  checkoutVariations: checkoutVariations
                    .filter((v) => v.id !== activeVariation.id)
                    .map((v, idx) =>
                      idx === 0
                        ? {
                            ...v,
                            assignedDeliveryIds: Array.from(
                              new Set([...v.assignedDeliveryIds, ...orphanIds])
                            ),
                          }
                        : v
                    ),
                  activeCheckoutVariationId: fallbackId,
                }));
                notifyAction('Variación eliminada');
              }}
              className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-rose-600 hover:underline cursor-pointer"
            >
              <IoTrashOutline className="w-3.5 h-3.5" />
              <span>Eliminar variación</span>
            </button>
          )}
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 pb-8 md:pb-4 space-y-4">
        {/* ================================================================
            VARIANT A: SALUDO INSPECTOR
           ================================================================ */}
        {greetingMode ? (
          <>
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5">
                <label className="text-[13px] font-bold text-slate-800">
                  Mensajes del saludo
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setOpenHelpTooltip((v) => (v === 'saludo_msgs' ? null : 'saludo_msgs'))
                  }
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <IoHelpCircleOutline className="w-4 h-4" />
                </button>
              </div>
              {openHelpTooltip === 'saludo_msgs' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                  Estos bloques se envían al recibir el primer mensaje del cliente. Puedes combinar texto, fotos/PDF, audios o un enlace a tu catálogo visual.
                </div>
              )}

              {/* Bordered multi-block container */}
              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden divide-y divide-slate-100">
                {greetingItems.map((item, idx) => {
                  const moveGreetingItem = (dir: -1 | 1) => {
                    const targetIdx = idx + dir;
                    if (targetIdx < 0 || targetIdx >= greetingItems.length) return;
                    const copy = [...greetingItems];
                    [copy[idx], copy[targetIdx]] = [copy[targetIdx], copy[idx]];
                    onUpdateNode(node.id, (n) => ({
                      ...n,
                      greetingItems: copy,
                      messages: copy
                        .map((x) => x.text || x.url || x.name || '')
                        .filter(Boolean),
                    }));
                  };
                  const deleteGreetingItem = () => {
                    const next = greetingItems.filter((g) => g.id !== item.id);
                    onUpdateNode(node.id, (n) => ({
                      ...n,
                      greetingItems: next,
                      messages: next
                        .map((x) => x.text || x.url || x.name || '')
                        .filter(Boolean),
                    }));
                  };

                  return (
                    <div key={item.id} className="p-3 relative group">
                      {item.kind === 'text' ? (
                        <div className="flex items-stretch gap-2">
                          <textarea
                            rows={3}
                            value={item.text || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              const next = greetingItems.map((g) =>
                                g.id === item.id ? { ...g, text: val } : g
                              );
                              onUpdateNode(node.id, (n) => ({
                                ...n,
                                greetingItems: next,
                                messages: next
                                  .map((x) => x.text || x.url || x.name || '')
                                  .filter(Boolean),
                              }));
                            }}
                            placeholder="¡Bienvenido/a! Hoy estaré a cargo de tu atención. ¿Qué producto estás buscando?"
                            className="flex-1 min-w-0 text-[13px] text-slate-900 outline-none bg-transparent resize-y leading-relaxed rounded-xl border border-slate-100 px-3 py-2 focus:border-[#164e43]"
                          />
                          {greetingItems.length > 1 && (
                            <div className="flex flex-col items-center justify-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveGreetingItem(-1)}
                                title="Subir"
                                className="px-1.5 py-0.5 text-[11px] text-slate-400 hover:text-slate-800 disabled:opacity-25 cursor-pointer"
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                disabled={idx === greetingItems.length - 1}
                                onClick={() => moveGreetingItem(1)}
                                title="Bajar"
                                className="px-1.5 py-0.5 text-[11px] text-slate-400 hover:text-slate-800 disabled:opacity-25 cursor-pointer"
                              >
                                ↓
                              </button>
                              <button
                                type="button"
                                onClick={deleteGreetingItem}
                                title="Eliminar"
                                className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <IoTrashOutline className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      ) : item.kind === 'link' ? (
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <span className="w-10 h-10 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
                              <IoLinkOutline className="w-4 h-4" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <span className="inline-block px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold">
                                Enlace
                              </span>
                              <p className="text-[12.5px] text-slate-600 truncate mt-0.5">
                                {item.url}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {greetingItems.length > 1 && (
                              <div className="flex flex-col items-center">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveGreetingItem(-1)}
                                  className="px-1.5 py-0.5 text-[11px] text-slate-400 hover:text-slate-800 disabled:opacity-25 cursor-pointer"
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === greetingItems.length - 1}
                                  onClick={() => moveGreetingItem(1)}
                                  className="px-1.5 py-0.5 text-[11px] text-slate-400 hover:text-slate-800 disabled:opacity-25 cursor-pointer"
                                >
                                  ↓
                                </button>
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={deleteGreetingItem}
                              className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <IoTrashOutline className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            {item.kind === 'audio' ? (
                              <div className="flex-1 min-w-0 space-y-1">
                                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#164e43]">
                                  <IoMicOutline className="w-3.5 h-3.5" />
                                  <span className="truncate">{item.name || 'Nota de voz'}</span>
                                </div>
                                {item.dataUrl && (
                                  <audio controls src={item.dataUrl} className="w-full h-7" />
                                )}
                              </div>
                            ) : (
                              <>
                                {item.dataUrl && item.mimeType?.startsWith('image/') ? (
                                  <img
                                    src={item.dataUrl}
                                    alt={item.name}
                                    className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                                  />
                                ) : (
                                  <span className="w-9 h-9 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                                    <IoDocumentTextOutline className="w-4 h-4" />
                                  </span>
                                )}
                                <span className="text-[12.5px] font-medium text-slate-700 truncate">
                                  {item.name}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {greetingItems.length > 1 && (
                              <div className="flex flex-col items-center">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveGreetingItem(-1)}
                                  className="px-1.5 py-0.5 text-[11px] text-slate-400 hover:text-slate-800 disabled:opacity-25 cursor-pointer"
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === greetingItems.length - 1}
                                  onClick={() => moveGreetingItem(1)}
                                  className="px-1.5 py-0.5 text-[11px] text-slate-400 hover:text-slate-800 disabled:opacity-25 cursor-pointer"
                                >
                                  ↓
                                </button>
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={deleteGreetingItem}
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                            >
                              <IoTrashOutline className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Hidden file input for greeting media */}
              <input
                ref={greetingFileInputRef}
                type="file"
                multiple
                accept="image/*,video/*,audio/*,.pdf"
                className="hidden"
                onChange={(e) => {
                  handleGreetingFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />

              {/* Controls: Inline link form (when open) + Grabar audio + Agregar mensaje */}
              <div className="space-y-2 relative">
                {addingLinkInline && (
                  <div className="space-y-2">
                    <input
                      type="url"
                      autoFocus
                      value={linkDraft}
                      onChange={(e) => setLinkDraft(e.target.value)}
                      placeholder="Ej: tutienda.com/catalogo"
                      className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#164e43] bg-white text-[13px] text-slate-900 placeholder:text-slate-400 outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const clean = linkDraft.trim();
                          if (!clean) return;
                          const normalizedUrl = /^https?:\/\//i.test(clean)
                            ? clean
                            : `https://${clean}`;
                          const newItem: GreetingMessageItem = {
                            id: `glink-${Date.now()}`,
                            kind: 'link',
                            url: normalizedUrl,
                            text: normalizedUrl,
                          };
                          onUpdateNode(node.id, (n) => ({
                            ...n,
                            greetingItems: [...getNormalizedGreetingItems(n), newItem],
                            messages: [...n.messages, normalizedUrl],
                          }));
                          onAddGreetingLinkToCatalog(normalizedUrl);
                          setLinkDraft('');
                          setAddingLinkInline(false);
                          notifyAction('Enlace agregado al saludo y al Catálogo visual', 'success');
                        }}
                        className="flex-1 py-2.5 px-4 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer"
                      >
                        Agregar enlace
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAddingLinkInline(false);
                          setLinkDraft('');
                        }}
                        className="px-3 py-2 text-[13px] font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-col items-start gap-2">
                  <button
                    type="button"
                    onClick={() => void handleToggleAudioRecording('greeting')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-[12.5px] font-semibold cursor-pointer transition-colors ${
                      recordingFor === 'greeting'
                        ? 'border-rose-400 bg-rose-50 text-rose-700 animate-pulse'
                        : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <IoMicOutline className="w-4 h-4 text-slate-400" />
                    <span>
                      {recordingFor === 'greeting' ? 'Detener grabación' : 'Grabar audio'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAddGreetingMenuOpen((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-[12.5px] font-semibold cursor-pointer transition-colors ${
                      addGreetingMenuOpen
                        ? 'border-[#164e43] bg-[#ecfdf5]/60 text-[#164e43]'
                        : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <IoAddOutline className="w-4 h-4" />
                    <span>Agregar mensaje</span>
                  </button>
                </div>

                {addGreetingMenuOpen && (
                  <div className="w-full rounded-2xl border border-slate-200 bg-white shadow-xl p-1.5 space-y-1 animate-scale-in">
                    <button
                      type="button"
                      onClick={() => greetingFileInputRef.current?.click()}
                      className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-slate-50 flex items-start gap-2.5 cursor-pointer"
                    >
                      <IoImageOutline className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                      <div>
                        <p className="text-[12.5px] font-semibold text-slate-800">
                          Foto o archivo
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Imágenes, video, audio o PDF · máximo 3 archivos
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddGreetingMenuOpen(false);
                        setAddingLinkInline(true);
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-slate-50 flex items-start gap-2.5 cursor-pointer"
                    >
                      <IoLinkOutline className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                      <div>
                        <p className="text-[12.5px] font-semibold text-slate-800">Enlace</p>
                        <p className="text-[11px] text-slate-400">
                          Catálogo o tienda. También queda en Catálogo visual.
                        </p>
                      </div>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Cómo se envía (3 radio options - description only on selected) */}
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center gap-1.5">
                <label className="text-[13px] font-bold text-slate-800">Cómo se envía</label>
                <button
                  type="button"
                  onClick={() =>
                    setOpenHelpTooltip((v) => (v === 'como_envia' ? null : 'como_envia'))
                  }
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <IoHelpCircleOutline className="w-4 h-4" />
                </button>
              </div>
              {openHelpTooltip === 'como_envia' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                  Elige si Maya debe copiar tu saludo palabra por palabra o adaptarlo al mensaje del cliente.
                </div>
              )}

              <div className="space-y-2">
                {(
                  [
                    {
                      id: 'exact_no_reply' as GreetingSendMode,
                      title: 'Exacto, sin responder',
                      desc: 'Si preguntó algo, responde cuando vuelva a escribir.',
                    },
                    {
                      id: 'exact_and_reply' as GreetingSendMode,
                      title: 'Exacto y responde la pregunta',
                      desc: 'Manda tu saludo y responde lo que preguntó.',
                    },
                    {
                      id: 'adapted' as GreetingSendMode,
                      title: 'Adaptado por tu vendedor',
                      desc: 'Lo dice con sus palabras, según lo que escribió.',
                    },
                  ]
                ).map((opt) => {
                  const selected = (node.greetingSendMode || 'adapted') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateNode(node.id, (n) => ({ ...n, greetingSendMode: opt.id }))
                      }
                      className="w-full text-left flex items-start gap-2.5 py-1.5 cursor-pointer group"
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                          selected ? 'border-[#164e43]' : 'border-slate-300 group-hover:border-slate-400'
                        }`}
                      >
                        {selected && <span className="w-2 h-2 rounded-full bg-[#164e43]" />}
                      </span>
                      <div>
                        <p className="text-[13px] font-semibold text-slate-900">{opt.title}</p>
                        {selected && (
                          <p className="text-[12px] text-slate-500 leading-snug mt-0.5">{opt.desc}</p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mensaje si algo falla */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center gap-1.5">
                <label className="text-[13px] font-bold text-slate-800">
                  Mensaje si algo falla
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setOpenHelpTooltip((v) => (v === 'saludo_falla' ? null : 'saludo_falla'))
                  }
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <IoHelpCircleOutline className="w-4 h-4" />
                </button>
              </div>
              {openHelpTooltip === 'saludo_falla' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                  Respuesta de respaldo si falla la conexión con el modelo o hay un error temporal al saludar.
                </div>
              )}
              <textarea
                rows={3}
                value={node.greetingFallbackMessage || ''}
                onChange={(e) =>
                  onUpdateNode(node.id, (n) => ({
                    ...n,
                    greetingFallbackMessage: e.target.value,
                  }))
                }
                placeholder="Hola, gracias por escribirnos. ¿Me confirmas por favor qué producto te interesa?"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-[12.5px] text-slate-800 placeholder:text-slate-400 outline-none focus:border-[#164e43] resize-y"
              />
            </div>
          </>
        ) : checkoutMode ? (
          /* ================================================================
             VARIANT B: CARRITO Y CHECKOUT INSPECTOR
             ================================================================ */
          <>
            {/* Objetivo + Accesible */}
            <div className="space-y-3">
              <div>
                <div className="flex items-center gap-1.5 mb-1.5">
                  <label className="text-[12.5px] font-semibold text-slate-700">Objetivo</label>
                  <button
                    type="button"
                    onClick={() =>
                      setOpenHelpTooltip((v) =>
                        v === 'checkout_objetivo' ? null : 'checkout_objetivo'
                      )
                    }
                    className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <IoHelpCircleOutline className="w-4 h-4" />
                  </button>
                </div>
                {openHelpTooltip === 'checkout_objetivo' && (
                  <div className="mb-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                    Define qué debe confirmar Maya antes de crear el pedido (carrito, envío, cobro y resumen).
                  </div>
                )}
                <textarea
                  rows={3}
                  value={node.prompt}
                  onChange={(e) =>
                    onUpdateNode(node.id, (n) => ({ ...n, prompt: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-[12.5px] text-slate-800 outline-none focus:border-[#164e43] resize-y"
                />
              </div>

              <div className="flex items-center justify-between gap-3 py-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[12.5px] font-semibold text-slate-700">
                    Accesible desde cualquier punto
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setOpenHelpTooltip((v) =>
                        v === 'checkout_accesible' ? null : 'checkout_accesible'
                      )
                    }
                    className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <IoHelpCircleOutline className="w-4 h-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateNode(node.id, (n) => ({
                      ...n,
                      accessibleFromAnywhere: !n.accessibleFromAnywhere,
                    }))
                  }
                  className={`w-10 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                    node.accessibleFromAnywhere ? 'bg-[#164e43]' : 'bg-slate-200'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                      node.accessibleFromAnywhere ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
              {openHelpTooltip === 'checkout_accesible' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                  Permite que el cliente pase directo al checkout apenas diga que quiere comprar o pagar, desde cualquier paso.
                </div>
              )}
              {node.accessibleFromAnywhere && (
                <div>
                  <label className="block text-[12px] font-medium text-slate-600 mb-1">
                    ¿Cuándo debería el cliente poder saltar aquí?
                  </label>
                  <textarea
                    rows={2}
                    value={node.accessibleCondition || ''}
                    onChange={(e) =>
                      onUpdateNode(node.id, (n) => ({
                        ...n,
                        accessibleCondition: e.target.value,
                      }))
                    }
                    placeholder={`El cliente pide explícitamente ir a "${node.title}".`}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-[12px] text-slate-800 outline-none focus:border-[#164e43]"
                  />
                </div>
              )}
            </div>

            {/* Cómo cobras */}
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <h4 className="text-[13px] font-bold text-slate-900">Cómo cobras</h4>
              {(() => {
                const assigned = storeDeliveries.filter((d) =>
                  isDeliveryAssignedToVariation(activeVariation.assignedDeliveryIds, d)
                );
                if (assigned.length === 0) {
                  return (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[12px] text-slate-500">
                      Esta variación no tiene envíos asignados.
                    </div>
                  );
                }
                return (
                  <div className="space-y-3">
                    <div className="space-y-1.5 text-[12.5px]">
                      {assigned.map((d) => {
                        const modeText =
                          d.paymentCollectionMode === 'collect_on_delivery'
                            ? 'Contra entrega'
                            : d.paymentCollectionMode === 'partial_advance'
                              ? `Pago parcial · adelanto · ${d.advancePercentage}%`
                              : d.paymentCollectionMode === 'prepaid'
                                ? 'Pago completo por adelantado'
                                : 'Según formas de pago';
                        return (
                          <div key={d.id} className="flex items-center justify-between gap-2">
                            <span className="text-slate-700 truncate">
                              {d.zoneName} · {d.deliveryName}
                            </span>
                            <span className="text-slate-900 font-semibold whitespace-nowrap">
                              {modeText}
                            </span>
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => onNavigateSubTab('envios-plazos')}
                        className="text-[12px] font-medium text-[#164e43] underline underline-offset-2 hover:text-[#123e35] cursor-pointer pt-0.5 block"
                      >
                        Editar envíos y condiciones del adelanto
                      </button>
                    </div>

                    {assigned.map((d) => {
                      const isExpanded = Boolean(expandedDeliveryIds[d.id]);
                      const isCod = d.paymentCollectionMode === 'collect_on_delivery';
                      return (
                        <div
                          key={d.id}
                          className="rounded-xl border border-slate-200 bg-white overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedDeliveryIds((prev) => ({
                                ...prev,
                                [d.id]: !isExpanded,
                              }))
                            }
                            className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50/70 cursor-pointer"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <IoChevronDownOutline
                                className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                                  isExpanded ? 'rotate-0' : '-rotate-90'
                                }`}
                              />
                              <span className="text-[13px] font-bold text-slate-900 truncate">
                                {d.deliveryName}
                              </span>
                            </div>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold shrink-0 ${
                                isCod
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200/70'
                                  : 'bg-[#ecfdf5] text-[#164e43] border border-[#bbf7d0]'
                              }`}
                            >
                              <IoCardOutline className="w-3 h-3" />
                              <span>{isCod ? 'Contra entrega' : 'Pago adelantado'}</span>
                            </span>
                          </button>
                          {isExpanded && (
                            <div className="px-3 pb-3 pt-1.5 border-t border-slate-100 space-y-2.5 text-[12px]">
                              <div className="flex items-center gap-1.5 text-slate-500">
                                <IoLocationOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span>Zonas: {d.zoneName}</span>
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <select
                                  value=""
                                  onChange={(e) => {
                                    if (e.target.value) moveDeliveryToVariation(d.id, e.target.value);
                                  }}
                                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[12px] text-slate-700 outline-none focus:border-[#164e43] cursor-pointer"
                                >
                                  <option value="">Mover a...</option>
                                  {checkoutVariations
                                    .filter((v) => v.id !== activeVariation.id)
                                    .map((v) => (
                                      <option key={v.id} value={v.id}>
                                        {v.name}
                                      </option>
                                    ))}
                                  <option value="__new__">Nueva variación...</option>
                                </select>
                                <button
                                  type="button"
                                  onClick={() => onNavigateSubTab('envios-plazos')}
                                  className="inline-flex items-center gap-1 text-[#164e43] font-semibold hover:underline cursor-pointer shrink-0"
                                >
                                  <IoOpenOutline className="w-3 h-3" />
                                  <span>Editar en Envíos</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            {/* Pagos en línea */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center gap-1.5">
                <span className="text-[13px] font-bold text-slate-900">
                  Pagos en línea en este flujo
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setOpenHelpTooltip((v) =>
                      v === 'checkout_online_pay' ? null : 'checkout_online_pay'
                    )
                  }
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <IoHelpCircleOutline className="w-4 h-4" />
                </button>
              </div>
              {openHelpTooltip === 'checkout_online_pay' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                  Si está activo y tienes Mercado Pago conectado, Maya generará y enviará automáticamente el enlace de cobro para esta variación.
                </div>
              )}
              <label className="py-1 flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={activeVariation.onlinePaymentEnabled}
                  onChange={(e) =>
                    updateActiveVariation((v) => ({
                      ...v,
                      onlinePaymentEnabled: e.target.checked,
                    }))
                  }
                  className="mt-0.5 w-4 h-4 rounded accent-[#164e43] cursor-pointer"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-slate-900">Pago en línea</p>
                  <p className="text-[12px] text-slate-500">
                    {settings.paymentConfig?.mercadoPagoConnected ? (
                      'Mercado Pago conectado y disponible'
                    ) : (
                      <>
                        Cuenta sin conexión ·{' '}
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.preventDefault();
                            onNavigateSubTab('metodos-pago');
                          }}
                          className="text-[#164e43] underline underline-offset-2 font-medium hover:text-[#123e35] cursor-pointer"
                        >
                          Conectar cuenta
                        </button>
                      </>
                    )}
                  </p>
                </div>
              </label>
            </div>

            {/* Tiempo para que el cliente pague */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <label className="block text-[13px] font-bold text-slate-900">
                Tiempo para que el cliente pague
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={activeVariation.paymentTimeoutValue}
                  onChange={(e) =>
                    updateActiveVariation((v) => ({
                      ...v,
                      paymentTimeoutValue: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-[13px] text-slate-900 outline-none focus:border-[#164e43] focus:bg-white"
                />
                <select
                  value={activeVariation.paymentTimeoutUnit}
                  onChange={(e) =>
                    updateActiveVariation((v) => ({
                      ...v,
                      paymentTimeoutUnit: e.target.value as CheckoutVariationConfig['paymentTimeoutUnit'],
                    }))
                  }
                  className="w-28 px-3 py-2 rounded-xl border border-slate-200 bg-white text-[13px] text-slate-800 outline-none focus:border-[#164e43] cursor-pointer shrink-0"
                >
                  <option value="Minutos">Minutos</option>
                  <option value="Horas">Horas</option>
                  <option value="Días">Días</option>
                </select>
              </div>
              <p className="text-[11.5px] text-slate-500 leading-snug">
                Durante este tiempo guardamos el precio y el stock para el cliente. Los cambios aplican solo a pedidos nuevos.
              </p>
            </div>

            {/* Resumen del pedido + Vista previa */}
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[13px] font-bold text-slate-900">Resumen del pedido</span>
                  <button
                    type="button"
                    onClick={() =>
                      setOpenHelpTooltip((v) =>
                        v === 'checkout_summary' ? null : 'checkout_summary'
                      )
                    }
                    className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <IoHelpCircleOutline className="w-4 h-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setSummaryModalOpen(true)}
                  className="px-3 py-1 rounded-xl border border-slate-200 hover:border-[#164e43] text-[12px] font-semibold text-slate-700 hover:text-[#164e43] cursor-pointer"
                >
                  Editar
                </button>
              </div>
              {openHelpTooltip === 'checkout_summary' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                  Es el mensaje exacto que Maya enviará al cliente al crear su pedido. Haz clic en Editar para personalizar textos y variables dinámicas.
                </div>
              )}

              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[12px] font-medium text-slate-500 mr-1">Vista previa</span>
                  {(
                    [
                      ['contra_entrega', 'Contra entrega'],
                      ['con_adelantado', 'Con adelantado'],
                      ['pago_anticipado', 'Pago anticipado'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setPreviewTab(id)}
                      className={`py-1.5 px-2.5 rounded-xl border text-[11.5px] font-semibold cursor-pointer transition-colors ${
                        previewTab === id
                          ? 'bg-[#ecfdf5] border-[#bbf7d0] text-[#164e43]'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {(() => {
                  const sym =
                    settings.currency === 'USD'
                      ? '$'
                      : settings.currency === 'EUR'
                      ? '€'
                      : 'S/';
                  const p1 = products[0];
                  const p2 = products[1];
                  const p1Price = p1?.price ?? 18;
                  const p2Price = p2?.price ?? 4;
                  const shipCost = storeDeliveries[0]?.price ?? 5;
                  const subtotal = p1Price * 2 + p2Price;
                  const total = subtotal + shipCost;
                  const advPct =
                    storeDeliveries.find((d) => d.paymentCollectionMode === 'partial_advance')
                      ?.advancePercentage || 50;
                  const advAmt = Math.round((total * advPct) / 100);
                  const balance = total - advAmt;
                  const validityLabel = `${activeVariation.paymentTimeoutValue} ${activeVariation.paymentTimeoutUnit.toLowerCase()}`;
                  const payMethodPreview =
                    previewTab === 'contra_entrega'
                      ? 'Contra entrega (Efectivo / Yape)'
                      : previewTab === 'con_adelantado'
                        ? `Adelanto (${advPct}%: ${sym}${advAmt.toFixed(2)}, saldo: ${sym}${balance.toFixed(2)})`
                        : 'Pago completo anticipado';

                  const rawTpl = activeVariation.orderSummaryTemplate?.trim();
                  const isCustomTpl = Boolean(rawTpl && rawTpl !== DEFAULT_ORDER_SUMMARY_TEMPLATE.trim());

                  if (isCustomTpl && rawTpl) {
                    const renderedPreview = rawTpl
                      .replace(/\{\{\s*productos\s*\}\}/gi, `• 2 × ${p1?.name || 'Polo de algodón'} — ${sym}${p1Price.toFixed(2)} c/u\n• 1 × ${p2?.name || 'Gorra bordada'} — ${sym}${p2Price.toFixed(2)}`)
                      .replace(/\{\{\s*modalidad\s*\}\}/gi, storeDeliveries[0]?.deliveryName || 'Recíbelo Mañana')
                      .replace(/\{\{\s*envio\s*\}\}/gi, `${sym}${shipCost.toFixed(2)}`)
                      .replace(/\{\{\s*subtotal\s*\}\}/gi, `${sym}${subtotal.toFixed(2)}`)
                      .replace(/\{\{\s*descuento\s*\}\}/gi, `${sym}0.00`)
                      .replace(/\{\{\s*total\s*\}\}/gi, `${sym}${total.toFixed(2)}`)
                      .replace(/\{\{\s*contacto\s*\}\}/gi, 'Ana Torres · 987654321')
                      .replace(/\{\{\s*direccion\s*\}\}/gi, 'Av. Larco 345, Miraflores')
                      .replace(/\{\{\s*metodo_pago\s*\}\}/gi, payMethodPreview)
                      .replace(/\{\{\s*validez\s*\}\}/gi, validityLabel);
                    return (
                      <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-2 text-[12.5px] text-slate-700">
                        <p className="text-[12.5px] font-bold text-slate-900">Así quedaría tu orden</p>
                        <pre className="whitespace-pre-wrap font-sans leading-relaxed text-[12.5px] text-slate-700">
                          {renderedPreview}
                        </pre>
                        {!/\{\{\s*validez\s*\}\}/i.test(rawTpl) && (
                          <p className="text-slate-400 text-[11.5px]">
                            Válida por {validityLabel}
                          </p>
                        )}
                      </div>
                    );
                  }

                  return (
                    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-2.5 text-[12.5px] text-slate-700">
                      <p className="text-[12.5px] font-bold text-slate-900">Así quedaría tu orden</p>
                      <div className="space-y-1">
                        <p>
                          • 2 × {p1?.name || 'Polo de algodón'} — {sym}{p1Price.toFixed(2)} c/u
                        </p>
                        <p>
                          • 1 × {p2?.name || 'Gorra bordada'} — {sym}{p2Price.toFixed(2)}
                        </p>
                      </div>
                      <div className="space-y-0.5">
                        <p>
                          Envío ({storeDeliveries[0]?.deliveryName || 'Recíbelo Mañana'}): {sym}{shipCost.toFixed(2)}
                        </p>
                        <p className="font-bold text-slate-900">
                          Total: {sym}{total.toFixed(2)}
                        </p>
                        {previewTab === 'con_adelantado' && (
                          <div className="pt-0.5 text-[12px] text-[#164e43] font-semibold">
                            <p>Adelanto ({advPct}%): {sym}{advAmt.toFixed(2)}</p>
                            <p className="text-slate-600 font-medium">Saldo al entregar: {sym}{balance.toFixed(2)}</p>
                          </div>
                        )}
                      </div>
                      <div className="space-y-0.5">
                        <p className="font-bold text-slate-900">Contacto</p>
                        <p>• Nombre: Ana Torres</p>
                        <p>• Teléfono: 987654321</p>
                      </div>
                      <div className="space-y-0.5">
                        <p className="font-bold text-slate-900">Dirección</p>
                        <p>• Av. Larco 345, Miraflores</p>
                      </div>
                      <div className="space-y-0.5 pt-0.5 text-[12px] text-slate-600">
                        <p className="font-bold text-slate-900">Pago</p>
                        <p>• {payMethodPreview}</p>
                        <p className="text-slate-400 text-[11.5px]">Válida por {validityLabel}</p>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Pasos & Instrucciones adicionales */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5">
                  <label className="text-[12.5px] font-semibold text-slate-700">Pasos</label>
                  <button
                    type="button"
                    onClick={() =>
                      setOpenHelpTooltip((v) =>
                        v === 'checkout_pasos' ? null : 'checkout_pasos'
                      )
                    }
                    className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <IoHelpCircleOutline className="w-4 h-4" />
                  </button>
                </div>
                {stepsModifiedFromPreset && presetOriginal && (
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateNode(node.id, (n) => ({
                        ...n,
                        stepsInstructions: presetOriginal.stepsInstructions,
                      }));
                      notifyAction('Pasos restaurados al original', 'info');
                    }}
                    className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#164e43] hover:underline cursor-pointer"
                  >
                    <IoRefreshOutline className="w-3.5 h-3.5" />
                    <span>Restaurar el original</span>
                  </button>
                )}
              </div>
              {openHelpTooltip === 'checkout_pasos' && (
                <div className="mb-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                  Secuencia ordenada que sigue Maya al armar el pedido y validar datos de entrega.
                </div>
              )}
              <textarea
                rows={4}
                value={node.stepsInstructions || ''}
                onChange={(e) =>
                  onUpdateNode(node.id, (n) => ({ ...n, stepsInstructions: e.target.value }))
                }
                placeholder="Instrucciones paso a paso que sigue el vendedor..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/40 text-[12.5px] text-slate-800 leading-relaxed outline-none focus:border-[#164e43] focus:bg-white resize-y"
              />
            </div>

            <div>
              <div className="flex items-center gap-1.5 mb-1.5">
                <label className="text-[12.5px] font-semibold text-slate-700">
                  Instrucciones adicionales
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setOpenHelpTooltip((v) =>
                      v === 'checkout_adicionales' ? null : 'checkout_adicionales'
                    )
                  }
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <IoHelpCircleOutline className="w-4 h-4" />
                </button>
              </div>
              {openHelpTooltip === 'checkout_adicionales' && (
                <div className="mb-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                  Reglas puntuales o excepciones de cierre (por ejemplo, recargos, promociones o aclaraciones de envío).
                </div>
              )}
              <textarea
                rows={2}
                value={node.additionalInstructions || ''}
                onChange={(e) =>
                  onUpdateNode(node.id, (n) => ({
                    ...n,
                    additionalInstructions: e.target.value,
                  }))
                }
                placeholder="Ej: aclaraciones o excepciones para este flujo."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/40 text-[12.5px] text-slate-800 outline-none focus:border-[#164e43] focus:bg-white resize-y"
              />
            </div>

            {/* Ejemplo de respuesta (empty clickable card -> active textarea) */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <label className="text-[13px] font-bold text-slate-900">Ejemplo de respuesta</label>
                  <button
                    type="button"
                    onClick={() =>
                      setOpenHelpTooltip((v) =>
                        v === 'checkout_ejemplo' ? null : 'checkout_ejemplo'
                      )
                    }
                    className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <IoHelpCircleOutline className="w-4 h-4" />
                  </button>
                </div>
                {(exampleEditing || Boolean(activeVariation.responseExample)) && (
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {(activeVariation.responseExample || '').length}/1000
                  </span>
                )}
              </div>
              {openHelpTooltip === 'checkout_ejemplo' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                  Ejemplo real de cómo responde tu marca en esta variación de checkout para que Maya imite tu estilo y estructura.
                </div>
              )}

              {exampleEditing || Boolean(activeVariation.responseExample) ? (
                <textarea
                  rows={4}
                  autoFocus={exampleEditing && !activeVariation.responseExample}
                  maxLength={1000}
                  value={activeVariation.responseExample || ''}
                  onChange={(e) =>
                    updateActiveVariation((v) => ({ ...v, responseExample: e.target.value }))
                  }
                  onBlur={() => {
                    if (!activeVariation.responseExample?.trim()) {
                      setExampleEditing(false);
                    }
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#164e43] bg-white text-[12.5px] text-slate-800 outline-none resize-y"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setExampleEditing(true)}
                  className="w-full rounded-2xl border border-slate-200/80 bg-slate-50/60 hover:bg-slate-50 hover:border-slate-300 px-5 py-6 text-center transition-colors cursor-pointer"
                >
                  <p className="text-[13px] font-bold text-slate-900">
                    Escribe una respuesta de ejemplo
                  </p>
                  <p className="text-[12px] text-slate-500 leading-snug mt-1 max-w-[290px] mx-auto">
                    Muestra cómo debería responder tu vendedor en esta etapa. Escribe un mensaje real, con el tono y el largo que usarías tú.
                  </p>
                </button>
              )}
            </div>

            <OrderSummaryEditModal
              open={summaryModalOpen}
              template={activeVariation.orderSummaryTemplate}
              onSave={(tpl) => updateActiveVariation((v) => ({ ...v, orderSummaryTemplate: tpl }))}
              onClose={() => setSummaryModalOpen(false)}
            />
          </>
        ) : (
          /* ================================================================
             VARIANT C: REGULAR / CATÁLOGO / ENTREGA / CUSTOM INSPECTOR
             ================================================================ */
          <>
            {/* 1. Objetivo */}
            <div className="relative">
              <div className="flex items-center gap-1.5 mb-1.5">
                <label className="text-[12.5px] font-semibold text-slate-700">Objetivo</label>
                <button
                  type="button"
                  onClick={() =>
                    setOpenHelpTooltip((v) => (v === 'objetivo' ? null : 'objetivo'))
                  }
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <IoHelpCircleOutline className="w-4 h-4" />
                </button>
              </div>
              {openHelpTooltip === 'objetivo' && (
                <div className="mb-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                  Explica qué meta debe cumplir Maya en este paso antes de avanzar al siguiente.
                </div>
              )}
              <textarea
                rows={3}
                value={node.prompt}
                onChange={(e) =>
                  onUpdateNode(node.id, (n) => ({ ...n, prompt: e.target.value }))
                }
                placeholder="Describe qué debe lograr tu vendedor en este paso"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-[12.5px] text-slate-800 outline-none focus:border-[#164e43] resize-y"
              />
            </div>

            {/* 2. Accesible desde cualquier punto */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3 py-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[12.5px] font-semibold text-slate-700">
                    Accesible desde cualquier punto
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setOpenHelpTooltip((v) => (v === 'accesible' ? null : 'accesible'))
                    }
                    className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <IoHelpCircleOutline className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateNode(node.id, (n) => ({
                      ...n,
                      accessibleFromAnywhere: !n.accessibleFromAnywhere,
                    }))
                  }
                  aria-label="Accesible desde cualquier punto"
                  className={`w-10 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                    node.accessibleFromAnywhere ? 'bg-[#164e43]' : 'bg-slate-200'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                      node.accessibleFromAnywhere ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
              {openHelpTooltip === 'accesible' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                  Si está activado, el cliente podrá saltar directamente a este paso desde cualquier etapa.
                </div>
              )}

              {node.accessibleFromAnywhere && (
                <div>
                  <label className="block text-[12px] font-medium text-slate-600 mb-1">
                    ¿Cuándo debería el cliente poder saltar aquí?
                  </label>
                  <textarea
                    rows={2}
                    value={node.accessibleCondition || ''}
                    onChange={(e) =>
                      onUpdateNode(node.id, (n) => ({
                        ...n,
                        accessibleCondition: e.target.value,
                      }))
                    }
                    placeholder={`El cliente pide explícitamente ir a "${node.title}".`}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-[12px] text-slate-800 outline-none focus:border-[#164e43]"
                  />
                </div>
              )}
            </div>

            {/* 3. Pasos */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5">
                  <label className="text-[12.5px] font-semibold text-slate-700">Pasos</label>
                  <button
                    type="button"
                    onClick={() =>
                      setOpenHelpTooltip((v) => (v === 'pasos' ? null : 'pasos'))
                    }
                    className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <IoHelpCircleOutline className="w-4 h-4" />
                  </button>
                </div>
                {stepsModifiedFromPreset && presetOriginal && (
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateNode(node.id, (n) => ({
                        ...n,
                        stepsInstructions: presetOriginal.stepsInstructions,
                      }));
                      notifyAction('Pasos restaurados al original', 'info');
                    }}
                    className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#164e43] hover:underline cursor-pointer"
                  >
                    <IoRefreshOutline className="w-3.5 h-3.5" />
                    <span>Restaurar el original</span>
                  </button>
                )}
              </div>
              {openHelpTooltip === 'pasos' && (
                <div className="mb-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                  Lista numerada o guiada con el procedimiento exacto que Maya ejecuta en esta etapa.
                </div>
              )}
              <textarea
                rows={5}
                value={node.stepsInstructions || ''}
                onChange={(e) =>
                  onUpdateNode(node.id, (n) => ({ ...n, stepsInstructions: e.target.value }))
                }
                placeholder={'Ej:\nAntes de recomendar, pregunta para qué lo necesita.\nSi lleva un producto, ofrece el que suele acompañarlo.\nLo que no vendemos: propón la alternativa más cercana.'}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/40 text-[12.5px] text-slate-800 leading-relaxed outline-none focus:border-[#164e43] focus:bg-white resize-y"
              />
            </div>

            {/* 4. Instrucciones adicionales */}
            <div>
              <div className="flex items-center gap-1.5 mb-1.5">
                <label className="text-[12.5px] font-semibold text-slate-700">
                  Instrucciones adicionales
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setOpenHelpTooltip((v) => (v === 'adicionales' ? null : 'adicionales'))
                  }
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <IoHelpCircleOutline className="w-4 h-4" />
                </button>
              </div>
              {openHelpTooltip === 'adicionales' && (
                <div className="mb-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                  Aclaraciones, límites o excepciones que Maya debe respetar en todo momento dentro de este flujo.
                </div>
              )}
              <textarea
                rows={2}
                value={node.additionalInstructions || ''}
                onChange={(e) =>
                  onUpdateNode(node.id, (n) => ({
                    ...n,
                    additionalInstructions: e.target.value,
                  }))
                }
                placeholder="Ej: aclaraciones o excepciones para este flujo."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/40 text-[12.5px] text-slate-800 outline-none focus:border-[#164e43] focus:bg-white resize-y"
              />
            </div>

            {/* 4b. Ejemplo de respuesta */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5">
                  <label className="text-[12.5px] font-semibold text-slate-700">
                    Ejemplo de respuesta
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setOpenHelpTooltip((v) =>
                        v === 'ejemplo_respuesta' ? null : 'ejemplo_respuesta'
                      )
                    }
                    className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <IoHelpCircleOutline className="w-4 h-4" />
                  </button>
                </div>
                <span className="text-[11px] font-medium text-slate-400">
                  {(node.responseExample || '').length}/1000
                </span>
              </div>
              {openHelpTooltip === 'ejemplo_respuesta' && (
                <div className="mb-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                  Ejemplo o guía concreta de cómo redactar y estructurar las respuestas en este paso (respetando tu tono y personalidad).
                </div>
              )}
              <textarea
                rows={3}
                maxLength={1000}
                value={node.responseExample || ''}
                onChange={(e) =>
                  onUpdateNode(node.id, (n) => ({
                    ...n,
                    responseExample: e.target.value,
                  }))
                }
                placeholder={'Ej:\n1. Saluda corto y directo según la personalidad.\n2. Pregunta qué producto busca sin soltar todo el catálogo.'}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/40 text-[12.5px] text-slate-800 leading-relaxed outline-none focus:border-[#164e43] focus:bg-white resize-y"
              />
            </div>

            {/* 5. Productos (Catalog node) */}
            {catalogMode && (
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <h4 className="text-[13px] font-bold text-slate-900">Productos</h4>

                <div>
                  <div className="flex items-center gap-1.5 mb-1">
                    <label className="block text-[12px] font-semibold text-slate-700">
                      Cómo se presentan los productos
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setOpenHelpTooltip((v) =>
                          v === 'cat_presentacion' ? null : 'cat_presentacion'
                        )
                      }
                      className="text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <IoHelpCircleOutline className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {openHelpTooltip === 'cat_presentacion' && (
                    <div className="mb-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                      Define si Maya describe cada producto con detalle, envía un cierre breve o solo muestra fotos.
                    </div>
                  )}
                  <select
                    value={productPres.presentationMode}
                    onChange={(e) =>
                      onUpdateNode(node.id, (n) => ({
                        ...n,
                        productPresentation: {
                          ...productPres,
                          presentationMode: e.target.value as ProductPresentationConfig['presentationMode'],
                        },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-[12.5px] text-slate-800 outline-none focus:border-[#164e43] cursor-pointer"
                  >
                    <option value="detalle">Detalle de cada producto</option>
                    <option value="solo_cierre">Solo un mensaje de cierre</option>
                    <option value="sin_texto_final">Sin texto final</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3 items-start">
                  <div>
                    <div className="flex items-center gap-1 mb-1">
                      <label className="block text-[12px] font-semibold text-slate-700">
                        Texto de cada foto
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setOpenHelpTooltip((v) =>
                            v === 'cat_texto_foto' ? null : 'cat_texto_foto'
                          )
                        }
                        className="text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
                      >
                        <IoHelpCircleOutline className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {openHelpTooltip === 'cat_texto_foto' && (
                      <div className="mb-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
                        Etiqueta debajo de cada imagen enviada al cliente.
                      </div>
                    )}
                    <select
                      value={productPres.photoCaptionMode}
                      onChange={(e) =>
                        onUpdateNode(node.id, (n) => ({
                          ...n,
                          productPresentation: {
                            ...productPres,
                            photoCaptionMode: e.target.value as ProductPresentationConfig['photoCaptionMode'],
                          },
                        }))
                      }
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-[12.5px] text-slate-800 outline-none focus:border-[#164e43] cursor-pointer"
                    >
                      <option value="nombre_precio">Nombre y precio</option>
                      <option value="solo_nombre">Solo nombre</option>
                      <option value="sin_texto">Sin texto</option>
                    </select>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-1 text-[11.5px] leading-tight">
                      <span className="font-semibold text-slate-700 flex items-center gap-1">
                        <span>Fotos al mostrar productos</span>
                        <button
                          type="button"
                          onClick={() =>
                            setOpenHelpTooltip((v) =>
                              v === 'cat_fotos' ? null : 'cat_fotos'
                            )
                          }
                          className="text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
                        >
                          <IoHelpCircleOutline className="w-3.5 h-3.5" />
                        </button>
                      </span>
                      <span className="font-semibold text-slate-700 whitespace-nowrap tabular-nums">
                        hasta {productPres.maxPhotos} fotos
                      </span>
                    </div>
                    {openHelpTooltip === 'cat_fotos' && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
                        Rango mínimo y máximo de imágenes que Maya enviará al recomendar productos ({productPres.minPhotos} a {productPres.maxPhotos}).
                      </div>
                    )}

                    {/* Dual-handle range slider (1 to 6) */}
                    <div className="relative h-6 flex items-center select-none">
                      <div className="w-full h-1.5 rounded-full bg-slate-200 relative">
                        <div
                          className="absolute top-0 bottom-0 rounded-full bg-[#164e43]"
                          style={{
                            left: `${((productPres.minPhotos - 1) / 5) * 100}%`,
                            right: `${((6 - productPres.maxPhotos) / 5) * 100}%`,
                          }}
                        />
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={6}
                        step={1}
                        value={productPres.minPhotos}
                        onChange={(e) => {
                          const nextMin = Math.min(Number(e.target.value) || 1, productPres.maxPhotos);
                          onUpdateNode(node.id, (n) => ({
                            ...n,
                            productPresentation: {
                              ...productPres,
                              minPhotos: nextMin,
                            },
                          }));
                        }}
                        aria-label="Mínimo de fotos"
                        className="absolute inset-0 w-full appearance-none bg-transparent pointer-events-none z-20 [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[#164e43] [&::-webkit-slider-thumb]:cursor-pointer [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-[#164e43] [&::-moz-range-thumb]:cursor-pointer"
                      />
                      <input
                        type="range"
                        min={1}
                        max={6}
                        step={1}
                        value={productPres.maxPhotos}
                        onChange={(e) => {
                          const nextMax = Math.max(Number(e.target.value) || 5, productPres.minPhotos);
                          onUpdateNode(node.id, (n) => ({
                            ...n,
                            productPresentation: {
                              ...productPres,
                              maxPhotos: nextMax,
                            },
                          }));
                        }}
                        aria-label="Máximo de fotos"
                        className="absolute inset-0 w-full appearance-none bg-transparent pointer-events-none z-30 [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[#164e43] [&::-webkit-slider-thumb]:cursor-pointer [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-[#164e43] [&::-moz-range-thumb]:cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* ================================================================
            SHARED STRUCTURED SECTIONS (Datos / Reglas automáticas / Multimedia)
            for non-Saludo nodes
           ================================================================ */}
        {!greetingMode && (
          <>
            {/* DATOS SECTION */}
            {(checkoutMode || showSlotsSection) && (
              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-[13px] font-bold text-slate-900">Datos</span>
                  <button
                    type="button"
                    onClick={() =>
                      setOpenHelpTooltip((v) => (v === 'datos' ? null : 'datos'))
                    }
                    className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <IoHelpCircleOutline className="w-4 h-4" />
                  </button>
                </div>
                {openHelpTooltip === 'datos' && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                    Lo que tu vendedor debe recoger del cliente en este flujo. Los obligatorios bloquean la salida hasta llenarse.
                  </div>
                )}

                {checkoutMode ? (
                  <div className="divide-y divide-slate-100 text-[12.5px]">
                    {[
                      { label: 'customer_name', key: 'customer_name' },
                      { label: 'phone', key: 'phone' },
                      { label: 'delivery_address', key: 'delivery_address' },
                      ...extractOrderCreationRequirements(settings).map((req) => ({
                        label:
                          req.key === 'nombre'
                            ? 'Nombre'
                            : req.key === 'ubicacion'
                              ? 'Ubicación'
                              : req.label,
                        key: '',
                      })),
                    ].map((row, rIdx) => (
                      <div key={`${row.label}-${rIdx}`} className="py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-semibold text-slate-800 truncate">{row.label}</span>
                          {row.key && (
                            <span className="text-[11.5px] text-slate-400 font-normal truncate">
                              {row.key}
                            </span>
                          )}
                        </div>
                        <span className="text-[12px] text-slate-400 shrink-0">Obligatorio</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <>
                    <div className="space-y-3">
                      {structuredSlots.map((slot) => (
                        <div key={slot.id} className="space-y-2">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={slot.name}
                              onChange={(e) =>
                                syncStructuredSlots(
                                  structuredSlots.map((s) =>
                                    s.id === slot.id ? { ...s, name: e.target.value } : s
                                  )
                                )
                              }
                              placeholder="slot_1"
                              className="w-28 min-w-0 px-2.5 py-1.5 rounded-xl bg-slate-100/80 border border-transparent focus:border-[#164e43] focus:bg-white text-[12.5px] font-medium text-slate-900 outline-none"
                            />
                            <select
                              value={slot.type === 'Correo' ? 'Email' : slot.type}
                              onChange={(e) =>
                                syncStructuredSlots(
                                  structuredSlots.map((s) =>
                                    s.id === slot.id
                                      ? { ...s, type: e.target.value as StructuredDataSlotType }
                                      : s
                                  )
                                )
                              }
                              className="flex-1 min-w-0 px-2 py-1.5 rounded-xl border border-slate-200 bg-white text-[12px] text-slate-800 outline-none focus:border-[#164e43] cursor-pointer"
                            >
                              {(
                                [
                                  'Texto',
                                  'Teléfono',
                                  'Email',
                                  'Dirección',
                                  'Producto',
                                  'Fecha',
                                  'Número',
                                  'Lista de opciones',
                                  'Pago',
                                ] as StructuredDataSlotType[]
                              ).map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>

                            <label className="inline-flex items-center gap-1 text-[11.5px] text-slate-500 cursor-pointer shrink-0">
                              <input
                                type="checkbox"
                                checked={slot.required}
                                onChange={(e) =>
                                  syncStructuredSlots(
                                    structuredSlots.map((s) =>
                                      s.id === slot.id ? { ...s, required: e.target.checked } : s
                                    )
                                  )
                                }
                                className="w-3.5 h-3.5 rounded accent-[#164e43] cursor-pointer"
                              />
                              <span>obligatorio</span>
                            </label>

                            <button
                              type="button"
                              onClick={() => {
                                const dup: StructuredDataSlot = {
                                  ...slot,
                                  id: `slot-${Date.now()}`,
                                  name: `${slot.name}_copia`,
                                };
                                syncStructuredSlots([...structuredSlots, dup]);
                              }}
                              title="Duplicar dato"
                              className="p-1 rounded text-slate-400 hover:text-[#164e43] cursor-pointer shrink-0"
                            >
                              <IoCopyOutline className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                syncStructuredSlots(
                                  structuredSlots.filter((s) => s.id !== slot.id)
                                )
                              }
                              title="Eliminar dato"
                              className="p-1 rounded text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                            >
                              <IoTrashOutline className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <textarea
                            rows={2}
                            value={slot.description}
                            onChange={(e) =>
                              syncStructuredSlots(
                                structuredSlots.map((s) =>
                                  s.id === slot.id ? { ...s, description: e.target.value } : s
                                )
                              )
                            }
                            placeholder="Dato que tu vendedor IA debe recoger del cliente."
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-[12px] text-slate-700 outline-none focus:border-[#164e43] resize-y"
                          />

                          {slot.type === 'Lista de opciones' && (
                            <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-2.5 space-y-2">
                              <p className="text-[11px] font-semibold text-slate-600">
                                Opciones permitidas
                              </p>
                              {(slot.options || []).length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {(slot.options || []).map((opt, oIdx) => (
                                    <span
                                      key={`${slot.id}-opt-${oIdx}`}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#ecfdf5] border border-[#bbf7d0] text-[#164e43] text-[11.5px] font-medium"
                                    >
                                      <span>{opt}</span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          syncStructuredSlots(
                                            structuredSlots.map((s) =>
                                              s.id === slot.id
                                                ? {
                                                    ...s,
                                                    options: (s.options || []).filter(
                                                      (_, i) => i !== oIdx
                                                    ),
                                                  }
                                                : s
                                            )
                                          )
                                        }
                                        className="text-[#164e43]/70 hover:text-rose-600 cursor-pointer"
                                      >
                                        <IoCloseOutline className="w-3 h-3" />
                                      </button>
                                    </span>
                                  ))}
                                </div>
                              )}
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={slotOptionDrafts[slot.id] || ''}
                                  onChange={(e) =>
                                    setSlotOptionDrafts((prev) => ({
                                      ...prev,
                                      [slot.id]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ',') {
                                      e.preventDefault();
                                      const val = (slotOptionDrafts[slot.id] || '')
                                        .replace(/,$/, '')
                                        .trim();
                                      if (!val) return;
                                      const existing = slot.options || [];
                                      if (!existing.includes(val)) {
                                        syncStructuredSlots(
                                          structuredSlots.map((s) =>
                                            s.id === slot.id
                                              ? { ...s, options: [...existing, val] }
                                              : s
                                          )
                                        );
                                      }
                                      setSlotOptionDrafts((prev) => ({ ...prev, [slot.id]: '' }));
                                    }
                                  }}
                                  placeholder="Escribe una opción y presiona Enter"
                                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[12px] text-slate-800 outline-none focus:border-[#164e43]"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const val = (slotOptionDrafts[slot.id] || '').trim();
                                    if (!val) return;
                                    const existing = slot.options || [];
                                    if (!existing.includes(val)) {
                                      syncStructuredSlots(
                                        structuredSlots.map((s) =>
                                          s.id === slot.id
                                            ? { ...s, options: [...existing, val] }
                                            : s
                                        )
                                      );
                                    }
                                    setSlotOptionDrafts((prev) => ({ ...prev, [slot.id]: '' }));
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-[11.5px] font-semibold cursor-pointer shrink-0"
                                >
                                  Añadir
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          syncStructuredSlots([
                            ...structuredSlots,
                            {
                              id: `slot-${Date.now()}`,
                              name: `slot_${structuredSlots.length + 1}`,
                              type: 'Texto',
                              required: false,
                              description: 'Dato que tu vendedor IA debe recoger del cliente.',
                            },
                          ])
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-dashed border-slate-300 hover:border-[#164e43] text-[12px] font-semibold text-slate-700 hover:text-[#164e43] cursor-pointer"
                      >
                        <IoAddOutline className="w-3.5 h-3.5" />
                        <span>Añadir dato</span>
                      </button>

                      <div className="flex items-center gap-1.5 text-[12px] text-slate-500">
                        <span>Preguntar</span>
                        <select
                          value={node.askSlotsMode || 'uno_por_uno'}
                          onChange={(e) =>
                            onUpdateNode(node.id, (n) => ({
                              ...n,
                              askSlotsMode: e.target.value as 'uno_por_uno' | 'todos_juntos',
                            }))
                          }
                          className="px-2.5 py-1 rounded-xl border border-slate-200 bg-white text-[12px] font-medium text-slate-800 outline-none focus:border-[#164e43] cursor-pointer"
                        >
                          <option value="uno_por_uno">uno por uno</option>
                          <option value="todos_juntos">todos juntos</option>
                        </select>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* REGLAS AUTOMÁTICAS SECTION */}
            {!checkoutMode && showRulesSection && (
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <div>
                  <h4 className="text-[13px] font-bold text-slate-900">Reglas automáticas</h4>
                  <p className="text-[11.5px] text-slate-500 mt-0.5 leading-snug">
                    Cuando pase algo específico, tu vendedor ejecuta una acción de inmediato. Hasta 5 reglas.
                  </p>
                </div>

                <div className="space-y-4">
                  {autoRules.map((rule) => {
                    const matchedProd = products.find((p) => p.id === rule.productId);
                    const isSearchingProd = openRuleSearchId === `${rule.id}:prod`;
                    const isSearchingCat = openRuleSearchId === `${rule.id}:cat`;
                    const filteredCats = categoriesList.filter((cat) =>
                      cat.toLowerCase().includes(ruleSearchTerm.trim().toLowerCase())
                    );
                    return (
                      <div key={rule.id} className="space-y-2">
                        <div className="flex items-center gap-2">
                          <span className="w-16 text-[12px] font-medium text-slate-500 shrink-0">
                            Cuando
                          </span>
                          <input
                            type="text"
                            value={rule.when}
                            onChange={(e) =>
                              onUpdateNode(node.id, (n) => ({
                                ...n,
                                autoRules: (n.autoRules || []).map((r) =>
                                  r.id === rule.id ? { ...r, when: e.target.value } : r
                                ),
                              }))
                            }
                            placeholder="el cliente pide un producto para un uso específico"
                            className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-slate-100/80 border border-transparent focus:border-[#164e43] focus:bg-white text-[12px] text-slate-900 placeholder:text-slate-400 outline-none"
                          />
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="w-16 text-[12px] font-medium text-slate-500 shrink-0">
                            Entonces
                          </span>
                          <select
                            value={rule.action}
                            onChange={(e) => {
                              setOpenRuleSearchId(null);
                              onUpdateNode(node.id, (n) => ({
                                ...n,
                                autoRules: (n.autoRules || []).map((r) =>
                                  r.id === rule.id
                                    ? { ...r, action: e.target.value as AutoRuleAction }
                                    : r
                                ),
                              }));
                            }}
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-[12.5px] font-medium text-slate-800 outline-none focus:border-[#164e43] cursor-pointer"
                          >
                            <option value="send_product">Enviar producto</option>
                            <option value="send_category">Enviar por categoría</option>
                            <option value="other">Otro</option>
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateNode(node.id, (n) => ({
                                ...n,
                                autoRules: (n.autoRules || []).filter((r) => r.id !== rule.id),
                              }))
                            }
                            className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                          >
                            <IoTrashOutline className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {rule.action === 'send_product' && (
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenRuleSearchId(isSearchingProd ? null : `${rule.id}:prod`);
                                setRuleSearchTerm('');
                              }}
                              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-100/80 hover:bg-slate-100 text-[12.5px] text-slate-800 cursor-pointer"
                            >
                              <span className={`truncate ${matchedProd ? 'font-medium text-slate-900' : 'text-slate-400'}`}>
                                {matchedProd
                                  ? `${matchedProd.name} (${matchedProd.sku || matchedProd.id.slice(0, 6)})`
                                  : 'Busca el producto por nombre'}
                              </span>
                              <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            </button>
                            {isSearchingProd && (
                              <div className="absolute left-0 right-0 top-full mt-1 rounded-2xl border border-slate-200 bg-white shadow-xl p-2 space-y-1.5 z-40">
                                <input
                                  type="text"
                                  autoFocus
                                  value={ruleSearchTerm}
                                  onChange={(e) => setRuleSearchTerm(e.target.value)}
                                  placeholder="Buscar producto..."
                                  className="w-full px-3 py-1.5 rounded-xl border-2 border-[#164e43] text-[12px] outline-none"
                                />
                                <div className="max-h-36 overflow-y-auto space-y-0.5">
                                  {products
                                    .filter((p) =>
                                      p.name.toLowerCase().includes(ruleSearchTerm.trim().toLowerCase())
                                    )
                                    .slice(0, 12)
                                    .map((p) => (
                                      <button
                                        key={p.id}
                                        type="button"
                                        onClick={() => {
                                          onUpdateNode(node.id, (n) => ({
                                            ...n,
                                            autoRules: (n.autoRules || []).map((r) =>
                                              r.id === rule.id ? { ...r, productId: p.id } : r
                                            ),
                                          }));
                                          setOpenRuleSearchId(null);
                                        }}
                                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#ecfdf5] text-[12px] text-slate-800 hover:text-[#164e43] flex items-center justify-between gap-2 cursor-pointer"
                                      >
                                        <span className="truncate">{p.name}</span>
                                        <span className="text-[10.5px] text-slate-400 shrink-0">
                                          {p.sku || p.id.slice(0, 6)}
                                        </span>
                                      </button>
                                    ))}
                                  {products.filter((p) =>
                                    p.name.toLowerCase().includes(ruleSearchTerm.trim().toLowerCase())
                                  ).length === 0 && (
                                    <p className="px-2.5 py-2 text-[12px] text-slate-400">Sin resultados</p>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {rule.action === 'send_category' && (
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenRuleSearchId(isSearchingCat ? null : `${rule.id}:cat`);
                                setRuleSearchTerm('');
                              }}
                              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-100/80 hover:bg-slate-100 text-[12.5px] cursor-pointer"
                            >
                              <span className={`truncate ${rule.categoryName ? 'font-medium text-slate-900' : 'text-slate-400'}`}>
                                {rule.categoryName || 'Nombre de la categoría (ej. Ofertas del mes)'}
                              </span>
                              <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            </button>
                            {isSearchingCat && (
                              <div className="absolute left-0 right-0 top-full mt-1 rounded-2xl border border-slate-200 bg-white shadow-xl p-2 space-y-1.5 z-40">
                                <input
                                  type="text"
                                  autoFocus
                                  value={ruleSearchTerm}
                                  onChange={(e) => setRuleSearchTerm(e.target.value)}
                                  placeholder="Buscar categoría..."
                                  className="w-full px-3 py-1.5 rounded-xl border-2 border-[#164e43] text-[12px] outline-none"
                                />
                                <div className="max-h-36 overflow-y-auto space-y-0.5">
                                  {filteredCats.map((cat) => (
                                    <button
                                      key={cat}
                                      type="button"
                                      onClick={() => {
                                        onUpdateNode(node.id, (n) => ({
                                          ...n,
                                          autoRules: (n.autoRules || []).map((r) =>
                                            r.id === rule.id ? { ...r, categoryName: cat } : r
                                          ),
                                        }));
                                        setOpenRuleSearchId(null);
                                      }}
                                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#ecfdf5] text-[12px] text-slate-800 hover:text-[#164e43] cursor-pointer"
                                    >
                                      {cat}
                                    </button>
                                  ))}
                                  {filteredCats.length === 0 && (
                                    <p className="px-2.5 py-2 text-[12px] text-slate-400">
                                      Sin resultados
                                    </p>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {rule.action === 'other' && (
                          <textarea
                            rows={2}
                            value={rule.customInstruction || ''}
                            onChange={(e) =>
                              onUpdateNode(node.id, (n) => ({
                                ...n,
                                autoRules: (n.autoRules || []).map((r) =>
                                  r.id === rule.id
                                    ? { ...r, customInstruction: e.target.value }
                                    : r
                                ),
                              }))
                            }
                            placeholder="Instrucción libre..."
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-[12px] text-slate-800 outline-none focus:border-[#164e43]"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                {autoRules.length < 5 && (
                  <button
                    type="button"
                    onClick={() => {
                      const newRule: AutoRuleItem = {
                        id: `arule-${Date.now()}`,
                        when: '',
                        action: 'send_product',
                      };
                      onUpdateNode(node.id, (n) => ({
                        ...n,
                        autoRules: [...(n.autoRules || []), newRule],
                      }));
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-dashed border-slate-300 hover:border-[#164e43] text-[12px] font-semibold text-slate-700 hover:text-[#164e43] cursor-pointer"
                  >
                    <IoAddOutline className="w-3.5 h-3.5" />
                    <span>Añadir</span>
                  </button>
                )}
              </div>
            )}

            {/* MULTIMEDIA SECTION */}
            {!checkoutMode && showMediaSection && (
              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <h4 className="text-[13px] font-bold text-slate-900">Multimedia</h4>
                <input
                  ref={nodeMediaInputRef}
                  type="file"
                  multiple
                  accept="image/*,video/*,audio/*,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    handleNodeMediaUpload(e.target.files);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => nodeMediaInputRef.current?.click()}
                  className="w-full py-3 rounded-xl border border-dashed border-slate-300 hover:border-[#164e43] bg-slate-50/50 hover:bg-[#ecfdf5]/40 text-[12.5px] font-semibold text-slate-700 hover:text-[#164e43] flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <IoCloudUploadOutline className="w-4 h-4" />
                  <span>Subir archivo</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleToggleAudioRecording('multimedia')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[12px] font-semibold cursor-pointer transition-colors ${
                    recordingFor === 'multimedia'
                      ? 'border-rose-400 bg-rose-50 text-rose-700 animate-pulse'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <IoMicOutline className="w-3.5 h-3.5" />
                  <span>{recordingFor === 'multimedia' ? 'Detener grabación' : 'Grabar audio'}</span>
                </button>

                {mediaAttachments.length > 0 && (
                  <div className="space-y-1.5">
                    {mediaAttachments.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          {m.kind === 'image' && m.dataUrl ? (
                            <img
                              src={m.dataUrl}
                              alt={m.name}
                              className="w-8 h-8 rounded object-cover border border-slate-200 shrink-0"
                            />
                          ) : m.kind === 'audio' ? (
                            <IoMicOutline className="w-4 h-4 text-[#164e43] shrink-0" />
                          ) : (
                            <IoImageOutline className="w-4 h-4 text-slate-500 shrink-0" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-[12px] font-medium text-slate-800 truncate">
                              {m.name}
                            </p>
                            {m.kind === 'audio' && m.dataUrl && (
                              <audio controls src={m.dataUrl} className="w-full h-7 mt-1" />
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateNode(node.id, (n) => {
                              const nextAtt = getNormalizedMediaAttachments(n).filter(
                                (x) => x.id !== m.id
                              );
                              return {
                                ...n,
                                mediaAttachments: nextAtt,
                                mediaItems: nextAtt.map((x) => x.name),
                              };
                            })
                          }
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                        >
                          <IoCloseOutline className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Collapsed Add Section Pills (+ Datos, + Regla automática, + Multimedia) */}
            {!checkoutMode &&
              (!showSlotsSection ||
                (!showRulesSection && (!node.presetKey || node.presetKey === 'catalogo' || catalogMode)) ||
                !showMediaSection) && (
                <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-2">
                  {!showSlotsSection && (
                    <button
                      type="button"
                      onClick={() => {
                        setForceShowSlots(true);
                        if (structuredSlots.length === 0) {
                          syncStructuredSlots([
                            {
                              id: `slot-${Date.now()}`,
                              name: 'slot_1',
                              type: 'Texto',
                              required: false,
                              description: 'Dato que tu vendedor IA debe recoger del cliente.',
                            },
                          ]);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-dashed border-slate-300 hover:border-[#164e43] text-[12px] font-semibold text-slate-700 hover:text-[#164e43] cursor-pointer"
                    >
                      <IoAddOutline className="w-3.5 h-3.5" />
                      <span>Datos</span>
                    </button>
                  )}
                  {!showRulesSection && (!node.presetKey || node.presetKey === 'catalogo' || catalogMode) && (
                    <button
                      type="button"
                      onClick={() => {
                        setForceShowRules(true);
                        if (autoRules.length === 0) {
                          onUpdateNode(node.id, (n) => ({
                            ...n,
                            autoRules: [
                              { id: `arule-${Date.now()}`, when: '', action: 'send_product' },
                            ],
                          }));
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-dashed border-slate-300 hover:border-[#164e43] text-[12px] font-semibold text-slate-700 hover:text-[#164e43] cursor-pointer"
                    >
                      <IoAddOutline className="w-3.5 h-3.5" />
                      <span>Regla automática</span>
                    </button>
                  )}
                  {!showMediaSection && (
                    <button
                      type="button"
                      onClick={() => setForceShowMedia(true)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-dashed border-slate-300 hover:border-[#164e43] text-[12px] font-semibold text-slate-700 hover:text-[#164e43] cursor-pointer"
                    >
                      <IoAddOutline className="w-3.5 h-3.5" />
                      <span>Multimedia</span>
                    </button>
                  )}
                </div>
              )}
          </>
        )}
      </div>
    </div>
  );
};

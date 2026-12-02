import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { notifyAction } from '../../components/ActionToast';
import { AudioPlayerBox } from '../../components/MediaPlayers';
import { formatPriceNumber } from '../../utils/formatMoney';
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
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Checkbox } from '../../components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover';
import { RadioGroup, RadioGroupItem } from '../../components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import { Slider } from '../../components/ui/slider';
import { Switch } from '../../components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '../../components/ui/tabs';
import { Textarea } from '../../components/ui/textarea';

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
    <div className="fixed inset-0 md:inset-auto md:top-0 md:right-0 md:bottom-0 z-[75] md:z-40 w-full md:max-w-[25rem] bg-white md:border-l border-slate-200 shadow-2xl flex flex-col animate-fade-in">
      <div className="px-3.5 pt-[max(0.625rem,env(safe-area-inset-top))] md:pt-2.5 pb-2.5 border-b border-slate-100 shrink-0 flex items-center justify-between gap-2">
        <h3 className="text-base md:text-[0.9375rem] font-bold text-slate-900 truncate">Creación del pedido</h3>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onClose}
          aria-label="Cerrar"
          className="md:hidden h-11 w-11 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
        >
          <IoCloseOutline className="w-5 h-5" />
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto px-3.5 py-2.5 pb-12 md:pb-3 space-y-2.5">
        <p className="text-xs text-slate-500 pb-1.5 border-b border-slate-100">
          Etapa automática · solo lectura
        </p>

        <div className="space-y-1">
          <h4 className="text-sm md:text-[0.8125rem] font-bold text-slate-900">Datos</h4>
          <div className="divide-y divide-slate-100">
            {requirements.map((req) => (
              <div key={req.key} className="py-1.5 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[0.8125rem] md:text-[0.78125rem] font-semibold text-slate-900">{req.label}</span>
                  {req.universal && (
                    <span className="text-xs md:text-[0.71875rem] text-slate-400">Obligatorio</span>
                  )}
                </div>
                {!req.universal && (
                  <p className="text-xs md:text-[0.71875rem] text-slate-500">
                    Obligatorio en las modalidades: {req.modalities.join(', ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 space-y-1">
          <h4 className="text-sm md:text-[0.8125rem] font-bold text-slate-900">Instrucciones</h4>
          <p className="text-[0.8125rem] md:text-[0.78125rem] text-slate-900 leading-snug">
            Guarda los productos y los datos confirmados del cliente.
          </p>
          <p className="text-xs text-slate-500 leading-snug">
            Disponible en la pantalla de Pedidos.
          </p>
        </div>
      </div>

      <div className="px-3.5 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] md:py-2 border-t border-slate-100 bg-white shrink-0">
        <Button
          type="button"
          onClick={onClose}
          className="w-full md:w-auto h-12 md:h-9 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem] font-semibold gap-1.5 select-none active:scale-[0.98]"
        >
          <IoCheckmarkOutline className="w-4 h-4" />
          <span>Listo</span>
        </Button>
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
    <div className="fixed inset-0 md:inset-auto md:top-0 md:right-0 md:bottom-0 z-[75] md:z-40 w-full md:max-w-[25rem] bg-white md:border-l border-slate-200 shadow-2xl flex flex-col animate-fade-in">
      <div className="px-3.5 pt-[max(0.625rem,env(safe-area-inset-top))] md:pt-2.5 pb-2.5 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h3 className="text-base md:text-[0.90625rem] font-bold text-slate-900 truncate">
            {sourceNode?.title || 'Flujo'}
          </h3>
          <p className="text-xs text-slate-500 truncate">
            {sourceNode?.title || 'Origen'} → {targetDisplayTitle}
          </p>
        </div>

        <div className="flex items-center gap-1.5 relative shrink-0">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Opciones de ruta"
                className="h-11 w-11 md:h-8 md:w-8 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <IoEllipsisVerticalOutline className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 md:w-44 rounded-xl p-1">
              <DropdownMenuItem
                onSelect={() => {
                  onUpdateEdge(edge.id, (ed) => ({ ...ed, from: ed.to, to: ed.from }));
                  notifyAction('Dirección de la ruta invertida');
                }}
                className="min-h-11 md:min-h-8 rounded-lg text-sm md:text-[0.78125rem] text-slate-700 cursor-pointer"
              >
                Invertir dirección
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => onDeleteEdge(edge.id)}
                className="min-h-11 md:min-h-8 rounded-lg text-sm md:text-[0.78125rem] text-rose-600 focus:text-rose-600 focus:bg-rose-50 cursor-pointer"
              >
                Eliminar ruta
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            type="button"
            size="sm"
            onClick={onClose}
            className="h-11 md:h-8 px-3.5 md:px-3 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem] font-semibold gap-1 select-none active:scale-[0.98]"
          >
            <IoCheckmarkOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
            <span>Listo</span>
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 pb-[max(2rem,env(safe-area-inset-bottom))] md:pb-3 space-y-2.5">
        {isEdgeMissingCondition(edge) && (
          <div className="rounded-xl bg-[#fde68a]/70 border border-amber-300/80 px-3 py-2 flex items-start gap-2 text-xs text-[#78350f]">
            <IoWarningOutline className="w-4 h-4 shrink-0 mt-0.5 text-[#92400e]" />
            <span className="leading-snug">
              Esta ruta no tiene condición, así que tu vendedor nunca la va a tomar. Escribe abajo cuándo debería pasar.
            </span>
          </div>
        )}

        <div>
          <Label className="block text-[0.8125rem] md:text-[0.78125rem] font-semibold text-slate-700 mb-1">Hacia</Label>
          <Select
            value={edge.to}
            onValueChange={(val) => onUpdateEdge(edge.id, (ed) => ({ ...ed, to: val }))}
          >
            <SelectTrigger className="w-full h-11 md:h-9 px-3 py-1.5 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] font-medium text-slate-900 shadow-none">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="rounded-xl">
              {nodes
                .filter((n) => n.kind !== 'start' && n.id !== edge.from)
                .map((node) => {
                  const hasDupTitle = nodes.filter((x) => x.title === node.title).length > 1;
                  return (
                    <SelectItem key={node.id} value={node.id} className="text-sm md:text-[0.8125rem]">
                      {hasDupTitle ? `${node.title} (${node.id})` : node.title}
                    </SelectItem>
                  );
                })}
              <SelectItem value="__end__" className="text-sm md:text-[0.8125rem]">
                Terminar conversación
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label className="block text-[0.8125rem] md:text-[0.78125rem] font-semibold text-slate-800 mb-1.5">
            ¿Cuándo pasa esta ruta?
          </Label>
          <Popover open={conditionDropdownOpen} onOpenChange={setConditionDropdownOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className={`w-full justify-between gap-2 h-11 md:h-9 px-3 py-1.5 rounded-xl bg-white text-sm md:text-[0.8125rem] font-normal text-slate-900 text-left shadow-none ${
                  conditionDropdownOpen
                    ? 'border-[#164e43] ring-2 ring-[#164e43]/15'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <span className="truncate">{renderConditionTypeLabel(edge.conditionType)}</span>
                <IoChevronDownOutline className="w-4 h-4 text-slate-400 shrink-0" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="start"
              className="w-[var(--radix-popover-trigger-width)] max-w-[calc(100vw-1.5rem)] rounded-xl border-slate-200 p-1 shadow-xl"
            >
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
                    className={`w-full min-h-11 md:min-h-9 flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left text-sm md:text-[0.78125rem] cursor-pointer transition-colors ${
                      selected
                        ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span className="leading-snug">{opt.label}</span>
                      {opt.recommended && (
                        <Badge
                          variant="secondary"
                          className="px-2 py-0.5 rounded-full bg-[#164e43]/10 text-[#164e43] text-xs md:text-[0.65625rem] font-semibold shrink-0 border-transparent"
                        >
                          Recomendado
                        </Badge>
                      )}
                    </div>
                    {selected && <IoCheckmarkOutline className="w-4 h-4 text-[#164e43] shrink-0" />}
                  </button>
                );
              })}
            </PopoverContent>
          </Popover>
        </div>

        {(edge.conditionType || 'ai_conversation') === 'ai_conversation' && (
          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              <Label className="text-[0.8125rem] md:text-[0.78125rem] font-semibold text-slate-800">Condición</Label>
              {!edge.condition?.trim() && <span className="w-2 h-2 rounded-full bg-amber-600" />}
            </div>
            <Textarea
              rows={3}
              value={edge.condition}
              onChange={(e) => onUpdateEdge(edge.id, (ed) => ({ ...ed, condition: e.target.value }))}
              placeholder="cuando el cliente ya eligió qué comprar"
              className="px-3 py-2 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] text-slate-900 placeholder:text-slate-400 resize-y"
            />
            {!edge.condition?.trim() && (
              <p className="text-xs text-[#92400e] leading-snug">
                Esta ruta no tiene ni intención ni una condición automática, así que nunca se activará.
              </p>
            )}
          </div>
        )}

        {edge.conditionType === 'all_instructions' && (
          <div className="rounded-xl border border-[#bbf7d0] bg-[#ecfdf5]/60 p-3 text-[0.8125rem] md:text-[0.78125rem] text-[#164e43] leading-relaxed">
            Maya avanzará automáticamente por esta ruta apenas complete todas las instrucciones definidas en{' '}
            <strong>{sourceNode?.title || 'el paso anterior'}</strong>.
          </div>
        )}

        {edge.conditionType === 'structured_conditions' && (
          <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-sm md:text-[0.8125rem] font-bold text-slate-900">Condiciones</span>
              {sourceExposesConditions && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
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
                  className="min-h-11 md:min-h-0 h-auto p-0 text-xs font-semibold text-[#164e43]"
                >
                  + Agregar regla
                </Button>
              )}
            </div>

            {!sourceExposesConditions ? (
              <div className="space-y-2.5">
                <p className="text-[0.8125rem] md:text-[0.78125rem] text-slate-500 leading-relaxed">
                  Este paso aún no expone datos, acciones ni objetivo — configura el paso para habilitar auto-transiciones.
                </p>
                {sourceNode && sourceNode.kind !== 'start' && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onSelectNode(sourceNode.id)}
                    className="rounded-xl border-slate-200 hover:border-[#164e43] text-xs font-semibold text-[#164e43]"
                  >
                    Configurar "{sourceNode.title}"
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {(edge.structuredRules || []).length === 0 && (
                  <p className="text-xs text-slate-500">
                    Agrega una regla usando los datos recopilados o palabras clave del cliente.
                  </p>
                )}
                {(edge.structuredRules || []).map((rule) => (
                  <div
                    key={rule.id}
                    className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2"
                  >
                    <div className="flex items-center gap-1.5">
                      <Select
                        value={rule.field}
                        onValueChange={(val) =>
                          onUpdateEdge(edge.id, (ed) => ({
                            ...ed,
                            structuredRules: (ed.structuredRules || []).map((r) =>
                              r.id === rule.id ? { ...r, field: val } : r
                            ),
                          }))
                        }
                      >
                        <SelectTrigger className="flex-1 h-11 md:h-8 px-2.5 rounded-lg border-slate-200 bg-white text-base md:text-xs font-normal shadow-none">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl">
                          {sourceStructuredSlots.map((slot) => (
                            <SelectItem key={slot.id} value={slot.name} className="text-sm md:text-xs">
                              Dato: {slot.name}
                            </SelectItem>
                          ))}
                          <SelectItem value="Mensaje del cliente" className="text-sm md:text-xs">
                            Mensaje del cliente
                          </SelectItem>
                          <SelectItem value="Objetivo cumplido" className="text-sm md:text-xs">
                            Objetivo cumplido
                          </SelectItem>
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Eliminar regla"
                        onClick={() =>
                          onUpdateEdge(edge.id, (ed) => ({
                            ...ed,
                            structuredRules: (ed.structuredRules || []).filter(
                              (r) => r.id !== rule.id
                            ),
                          }))
                        }
                        className="h-11 w-11 md:h-7 md:w-7 text-slate-400 hover:text-rose-600"
                      >
                        <IoCloseOutline className="w-4 h-4" />
                      </Button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Select
                        value={rule.operator}
                        onValueChange={(val) =>
                          onUpdateEdge(edge.id, (ed) => ({
                            ...ed,
                            structuredRules: (ed.structuredRules || []).map((r) =>
                              r.id === rule.id
                                ? { ...r, operator: val as FlowStructuredRule['operator'] }
                                : r
                            ),
                          }))
                        }
                      >
                        <SelectTrigger className="w-auto h-11 md:h-8 px-2.5 rounded-lg border-slate-200 bg-white text-base md:text-xs font-normal shadow-none">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl">
                          <SelectItem value="contains" className="text-sm md:text-xs">
                            Contiene
                          </SelectItem>
                          <SelectItem value="equals" className="text-sm md:text-xs">
                            Es igual a
                          </SelectItem>
                          <SelectItem value="exists" className="text-sm md:text-xs">
                            Existe / definido
                          </SelectItem>
                        </SelectContent>
                      </Select>
                      {rule.operator !== 'exists' && (
                        <Input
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
                          className="h-11 md:h-8 flex-1 px-2.5 rounded-lg border-slate-200 bg-white text-base md:text-xs"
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
          <Label className="block text-xs font-semibold text-slate-700 mb-1">
            Nota interna de ruta <span className="font-normal text-slate-400">(opcional)</span>
          </Label>
          <Input
            type="text"
            value={edge.description || ''}
            onChange={(e) =>
              onUpdateEdge(edge.id, (ed) => ({ ...ed, description: e.target.value }))
            }
            placeholder="Ej: Priorizar si el cliente ya indicó su distrito o talla"
            className="min-h-11 md:min-h-0 h-auto px-3 py-2 rounded-xl border-slate-200 bg-white text-base md:text-[0.78125rem] text-slate-800 placeholder:text-slate-400"
          />
        </div>

        {/* Además, saltar automáticamente en... */}
        <div className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[0.8125rem] md:text-[0.78125rem] font-semibold text-slate-800 leading-snug">
              Además, saltar automáticamente en...
            </p>
            {(hasRequiredFieldsSkip || Boolean(toolsSkipRule)) && (
              <Select
                value={edge.autoSkipMatch || 'all'}
                onValueChange={(val) =>
                  onUpdateEdge(edge.id, (ed) => ({
                    ...ed,
                    autoSkipMatch: val as 'all' | 'any',
                  }))
                }
              >
                <SelectTrigger className="w-auto h-11 md:h-7 px-2.5 rounded-lg border-slate-200 bg-white text-sm md:text-xs font-medium text-slate-800 shadow-none shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="all" className="text-sm md:text-xs">
                    todas las condiciones
                  </SelectItem>
                  <SelectItem value="any" className="text-sm md:text-xs">
                    cualquiera de las condiciones
                  </SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>

          {hasRequiredFieldsSkip && (
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[0.8125rem] md:text-[0.78125rem] font-semibold text-slate-900">
                  Campos requeridos llenados
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Quitar regla"
                  onClick={() => removeAutoSkipRule('required_fields_filled')}
                  className="h-11 w-11 md:h-6 md:w-6 text-slate-400 hover:text-rose-600"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </Button>
              </div>
              {sourceRequiredSlots.length === 0 ? (
                <p className="text-xs md:text-[0.71875rem] text-rose-700 leading-snug">
                  Este paso ya no marca datos como requeridos — la condición se cumple de inmediato y el paso saltará al instante, sin capturar datos.
                </p>
              ) : (
                <p className="text-xs md:text-[0.71875rem] text-slate-500">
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
                <span className="text-[0.8125rem] md:text-[0.78125rem] font-semibold text-slate-900">
                  Herramientas usadas
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Quitar herramienta"
                  onClick={() => removeAutoSkipRule('tools_used')}
                  className="h-11 w-11 md:h-6 md:w-6 text-slate-400 hover:text-rose-600"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </Button>
              </div>
              <div className="max-h-36 md:max-h-24 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-50">
                {AVAILABLE_FLOW_TOOLS.map((tool) => {
                  const active = (toolsSkipRule.tools || []).some(
                    (t) => normalizeToolId(t) === tool.id
                  );
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => toggleToolInSkip(tool.id)}
                      className={`w-full min-h-11 md:min-h-0 text-left px-2.5 py-2 md:py-1 text-sm md:text-xs cursor-pointer transition-colors ${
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
            <p className="text-xs md:text-[0.71875rem] text-slate-500 leading-snug">
              Este paso aún no expone datos, acciones ni objetivo — configura el paso para habilitar auto-transiciones.
            </p>
          )}

          {(!toolsSkipRule || !hasRequiredFieldsSkip) && (
            <div className="flex flex-wrap gap-2 pt-0.5">
              {!toolsSkipRule && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => addAutoSkipRule('tools_used')}
                  className="rounded-full border-slate-200 hover:border-[#164e43] text-xs font-medium text-slate-700 hover:text-[#164e43] gap-1"
                >
                  <IoAddOutline className="w-3.5 h-3.5" />
                  <span>Herramientas usadas</span>
                </Button>
              )}
              {!hasRequiredFieldsSkip && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => addAutoSkipRule('required_fields_filled')}
                  className="rounded-full border-slate-200 hover:border-[#164e43] text-xs font-medium text-slate-700 hover:text-[#164e43] gap-1"
                >
                  <IoAddOutline className="w-3.5 h-3.5" />
                  <span>Campos requeridos llenados</span>
                </Button>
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

const HelpTipPopover: React.FC<{ text: string; className?: string }> = ({ text, className }) => (
  <Popover>
    <PopoverTrigger asChild>
      <button
        type="button"
        aria-label="Más información"
        className="relative before:absolute before:-inset-2.5 md:before:hidden text-slate-400 hover:text-slate-600 cursor-pointer shrink-0 inline-flex items-center justify-center select-none"
      >
        <IoHelpCircleOutline className={className || 'w-4 h-4'} />
      </button>
    </PopoverTrigger>
    <PopoverContent
      side="top"
      align="start"
      className="w-72 max-w-[calc(100vw-1.5rem)] rounded-xl border-slate-200 bg-slate-50 px-3 py-2 text-xs md:text-[0.71875rem] text-slate-600 shadow-lg"
    >
      {text}
    </PopoverContent>
  </Popover>
);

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
  // Saludo state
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

  const filteredRuleProducts = useMemo(() => {
    const q = ruleSearchTerm.trim().toLowerCase();
    return q ? products.filter((p) => p.name.toLowerCase().includes(q)) : products;
  }, [products, ruleSearchTerm]);

  const filteredRuleCats = useMemo(() => {
    const q = ruleSearchTerm.trim().toLowerCase();
    return q ? categoriesList.filter((cat) => cat.toLowerCase().includes(q)) : categoriesList;
  }, [categoriesList, ruleSearchTerm]);

  const isRuleProdOpen = Boolean(openRuleSearchId?.endsWith(':prod'));
  const isRuleCatOpen = Boolean(openRuleSearchId?.endsWith(':cat'));
  const ruleProdScrollRef = useRef<HTMLDivElement>(null);
  const ruleCatScrollRef = useRef<HTMLDivElement>(null);

  const ruleProdVirtualizer = useVirtualizer({
    count: isRuleProdOpen ? filteredRuleProducts.length : 0,
    getScrollElement: () => ruleProdScrollRef.current,
    estimateSize: () => 38,
    overscan: 6,
    getItemKey: (index) => filteredRuleProducts[index]?.id ?? index,
  });

  const ruleCatVirtualizer = useVirtualizer({
    count: isRuleCatOpen ? filteredRuleCats.length : 0,
    getScrollElement: () => ruleCatScrollRef.current,
    estimateSize: () => 38,
    overscan: 6,
    getItemKey: (index) => filteredRuleCats[index] ?? index,
  });

  useEffect(() => {
    if (!isRuleProdOpen) return;
    const raf = window.requestAnimationFrame(() => ruleProdVirtualizer.measure());
    return () => window.cancelAnimationFrame(raf);
  }, [isRuleProdOpen, filteredRuleProducts.length, ruleProdVirtualizer]);

  useEffect(() => {
    if (!isRuleCatOpen) return;
    const raf = window.requestAnimationFrame(() => ruleCatVirtualizer.measure());
    return () => window.cancelAnimationFrame(raf);
  }, [isRuleCatOpen, filteredRuleCats.length, ruleCatVirtualizer]);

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
        isWide ? 'md:max-w-[32.5rem]' : 'md:max-w-[25.625rem]'
      } bg-white md:border-l border-slate-200 shadow-2xl flex flex-col animate-fade-in transition-all`}
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] md:pt-2.5 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
        {greetingMode ? (
          <h3 className="text-base md:text-[0.96875rem] font-bold text-slate-900 truncate flex-1">
            {node.title}
          </h3>
        ) : (
          <Input
            type="text"
            value={node.title}
            onChange={(e) =>
              onUpdateNode(node.id, (n) => ({ ...n, title: e.target.value }))
            }
            className="h-11 md:h-auto px-2 md:px-1 py-0.5 border-transparent bg-transparent shadow-none text-base md:text-[0.96875rem] font-bold text-slate-900 focus-visible:border-slate-200 focus-visible:ring-0 min-w-0 flex-1"
          />
        )}

        <div className="flex items-center gap-1 relative shrink-0">
          <span className="w-2 h-2 rounded-full bg-amber-500 mr-1" title="Cambios en borrador" />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onToggleWide}
            title={isWide ? 'Vista compacta' : 'Ampliar panel'}
            className="hidden md:inline-flex h-8 w-8 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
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
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Opciones del flujo"
                className="h-11 w-11 md:h-8 md:w-8 rounded-xl md:rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <IoEllipsisVerticalOutline className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 max-w-[calc(100vw-1.5rem)] rounded-xl p-1">
              <DropdownMenuItem
                onSelect={() =>
                  onUpdateNode(node.id, (n) => ({ ...n, active: !n.active }))
                }
                className="min-h-11 md:min-h-0 rounded-lg text-sm md:text-[0.78125rem] text-slate-700 cursor-pointer"
              >
                {node.active ? 'Desactivar' : 'Activar'}
              </DropdownMenuItem>
              {!greetingMode && (
                <>
                  <DropdownMenuItem
                    onSelect={() => onDuplicateNode(node)}
                    className="min-h-11 md:min-h-0 rounded-lg text-sm md:text-[0.78125rem] text-slate-700 cursor-pointer"
                  >
                    Duplicar flujo
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => onDeleteNode(node.id)}
                    className="min-h-11 md:min-h-0 rounded-lg text-sm md:text-[0.78125rem] text-rose-600 focus:text-rose-600 focus:bg-rose-50 cursor-pointer"
                  >
                    Eliminar flujo
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            type="button"
            size="sm"
            onClick={onClose}
            className="h-11 md:h-8 px-3.5 md:px-3 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem] font-semibold gap-1 select-none active:scale-[0.98]"
          >
            <IoCheckmarkOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
            <span>Listo</span>
          </Button>
        </div>
      </div>

      {/* Sticky Variation Tabs for Checkout */}
      {checkoutMode && (
        <div className="shrink-0 border-b border-slate-100 px-3 py-2 md:py-1.5 bg-white space-y-1">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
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
                  className={`min-h-11 md:min-h-0 inline-flex items-center gap-1.5 px-3 md:px-2.5 py-1.5 md:py-1 rounded-xl md:rounded-lg border text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors select-none active:scale-[0.98] ${
                    isActiveTab
                      ? 'bg-[#ecfdf5]/50 border-[#164e43] text-[#164e43]'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span>{v.name}</span>
                  {count === 0 ? (
                    <Badge
                      variant="secondary"
                      className="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-500 text-xs md:text-[0.625rem] font-semibold border-transparent"
                    >
                      Inactiva
                    </Badge>
                  ) : (
                    <span className="text-xs md:text-[0.6875rem] text-slate-500 font-medium">
                      {count} {count === 1 ? 'tipo' : 'tipos'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {!activeVariation.isSystem && (
            <Button
              type="button"
              variant="link"
              size="sm"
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
              className="min-h-11 md:min-h-0 h-auto px-1 md:p-0 text-xs md:text-[0.71875rem] font-semibold text-rose-600 gap-1"
            >
              <IoTrashOutline className="w-3.5 h-3.5" />
              <span>Eliminar variación</span>
            </Button>
          )}
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3 md:p-2.5 pb-[max(2rem,env(safe-area-inset-bottom))] md:pb-3 space-y-2.5 md:space-y-2">
        {/* ================================================================
            VARIANT A: SALUDO INSPECTOR
           ================================================================ */}
        {greetingMode ? (
          <>
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <Label className="text-sm md:text-[0.8125rem] font-bold text-slate-800">
                  Mensajes del saludo
                </Label>
                <HelpTipPopover text="Estos bloques se envían al recibir el primer mensaje del cliente. Puedes combinar texto, fotos/PDF, audios o un enlace a tu catálogo visual." />
              </div>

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
                    <div key={item.id} className="p-2.5 relative group">
                      {item.kind === 'text' ? (
                        <div className="flex items-stretch gap-2">
                          <Textarea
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
                            className="flex-1 min-w-0 text-base md:text-[0.8125rem] text-slate-900 bg-transparent resize-y leading-relaxed rounded-xl border-slate-100 px-3 py-2 shadow-none"
                          />
                          {greetingItems.length > 1 && (
                            <div className="flex flex-col items-center justify-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveGreetingItem(-1)}
                                title="Subir"
                                className="min-w-11 min-h-11 md:min-w-0 md:min-h-0 px-2 py-1 md:px-1.5 md:py-0.5 rounded-lg text-xs md:text-[0.6875rem] text-slate-400 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-25 cursor-pointer select-none"
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                disabled={idx === greetingItems.length - 1}
                                onClick={() => moveGreetingItem(1)}
                                title="Bajar"
                                className="min-w-11 min-h-11 md:min-w-0 md:min-h-0 px-2 py-1 md:px-1.5 md:py-0.5 rounded-lg text-xs md:text-[0.6875rem] text-slate-400 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-25 cursor-pointer select-none"
                              >
                                ↓
                              </button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={deleteGreetingItem}
                                title="Eliminar"
                                className="h-11 w-11 md:h-6 md:w-6 text-slate-400 hover:text-rose-600"
                              >
                                <IoTrashOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
                              </Button>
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
                              <Badge
                                variant="secondary"
                                className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs md:text-[0.6875rem] font-semibold border-transparent"
                              >
                                Enlace
                              </Badge>
                              <p className="text-xs md:text-[0.78125rem] text-slate-600 truncate mt-0.5">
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
                                  className="min-w-11 min-h-11 md:min-w-0 md:min-h-0 px-2 py-1 md:px-1.5 md:py-0.5 rounded-lg text-xs md:text-[0.6875rem] text-slate-400 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-25 cursor-pointer select-none"
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === greetingItems.length - 1}
                                  onClick={() => moveGreetingItem(1)}
                                  className="min-w-11 min-h-11 md:min-w-0 md:min-h-0 px-2 py-1 md:px-1.5 md:py-0.5 rounded-lg text-xs md:text-[0.6875rem] text-slate-400 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-25 cursor-pointer select-none"
                                >
                                  ↓
                                </button>
                              </div>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={deleteGreetingItem}
                              className="h-11 w-11 md:h-7 md:w-7 text-slate-400 hover:text-rose-600"
                            >
                              <IoTrashOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            {item.kind === 'audio' ? (
                              <div className="flex-1 min-w-0 space-y-1">
                                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#164e43]">
                                  <IoMicOutline className="w-3.5 h-3.5" />
                                  <span className="truncate">{item.name || 'Nota de voz'}</span>
                                </div>
                                {item.dataUrl && (
                                  <AudioPlayerBox src={item.dataUrl} />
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
                                <span className="text-sm md:text-[0.78125rem] font-medium text-slate-700 truncate">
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
                                  className="min-w-11 min-h-11 md:min-w-0 md:min-h-0 px-2 py-1 md:px-1.5 md:py-0.5 rounded-lg text-xs md:text-[0.6875rem] text-slate-400 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-25 cursor-pointer select-none"
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === greetingItems.length - 1}
                                  onClick={() => moveGreetingItem(1)}
                                  className="min-w-11 min-h-11 md:min-w-0 md:min-h-0 px-2 py-1 md:px-1.5 md:py-0.5 rounded-lg text-xs md:text-[0.6875rem] text-slate-400 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-25 cursor-pointer select-none"
                                >
                                  ↓
                                </button>
                              </div>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={deleteGreetingItem}
                              className="h-11 w-11 md:h-7 md:w-7 text-slate-400 hover:text-rose-600 shrink-0"
                            >
                              <IoTrashOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
                            </Button>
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
                    <Input
                      type="url"
                      autoFocus
                      value={linkDraft}
                      onChange={(e) => setLinkDraft(e.target.value)}
                      placeholder="Ej: tutienda.com/catalogo"
                      className="h-11 md:h-auto px-3.5 py-2.5 rounded-xl border-2 border-[#164e43] bg-white text-base md:text-[0.8125rem] text-slate-900 placeholder:text-slate-400"
                    />
                    <div className="flex items-center gap-2">
                      <Button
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
                        className="flex-1 h-11 md:h-9 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.8125rem] font-semibold"
                      >
                        Agregar enlace
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          setAddingLinkInline(false);
                          setLinkDraft('');
                        }}
                        className="h-11 md:h-9 text-sm md:text-[0.8125rem] font-semibold text-slate-700 hover:text-slate-900"
                      >
                        Cancelar
                      </Button>
                    </div>
                  </div>
                )}

                <div className="flex flex-col items-start gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleToggleAudioRecording('greeting')}
                    className={`h-11 md:h-9 rounded-xl text-sm md:text-[0.78125rem] font-semibold gap-1.5 ${
                      recordingFor === 'greeting'
                        ? 'border-rose-400 bg-rose-50 text-rose-700 hover:bg-rose-100 animate-pulse'
                        : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <IoMicOutline className="w-4 h-4 text-slate-400" />
                    <span>
                      {recordingFor === 'greeting' ? 'Detener grabación' : 'Grabar audio'}
                    </span>
                  </Button>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-11 md:h-9 rounded-xl border-slate-200 bg-white text-slate-800 hover:bg-slate-50 text-sm md:text-[0.78125rem] font-semibold gap-1.5"
                      >
                        <IoAddOutline className="w-4 h-4" />
                        <span>Agregar mensaje</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl p-1.5 space-y-1">
                      <DropdownMenuItem
                        onSelect={() => greetingFileInputRef.current?.click()}
                        className="min-h-11 md:min-h-0 rounded-xl px-2.5 py-2.5 md:py-2 flex items-start gap-2.5 cursor-pointer"
                      >
                        <IoImageOutline className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                        <div>
                          <p className="text-sm md:text-[0.78125rem] font-semibold text-slate-800">
                            Foto o archivo
                          </p>
                          <p className="text-xs md:text-[0.6875rem] text-slate-400">
                            Imágenes, video, audio o PDF · máximo 3 archivos
                          </p>
                        </div>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() => setAddingLinkInline(true)}
                        className="min-h-11 md:min-h-0 rounded-xl px-2.5 py-2.5 md:py-2 flex items-start gap-2.5 cursor-pointer"
                      >
                        <IoLinkOutline className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                        <div>
                          <p className="text-sm md:text-[0.78125rem] font-semibold text-slate-800">Enlace</p>
                          <p className="text-xs md:text-[0.6875rem] text-slate-400">
                            Catálogo o tienda. También queda en Catálogo visual.
                          </p>
                        </div>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            </div>

            {/* Cómo se envía (RadioGroup) */}
            <div className="pt-2.5 border-t border-slate-100 space-y-2">
              <div className="flex items-center gap-1.5">
                <Label className="text-sm md:text-[0.8125rem] font-bold text-slate-800">Cómo se envía</Label>
                <HelpTipPopover text="Elige si Maya debe copiar tu saludo palabra por palabra o adaptarlo al mensaje del cliente." />
              </div>

              <RadioGroup
                value={node.greetingSendMode || 'adapted'}
                onValueChange={(val) =>
                  onUpdateNode(node.id, (n) => ({
                    ...n,
                    greetingSendMode: val as GreetingSendMode,
                  }))
                }
                className="space-y-2 gap-0"
              >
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
                    <label
                      key={opt.id}
                      className="w-full min-h-11 md:min-h-0 text-left flex items-start gap-2.5 py-2 md:py-1.5 cursor-pointer group"
                    >
                      <RadioGroupItem value={opt.id} className="mt-0.5" />
                      <div>
                        <p className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">{opt.title}</p>
                        {selected && (
                          <p className="text-xs text-slate-500 leading-snug mt-0.5">{opt.desc}</p>
                        )}
                      </div>
                    </label>
                  );
                })}
              </RadioGroup>
            </div>

            {/* Mensaje si algo falla */}
            <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
              <div className="flex items-center gap-1.5">
                <Label className="text-sm md:text-[0.8125rem] font-bold text-slate-800">
                  Mensaje si algo falla
                </Label>
                <HelpTipPopover text="Respuesta de respaldo si falla la conexión con el modelo o hay un error temporal al saludar." />
              </div>
              <Textarea
                rows={3}
                value={node.greetingFallbackMessage || ''}
                onChange={(e) =>
                  onUpdateNode(node.id, (n) => ({
                    ...n,
                    greetingFallbackMessage: e.target.value,
                  }))
                }
                placeholder="Hola, gracias por escribirnos. ¿Me confirmas por favor qué producto te interesa?"
                className="px-3.5 py-2.5 rounded-xl border-slate-200 text-base md:text-[0.78125rem] text-slate-800 placeholder:text-slate-400 resize-y"
              />
            </div>
          </>
        ) : checkoutMode ? (
          /* ================================================================
             VARIANT B: CARRITO Y CHECKOUT INSPECTOR
             ================================================================ */
          <>
            {/* Objetivo + Accesible */}
            <div className="space-y-2.5">
              <div>
                <div className="flex items-center gap-1.5 mb-1">
                  <Label className="text-sm md:text-[0.78125rem] font-semibold text-slate-700">Objetivo</Label>
                  <HelpTipPopover text="Define qué debe confirmar Maya antes de crear el pedido (carrito, envío, cobro y resumen)." />
                </div>
                <Textarea
                  rows={3}
                  value={node.prompt}
                  onChange={(e) =>
                    onUpdateNode(node.id, (n) => ({ ...n, prompt: e.target.value }))
                  }
                  className="px-3 py-2 rounded-xl border-slate-200 text-base md:text-[0.78125rem] text-slate-800 resize-y"
                />
              </div>

              <div className="min-h-11 md:min-h-0 flex items-center justify-between gap-3 py-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm md:text-[0.78125rem] font-semibold text-slate-700">
                    Accesible desde cualquier punto
                  </span>
                  <HelpTipPopover text="Permite que el cliente pase directo al checkout apenas diga que quiere comprar o pagar, desde cualquier paso." />
                </div>
                <Switch
                  checked={Boolean(node.accessibleFromAnywhere)}
                  onCheckedChange={(checked) =>
                    onUpdateNode(node.id, (n) => ({
                      ...n,
                      accessibleFromAnywhere: checked,
                    }))
                  }
                  aria-label="Accesible desde cualquier punto"
                />
              </div>
              {node.accessibleFromAnywhere && (
                <div>
                  <Label className="block text-xs font-medium text-slate-600 mb-1">
                    ¿Cuándo debería el cliente poder saltar aquí?
                  </Label>
                  <Textarea
                    rows={2}
                    value={node.accessibleCondition || ''}
                    onChange={(e) =>
                      onUpdateNode(node.id, (n) => ({
                        ...n,
                        accessibleCondition: e.target.value,
                      }))
                    }
                    placeholder={`El cliente pide explícitamente ir a "${node.title}".`}
                    className="px-3 py-2 rounded-xl border-slate-200 text-base md:text-xs text-slate-800"
                  />
                </div>
              )}
            </div>

            {/* Cómo cobras */}
            <div className="pt-2.5 border-t border-slate-100 space-y-2">
              <h4 className="text-sm md:text-[0.8125rem] font-bold text-slate-900">Cómo cobras</h4>
              {(() => {
                const assigned = storeDeliveries.filter((d) =>
                  isDeliveryAssignedToVariation(activeVariation.assignedDeliveryIds, d)
                );
                if (assigned.length === 0) {
                  return (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
                      Esta variación no tiene envíos asignados.
                    </div>
                  );
                }
                return (
                  <div className="space-y-2">
                    <div className="space-y-1.5 text-sm md:text-[0.78125rem]">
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
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        onClick={() => onNavigateSubTab('envios-plazos')}
                        className="min-h-11 md:min-h-0 h-auto p-0 pt-0.5 text-xs font-medium text-[#164e43] underline underline-offset-2 hover:text-[#123e35]"
                      >
                        Editar envíos y condiciones del adelanto
                      </Button>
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
                            className="w-full min-h-11 md:min-h-0 px-3 py-2.5 md:py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-50/70 cursor-pointer select-none"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <IoChevronDownOutline
                                className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                                  isExpanded ? 'rotate-0' : '-rotate-90'
                                }`}
                              />
                              <span className="text-sm md:text-[0.8125rem] font-bold text-slate-900 truncate">
                                {d.deliveryName}
                              </span>
                            </div>
                            <Badge
                              variant="outline"
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs md:text-[0.6875rem] font-semibold shrink-0 ${
                                isCod
                                  ? 'bg-amber-50 text-amber-800 border-amber-200/70'
                                  : 'bg-[#ecfdf5] text-[#164e43] border-[#bbf7d0]'
                              }`}
                            >
                              <IoCardOutline className="w-3 h-3" />
                              <span>{isCod ? 'Contra entrega' : 'Pago adelantado'}</span>
                            </Badge>
                          </button>
                          {isExpanded && (
                            <div className="px-3 pb-2.5 pt-1 border-t border-slate-100 space-y-2 text-xs">
                              <div className="flex items-center gap-1.5 text-slate-500">
                                <IoLocationOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span>Zonas: {d.zoneName}</span>
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <Select
                                  value=""
                                  onValueChange={(val) => {
                                    if (val) moveDeliveryToVariation(d.id, val);
                                  }}
                                >
                                  <SelectTrigger className="flex-1 h-11 md:h-8 px-3 md:px-2.5 rounded-xl md:rounded-lg border-slate-200 bg-white text-base md:text-xs font-normal text-slate-700 shadow-none">
                                    <SelectValue placeholder="Mover a..." />
                                  </SelectTrigger>
                                  <SelectContent className="rounded-xl">
                                    {checkoutVariations
                                      .filter((v) => v.id !== activeVariation.id)
                                      .map((v) => (
                                        <SelectItem key={v.id} value={v.id} className="text-sm md:text-xs">
                                          {v.name}
                                        </SelectItem>
                                      ))}
                                    <SelectItem value="__new__" className="text-sm md:text-xs">
                                      Nueva variación...
                                    </SelectItem>
                                  </SelectContent>
                                </Select>
                                <Button
                                  type="button"
                                  variant="link"
                                  size="sm"
                                  onClick={() => onNavigateSubTab('envios-plazos')}
                                  className="min-h-11 md:min-h-0 h-auto p-0 text-xs text-[#164e43] font-semibold gap-1 shrink-0"
                                >
                                  <IoOpenOutline className="w-3 h-3" />
                                  <span>Editar en Envíos</span>
                                </Button>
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
            <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-sm md:text-[0.8125rem] font-bold text-slate-900">
                  Pagos en línea en este flujo
                </span>
                <HelpTipPopover text="Si está activo y tienes Mercado Pago conectado, Maya generará y enviará automáticamente el enlace de cobro para esta variación." />
              </div>
              <label className="min-h-11 md:min-h-0 py-1.5 md:py-1 flex items-start gap-2.5 cursor-pointer">
                <Checkbox
                  checked={activeVariation.onlinePaymentEnabled}
                  onCheckedChange={(checked) =>
                    updateActiveVariation((v) => ({
                      ...v,
                      onlinePaymentEnabled: Boolean(checked),
                    }))
                  }
                  className="mt-0.5"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">Pago en línea</p>
                  <p className="text-xs text-slate-500">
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
                          className="relative before:absolute before:-inset-y-2 before:-inset-x-1 md:before:hidden text-[#164e43] underline underline-offset-2 font-medium hover:text-[#123e35] cursor-pointer"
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
            <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
              <Label className="block text-sm md:text-[0.8125rem] font-bold text-slate-900">
                Tiempo para que el cliente pague
              </Label>
              <div className="flex items-center gap-2">
                <Input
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
                  className="flex-1 min-w-0 h-11 md:h-auto px-3 py-2 rounded-xl border-slate-200 bg-slate-50/70 text-base md:text-[0.8125rem] text-slate-900 focus-visible:bg-white"
                />
                <Select
                  value={activeVariation.paymentTimeoutUnit}
                  onValueChange={(val) =>
                    updateActiveVariation((v) => ({
                      ...v,
                      paymentTimeoutUnit: val as CheckoutVariationConfig['paymentTimeoutUnit'],
                    }))
                  }
                >
                  <SelectTrigger className="w-32 md:w-28 h-11 md:h-auto px-3 py-2 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] font-normal text-slate-800 shadow-none shrink-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    <SelectItem value="Minutos" className="text-sm md:text-[0.8125rem]">
                      Minutos
                    </SelectItem>
                    <SelectItem value="Horas" className="text-sm md:text-[0.8125rem]">
                      Horas
                    </SelectItem>
                    <SelectItem value="Días" className="text-sm md:text-[0.8125rem]">
                      Días
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <p className="hidden md:block text-[0.71875rem] text-slate-500 leading-snug">
                Durante este tiempo guardamos el precio y el stock para el cliente. Los cambios aplican solo a pedidos nuevos.
              </p>
            </div>

            {/* Resumen del pedido + Vista previa */}
            <div className="pt-2.5 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm md:text-[0.8125rem] font-bold text-slate-900">Resumen del pedido</span>
                  <HelpTipPopover text="Es el mensaje exacto que Maya enviará al cliente al crear su pedido. Haz clic en Editar para personalizar textos y variables dinámicas." />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSummaryModalOpen(true)}
                  className="h-11 md:h-7 px-3.5 md:px-3 rounded-xl border-slate-200 hover:border-[#164e43] text-sm md:text-xs font-semibold text-slate-700 hover:text-[#164e43]"
                >
                  Editar
                </Button>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-slate-500 mr-1">Vista previa</span>
                  <Tabs
                    value={previewTab}
                    onValueChange={(val) =>
                      setPreviewTab(val as 'contra_entrega' | 'con_adelantado' | 'pago_anticipado')
                    }
                  >
                    <TabsList className="h-auto bg-transparent p-0 gap-1.5 flex-wrap">
                      {(
                        [
                          ['contra_entrega', 'Contra entrega'],
                          ['con_adelantado', 'Con adelantado'],
                          ['pago_anticipado', 'Pago anticipado'],
                        ] as const
                      ).map(([id, label]) => (
                        <TabsTrigger
                          key={id}
                          value={id}
                          className="min-h-11 md:min-h-0 py-2 md:py-1.5 px-3 md:px-2.5 rounded-xl border border-slate-200 bg-white text-xs md:text-[0.71875rem] font-semibold text-slate-700 data-[state=active]:bg-[#ecfdf5] data-[state=active]:border-[#bbf7d0] data-[state=active]:text-[#164e43] data-[state=active]:shadow-none select-none active:scale-[0.98]"
                        >
                          {label}
                        </TabsTrigger>
                      ))}
                    </TabsList>
                  </Tabs>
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
                        ? `Adelanto (${advPct}%: ${sym}${formatPriceNumber(advAmt)}, saldo: ${sym}${formatPriceNumber(balance)})`
                        : 'Pago completo anticipado';

                  const rawTpl = activeVariation.orderSummaryTemplate?.trim();
                  const isCustomTpl = Boolean(rawTpl && rawTpl !== DEFAULT_ORDER_SUMMARY_TEMPLATE.trim());

                  if (isCustomTpl && rawTpl) {
                    const renderedPreview = rawTpl
                      .replace(/\{\{\s*productos\s*\}\}/gi, `• 2 × ${p1?.name || 'Polo de algodón'} — ${sym}${formatPriceNumber(p1Price)} c/u\n• 1 × ${p2?.name || 'Gorra bordada'} — ${sym}${formatPriceNumber(p2Price)}`)
                      .replace(/\{\{\s*modalidad\s*\}\}/gi, storeDeliveries[0]?.deliveryName || 'Recíbelo Mañana')
                      .replace(/\{\{\s*envio\s*\}\}/gi, `${sym}${formatPriceNumber(shipCost)}`)
                      .replace(/\{\{\s*subtotal\s*\}\}/gi, `${sym}${formatPriceNumber(subtotal)}`)
                      .replace(/\{\{\s*descuento\s*\}\}/gi, `${sym}0.00`)
                      .replace(/\{\{\s*total\s*\}\}/gi, `${sym}${formatPriceNumber(total)}`)
                      .replace(/\{\{\s*contacto\s*\}\}/gi, 'Ana Torres · 987654321')
                      .replace(/\{\{\s*direccion\s*\}\}/gi, 'Av. Larco 345, Miraflores')
                      .replace(/\{\{\s*metodo_pago\s*\}\}/gi, payMethodPreview)
                      .replace(/\{\{\s*validez\s*\}\}/gi, validityLabel);
                    return (
                      <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-1.5 text-sm md:text-[0.78125rem] text-slate-700">
                        <p className="text-sm md:text-[0.78125rem] font-bold text-slate-900">Así quedaría tu orden</p>
                        <pre className="whitespace-pre-wrap font-sans leading-relaxed text-sm md:text-[0.78125rem] text-slate-700">
                          {renderedPreview}
                        </pre>
                        {!/\{\{\s*validez\s*\}\}/i.test(rawTpl) && (
                          <p className="text-slate-400 text-xs md:text-[0.71875rem]">
                            Válida por {validityLabel}
                          </p>
                        )}
                      </div>
                    );
                  }

                  return (
                    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-2 text-sm md:text-[0.78125rem] text-slate-700">
                      <p className="text-sm md:text-[0.78125rem] font-bold text-slate-900">Así quedaría tu orden</p>
                      <div className="space-y-1">
                        <p>
                          • 2 × {p1?.name || 'Polo de algodón'} — {sym}{formatPriceNumber(p1Price)} c/u
                        </p>
                        <p>
                          • 1 × {p2?.name || 'Gorra bordada'} — {sym}{formatPriceNumber(p2Price)}
                        </p>
                      </div>
                      <div className="space-y-0.5">
                        <p>
                          Envío ({storeDeliveries[0]?.deliveryName || 'Recíbelo Mañana'}): {sym}{formatPriceNumber(shipCost)}
                        </p>
                        <p className="font-bold text-slate-900">
                          Total: {sym}{formatPriceNumber(total)}
                        </p>
                        {previewTab === 'con_adelantado' && (
                          <div className="pt-0.5 text-xs text-[#164e43] font-semibold">
                            <p>Adelanto ({advPct}%): {sym}{formatPriceNumber(advAmt)}</p>
                            <p className="text-slate-600 font-medium">Saldo al entregar: {sym}{formatPriceNumber(balance)}</p>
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
                      <div className="space-y-0.5 pt-0.5 text-xs text-slate-600">
                        <p className="font-bold text-slate-900">Pago</p>
                        <p>• {payMethodPreview}</p>
                        <p className="text-slate-400 text-xs md:text-[0.71875rem]">Válida por {validityLabel}</p>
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
                  <Label className="text-sm md:text-[0.78125rem] font-semibold text-slate-700">Pasos</Label>
                  <HelpTipPopover text="Secuencia ordenada que sigue Maya al armar el pedido y validar datos de entrega." />
                </div>
                {stepsModifiedFromPreset && presetOriginal && (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    onClick={() => {
                      onUpdateNode(node.id, (n) => ({
                        ...n,
                        stepsInstructions: presetOriginal.stepsInstructions,
                      }));
                      notifyAction('Pasos restaurados al original', 'info');
                    }}
                    className="min-h-11 md:min-h-0 h-auto p-0 text-xs md:text-[0.71875rem] font-semibold text-[#164e43] gap-1"
                  >
                    <IoRefreshOutline className="w-3.5 h-3.5" />
                    <span>Restaurar el original</span>
                  </Button>
                )}
              </div>
              <Textarea
                rows={4}
                value={node.stepsInstructions || ''}
                onChange={(e) =>
                  onUpdateNode(node.id, (n) => ({ ...n, stepsInstructions: e.target.value }))
                }
                placeholder="Instrucciones paso a paso que sigue el vendedor..."
                className="px-3 py-2 rounded-xl border-slate-200 bg-slate-50/40 text-base md:text-[0.78125rem] text-slate-800 leading-relaxed focus-visible:bg-white resize-y"
              />
            </div>

            <div>
              <div className="flex items-center gap-1.5 mb-1.5">
                <Label className="text-sm md:text-[0.78125rem] font-semibold text-slate-700">
                  Instrucciones adicionales
                </Label>
                <HelpTipPopover text="Reglas puntuales o excepciones de cierre (por ejemplo, recargos, promociones o aclaraciones de envío)." />
              </div>
              <Textarea
                rows={2}
                value={node.additionalInstructions || ''}
                onChange={(e) =>
                  onUpdateNode(node.id, (n) => ({
                    ...n,
                    additionalInstructions: e.target.value,
                  }))
                }
                placeholder="Ej: aclaraciones o excepciones para este flujo."
                className="px-3 py-2 rounded-xl border-slate-200 bg-slate-50/40 text-base md:text-[0.78125rem] text-slate-800 focus-visible:bg-white resize-y"
              />
            </div>

            {/* Ejemplo de respuesta (empty clickable card -> active textarea) */}
            <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Label className="text-sm md:text-[0.8125rem] font-bold text-slate-900">Ejemplo de respuesta</Label>
                  <HelpTipPopover text="Ejemplo real de cómo responde tu marca en esta variación de checkout para que Maya imite tu estilo y estructura." />
                </div>
                {(exampleEditing || Boolean(activeVariation.responseExample)) && (
                  <span className="text-xs md:text-[0.6875rem] text-slate-400 tabular-nums">
                    {(activeVariation.responseExample || '').length}/1000
                  </span>
                )}
              </div>

              {exampleEditing || Boolean(activeVariation.responseExample) ? (
                <Textarea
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
                  className="px-3.5 py-2.5 rounded-xl border-2 border-[#164e43] bg-white text-base md:text-[0.78125rem] text-slate-800 resize-y"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setExampleEditing(true)}
                  className="w-full min-h-11 rounded-xl border border-slate-200/80 bg-slate-50/60 hover:bg-slate-50 hover:border-slate-300 px-3.5 py-3 text-center transition-colors cursor-pointer select-none"
                >
                  <p className="text-sm md:text-[0.78125rem] font-bold text-slate-900">
                    Escribe una respuesta de ejemplo
                  </p>
                  <p className="hidden md:block text-[0.71875rem] text-slate-500 leading-snug mt-0.5 max-w-[18.125rem] mx-auto">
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
                <Label className="text-sm md:text-[0.78125rem] font-semibold text-slate-700">Objetivo</Label>
                <HelpTipPopover text="Explica qué meta debe cumplir Maya en este paso antes de avanzar al siguiente." />
              </div>
              <Textarea
                rows={3}
                value={node.prompt}
                onChange={(e) =>
                  onUpdateNode(node.id, (n) => ({ ...n, prompt: e.target.value }))
                }
                placeholder="Describe qué debe lograr tu vendedor en este paso"
                className="px-3 py-2.5 md:py-2 rounded-xl border-slate-200 text-base md:text-[0.78125rem] text-slate-800 resize-y"
              />
            </div>

            {/* 2. Accesible desde cualquier punto */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3 py-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm md:text-[0.78125rem] font-semibold text-slate-700">
                    Accesible desde cualquier punto
                  </span>
                  <HelpTipPopover text="Si está activado, el cliente podrá saltar directamente a este paso desde cualquier etapa." />
                </div>

                <Switch
                  checked={Boolean(node.accessibleFromAnywhere)}
                  onCheckedChange={(checked) =>
                    onUpdateNode(node.id, (n) => ({
                      ...n,
                      accessibleFromAnywhere: checked,
                    }))
                  }
                  aria-label="Accesible desde cualquier punto"
                />
              </div>

              {node.accessibleFromAnywhere && (
                <div>
                  <Label className="block text-xs font-medium text-slate-600 mb-1">
                    ¿Cuándo debería el cliente poder saltar aquí?
                  </Label>
                  <Textarea
                    rows={2}
                    value={node.accessibleCondition || ''}
                    onChange={(e) =>
                      onUpdateNode(node.id, (n) => ({
                        ...n,
                        accessibleCondition: e.target.value,
                      }))
                    }
                    placeholder={`El cliente pide explícitamente ir a "${node.title}".`}
                    className="px-3 py-2.5 md:py-2 rounded-xl border-slate-200 text-base md:text-xs text-slate-800"
                  />
                </div>
              )}
            </div>

            {/* 3. Pasos */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5">
                  <Label className="text-sm md:text-[0.78125rem] font-semibold text-slate-700">Pasos</Label>
                  <HelpTipPopover text="Lista numerada o guiada con el procedimiento exacto que Maya ejecuta en esta etapa." />
                </div>
                {stepsModifiedFromPreset && presetOriginal && (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    onClick={() => {
                      onUpdateNode(node.id, (n) => ({
                        ...n,
                        stepsInstructions: presetOriginal.stepsInstructions,
                      }));
                      notifyAction('Pasos restaurados al original', 'info');
                    }}
                    className="min-h-11 md:min-h-0 h-auto p-0 text-xs md:text-[0.71875rem] font-semibold text-[#164e43] gap-1 select-none"
                  >
                    <IoRefreshOutline className="w-3.5 h-3.5" />
                    <span>Restaurar el original</span>
                  </Button>
                )}
              </div>
              <Textarea
                rows={5}
                value={node.stepsInstructions || ''}
                onChange={(e) =>
                  onUpdateNode(node.id, (n) => ({ ...n, stepsInstructions: e.target.value }))
                }
                placeholder={'Ej:\nAntes de recomendar, pregunta para qué lo necesita.\nSi lleva un producto, ofrece el que suele acompañarlo.\nLo que no vendemos: propón la alternativa más cercana.'}
                className="px-3 py-2.5 md:py-2 rounded-xl border-slate-200 bg-slate-50/40 text-base md:text-[0.78125rem] text-slate-800 leading-relaxed focus-visible:bg-white resize-y"
              />
            </div>

            {/* 4. Instrucciones adicionales */}
            <div>
              <div className="flex items-center gap-1.5 mb-1.5">
                <Label className="text-sm md:text-[0.78125rem] font-semibold text-slate-700">
                  Instrucciones adicionales
                </Label>
                <HelpTipPopover text="Aclaraciones, límites o excepciones que Maya debe respetar en todo momento dentro de este flujo." />
              </div>
              <Textarea
                rows={2}
                value={node.additionalInstructions || ''}
                onChange={(e) =>
                  onUpdateNode(node.id, (n) => ({
                    ...n,
                    additionalInstructions: e.target.value,
                  }))
                }
                placeholder="Ej: aclaraciones o excepciones para este flujo."
                className="px-3 py-2.5 md:py-2 rounded-xl border-slate-200 bg-slate-50/40 text-base md:text-[0.78125rem] text-slate-800 focus-visible:bg-white resize-y"
              />
            </div>

            {/* 4b. Ejemplo de respuesta */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5">
                  <Label className="text-sm md:text-[0.78125rem] font-semibold text-slate-700">
                    Ejemplo de respuesta
                  </Label>
                  <HelpTipPopover text="Ejemplo o guía concreta de cómo redactar y estructurar las respuestas en este paso (respetando tu tono y personalidad)." />
                </div>
                <span className="text-xs md:text-[0.6875rem] font-medium text-slate-400 tabular-nums">
                  {(node.responseExample || '').length}/1000
                </span>
              </div>
              <Textarea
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
                className="px-3 py-2.5 md:py-2 rounded-xl border-slate-200 bg-slate-50/40 text-base md:text-[0.78125rem] text-slate-800 leading-relaxed focus-visible:bg-white resize-y"
              />
            </div>

            {/* 5. Productos (Catalog node) */}
            {catalogMode && (
              <div className="pt-2.5 border-t border-slate-100 space-y-2.5 md:space-y-2">
                <h4 className="text-sm md:text-[0.8125rem] font-bold text-slate-900">Productos</h4>

                <div>
                  <div className="flex items-center gap-1.5 mb-1">
                    <Label className="block text-xs font-semibold text-slate-700">
                      Cómo se presentan los productos
                    </Label>
                    <HelpTipPopover
                      className="w-3.5 h-3.5"
                      text="Define si Maya describe cada producto con detalle, envía un cierre breve o solo muestra fotos."
                    />
                  </div>
                  <Select
                    value={productPres.presentationMode}
                    onValueChange={(val) =>
                      onUpdateNode(node.id, (n) => ({
                        ...n,
                        productPresentation: {
                          ...productPres,
                          presentationMode: val as ProductPresentationConfig['presentationMode'],
                        },
                      }))
                    }
                  >
                    <SelectTrigger className="w-full h-11 md:h-auto px-3 py-2 rounded-xl border-slate-200 bg-white text-base md:text-[0.78125rem] font-normal text-slate-800 shadow-none">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl">
                      <SelectItem value="detalle" className="text-sm md:text-[0.78125rem]">
                        Detalle de cada producto
                      </SelectItem>
                      <SelectItem value="solo_cierre" className="text-sm md:text-[0.78125rem]">
                        Solo un mensaje de cierre
                      </SelectItem>
                      <SelectItem value="sin_texto_final" className="text-sm md:text-[0.78125rem]">
                        Sin texto final
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-2.5 items-start">
                  <div>
                    <div className="flex items-center gap-1 mb-1">
                      <Label className="block text-xs font-semibold text-slate-700">
                        Texto de cada foto
                      </Label>
                      <HelpTipPopover
                        className="w-3.5 h-3.5"
                        text="Etiqueta debajo de cada imagen enviada al cliente."
                      />
                    </div>
                    <Select
                      value={productPres.photoCaptionMode}
                      onValueChange={(val) =>
                        onUpdateNode(node.id, (n) => ({
                          ...n,
                          productPresentation: {
                            ...productPres,
                            photoCaptionMode: val as ProductPresentationConfig['photoCaptionMode'],
                          },
                        }))
                      }
                    >
                      <SelectTrigger className="w-full h-11 md:h-auto px-2.5 py-2 rounded-xl border-slate-200 bg-white text-base md:text-[0.78125rem] font-normal text-slate-800 shadow-none">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-xl">
                        <SelectItem value="nombre_precio" className="text-sm md:text-[0.78125rem]">
                          Nombre y precio
                        </SelectItem>
                        <SelectItem value="solo_nombre" className="text-sm md:text-[0.78125rem]">
                          Solo nombre
                        </SelectItem>
                        <SelectItem value="sin_texto" className="text-sm md:text-[0.78125rem]">
                          Sin texto
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-1 text-xs md:text-[0.71875rem] leading-tight">
                      <span className="font-semibold text-slate-700 flex items-center gap-1">
                        <span>Fotos al mostrar productos</span>
                        <HelpTipPopover
                          className="w-3.5 h-3.5"
                          text={`Rango mínimo y máximo de imágenes que Maya enviará al recomendar productos (${productPres.minPhotos} a ${productPres.maxPhotos}).`}
                        />
                      </span>
                      <span className="font-semibold text-slate-700 whitespace-nowrap tabular-nums">
                        hasta {productPres.maxPhotos} fotos
                      </span>
                    </div>

                    {/* Dual-handle shadcn Slider (1 to 6) */}
                    <Slider
                      min={1}
                      max={6}
                      step={1}
                      value={[productPres.minPhotos, productPres.maxPhotos]}
                      onValueChange={([nextMin, nextMax]) =>
                        onUpdateNode(node.id, (n) => ({
                          ...n,
                          productPresentation: {
                            ...productPres,
                            minPhotos: Math.min(nextMin ?? 1, nextMax ?? 5),
                            maxPhotos: Math.max(nextMin ?? 1, nextMax ?? 5),
                          },
                        }))
                      }
                      aria-label="Cantidad de fotos al mostrar productos"
                      className="py-2"
                    />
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
              <div className="pt-2.5 border-t border-slate-100 space-y-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm md:text-[0.8125rem] font-bold text-slate-900">Datos</span>
                  <HelpTipPopover text="Lo que tu vendedor debe recoger del cliente en este flujo. Los obligatorios bloquean la salida hasta llenarse." />
                </div>

                {checkoutMode ? (
                  <div className="divide-y divide-slate-100 text-sm md:text-[0.78125rem]">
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
                            <span className="text-xs md:text-[0.71875rem] text-slate-400 font-normal truncate">
                              {row.key}
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-slate-400 shrink-0">Obligatorio</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <>
                    <div className="space-y-2.5 md:space-y-2">
                      {structuredSlots.map((slot) => (
                        <div key={slot.id} className="space-y-1.5">
                          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                            <Input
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
                              className="flex-1 sm:flex-none sm:w-28 min-w-0 h-11 md:h-8 px-2.5 rounded-xl bg-slate-100/80 border-transparent focus-visible:border-[#164e43] focus-visible:bg-white text-base md:text-[0.78125rem] font-medium text-slate-900 shadow-none"
                            />
                            <Select
                              value={slot.type === 'Correo' ? 'Email' : slot.type}
                              onValueChange={(val) =>
                                syncStructuredSlots(
                                  structuredSlots.map((s) =>
                                    s.id === slot.id
                                      ? { ...s, type: val as StructuredDataSlotType }
                                      : s
                                  )
                                )
                              }
                            >
                              <SelectTrigger className="flex-1 min-w-0 h-11 md:h-8 px-2 rounded-xl border-slate-200 bg-white text-base md:text-xs font-normal text-slate-800 shadow-none">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="rounded-xl">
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
                                  <SelectItem key={t} value={t} className="text-sm md:text-xs">
                                    {t}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>

                            <label className="inline-flex items-center gap-1.5 min-h-11 md:min-h-0 text-xs md:text-[0.71875rem] text-slate-500 cursor-pointer shrink-0 select-none">
                              <Checkbox
                                checked={slot.required}
                                onCheckedChange={(checked) =>
                                  syncStructuredSlots(
                                    structuredSlots.map((s) =>
                                      s.id === slot.id ? { ...s, required: Boolean(checked) } : s
                                    )
                                  )
                                }
                              />
                              <span>obligatorio</span>
                            </label>

                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => {
                                const dup: StructuredDataSlot = {
                                  ...slot,
                                  id: `slot-${Date.now()}`,
                                  name: `${slot.name}_copia`,
                                };
                                syncStructuredSlots([...structuredSlots, dup]);
                              }}
                              title="Duplicar dato"
                              className="h-11 w-11 md:h-6 md:w-6 text-slate-400 hover:text-[#164e43] shrink-0 active:scale-[0.98] select-none"
                            >
                              <IoCopyOutline className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() =>
                                syncStructuredSlots(
                                  structuredSlots.filter((s) => s.id !== slot.id)
                                )
                              }
                              title="Eliminar dato"
                              className="h-11 w-11 md:h-6 md:w-6 text-slate-400 hover:text-rose-600 shrink-0 active:scale-[0.98] select-none"
                            >
                              <IoTrashOutline className="w-3.5 h-3.5" />
                            </Button>
                          </div>

                          <Textarea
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
                            className="px-3 py-2.5 md:py-2 rounded-xl border-slate-200 bg-white text-base md:text-xs text-slate-700 resize-y"
                          />

                          {slot.type === 'Lista de opciones' && (
                            <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-2.5 space-y-2">
                              <p className="text-xs md:text-[0.6875rem] font-semibold text-slate-600">
                                Opciones permitidas
                              </p>
                              {(slot.options || []).length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {(slot.options || []).map((opt, oIdx) => (
                                    <span
                                      key={`${slot.id}-opt-${oIdx}`}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#ecfdf5] border border-[#bbf7d0] text-[#164e43] text-xs md:text-[0.71875rem] font-medium"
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
                                        className="relative before:absolute before:-inset-2.5 md:before:hidden text-[#164e43]/70 hover:text-rose-600 cursor-pointer"
                                      >
                                        <IoCloseOutline className="w-3 h-3" />
                                      </button>
                                    </span>
                                  ))}
                                </div>
                              )}
                              <div className="flex items-center gap-1.5">
                                <Input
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
                                  className="h-11 md:h-8 flex-1 min-w-0 px-2.5 rounded-lg border-slate-200 bg-white text-base md:text-xs text-slate-800"
                                />
                                <Button
                                  type="button"
                                  size="sm"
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
                                  className="h-11 md:h-8 px-3 md:px-2.5 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs md:text-[0.71875rem] font-semibold shrink-0 select-none active:scale-[0.98]"
                                >
                                  Añadir
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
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
                        className="h-11 md:h-8 rounded-xl border-dashed border-slate-300 hover:border-[#164e43] text-xs font-semibold text-slate-700 hover:text-[#164e43] gap-1 select-none active:scale-[0.98]"
                      >
                        <IoAddOutline className="w-3.5 h-3.5" />
                        <span>Añadir dato</span>
                      </Button>

                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <span>Preguntar</span>
                        <Select
                          value={node.askSlotsMode || 'uno_por_uno'}
                          onValueChange={(val) =>
                            onUpdateNode(node.id, (n) => ({
                              ...n,
                              askSlotsMode: val as 'uno_por_uno' | 'todos_juntos',
                            }))
                          }
                        >
                          <SelectTrigger className="w-auto h-11 md:h-7 px-2.5 rounded-xl border-slate-200 bg-white text-base md:text-xs font-medium text-slate-800 shadow-none">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="rounded-xl">
                            <SelectItem value="uno_por_uno" className="text-sm md:text-xs">
                              uno por uno
                            </SelectItem>
                            <SelectItem value="todos_juntos" className="text-sm md:text-xs">
                              todos juntos
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* REGLAS AUTOMÁTICAS SECTION */}
            {!checkoutMode && showRulesSection && (
              <div className="pt-2.5 border-t border-slate-100 space-y-2">
                <div>
                  <h4 className="text-sm md:text-[0.8125rem] font-bold text-slate-900">Reglas automáticas</h4>
                  <p className="text-xs md:text-[0.71875rem] text-slate-500 mt-0.5 leading-snug">
                    Cuando pase algo específico, tu vendedor ejecuta una acción de inmediato. Hasta 5 reglas.
                  </p>
                </div>

                <div className="space-y-2.5">
                  {autoRules.map((rule) => {
                    const matchedProd = products.find((p) => p.id === rule.productId);
                    const isSearchingProd = openRuleSearchId === `${rule.id}:prod`;
                    const isSearchingCat = openRuleSearchId === `${rule.id}:cat`;
                    const ruleProdVirtualItems = isSearchingProd ? ruleProdVirtualizer.getVirtualItems() : [];
                    const ruleCatVirtualItems = isSearchingCat ? ruleCatVirtualizer.getVirtualItems() : [];
                    return (
                      <div key={rule.id} className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <span className="w-16 text-xs font-medium text-slate-500 shrink-0">
                            Cuando
                          </span>
                          <Input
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
                            className="h-11 md:h-8 flex-1 min-w-0 px-3 rounded-xl bg-slate-100/80 border-transparent focus-visible:border-[#164e43] focus-visible:bg-white text-base md:text-xs text-slate-900 placeholder:text-slate-400 shadow-none"
                          />
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="w-16 text-xs font-medium text-slate-500 shrink-0">
                            Entonces
                          </span>
                          <Select
                            value={rule.action}
                            onValueChange={(val) => {
                              setOpenRuleSearchId(null);
                              onUpdateNode(node.id, (n) => ({
                                ...n,
                                autoRules: (n.autoRules || []).map((r) =>
                                  r.id === rule.id
                                    ? { ...r, action: val as AutoRuleAction }
                                    : r
                                ),
                              }));
                            }}
                          >
                            <SelectTrigger className="flex-1 min-w-0 h-11 md:h-8 px-2.5 rounded-xl border-slate-200 bg-white text-base md:text-[0.78125rem] font-medium text-slate-800 shadow-none">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl">
                              <SelectItem value="send_product" className="text-sm md:text-[0.78125rem]">
                                Enviar producto
                              </SelectItem>
                              <SelectItem value="send_category" className="text-sm md:text-[0.78125rem]">
                                Enviar por categoría
                              </SelectItem>
                              <SelectItem value="other" className="text-sm md:text-[0.78125rem]">
                                Otro
                              </SelectItem>
                            </SelectContent>
                          </Select>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() =>
                              onUpdateNode(node.id, (n) => ({
                                ...n,
                                autoRules: (n.autoRules || []).filter((r) => r.id !== rule.id),
                              }))
                            }
                            className="h-11 w-11 md:h-7 md:w-7 text-slate-400 hover:text-rose-600 shrink-0 active:scale-[0.98] select-none"
                          >
                            <IoTrashOutline className="w-3.5 h-3.5" />
                          </Button>
                        </div>

                        {rule.action === 'send_product' && (
                          <Popover
                            open={isSearchingProd}
                            onOpenChange={(open) => {
                              setOpenRuleSearchId(open ? `${rule.id}:prod` : null);
                              if (open) setRuleSearchTerm('');
                            }}
                          >
                            <PopoverTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                className="w-full justify-between gap-2 h-11 md:h-9 px-3 rounded-xl bg-slate-100/80 hover:bg-slate-100 text-sm md:text-[0.78125rem] font-normal text-slate-800 select-none"
                              >
                                <span className={`truncate ${matchedProd ? 'font-medium text-slate-900' : 'text-slate-400'}`}>
                                  {matchedProd
                                    ? `${matchedProd.name} (${matchedProd.sku || matchedProd.id.slice(0, 6)})`
                                    : 'Busca el producto por nombre'}
                                </span>
                                <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent
                              align="start"
                              className="w-[var(--radix-popover-trigger-width)] max-w-[calc(100vw-1.5rem)] rounded-2xl border-slate-200 p-2 space-y-1.5 shadow-xl"
                            >
                              <Input
                                type="text"
                                autoFocus
                                value={ruleSearchTerm}
                                onChange={(e) => setRuleSearchTerm(e.target.value)}
                                placeholder="Buscar producto..."
                                className="h-11 md:h-8 px-3 rounded-xl border-2 border-[#164e43] text-base md:text-xs"
                              />
                              <div ref={ruleProdScrollRef} className="max-h-40 overflow-y-auto">
                                {filteredRuleProducts.length === 0 ? (
                                  <p className="px-2.5 py-2 text-xs text-slate-400">Sin resultados</p>
                                ) : ruleProdVirtualItems.length > 0 ? (
                                  <div
                                    style={{
                                      height: `${ruleProdVirtualizer.getTotalSize()}px`,
                                      width: '100%',
                                      position: 'relative',
                                    }}
                                  >
                                    {ruleProdVirtualItems.map((virtualRow) => {
                                      const p = filteredRuleProducts[virtualRow.index];
                                      if (!p) return null;
                                      return (
                                        <div
                                          key={p.id}
                                          data-index={virtualRow.index}
                                          ref={ruleProdVirtualizer.measureElement}
                                          style={{
                                            position: 'absolute',
                                            top: 0,
                                            left: 0,
                                            width: '100%',
                                            transform: `translateY(${virtualRow.start}px)`,
                                          }}
                                          className="pb-0.5"
                                        >
                                          <button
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
                                            className="w-full min-h-11 md:min-h-0 text-left px-2.5 py-2 md:py-1.5 rounded-lg hover:bg-[#ecfdf5] text-sm md:text-xs text-slate-800 hover:text-[#164e43] flex items-center justify-between gap-2 cursor-pointer select-none"
                                          >
                                            <span className="truncate">{p.name}</span>
                                            <span className="text-xs md:text-[0.65625rem] text-slate-400 shrink-0">
                                              {p.sku || p.id.slice(0, 6)}
                                            </span>
                                          </button>
                                        </div>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  <div className="space-y-0.5">
                                    {filteredRuleProducts.slice(0, 15).map((p) => (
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
                                        className="w-full min-h-11 md:min-h-0 text-left px-2.5 py-2 md:py-1.5 rounded-lg hover:bg-[#ecfdf5] text-sm md:text-xs text-slate-800 hover:text-[#164e43] flex items-center justify-between gap-2 cursor-pointer select-none"
                                      >
                                        <span className="truncate">{p.name}</span>
                                        <span className="text-xs md:text-[0.65625rem] text-slate-400 shrink-0">
                                          {p.sku || p.id.slice(0, 6)}
                                        </span>
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </PopoverContent>
                          </Popover>
                        )}

                        {rule.action === 'send_category' && (
                          <Popover
                            open={isSearchingCat}
                            onOpenChange={(open) => {
                              setOpenRuleSearchId(open ? `${rule.id}:cat` : null);
                              if (open) setRuleSearchTerm('');
                            }}
                          >
                            <PopoverTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                className="w-full justify-between gap-2 h-11 md:h-9 px-3 rounded-xl bg-slate-100/80 hover:bg-slate-100 text-sm md:text-[0.78125rem] font-normal select-none"
                              >
                                <span className={`truncate ${rule.categoryName ? 'font-medium text-slate-900' : 'text-slate-400'}`}>
                                  {rule.categoryName || 'Nombre de la categoría (ej. Ofertas del mes)'}
                                </span>
                                <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent
                              align="start"
                              className="w-[var(--radix-popover-trigger-width)] max-w-[calc(100vw-1.5rem)] rounded-2xl border-slate-200 p-2 space-y-1.5 shadow-xl"
                            >
                              <Input
                                type="text"
                                autoFocus
                                value={ruleSearchTerm}
                                onChange={(e) => setRuleSearchTerm(e.target.value)}
                                placeholder="Buscar categoría..."
                                className="h-11 md:h-8 px-3 rounded-xl border-2 border-[#164e43] text-base md:text-xs"
                              />
                              <div ref={ruleCatScrollRef} className="max-h-40 overflow-y-auto">
                                {filteredRuleCats.length === 0 ? (
                                  <p className="px-2.5 py-2 text-xs text-slate-400">
                                    Sin resultados
                                  </p>
                                ) : ruleCatVirtualItems.length > 0 ? (
                                  <div
                                    style={{
                                      height: `${ruleCatVirtualizer.getTotalSize()}px`,
                                      width: '100%',
                                      position: 'relative',
                                    }}
                                  >
                                    {ruleCatVirtualItems.map((virtualRow) => {
                                      const cat = filteredRuleCats[virtualRow.index];
                                      if (!cat) return null;
                                      return (
                                        <div
                                          key={cat}
                                          data-index={virtualRow.index}
                                          ref={ruleCatVirtualizer.measureElement}
                                          style={{
                                            position: 'absolute',
                                            top: 0,
                                            left: 0,
                                            width: '100%',
                                            transform: `translateY(${virtualRow.start}px)`,
                                          }}
                                          className="pb-0.5"
                                        >
                                          <button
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
                                            className="w-full min-h-11 md:min-h-0 flex items-center text-left px-2.5 py-2 md:py-1.5 rounded-lg hover:bg-[#ecfdf5] text-sm md:text-xs text-slate-800 hover:text-[#164e43] cursor-pointer select-none"
                                          >
                                            {cat}
                                          </button>
                                        </div>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  <div className="space-y-0.5">
                                    {filteredRuleCats.slice(0, 15).map((cat) => (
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
                                        className="w-full min-h-11 md:min-h-0 flex items-center text-left px-2.5 py-2 md:py-1.5 rounded-lg hover:bg-[#ecfdf5] text-sm md:text-xs text-slate-800 hover:text-[#164e43] cursor-pointer select-none"
                                      >
                                        {cat}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </PopoverContent>
                          </Popover>
                        )}

                        {rule.action === 'other' && (
                          <Textarea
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
                            className="px-3 py-2.5 md:py-2 rounded-xl border-slate-200 text-base md:text-xs text-slate-800"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                {autoRules.length < 5 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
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
                    className="h-11 md:h-8 rounded-xl border-dashed border-slate-300 hover:border-[#164e43] text-xs font-semibold text-slate-700 hover:text-[#164e43] gap-1 select-none active:scale-[0.98]"
                  >
                    <IoAddOutline className="w-3.5 h-3.5" />
                    <span>Añadir</span>
                  </Button>
                )}
              </div>
            )}

            {/* MULTIMEDIA SECTION */}
            {!checkoutMode && showMediaSection && (
              <div className="pt-2.5 border-t border-slate-100 space-y-2">
                <h4 className="text-sm md:text-[0.8125rem] font-bold text-slate-900">Multimedia</h4>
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
                  className="w-full min-h-11 py-2.5 rounded-xl border border-dashed border-slate-300 hover:border-[#164e43] bg-slate-50/50 hover:bg-[#ecfdf5]/40 text-sm md:text-[0.78125rem] font-semibold text-slate-700 hover:text-[#164e43] flex items-center justify-center gap-2 cursor-pointer transition-colors select-none active:scale-[0.98]"
                >
                  <IoCloudUploadOutline className="w-4 h-4" />
                  <span>Subir archivo</span>
                </button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleToggleAudioRecording('multimedia')}
                  className={`h-11 md:h-8 rounded-xl text-xs font-semibold gap-1.5 select-none active:scale-[0.98] ${
                    recordingFor === 'multimedia'
                      ? 'border-rose-400 bg-rose-50 text-rose-700 hover:bg-rose-100 animate-pulse'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <IoMicOutline className="w-3.5 h-3.5" />
                  <span>{recordingFor === 'multimedia' ? 'Detener grabación' : 'Grabar audio'}</span>
                </Button>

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
                            <p className="text-xs font-medium text-slate-800 truncate">
                              {m.name}
                            </p>
                            {m.kind === 'audio' && m.dataUrl && (
                              <AudioPlayerBox src={m.dataUrl} className="mt-1" />
                            )}
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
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
                          className="h-11 w-11 md:h-6 md:w-6 text-slate-400 hover:text-rose-600 shrink-0 active:scale-[0.98] select-none"
                        >
                          <IoCloseOutline className="w-4 h-4" />
                        </Button>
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
                <div className="pt-2.5 border-t border-slate-100 flex flex-wrap gap-1.5">
                  {!showSlotsSection && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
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
                      className="h-11 md:h-8 rounded-xl border-dashed border-slate-300 hover:border-[#164e43] text-xs font-semibold text-slate-700 hover:text-[#164e43] gap-1 select-none active:scale-[0.98]"
                    >
                      <IoAddOutline className="w-3.5 h-3.5" />
                      <span>Datos</span>
                    </Button>
                  )}
                  {!showRulesSection && (!node.presetKey || node.presetKey === 'catalogo' || catalogMode) && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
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
                      className="h-11 md:h-8 rounded-xl border-dashed border-slate-300 hover:border-[#164e43] text-xs font-semibold text-slate-700 hover:text-[#164e43] gap-1 select-none active:scale-[0.98]"
                    >
                      <IoAddOutline className="w-3.5 h-3.5" />
                      <span>Regla automática</span>
                    </Button>
                  )}
                  {!showMediaSection && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setForceShowMedia(true)}
                      className="h-11 md:h-8 rounded-xl border-dashed border-slate-300 hover:border-[#164e43] text-xs font-semibold text-slate-700 hover:text-[#164e43] gap-1 select-none active:scale-[0.98]"
                    >
                      <IoAddOutline className="w-3.5 h-3.5" />
                      <span>Multimedia</span>
                    </Button>
                  )}
                </div>
              )}
          </>
        )}
      </div>
    </div>
  );
};

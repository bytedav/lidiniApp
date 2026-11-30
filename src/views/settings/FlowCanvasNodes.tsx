import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  Handle,
  Position,
  getBezierPath,
  getSmoothStepPath,
  type ConnectionLineComponentProps,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import type { FlowNodeItem, FlowEdgeItem } from '../../services/workspaceConfigService';
import {
  getAvailablePrearmadoPresets,
  isCheckoutNode,
  isEdgeMissingCondition,
  type OrderCreationFieldRequirement,
} from './flowHelpers';
import {
  IoAddOutline,
  IoBagHandleOutline,
  IoCarOutline,
  IoCheckmarkCircleOutline,
  IoCheckmarkOutline,
  IoCloseOutline,
  IoCreateOutline,
  IoInformationCircleOutline,
  IoPencilOutline,
  IoSparklesOutline,
  IoSwapHorizontalOutline,
  IoTrashOutline,
  IoWarningOutline,
} from '../../components/Icons';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '../../components/ui/tooltip';

export interface FlowConfigCallbacks {
  onSelectNode: (id: string) => void;
  onToggleAddMenu: (id: string) => void;
  onCloseAddMenu: () => void;
  onCreatePrearmadoChild: (parentId: string, presetKey: string) => void;
  onCreateCustomChild: (parentId: string, customTitle: string) => void;
  onSelectOrderCreation: (parentNodeId: string) => void;
  onEditEdge: (edgeId: string) => void;
  onInsertMiddleNode: (edgeId: string) => void;
  onDeleteEdge: (edgeId: string) => void;
}

export interface FlowConfigContextValue {
  availablePresets: ReturnType<typeof getAvailablePrearmadoPresets>;
  orderCreationRequirements: OrderCreationFieldRequirement[];
  callbacks: FlowConfigCallbacks;
}

const NOOP_FLOW_CALLBACKS: FlowConfigCallbacks = {
  onSelectNode: () => {},
  onToggleAddMenu: () => {},
  onCloseAddMenu: () => {},
  onCreatePrearmadoChild: () => {},
  onCreateCustomChild: () => {},
  onSelectOrderCreation: () => {},
  onEditEdge: () => {},
  onInsertMiddleNode: () => {},
  onDeleteEdge: () => {},
};

export const FlowConfigContext = createContext<FlowConfigContextValue>({
  availablePresets: [],
  orderCreationRequirements: [],
  callbacks: NOOP_FLOW_CALLBACKS,
});

export function useFlowConfigContext(): FlowConfigContextValue {
  return useContext(FlowConfigContext);
}

export interface FlowStepNodeData extends Record<string, unknown> {
  flowNode: FlowNodeItem;
  isSelected: boolean;
  isHighlighted: boolean;
  isAddMenuOpen: boolean;
  hasMissingEdgeFromHere: boolean;
  isReadOnly?: boolean;
}

export interface OrderCreationNodeData extends Record<string, unknown> {
  parentNodeId: string;
  isSelected: boolean;
}

export interface ConditionEdgeData extends Record<string, unknown> {
  edge: FlowEdgeItem;
  isSelected: boolean;
  isReadOnly?: boolean;
  labelOffsetY?: number;
}

export const StartPillNode: React.FC<NodeProps> = React.memo<NodeProps>(
  () => (
    <div className="px-4 py-1.5 rounded-full bg-white border border-slate-200/90 shadow-xs flex items-center gap-2 text-[0.78125rem] font-semibold text-slate-800 select-none">
      <svg className="w-3 h-3 text-[#164e43]" viewBox="0 0 16 16" fill="currentColor">
        <path d="M4.5 2.8a.6.6 0 0 1 .9-.52l8 4.9a.6.6 0 0 1 0 1.04l-8 4.9a.6.6 0 0 1-.9-.52V2.8Z" />
      </svg>
      <span>Inicio</span>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!w-2 !h-2 !bg-slate-300 !border-white"
      />
    </div>
  ),
  (prev, next) => prev.id === next.id && prev.data?.label === next.data?.label
);
StartPillNode.displayName = 'StartPillNode';

export const EndTerminalPillNode: React.FC<NodeProps> = React.memo<NodeProps>(
  () => (
    <div className="px-4 py-1.5 rounded-full bg-white border border-slate-200/90 shadow-xs flex items-center gap-2 text-xs font-semibold text-slate-700 select-none">
      <Handle
        type="target"
        position={Position.Top}
        className="!w-2 !h-2 !bg-slate-300 !border-white"
      />
      <span className="w-2 h-2 rounded-full bg-slate-400" />
      <span>Terminar conversación</span>
    </div>
  ),
  (prev, next) => prev.id === next.id && prev.data?.label === next.data?.label
);
EndTerminalPillNode.displayName = 'EndTerminalPillNode';

export const renderNodeIconBadge = (node: FlowNodeItem) => {
  const iconKind = node.iconKind;
  if (node.kind === 'greeting' || iconKind === 'flag') {
    return (
      <span className="w-8 h-8 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 21V4" />
          <path d="M5 4h11l-2 4 2 4H5" />
        </svg>
      </span>
    );
  }
  if (node.kind === 'handoff' || iconKind === 'handoff') {
    return (
      <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
        <IoSwapHorizontalOutline className="w-4 h-4" />
      </span>
    );
  }
  if (iconKind === 'bag') {
    return (
      <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
        <IoBagHandleOutline className="w-4 h-4" />
      </span>
    );
  }
  if (iconKind === 'cart') {
    return (
      <span className="w-8 h-8 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9" cy="20" r="1.3" />
          <circle cx="17" cy="20" r="1.3" />
          <path d="M3 4h2l2.4 11h10.8l2-7.5H6.2" />
        </svg>
      </span>
    );
  }
  if (iconKind === 'truck') {
    return (
      <span className="w-8 h-8 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
        <IoCarOutline className="w-4 h-4" />
      </span>
    );
  }
  if (iconKind === 'check') {
    return (
      <span className="w-8 h-8 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
        <IoCheckmarkCircleOutline className="w-4 h-4" />
      </span>
    );
  }
  if (iconKind === 'close') {
    return (
      <span className="w-8 h-8 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
        <IoCloseOutline className="w-4 h-4" />
      </span>
    );
  }
  return (
    <span className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
      <IoSparklesOutline className="w-4 h-4" />
    </span>
  );
};

const renderPresetMenuIcon = (iconKind: string) => {
  if (iconKind === 'bag') return <IoBagHandleOutline className="w-4 h-4 text-slate-400 shrink-0" />;
  if (iconKind === 'cart') {
    return (
      <svg className="w-4 h-4 text-slate-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="9" cy="20" r="1.2" />
        <circle cx="17" cy="20" r="1.2" />
        <path d="M3 4h2l2.4 11h10.8l2-7.5H6.2" />
      </svg>
    );
  }
  if (iconKind === 'truck') return <IoCarOutline className="w-4 h-4 text-slate-400 shrink-0" />;
  if (iconKind === 'check') return <IoCheckmarkCircleOutline className="w-4 h-4 text-slate-400 shrink-0" />;
  return <IoCloseOutline className="w-4 h-4 text-slate-400 shrink-0" />;
};

function areFlowNodeVisualFieldsEqual(a: FlowNodeItem, b: FlowNodeItem): boolean {
  if (a === b) return true;
  return (
    a.id === b.id &&
    a.kind === b.kind &&
    a.presetKey === b.presetKey &&
    a.title === b.title &&
    a.subtitle === b.subtitle &&
    a.categoryBadge === b.categoryBadge &&
    a.iconKind === b.iconKind &&
    a.accessibleFromAnywhere === b.accessibleFromAnywhere &&
    a.active === b.active &&
    a.prompt === b.prompt
  );
}

function areFlowStepPropsEqual(
  prev: NodeProps<Node<FlowStepNodeData>>,
  next: NodeProps<Node<FlowStepNodeData>>
): boolean {
  if (prev.id !== next.id) return false;
  const pd = prev.data;
  const nd = next.data;
  return (
    pd.isSelected === nd.isSelected &&
    pd.isHighlighted === nd.isHighlighted &&
    pd.isAddMenuOpen === nd.isAddMenuOpen &&
    pd.hasMissingEdgeFromHere === nd.hasMissingEdgeFromHere &&
    pd.isReadOnly === nd.isReadOnly &&
    areFlowNodeVisualFieldsEqual(pd.flowNode, nd.flowNode)
  );
}

const FlowStepCardNodeInner: React.FC<NodeProps<Node<FlowStepNodeData>>> = ({ data }) => {
  const {
    flowNode,
    isSelected,
    isHighlighted,
    isAddMenuOpen,
    isReadOnly = false,
  } = data;

  const { availablePresets, callbacks } = useFlowConfigContext();
  const {
    onSelectNode,
    onToggleAddMenu,
    onCloseAddMenu,
    onCreatePrearmadoChild,
    onCreateCustomChild,
  } = callbacks;

  const [customInputMode, setCustomInputMode] = useState(false);
  const [customTitle, setCustomTitle] = useState('');

  useEffect(() => {
    if (!isAddMenuOpen) {
      setCustomInputMode(false);
      setCustomTitle('');
    }
  }, [isAddMenuOpen]);

  const hasPrompt = Boolean(flowNode.prompt?.trim());
  const showPromptBox = flowNode.kind !== 'greeting';
  const needsSetup = showPromptBox && !hasPrompt;
  const subtitleBase = flowNode.categoryBadge || flowNode.subtitle || 'Flujo';
  const subtitleFull =
    flowNode.kind === 'greeting'
      ? 'Entrada · siempre primero'
      : `${subtitleBase}${flowNode.accessibleFromAnywhere ? ' · desde cualquier flujo' : ''}${
          !flowNode.active ? ' · Desactivado' : ''
        }`;

  const submitCustomChild = () => {
    const clean = customTitle.trim();
    if (!clean) return;
    onCreateCustomChild(flowNode.id, clean);
    setCustomTitle('');
    setCustomInputMode(false);
  };

  return (
    <div
      onClick={() => onSelectNode(flowNode.id)}
      className={`relative w-[17.25rem] rounded-2xl bg-white border p-3.5 pb-4 shadow-xs transition-all cursor-pointer select-none ${
        isSelected
          ? 'border-[#164e43] ring-2 ring-[#164e43]/20 shadow-md'
          : isHighlighted
            ? 'border-[#10b981] ring-2 ring-[#10b981]/30 shadow-md'
            : isAddMenuOpen || needsSetup
              ? 'border-amber-400 ring-1 ring-amber-200 shadow-sm'
              : 'border-slate-200/90 hover:border-slate-300'
      } ${!flowNode.active ? 'opacity-55' : ''}`}
    >
      <Handle
        type="target"
        position={Position.Top}
        className={
          isReadOnly
            ? '!w-2 !h-2 !opacity-0 !pointer-events-none'
            : '!w-2.5 !h-2.5 !bg-white !border-2 !border-slate-300 hover:!border-[#164e43]'
        }
      />

      {isCheckoutNode(flowNode) && (
        <Handle
          type="source"
          position={Position.Right}
          id="order-link-out"
          className={
            isReadOnly
              ? '!w-2 !h-2 !opacity-0 !pointer-events-none'
              : '!w-2 !h-2 !bg-slate-300 !border !border-white'
          }
        />
      )}

      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {renderNodeIconBadge(flowNode)}
          <div className="min-w-0">
            <p className="text-[0.84375rem] font-bold text-slate-900 truncate">{flowNode.title}</p>
            <p className="text-xs md:text-[0.71875rem] text-slate-500 truncate">{subtitleFull}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelectNode(flowNode.id);
          }}
          aria-label={`Editar ${flowNode.title}`}
          className="p-2 md:p-1 rounded-lg text-slate-400 hover:text-[#164e43] hover:bg-[#ecfdf5] shrink-0 cursor-pointer transition-colors"
        >
          <IoCreateOutline className="w-4 h-4" />
        </button>
      </div>

      {showPromptBox && (
        <div
          className={`mt-3 rounded-xl px-3 py-2 text-xs md:text-[0.71875rem] leading-relaxed line-clamp-4 border ${
            hasPrompt
              ? 'bg-slate-50/90 border-slate-100 text-slate-600'
              : 'bg-slate-50/70 border-slate-100 text-slate-400'
          }`}
        >
          {hasPrompt ? flowNode.prompt : 'Describe qué debe lograr tu vendedor en este paso'}
        </div>
      )}

      <Handle
        type="source"
        position={Position.Bottom}
        id="src-main"
        style={{ left: '50%' }}
        className={
          isReadOnly
            ? '!w-2 !h-2 !bg-slate-200 !border !border-white !-bottom-1 !pointer-events-none'
            : '!w-2.5 !h-2.5 !bg-white !border-2 !border-slate-300 hover:!border-[#164e43] !-bottom-1'
        }
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="src-left"
        style={{ left: '28%' }}
        className={
          isReadOnly
            ? '!w-2 !h-2 !opacity-0 !pointer-events-none !-bottom-1'
            : '!w-2 !h-2 !bg-slate-200 !border !border-white hover:!bg-[#164e43] !-bottom-1'
        }
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="src-right"
        style={{ left: '72%' }}
        className={
          isReadOnly
            ? '!w-2 !h-2 !opacity-0 !pointer-events-none !-bottom-1'
            : '!w-2 !h-2 !bg-slate-200 !border !border-white hover:!bg-[#164e43] !-bottom-1'
        }
      />

      {!isReadOnly && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleAddMenu(flowNode.id);
          }}
          title="Agregar siguiente paso"
          className={`nodrag nopan absolute left-1/2 -bottom-3 -translate-x-1/2 z-20 w-6 h-6 rounded-lg border shadow-xs flex items-center justify-center transition-colors cursor-pointer ${
            isAddMenuOpen
              ? 'bg-[#164e43] border-[#164e43] text-white'
              : 'bg-slate-100 hover:bg-[#ecfdf5] border-slate-200 text-slate-500 hover:text-[#164e43] hover:border-[#164e43]'
          }`}
        >
          <IoAddOutline className="w-3.5 h-3.5" />
        </button>
      )}

      {!isReadOnly && isAddMenuOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="nodrag nopan nowheel absolute left-1/2 top-full mt-4 -translate-x-1/2 z-50 w-[15.25rem] rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden text-left animate-scale-in"
        >
          <div className="px-3.5 pt-3 pb-1.5 flex items-center justify-between">
            <span className="text-xs md:text-[0.65625rem] font-bold tracking-wider uppercase text-slate-400">
              Prearmado
            </span>
            <button
              type="button"
              onClick={onCloseAddMenu}
              className="p-1.5 md:p-0.5 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <IoCloseOutline className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="px-2 pb-2 space-y-0.5 max-h-52 overflow-y-auto">
            {availablePresets.length === 0 ? (
              <p className="px-2 py-2 text-xs text-slate-400 leading-snug">
                Todos los flujos prearmados ya están en el canvas.
              </p>
            ) : (
              availablePresets.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => onCreatePrearmadoChild(flowNode.id, preset.key)}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2.5 md:py-2 rounded-xl hover:bg-[#ecfdf5]/70 text-sm md:text-[0.8125rem] font-medium text-slate-800 hover:text-[#164e43] transition-colors cursor-pointer text-left"
                >
                  {renderPresetMenuIcon(preset.iconKind)}
                  <span className="truncate">{preset.title}</span>
                </button>
              ))
            )}
          </div>

          <div className="border-t border-slate-100 px-3.5 pt-2.5 pb-3 space-y-2">
            <div className="text-xs md:text-[0.65625rem] font-bold tracking-wider uppercase text-slate-400">
              Custom
            </div>
            {!customInputMode ? (
              <button
                type="button"
                onClick={() => setCustomInputMode(true)}
                className="w-full flex items-center gap-2.5 px-2 py-2 md:py-1.5 -mx-1 rounded-xl hover:bg-[#ecfdf5]/70 text-sm md:text-[0.8125rem] font-medium text-slate-800 hover:text-[#164e43] transition-colors cursor-pointer text-left"
              >
                <IoSparklesOutline className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Flujo custom</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <Input
                  type="text"
                  autoFocus
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      submitCustomChild();
                    } else if (e.key === 'Escape') {
                      setCustomInputMode(false);
                    }
                  }}
                  placeholder="Nombre del flujo"
                  className="flex-1 min-w-0 h-11 md:h-auto px-3 py-1.5 rounded-xl border-2 border-[#164e43] bg-white text-base md:text-[0.8125rem] text-slate-900"
                />
                <Button
                  type="button"
                  size="icon"
                  onClick={submitCustomChild}
                  disabled={!customTitle.trim()}
                  aria-label="Crear flujo custom"
                  className={`w-11 h-11 md:w-8 md:h-8 rounded-xl shrink-0 ${
                    customTitle.trim()
                      ? 'bg-[#164e43] hover:bg-[#123e35] text-white'
                      : 'bg-[#ecfdf5] text-[#164e43]/40'
                  }`}
                >
                  <IoCheckmarkOutline className="w-4 h-4" />
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const FlowStepCardNode = React.memo(FlowStepCardNodeInner, areFlowStepPropsEqual);
FlowStepCardNode.displayName = 'FlowStepCardNode';

export const OrderCreationSystemNode: React.FC<NodeProps<Node<OrderCreationNodeData>>> = React.memo(
  ({ data }) => {
    const { parentNodeId, isSelected } = data;
    const { orderCreationRequirements, callbacks } = useFlowConfigContext();

    return (
      <div
        onClick={() => callbacks.onSelectOrderCreation(parentNodeId)}
        className={`relative w-[18.125rem] rounded-2xl bg-white border p-4 shadow-none transition-all cursor-pointer select-none ${
          isSelected
            ? 'border-[#164e43] ring-2 ring-[#164e43]/15 shadow-sm'
            : 'border-slate-200/90 hover:border-slate-300'
        }`}
      >
      <Handle
        type="target"
        position={Position.Left}
        className="!w-2 !h-2 !bg-slate-300 !border !border-white"
      />

      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
        <div className="flex items-center gap-2 min-w-0">
          <svg
            className="w-4 h-4 text-slate-600 shrink-0"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2" />
          </svg>
          <p className="text-[0.84375rem] font-bold text-slate-900 truncate">Creación del pedido</p>
        </div>
        <IoInformationCircleOutline className="w-4 h-4 text-slate-400 shrink-0" />
      </div>

      <div className="py-2.5 space-y-1.5 text-xs md:text-[0.71875rem] text-slate-500 border-b border-slate-200/70">
        <p>Guarda los productos y los datos confirmados del cliente.</p>
        <p>Disponible en la pantalla de Pedidos.</p>
      </div>

      <div className="py-2.5 space-y-2 border-b border-slate-200/70">
        <p className="text-xs md:text-[0.6875rem] font-semibold text-slate-700">Datos obligatorios</p>
        <div className="space-y-2">
          {orderCreationRequirements.map((req) => (
            <div key={req.key} className="text-xs md:text-[0.71875rem] leading-snug">
              <p className="font-semibold text-slate-800">{req.label}</p>
              {!req.universal && (
                <p className="text-slate-400 truncate">
                  Obligatorio en las modalidades: {req.modalities.join(', ')}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>

      <p className="pt-2.5 text-xs md:text-[0.6875rem] text-slate-400 leading-snug">
        Recoge una vez; reutiliza el código postal, la dirección y las respuestas confirmadas.
      </p>
    </div>
  );
  },
  (prev, next) =>
    prev.id === next.id &&
    prev.data.parentNodeId === next.data.parentNodeId &&
    prev.data.isSelected === next.data.isSelected
);
OrderCreationSystemNode.displayName = 'OrderCreationSystemNode';

function areEdgeCoordsEqual(prev: EdgeProps, next: EdgeProps): boolean {
  return (
    prev.id === next.id &&
    prev.sourceX === next.sourceX &&
    prev.sourceY === next.sourceY &&
    prev.targetX === next.targetX &&
    prev.targetY === next.targetY &&
    prev.sourcePosition === next.sourcePosition &&
    prev.targetPosition === next.targetPosition
  );
}

export const SystemDashedEdge: React.FC<EdgeProps> = React.memo(
  ({
    id,
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  }) => {
    const [edgePath, labelX, labelY] = getBezierPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
    });

    return (
      <>
        <BaseEdge
          id={id}
          path={edgePath}
          style={{
            stroke: '#94a3b8',
            strokeWidth: 1.75,
            strokeDasharray: '5 4',
          }}
        />
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'none',
            }}
            className="px-2.5 py-1 rounded-full bg-white border border-slate-200 text-xs md:text-[0.6875rem] font-medium text-slate-600 shadow-2xs whitespace-nowrap"
          >
            Al confirmar pedido
          </div>
        </EdgeLabelRenderer>
      </>
    );
  },
  areEdgeCoordsEqual
);
SystemDashedEdge.displayName = 'SystemDashedEdge';

export const CustomDashedConnectionLine: React.FC<ConnectionLineComponentProps> = ({
  fromX,
  fromY,
  toX,
  toY,
  fromPosition,
  toPosition,
}) => {
  const [edgePath] = getBezierPath({
    sourceX: fromX,
    sourceY: fromY,
    sourcePosition: fromPosition,
    targetX: toX,
    targetY: toY,
    targetPosition: toPosition,
  });

  return (
    <g>
      <path fill="none" stroke="#164e43" strokeWidth={2} strokeDasharray="6 4" d={edgePath} />
      <circle cx={toX} cy={toY} r={4} fill="#164e43" />
      <g transform={`translate(${toX + 12}, ${toY - 12})`}>
        <rect x={0} y={0} width={88} height={24} rx={6} fill="#1e293b" />
        <text x={44} y={15} textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="600">
          Ruta entrante
        </text>
      </g>
    </g>
  );
};

function areConditionEdgePropsEqual(
  prev: EdgeProps<Edge<ConditionEdgeData>>,
  next: EdgeProps<Edge<ConditionEdgeData>>
): boolean {
  if (!areEdgeCoordsEqual(prev, next)) return false;
  return (
    prev.data?.edge === next.data?.edge &&
    prev.data?.isSelected === next.data?.isSelected &&
    prev.data?.isReadOnly === next.data?.isReadOnly &&
    (prev.data?.labelOffsetY ?? 0) === (next.data?.labelOffsetY ?? 0)
  );
}

const ConditionBezierEdgeInner: React.FC<EdgeProps<Edge<ConditionEdgeData>>> = ({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
}) => {
  const [hovered, setHovered] = useState(false);
  const { callbacks } = useFlowConfigContext();

  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 12,
    offset: 28,
  });

  const edge = data?.edge;
  if (!edge) {
    return <BaseEdge id={id} path={edgePath} style={{ stroke: '#cbd5e1', strokeWidth: 1.85 }} />;
  }

  const isStartEdge = edge.from === 'start';
  const missing = isEdgeMissingCondition(edge);
  const cType = edge.conditionType || 'ai_conversation';
  const rawCond = edge.condition || '';
  const cleanLabel = rawCond.replace(/^Si\s*·\s*/i, '').trim();

  const summaryText =
    cType === 'all_instructions'
      ? 'Cuando cumple todas las instrucciones del paso'
      : cType === 'structured_conditions' && edge.structuredRules?.length
        ? `${edge.structuredRules[0].field}${
            edge.structuredRules[0].value ? ` = ${edge.structuredRules[0].value}` : ''
          }${edge.structuredRules.length > 1 ? ` (+${edge.structuredRules.length - 1})` : ''}`
        : cleanLabel || rawCond;

  const fullTooltipText =
    cType === 'structured_conditions' && edge.structuredRules?.length
      ? edge.structuredRules
          .map((r) => `${r.field}${r.value ? ` = ${r.value}` : ''}`)
          .join(' · ')
      : summaryText;

  const labelOffsetY = data?.labelOffsetY ?? 0;
  const showToolbar = !isStartEdge && !data?.isReadOnly && (hovered || Boolean(data?.isSelected));

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke: data?.isSelected ? '#164e43' : hovered ? '#64748b' : '#cbd5e1',
          strokeWidth: data?.isSelected ? 2.4 : 1.85,
        }}
      />
      {!isStartEdge && (
        <EdgeLabelRenderer>
          <div
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY + labelOffsetY}px)`,
              pointerEvents: 'all',
            }}
            className="nodrag nopan z-20 flex flex-col items-center gap-1.5"
          >
            {missing ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  callbacks.onEditEdge(id);
                }}
                title="falta definir cuándo"
                className={`px-3 py-1 rounded-full bg-[#fde68a] border text-[#92400e] text-xs md:text-[0.71875rem] font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer transition-all ${
                  data?.isSelected
                    ? 'border-[#164e43] ring-2 ring-[#164e43]/20'
                    : 'border-amber-300/90 hover:border-amber-500'
                }`}
              >
                <IoWarningOutline className="w-3.5 h-3.5 shrink-0" />
                <span className="whitespace-nowrap">falta definir cuándo</span>
              </button>
            ) : (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      callbacks.onEditEdge(id);
                    }}
                    className={`max-w-[220px] px-3 py-1.5 rounded-full bg-white border shadow-xs text-xs md:text-[0.71875rem] text-slate-600 flex items-center gap-1.5 cursor-pointer transition-all ${
                      data?.isSelected
                        ? 'border-[#164e43] ring-2 ring-[#164e43]/20'
                        : 'border-slate-200/90 hover:border-[#164e43]'
                    }`}
                  >
                    <span className="font-semibold text-slate-800 shrink-0">Si</span>
                    <span className="truncate">{summaryText}</span>
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-xs break-words text-xs font-medium">
                  <span className="font-semibold">Si:</span> {fullTooltipText}
                </TooltipContent>
              </Tooltip>
            )}

            {showToolbar && (
              <div className="relative inline-flex items-center gap-0.5 rounded-xl bg-white border border-slate-200 shadow-lg p-1 animate-fade-in">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    callbacks.onEditEdge(id);
                  }}
                  title="Editar condición"
                  className="p-2 md:p-1.5 rounded-lg text-slate-600 hover:text-[#164e43] hover:bg-[#ecfdf5] cursor-pointer transition-colors"
                >
                  <IoPencilOutline className="w-3.5 h-3.5" />
                </button>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        callbacks.onInsertMiddleNode(id);
                      }}
                      aria-label="Insertar flujo aquí"
                      className="p-2 md:p-1.5 rounded-lg text-slate-600 hover:text-[#164e43] hover:bg-[#ecfdf5] cursor-pointer transition-colors"
                    >
                      <IoAddOutline className="w-3.5 h-3.5" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="text-xs md:text-[0.6875rem] font-medium">
                    Insertar flujo aquí
                  </TooltipContent>
                </Tooltip>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    callbacks.onDeleteEdge(id);
                  }}
                  title="Eliminar ruta"
                  className="p-1.5 rounded-lg text-rose-600 bg-rose-50/70 hover:bg-rose-100 cursor-pointer transition-colors"
                >
                  <IoTrashOutline className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
};

export const ConditionBezierEdge = React.memo(
  ConditionBezierEdgeInner,
  areConditionEdgePropsEqual
);
ConditionBezierEdge.displayName = 'ConditionBezierEdge';

export const FLOW_NODE_TYPES = {
  startNode: StartPillNode,
  endTerminalNode: EndTerminalPillNode,
  flowStepNode: FlowStepCardNode,
  orderCreationNode: OrderCreationSystemNode,
};

export const FLOW_EDGE_TYPES = {
  conditionEdge: ConditionBezierEdge,
  systemDashedEdge: SystemDashedEdge,
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../components/ui/button';
import { Checkbox } from '../../components/ui/checkbox';
import { SaveBar } from '../../components/ui/save-bar';
import { AudioPlayerBox, VideoPlayerBox } from '../../components/MediaPlayers';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import { Switch } from '../../components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '../../components/ui/tabs';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '../../components/ui/collapsible';
import { Textarea } from '../../components/ui/textarea';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  MiniMap,
  useNodesState,
  useEdgesState,
  useReactFlow,
  Panel,
  type Node,
  type Edge,
  type OnNodeDrag,
  type Connection,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ConfiguracionSubTab, Product, StoreSettings } from '../../types';
import {
  DEFAULT_FLOW_EDGES,
  DEFAULT_FLOW_NODES,
  DEFAULT_GENERAL_SELLER_INSTRUCTIONS,
  DEFAULT_MEDIA_INSTRUCTIONS,
  FlowCanvasMode,
  FlowEdgeItem,
  FlowNodeItem,
  PREARMADO_FLOW_PRESETS,
  loadWorkspaceConfig,
  markSellerDraftDirty,
  openGlobalFeedbackModal,
  publishAgentSnapshot,
  saveWorkspaceConfigSection,
  serializeAgentBundleForBackend,
  SellerFlowsConfig,
  SellerMessagesConfig,
  SellerPersonalityConfig,
  VoiceTonePreset,
  ResponseLengthPreset,
  EmojiUsagePreset,
} from '../../services/workspaceConfigService';
import {
  AgentConversationState,
  FlowCopilotOperation,
  OutboundMediaAttachmentDTO,
  createCopilotSessionApi,
  fetchCopilotSessionsApi,
  flowsCopilotApi,
  markCopilotMessageAppliedApi,
  simulateChatbotApi,
  updateCopilotAuthApi,
} from '../../services/chatbotService';
import { SellerPageHeader, SaveSyncStatus } from './SellerPageHeader';
import { notifyAction } from '../../components/ActionToast';
import { TypingDotsBubble } from '../../components/TypingDotsBubble';
import {
  CustomDashedConnectionLine,
  FLOW_EDGE_TYPES,
  FLOW_NODE_TYPES,
  FlowConfigContext,
  type ConditionEdgeData,
  type FlowConfigCallbacks,
  type FlowConfigContextValue,
  type FlowStepNodeData,
  type OrderCreationNodeData,
} from './FlowCanvasNodes';
import {
  EdgeInspectorDrawer,
  NodeInspectorDrawer,
  OrderCreationReadOnlyDrawer,
} from './FlowInspectors';
import {
  FlowAnalysisDrawer,
  GuideAndTutorialsModals,
  TextRulesModal,
} from './FlowModalsAndAnalysis';
import {
  analyzeFlowDiagnostics,
  extractOrderCreationRequirements,
  generatePlainTextRules,
  isCheckoutNode,
  isEdgeMissingCondition,
  isNodeUsingPreset,
} from './flowHelpers';
import {
  computeEdgeLabelOffsets,
  computeElkFlowLayout,
  computeEndTerminalPosition,
  ORDER_CREATION_GAP_X,
  ORDER_CREATION_OFFSET_Y,
  type MeasuredNodeSize,
} from './flowLayoutElk';
import { TooltipProvider } from '../../components/ui/tooltip';
import { resolveStorePermissions } from '../../utils/rolePermissions';
import {
  IoAddOutline,
  IoArrowBackOutline,
  IoBusinessOutline,
  IoChatbubbleEllipsesOutline,
  IoCheckmarkCircleOutline,
  IoCheckmarkOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoChevronUpOutline,
  IoCloseOutline,
  IoCloudUploadOutline,
  IoCopyOutline,
  IoCreateOutline,
  IoDocumentTextOutline,
  IoEllipsisHorizontal,
  IoEllipsisVerticalOutline,
  IoEyeOutline,
  IoFlashOutline,
  IoHappyOutline,
  IoHelpCircleOutline,
  IoLayersOutline,
  IoMicOutline,
  IoPaperPlaneOutline,
  IoSchoolOutline,
  IoSend,
  IoSparklesOutline,
  IoStarOutline,
  IoSwapHorizontalOutline,
  IoTimeOutline,
  IoTrashOutline,
} from '../../components/Icons';

interface SharedSellerSubViewProps {
  settings: StoreSettings;
  products?: Product[];
  onNavigateSubTab: (tab: ConfiguracionSubTab) => void;
}

/* ============================================================================
   1. AGENTE AI -> PERSONALIDAD
   ============================================================================ */

export const AgentePersonalidadView: React.FC<SharedSellerSubViewProps> = ({
  settings,
  products = [],
  onNavigateSubTab,
}) => {
  const perms = resolveStorePermissions(settings);
  const canEdit = perms.canConfigureSellerAgent;
  const [config, setConfig] = useState<SellerPersonalityConfig>(
    () =>
      loadWorkspaceConfig(settings.username, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.whatsappNumber,
        country: settings.country,
      }).personality
  );
  const configRef = useRef(config);
  configRef.current = config;
  const [saveStatus, setSaveStatus] = useState<SaveSyncStatus>('synced');
  const [hasPendingChanges, setHasPendingChanges] = useState(false);
  const [toneInfoOpen, setToneInfoOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState<'borrador' | 'publicado'>('borrador');
  const [previewPrompt, setPreviewPrompt] = useState('Hola, ¿qué productos tienes?');
  const [previewReply, setPreviewReply] = useState<string | null>(null);
  const [previewBubbles, setPreviewBubbles] = useState<string[]>([]);
  const [previewMatchedInfo, setPreviewMatchedInfo] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isTestingPreview, setIsTestingPreview] = useState(false);

  useEffect(() => {
    const sync = (evt?: Event) => {
      const detail = (evt as CustomEvent<{ section?: string }> | undefined)?.detail;
      if (detail?.section === 'personality') return;
      const latest = loadWorkspaceConfig(settings.username, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.whatsappNumber,
        country: settings.country,
      });
      setConfig(latest.personality);
      setHasPendingChanges(Boolean(latest.sellerOverview?.hasUnpublishedDraft));
    };
    window.addEventListener('lidini:workspace-cfg-changed', sync);
    return () => window.removeEventListener('lidini:workspace-cfg-changed', sync);
  }, [settings.username, settings.businessName, settings.email, settings.whatsappNumber, settings.country]);

  const patchConfig = (patch: Partial<SellerPersonalityConfig>) => {
    if (!canEdit) return;
    {
      const next = { ...configRef.current, ...patch };
      configRef.current = next;
      setConfig(next);
      saveWorkspaceConfigSection(settings.username, 'personality', next);
    }
    markSellerDraftDirty(settings.username, true);
    setHasPendingChanges(true);
    setSaveStatus('unsaved');
  };

  const handlePublish = async (): Promise<boolean> => {
    if (!canEdit) return false;
    setSaveStatus('saving');
    const stamp = new Date().toISOString();
    {
      const next = { ...configRef.current, lastPublishedAt: stamp };
      configRef.current = next;
      setConfig(next);
      saveWorkspaceConfigSection(settings.username, 'personality', next);
    }
    const ok = await publishAgentSnapshot(settings.username, stamp, settings.id);
    if (!ok) {
      setHasPendingChanges(true);
      setSaveStatus('unsaved');
      notifyAction('No se pudo publicar en el servidor. Inténtalo de nuevo.', 'error');
      return false;
    }
    setHasPendingChanges(false);
    setSaveStatus('saved-now');
    notifyAction('Personalidad del vendedor publicada en vivo', 'success');
    return true;
  };

  const toneOptions: Array<{
    id: VoiceTonePreset;
    label: string;
    description: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'amigable',
      label: 'Amigable',
      description: 'Cálido, cercano, con emojis moderados.',
      icon: <IoHappyOutline className="w-4 h-4" />,
    },
    {
      id: 'profesional',
      label: 'Profesional',
      description: 'Preciso y cortés, sin muletillas.',
      icon: <IoBusinessOutline className="w-4 h-4" />,
    },
    {
      id: 'sofisticado',
      label: 'Sofisticado',
      description: 'Refinado y elegante para marcas premium.',
      icon: <IoSparklesOutline className="w-4 h-4" />,
    },
    {
      id: 'directo',
      label: 'Directo',
      description: 'Va al grano, sin adornos.',
      icon: <IoFlashOutline className="w-4 h-4" />,
    },
  ];

  const lengthOptions: Array<{ id: ResponseLengthPreset; label: string; description: string }> = [
    { id: 'corto', label: 'Corto', description: 'Respuestas concisas, al punto.' },
    { id: 'medio', label: 'Medio', description: 'Equilibrio entre contexto y brevedad.' },
    { id: 'largo', label: 'Largo', description: 'Más contexto, ejemplos y persuasión.' },
  ];

  const emojiOptions: Array<{ id: EmojiUsagePreset; label: string; description: string }> = [
    { id: 'minimo', label: 'Mínimo', description: 'Solo en saludos o confirmaciones puntuales.' },
    { id: 'moderado', label: 'Moderado', description: 'Máximo 1 o 2 emojis para cercanía.' },
    { id: 'expresivo', label: 'Expresivo', description: 'Conversación dinámica y entusiasta.' },
  ];

  return (
    <div className="w-full space-y-2.5 animate-fade-in">
      <SellerPageHeader
        title="Personalidad"
        subtitle="Cómo conversa tu vendedor, ofrece productos y cierra ventas."
        saveStatus={saveStatus}
        lastPublishedAt={config.lastPublishedAt || settings.lastPublishedAt}
        hasPendingChanges={hasPendingChanges}
        onPublish={handlePublish}
        settings={settings}
        onNavigateSubTab={onNavigateSubTab}
      />

      {/* Información base */}
      <section className="rounded-2xl border border-slate-200/85 bg-white overflow-hidden">
        <div className="px-3.5 py-2 border-b border-slate-100 bg-slate-50/50">
          <h2 className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">Información base</h2>
        </div>
        <div className="p-3 sm:p-3.5 grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <div>
            <Label className="block text-xs font-medium text-slate-700 mb-1">
              Nombre del vendedor
            </Label>
            <Input
              type="text"
              disabled={!canEdit}
              value={config.sellerName}
              onChange={(e) => patchConfig({ sellerName: e.target.value })}
              placeholder="Ej: Maya"
              className="h-11 md:h-9 px-3 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] text-slate-900 shadow-none focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15"
            />
          </div>
          <div>
            <Label className="block text-xs font-medium text-slate-700 mb-1">Género</Label>
            <Select
              disabled={!canEdit}
              value={config.gender}
              onValueChange={(val) =>
                patchConfig({ gender: val as SellerPersonalityConfig['gender'] })
              }
            >
              <SelectTrigger className="w-full h-11 md:h-9 px-3 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] text-slate-900 shadow-none focus:border-[#164e43] focus:ring-[#164e43]/15">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Femenino">Femenino</SelectItem>
                <SelectItem value="Masculino">Masculino</SelectItem>
                <SelectItem value="Neutro">Neutro</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </section>

      {/* Tono de voz y lenguaje */}
      <section className="rounded-2xl border border-slate-200/85 bg-white overflow-hidden">
        <div className="px-3.5 py-2 border-b border-slate-100 bg-slate-50/50 flex items-center gap-2 relative">
          <h2 className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">Tono de voz y lenguaje</h2>
          <Popover open={toneInfoOpen} onOpenChange={setToneInfoOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="relative before:absolute before:-inset-2.5 md:before:hidden text-slate-400 hover:text-slate-600 cursor-pointer inline-flex items-center justify-center"
                aria-label="Más información sobre el tono de voz"
              >
                <IoHelpCircleOutline className="w-4 h-4" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="max-w-[calc(100vw-1.5rem)] md:max-w-xs rounded-xl border-slate-200 p-2.5 text-xs text-slate-600 shadow-xl">
              Define la personalidad con la que Maya redacta saludos, responde consultas y hace seguimiento.
            </PopoverContent>
          </Popover>
        </div>
        <div className="p-3 sm:p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {toneOptions.map((item) => {
            const selected = config.tone === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={!canEdit}
                onClick={() => patchConfig({ tone: item.id })}
                className={`text-left rounded-xl min-h-11 p-3 md:p-2.5 border transition-all flex items-start justify-between gap-2 disabled:opacity-75 disabled:cursor-not-allowed select-none active:scale-[0.98] ${
                  selected
                    ? 'border-[#164e43] bg-[#ecfdf5]/50'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                } ${canEdit ? 'cursor-pointer' : ''}`}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className={selected ? 'text-[#164e43]' : 'text-slate-500'}>
                      {item.icon}
                    </span>
                    <span
                      className={`text-sm md:text-[0.8125rem] font-semibold ${
                        selected ? 'text-[#164e43]' : 'text-slate-900'
                      }`}
                    >
                      {item.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 leading-snug">{item.description}</p>
                </div>
                <span
                  className={`w-4 h-4 rounded-full border shrink-0 mt-0.5 flex items-center justify-center ${
                    selected ? 'border-[#164e43] bg-[#164e43]' : 'border-slate-300 bg-white'
                  }`}
                >
                  {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Largo de las respuestas */}
      <section className="rounded-2xl border border-slate-200/85 bg-white overflow-hidden">
        <div className="px-3.5 py-2 border-b border-slate-100 bg-slate-50/50">
          <h2 className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">Largo de las respuestas</h2>
        </div>
        <div className="p-3 sm:p-3.5 grid grid-cols-1 md:grid-cols-3 gap-2">
          {lengthOptions.map((item) => {
            const selected = config.responseLength === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={!canEdit}
                onClick={() => patchConfig({ responseLength: item.id })}
                className={`text-left rounded-xl min-h-11 p-3 md:p-2.5 border transition-all flex items-start justify-between gap-2 disabled:opacity-75 disabled:cursor-not-allowed select-none active:scale-[0.98] ${
                  selected
                    ? 'border-[#164e43] bg-[#ecfdf5]/50'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                } ${canEdit ? 'cursor-pointer' : ''}`}
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-400 text-xs font-bold">=</span>
                    <span
                      className={`text-sm md:text-[0.8125rem] font-semibold ${
                        selected ? 'text-[#164e43]' : 'text-slate-900'
                      }`}
                    >
                      {item.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 leading-snug">{item.description}</p>
                </div>
                <span
                  className={`w-4 h-4 rounded-full border shrink-0 mt-0.5 flex items-center justify-center ${
                    selected ? 'border-[#164e43] bg-[#164e43]' : 'border-slate-300 bg-white'
                  }`}
                >
                  {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Emojis y naturalidad */}
      <section className="rounded-2xl border border-slate-200/85 bg-white overflow-hidden">
        <div className="px-3.5 py-2 border-b border-slate-100 bg-slate-50/50">
          <h2 className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">Uso de emojis y estilo comercial</h2>
        </div>
        <div className="p-3 sm:p-3.5 space-y-2.5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            {emojiOptions.map((item) => {
              const selected = config.emojiUsage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => patchConfig({ emojiUsage: item.id })}
                  className={`text-left rounded-xl min-h-11 p-3 md:p-2.5 border transition-all flex items-start justify-between gap-2 disabled:opacity-75 disabled:cursor-not-allowed select-none active:scale-[0.98] ${
                    selected
                      ? 'border-[#164e43] bg-[#ecfdf5]/50'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  } ${canEdit ? 'cursor-pointer' : ''}`}
                >
                  <div className="space-y-0.5">
                    <span
                      className={`block text-sm md:text-[0.8125rem] font-semibold ${
                        selected ? 'text-[#164e43]' : 'text-slate-900'
                      }`}
                    >
                      {item.label}
                    </span>
                    <p className="text-xs text-slate-500 leading-snug">{item.description}</p>
                  </div>
                  <span
                    className={`w-4 h-4 rounded-full border shrink-0 mt-0.5 flex items-center justify-center ${
                      selected ? 'border-[#164e43] bg-[#164e43]' : 'border-slate-300 bg-white'
                    }`}
                  >
                    {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="pt-1.5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="flex items-center justify-between gap-2.5 p-3 rounded-xl border border-slate-200/80 hover:bg-slate-50/70">
              <Label htmlFor="switch-use-customer-name" className="block cursor-pointer space-y-0.5 flex-1">
                <p className="text-sm md:text-[0.8125rem] font-semibold text-slate-800">Llamar al cliente por su nombre</p>
                <p className="text-xs font-normal text-slate-500">Usa el nombre del perfil de WhatsApp cuando esté disponible.</p>
              </Label>
              <Switch
                id="switch-use-customer-name"
                disabled={!canEdit}
                checked={config.useCustomerName}
                onCheckedChange={(checked) => patchConfig({ useCustomerName: checked })}
                className="data-[state=checked]:bg-[#164e43]"
              />
            </div>

            <div className="flex items-center justify-between gap-2.5 p-3 rounded-xl border border-slate-200/80 hover:bg-slate-50/70">
              <Label htmlFor="switch-avoid-robot-phrases" className="block cursor-pointer space-y-0.5 flex-1">
                <p className="text-sm md:text-[0.8125rem] font-semibold text-slate-800">Evitar frases robóticas</p>
                <p className="text-xs font-normal text-slate-500">Evita respuestas de asistente genérico o listas excesivas.</p>
              </Label>
              <Switch
                id="switch-avoid-robot-phrases"
                disabled={!canEdit}
                checked={config.avoidRobotPhrases}
                onCheckedChange={(checked) => patchConfig({ avoidRobotPhrases: checked })}
                className="data-[state=checked]:bg-[#164e43]"
              />
            </div>
          </div>

          <Collapsible defaultOpen={false} className="rounded-xl border border-slate-200/85 bg-slate-50/50 overflow-hidden">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="group w-full min-h-11 md:min-h-0 px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left hover:bg-slate-100/60 transition-colors cursor-pointer select-none"
              >
                <div className="min-w-0">
                  <div className="text-sm md:text-[0.78125rem] font-semibold text-slate-800">
                    Reglas generales de conversación
                  </div>
                  <p className="text-xs md:text-[0.71875rem] text-slate-500 mt-0.5 truncate">
                    Indicaciones globales sobre cómo presentar productos y evitar preguntas repetidas.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#164e43] shrink-0">
                  <span>Editar reglas</span>
                  <IoChevronDownOutline className="w-4 h-4 transition-transform group-data-[state=open]:rotate-180" />
                </span>
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent className="px-3.5 pb-3 pt-2 border-t border-slate-200/70 space-y-2 bg-white">
              {canEdit && (
                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      patchConfig({ generalInstructions: DEFAULT_GENERAL_SELLER_INSTRUCTIONS })
                    }
                    className="min-h-11 md:min-h-0 text-xs font-semibold text-[#164e43] hover:underline cursor-pointer"
                  >
                    Restaurar predeterminadas
                  </button>
                </div>
              )}
              <Textarea
                rows={4}
                disabled={!canEdit}
                value={config.generalInstructions ?? DEFAULT_GENERAL_SELLER_INSTRUCTIONS}
                onChange={(e) => patchConfig({ generalInstructions: e.target.value })}
                placeholder="Ej: Habla natural, no envíes todo el catálogo si el cliente no lo pidió, muestra un producto por mensaje y no vuelvas a preguntar datos que ya dio."
                className="px-3 py-2 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] text-slate-900 shadow-none focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15 resize-y"
              />
            </CollapsibleContent>
          </Collapsible>

          <div>
            <Label className="block text-xs font-medium text-slate-700 mb-1">
              Indicaciones adicionales del estilo de habla (opcional)
            </Label>
            <Textarea
              rows={2}
              disabled={!canEdit}
              value={config.customInstructions}
              onChange={(e) => patchConfig({ customInstructions: e.target.value })}
              placeholder="Ej: Tutear siempre al cliente, usar modismos locales suaves y ofrecer envíos en el primer contacto."
              className="px-3 py-2 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] text-slate-900 shadow-none focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15 resize-y"
            />
          </div>

          {/* Real AI Tone Preview */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 sm:p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs md:text-[0.71875rem] font-semibold uppercase tracking-wide text-[#164e43]">
                Prueba con IA real ({config.sellerName || 'Maya'} · {config.tone})
              </p>
              <div className="flex items-center gap-2">
                <Tabs
                  value={previewMode}
                  onValueChange={(val) => {
                    const m = val as 'borrador' | 'publicado';
                    setPreviewMode(m);
                    setPreviewBubbles([]);
                    setPreviewReply(null);
                    setPreviewError(null);
                    setPreviewMatchedInfo(null);
                  }}
                >
                  <TabsList className="h-10 md:h-7 p-1 md:p-0.5 rounded-full bg-slate-200/70 border border-slate-200">
                    {(['borrador', 'publicado'] as const).map((m) => (
                      <TabsTrigger
                        key={m}
                        value={m}
                        className="h-8 md:h-6 px-3 md:px-2.5 py-0 rounded-full text-xs md:text-[0.6875rem] font-semibold capitalize data-[state=active]:bg-[#164e43] data-[state=active]:text-white data-[state=active]:shadow-none select-none"
                      >
                        {m}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
                <span className="text-xs md:text-[0.6875rem] text-slate-500">
                  {previewMode === 'publicado' ? 'Igual a WhatsApp' : 'Con tus cambios actuales'}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-2 min-w-0 flex-1">
                <Input
                  type="text"
                  value={previewPrompt}
                  onChange={(e) => setPreviewPrompt(e.target.value)}
                  placeholder="Mensaje de prueba (ej: Hola, ¿qué productos tienes?)"
                  className="h-11 md:h-9 px-3 py-2 rounded-xl border-slate-200 bg-white text-base md:text-[0.78125rem] text-slate-800 shadow-none focus-visible:border-[#164e43]"
                />
                {previewError ? (
                  <p className="text-sm md:text-[0.78125rem] text-red-700 leading-relaxed">{previewError}</p>
                ) : previewBubbles.length > 0 ? (
                  <div className="space-y-1.5">
                    {previewBubbles.map((bubble, bIdx) => (
                      <div
                        key={bIdx}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm md:text-[0.8125rem] text-slate-700 leading-relaxed whitespace-pre-line"
                      >
                        {bubble}
                      </div>
                    ))}
                    {previewMatchedInfo && (
                      <p className="text-xs md:text-[0.6875rem] text-slate-500 px-1">{previewMatchedInfo}</p>
                    )}
                  </div>
                ) : previewReply ? (
                  <p className="text-sm md:text-[0.8125rem] text-slate-700 leading-relaxed whitespace-pre-line">
                    {previewReply}
                  </p>
                ) : (
                  <p className="text-sm md:text-[0.78125rem] text-slate-500 leading-relaxed">
                    Pulsa &quot;Probar con IA&quot; para probar el motor real en modo{' '}
                    <span className="font-semibold text-slate-700">
                      {previewMode === 'publicado' ? 'Publicado (WhatsApp)' : 'Borrador'}
                    </span>
                    .
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  type="button"
                  disabled={isTestingPreview}
                  onClick={async () => {
                    const testMsg = previewPrompt.trim() || 'Hola, ¿qué productos tienes?';
                    setIsTestingPreview(true);
                    setPreviewError(null);
                    setPreviewMatchedInfo(null);
                    const bundle = loadWorkspaceConfig(settings.username, {
                      storeName: settings.businessName,
                      email: settings.email,
                      phone: settings.whatsappNumber,
                      country: settings.country,
                    });
                    const draftBundle = { ...bundle, personality: config };
                    const res = await simulateChatbotApi(
                      {
                        message: testMsg,
                        mode: previewMode,
                        draftOverride:
                          previewMode === 'borrador'
                            ? serializeAgentBundleForBackend(draftBundle)
                            : undefined,
                        customerName: 'Cliente de prueba',
                      },
                      settings.username,
                      settings.id
                    );
                    if (res.success && (res.replyMessages?.length || res.replyText)) {
                      setPreviewBubbles(
                        res.replyMessages && res.replyMessages.length > 0
                          ? res.replyMessages
                          : res.replyText
                            ? [res.replyText]
                            : []
                      );
                      setPreviewReply(res.replyText || null);
                      const infoParts = [
                        res.activeNodeTitle ? `Paso: ${res.activeNodeTitle}` : null,
                        res.matchedSources?.length ? `Fuentes: ${res.matchedSources.join(' · ')}` : null,
                      ].filter(Boolean);
                      setPreviewMatchedInfo(infoParts.length > 0 ? infoParts.join(' · ') : null);
                    } else {
                      setPreviewBubbles([]);
                      setPreviewReply(null);
                      setPreviewMatchedInfo(null);
                      setPreviewError(
                        res.error || 'No se pudo obtener respuesta de la IA en este momento.'
                      );
                    }
                    setIsTestingPreview(false);
                  }}
                  className="h-11 md:h-9 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem] font-semibold"
                >
                  {isTestingPreview ? 'Generando...' : 'Probar con IA'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onNavigateSubTab('agente-flujos')}
                  className="h-11 md:h-9 rounded-xl border-slate-200 bg-white hover:border-[#164e43] text-sm md:text-[0.78125rem] font-semibold text-[#164e43] hover:text-[#164e43]"
                >
                  Personalizar flujo
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {canEdit && (
        <SaveBar
          className="md:hidden"
          dirty={hasPendingChanges}
          warnOnLeave={false}
          message="Tienes cambios sin publicar"
          savingMessage="Publicando..."
          savedMessage="Publicado"
          errorMessage="Error al publicar"
          saveLabel="Publicar"
          retryLabel="Reintentar"
          onSave={async () => {
            const ok = await handlePublish();
            if (!ok) throw new Error('No se pudo publicar');
          }}
        />
      )}
    </div>
  );
};

/* ============================================================================
   2. AGENTE AI -> MENSAJES (+ Modal Días y horario)
   ============================================================================ */

const SUGGESTED_HANDOFF_SITUATIONS = [
  'Problema con el pago',
  'Sin stock',
  'Devolución',
  'Queja grave',
  'Producto no encontrado',
];

export const AgenteMensajesView: React.FC<SharedSellerSubViewProps> = ({
  settings,
  onNavigateSubTab,
}) => {
  const perms = resolveStorePermissions(settings);
  const canEdit = perms.canConfigureSellerAgent;
  const [config, setConfig] = useState<SellerMessagesConfig>(
    () =>
      loadWorkspaceConfig(settings.username, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.whatsappNumber,
        country: settings.country,
      }).messages
  );
  const configRef = useRef(config);
  configRef.current = config;
  const [saveStatus, setSaveStatus] = useState<SaveSyncStatus>('synced');
  const [hasPendingChanges, setHasPendingChanges] = useState(false);
  const [customSituationInput, setCustomSituationInput] = useState('');
  const [showPauseTooltip, setShowPauseTooltip] = useState(false);
  const [showSituationsTooltip, setShowSituationsTooltip] = useState(false);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);

  useEffect(() => {
    const sync = (evt?: Event) => {
      const detail = (evt as CustomEvent<{ section?: string }> | undefined)?.detail;
      if (detail?.section === 'messages') return;
      const latest = loadWorkspaceConfig(settings.username, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.whatsappNumber,
        country: settings.country,
      });
      setConfig(latest.messages);
      setHasPendingChanges(Boolean(latest.sellerOverview?.hasUnpublishedDraft));
    };
    window.addEventListener('lidini:workspace-cfg-changed', sync);
    return () => window.removeEventListener('lidini:workspace-cfg-changed', sync);
  }, [settings.username, settings.businessName, settings.email, settings.whatsappNumber, settings.country]);

  const patchConfig = (patch: Partial<SellerMessagesConfig>) => {
    if (!canEdit) return;
    {
      const next = { ...configRef.current, ...patch };
      configRef.current = next;
      setConfig(next);
      saveWorkspaceConfigSection(settings.username, 'messages', next);
    }
    markSellerDraftDirty(settings.username, true);
    setHasPendingChanges(true);
    setSaveStatus('unsaved');
  };

  const handlePublish = async (): Promise<boolean> => {
    if (!canEdit) return false;
    setSaveStatus('saving');
    const stamp = new Date().toISOString();
    {
      const next = { ...configRef.current, lastPublishedAt: stamp };
      configRef.current = next;
      setConfig(next);
      saveWorkspaceConfigSection(settings.username, 'messages', next);
    }
    const ok = await publishAgentSnapshot(settings.username, stamp, settings.id);
    if (!ok) {
      setHasPendingChanges(true);
      setSaveStatus('unsaved');
      notifyAction('No se pudo publicar en el servidor. Inténtalo de nuevo.', 'error');
      return false;
    }
    setHasPendingChanges(false);
    setSaveStatus('saved-now');
    notifyAction('Reglas y mensajes publicados en vivo', 'success');
    return true;
  };

  const toggleSituation = (label: string) => {
    if (!canEdit) return;
    const exists = config.handoffSituations.includes(label);
    const next = exists
      ? config.handoffSituations.filter((item) => item !== label)
      : [...config.handoffSituations, label];
    patchConfig({ handoffSituations: next });
  };

  const addCustomSituation = () => {
    if (!canEdit) return;
    const val = customSituationInput.trim();
    if (!val) return;
    if (!config.handoffSituations.includes(val)) {
      patchConfig({ handoffSituations: [...config.handoffSituations, val] });
    }
    setCustomSituationInput('');
  };

  return (
    <div className="w-full space-y-2.5 animate-fade-in">
      <SellerPageHeader
        title="Mensajes"
        subtitle="Define las reglas o mensajes que guían a tu vendedor."
        saveStatus={saveStatus}
        lastPublishedAt={config.lastPublishedAt || settings.lastPublishedAt}
        hasPendingChanges={hasPendingChanges}
        onPublish={handlePublish}
        settings={settings}
        onNavigateSubTab={onNavigateSubTab}
      />

      {/* Mensaje inicial */}
      <section className="rounded-2xl border border-slate-200/85 bg-white overflow-hidden">
        <div className="px-3.5 py-2 border-b border-slate-100 bg-slate-50/50">
          <h2 className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">Mensaje inicial</h2>
          <p className="text-xs md:text-[0.71875rem] text-slate-500 mt-0.5">
            Define cómo inicia la conversación tu vendedor con el cliente.
          </p>
        </div>
        <div className="px-3.5 py-2.5 md:py-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm md:text-[0.78125rem] text-slate-600">Se edita en Flujos y Reglas, en Saludo.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onNavigateSubTab('agente-flujos')}
            className="h-11 md:h-8 rounded-xl border-slate-200 bg-white hover:bg-slate-50 text-sm md:text-xs font-semibold text-slate-800"
          >
            Editar saludo
          </Button>
        </div>
      </section>

      {/* Derivación a atención humana */}
      <section className="rounded-2xl border border-slate-200/85 bg-white overflow-hidden">
        <div className="px-3.5 py-2 border-b border-slate-100 bg-slate-50/50">
          <h2 className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">Derivación a atención humana</h2>
          <p className="text-xs md:text-[0.71875rem] text-slate-500 mt-0.5">
            Cuándo y cómo el vendedor transfiere la conversación a una persona.
          </p>
        </div>

        <div className="p-3 sm:p-3.5 space-y-2.5">
          {/* Situaciones para derivar */}
          <div className="space-y-1.5 relative">
            <div className="flex items-center gap-1.5">
              <Label className="text-sm md:text-[0.78125rem] font-semibold text-slate-900">Situaciones para derivar</Label>
              <Popover open={showSituationsTooltip} onOpenChange={setShowSituationsTooltip}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="relative before:absolute before:-inset-2.5 md:before:hidden text-slate-400 hover:text-slate-600 cursor-pointer inline-flex items-center justify-center"
                    aria-label="Ayuda situaciones para derivar"
                  >
                    <IoHelpCircleOutline className="w-4 h-4" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" className="max-w-[calc(100vw-1.5rem)] md:max-w-xs rounded-xl border-slate-200 p-2.5 text-xs text-slate-600 shadow-xl">
                  Cuando ocurra cualquiera de estas situaciones, Maya marcará la conversación como pendiente de atención humana.
                </PopoverContent>
              </Popover>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-2 rounded-xl border border-slate-200 bg-white">
              {config.handoffSituations.map((chip) => (
                <span
                  key={chip}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ecfdf5] text-[#164e43] border border-[#bbf7d0] text-xs font-medium"
                >
                  <span>{chip}</span>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => toggleSituation(chip)}
                      className="relative before:absolute before:-inset-2 md:before:hidden hover:text-[#062019] cursor-pointer inline-flex items-center justify-center"
                      aria-label={`Quitar ${chip}`}
                    >
                      <IoCloseOutline className="w-3.5 h-3.5" />
                    </button>
                  )}
                </span>
              ))}
              {canEdit && (
                <Input
                  type="text"
                  value={customSituationInput}
                  onChange={(e) => setCustomSituationInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomSituation();
                    }
                  }}
                  placeholder="Agregar otra situación y presiona Enter..."
                  className="flex-1 min-w-[11.25rem] h-11 md:h-auto border-0 shadow-none text-base md:text-[0.78125rem] text-slate-800 py-0.5 px-1 bg-transparent focus-visible:ring-0"
                />
              )}
            </div>

            {canEdit && (
              <div className="flex flex-wrap items-center gap-2">
                {SUGGESTED_HANDOFF_SITUATIONS.filter((s) => !config.handoffSituations.includes(s)).map(
                  (sug) => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => toggleSituation(sug)}
                      className="min-h-11 md:min-h-0 px-3 py-1.5 md:py-1 rounded-full border border-slate-200 bg-white hover:border-[#164e43] hover:text-[#164e43] text-xs font-medium text-slate-700 transition-colors cursor-pointer select-none active:scale-[0.98]"
                    >
                      {sug}
                    </button>
                  )
                )}
              </div>
            )}
          </div>

          {/* Pausar al transferir */}
          <div className="pt-2.5 border-t border-slate-100 min-h-11 md:min-h-0 flex items-center justify-between gap-2.5 relative">
            <div className="flex items-center gap-1.5">
              <Label htmlFor="switch-pause-transfer" className="text-sm md:text-[0.78125rem] font-semibold text-slate-900 cursor-pointer">
                Pausar al transferir
              </Label>
              <Popover open={showPauseTooltip} onOpenChange={setShowPauseTooltip}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="relative before:absolute before:-inset-2.5 md:before:hidden text-slate-400 hover:text-slate-600 cursor-pointer inline-flex items-center justify-center"
                    aria-label="Ayuda pausar al transferir"
                  >
                    <IoHelpCircleOutline className="w-4 h-4" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" className="max-w-[calc(100vw-1.5rem)] md:max-w-xs rounded-xl border-slate-200 p-2.5 text-xs text-slate-700 shadow-xl">
                  El vendedor se pausa automáticamente cuando transfiere la conversación.
                </PopoverContent>
              </Popover>
            </div>

            <Switch
              id="switch-pause-transfer"
              disabled={!canEdit}
              checked={config.pauseOnTransfer}
              onCheckedChange={(checked) => patchConfig({ pauseOnTransfer: checked })}
              className="data-[state=checked]:bg-[#164e43]"
            />
          </div>

          {/* Mensaje al derivar */}
          <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
            <Label className="block text-sm md:text-[0.78125rem] font-semibold text-slate-900">
              Mensaje al derivar <span className="text-slate-400 font-normal">(Opcional)</span>
            </Label>
            <Textarea
              rows={2}
              disabled={!canEdit}
              value={config.transferMessage}
              onChange={(e) => patchConfig({ transferMessage: e.target.value })}
              className="px-3 py-2 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] text-slate-900 shadow-none focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/15 resize-y"
            />
          </div>
        </div>
      </section>

      {/* Horario fuera de atención */}
      <section className="rounded-2xl border border-slate-200/85 bg-white overflow-hidden">
        <div className="px-3.5 py-2 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between gap-2.5">
          <div>
            <h2 className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">Horario fuera de atención</h2>
            <p className="text-xs md:text-[0.71875rem] text-slate-500 mt-0.5">
              Define cuándo enviar un aviso automático fuera del horario operativo.
            </p>
          </div>
          <Switch
            aria-label="Activar horario fuera de atención"
            disabled={!canEdit}
            checked={config.offlineEnabled}
            onCheckedChange={(checked) => patchConfig({ offlineEnabled: checked })}
            className="data-[state=checked]:bg-[#164e43]"
          />
        </div>

        <div className="p-3 sm:p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/60 px-3 py-2">
            <div className="flex items-center gap-2 text-sm md:text-[0.78125rem] text-slate-700">
              <IoTimeOutline className="w-4 h-4 text-[#164e43]" />
              <span>
                {config.offlineSchedule.filter((d) => d.enabled).length} días con horario activo configurado
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setScheduleModalOpen(true)}
              className="h-11 md:h-8 rounded-xl border-slate-200 bg-white hover:border-[#164e43] text-sm md:text-xs font-semibold text-[#164e43] hover:text-[#164e43]"
            >
              {canEdit ? 'Días y horario' : 'Ver horario'}
            </Button>
          </div>

          {config.offlineEnabled && (
            <div>
              <Label className="block text-xs font-medium text-slate-700 mb-1">
                Mensaje fuera de horario
              </Label>
              <Textarea
                rows={2}
                disabled={!canEdit}
                value={config.offlineMessage}
                onChange={(e) => patchConfig({ offlineMessage: e.target.value })}
                className="px-3 py-2 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] text-slate-900 shadow-none focus-visible:border-[#164e43]"
              />
            </div>
          )}
        </div>
      </section>

      {/* Instrucciones de análisis multimedia y audio por tienda */}
      <Collapsible defaultOpen={false} className="rounded-2xl border border-slate-200/85 bg-white overflow-hidden">
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="group w-full min-h-11 md:min-h-0 px-3.5 py-2.5 md:py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-50/70 transition-colors cursor-pointer select-none"
          >
            <div className="min-w-0">
              <h2 className="text-sm md:text-[0.84375rem] font-bold text-slate-900">
                Análisis de audios, imágenes y stickers
              </h2>
              <p className="text-xs md:text-[0.71875rem] text-slate-500 mt-0.5 truncate">
                Personaliza qué debe identificar el agente cuando un cliente envía notas de voz, fotos, comprobantes o stickers.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#164e43] shrink-0">
              <span>Avanzado</span>
              <IoChevronDownOutline className="w-4 h-4 transition-transform group-data-[state=open]:rotate-180" />
            </span>
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent className="border-t border-slate-100 p-3 sm:p-3.5 space-y-2.5">
          {canEdit && (
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => patchConfig({ mediaInstructions: { ...DEFAULT_MEDIA_INSTRUCTIONS } })}
                className="min-h-11 md:min-h-0 text-xs font-semibold text-[#164e43] hover:underline cursor-pointer"
              >
                Restaurar predeterminadas
              </button>
            </div>
          )}
          <div>
            <Label className="block text-sm md:text-[0.78125rem] font-medium text-slate-700 mb-1.5">
              Instrucción para imágenes y videos
            </Label>
            <Textarea
              rows={3}
              disabled={!canEdit}
              value={
                config.mediaInstructions?.imageAndVideoInstruction ??
                DEFAULT_MEDIA_INSTRUCTIONS.imageAndVideoInstruction
              }
              onChange={(e) =>
                patchConfig({
                  mediaInstructions: {
                    ...(config.mediaInstructions || DEFAULT_MEDIA_INSTRUCTIONS),
                    imageAndVideoInstruction: e.target.value,
                  },
                })
              }
              className="px-3.5 py-2.5 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] text-slate-900 shadow-none focus-visible:border-[#164e43] resize-y"
            />
          </div>
          <div>
            <Label className="block text-sm md:text-[0.78125rem] font-medium text-slate-700 mb-1.5">
              Instrucción para stickers
            </Label>
            <Textarea
              rows={2}
              disabled={!canEdit}
              value={
                config.mediaInstructions?.stickerInstruction ??
                DEFAULT_MEDIA_INSTRUCTIONS.stickerInstruction
              }
              onChange={(e) =>
                patchConfig({
                  mediaInstructions: {
                    ...(config.mediaInstructions || DEFAULT_MEDIA_INSTRUCTIONS),
                    stickerInstruction: e.target.value,
                  },
                })
              }
              className="px-3.5 py-2.5 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] text-slate-900 shadow-none focus-visible:border-[#164e43] resize-y"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <Label className="block text-sm md:text-[0.78125rem] font-medium text-slate-700 mb-1.5">
                Instrucción de transcripción de audio
              </Label>
              <Textarea
                rows={2}
                disabled={!canEdit}
                value={
                  config.mediaInstructions?.audioInstruction ??
                  DEFAULT_MEDIA_INSTRUCTIONS.audioInstruction
                }
                onChange={(e) =>
                  patchConfig({
                    mediaInstructions: {
                      ...(config.mediaInstructions || DEFAULT_MEDIA_INSTRUCTIONS),
                      audioInstruction: e.target.value,
                    },
                  })
                }
                className="px-3.5 py-2.5 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] text-slate-900 shadow-none focus-visible:border-[#164e43] resize-y"
              />
            </div>
            <div>
              <Label className="block text-sm md:text-[0.78125rem] font-medium text-slate-700 mb-1.5">
                Token de silencio
              </Label>
              <Input
                type="text"
                disabled={!canEdit}
                value={
                  config.mediaInstructions?.audioSilenceToken ??
                  DEFAULT_MEDIA_INSTRUCTIONS.audioSilenceToken
                }
                onChange={(e) =>
                  patchConfig({
                    mediaInstructions: {
                      ...(config.mediaInstructions || DEFAULT_MEDIA_INSTRUCTIONS),
                      audioSilenceToken: e.target.value,
                    },
                  })
                }
                className="h-11 md:h-auto px-3.5 py-2.5 rounded-xl border-slate-200 bg-white text-base md:text-[0.8125rem] text-slate-900 shadow-none focus-visible:border-[#164e43]"
              />
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>

      {/* Modal Días y horario */}
      <Dialog open={scheduleModalOpen} onOpenChange={setScheduleModalOpen}>
        <DialogContent className="h-dvh w-full max-w-none rounded-none md:h-auto md:max-w-[32rem] md:rounded-2xl p-0 overflow-hidden gap-0 flex flex-col">
          <DialogHeader className="px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] md:pt-3 border-b border-slate-100 text-left space-y-0.5 shrink-0">
            <DialogTitle className="text-base md:text-[0.9375rem] font-bold text-slate-900">Días y horario</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Configura el horario en que el vendedor atiende en tiempo real.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 p-3 sm:p-3.5 space-y-2 md:space-y-1.5 md:max-h-[65dvh] overflow-y-auto">
            {config.offlineSchedule.map((row, idx) => (
              <div
                key={row.day}
                className="flex flex-wrap items-center justify-between gap-2 px-3 md:px-2.5 py-2 md:py-1.5 rounded-xl border border-slate-200/80 bg-white"
              >
                <Label className="flex items-center gap-2 min-w-[7.1875rem] min-h-11 md:min-h-0 cursor-pointer">
                  <Checkbox
                    disabled={!canEdit}
                    checked={row.enabled}
                    onCheckedChange={(checked) => {
                      const next = config.offlineSchedule.map((r, i) =>
                        i === idx ? { ...r, enabled: Boolean(checked) } : r
                      );
                      patchConfig({ offlineSchedule: next });
                    }}
                    className="data-[state=checked]:bg-[#164e43] data-[state=checked]:border-[#164e43]"
                  />
                  <span className="text-sm md:text-[0.78125rem] font-semibold text-slate-800">{row.day}</span>
                </Label>

                {row.enabled ? (
                  <div className="flex items-center gap-1.5 text-sm md:text-xs">
                    <Input
                      type="time"
                      disabled={!canEdit}
                      value={row.from}
                      onChange={(e) => {
                        const next = config.offlineSchedule.map((r, i) =>
                          i === idx ? { ...r, from: e.target.value } : r
                        );
                        patchConfig({ offlineSchedule: next });
                      }}
                      className="w-auto h-11 md:h-auto px-2.5 md:px-2 py-1 rounded-xl md:rounded-lg border-slate-200 text-base md:text-xs text-slate-800 shadow-none"
                    />
                    <span className="text-slate-400">a</span>
                    <Input
                      type="time"
                      disabled={!canEdit}
                      value={row.to}
                      onChange={(e) => {
                        const next = config.offlineSchedule.map((r, i) =>
                          i === idx ? { ...r, to: e.target.value } : r
                        );
                        patchConfig({ offlineSchedule: next });
                      }}
                      className="w-auto h-11 md:h-auto px-2.5 md:px-2 py-1 rounded-xl md:rounded-lg border-slate-200 text-base md:text-xs text-slate-800 shadow-none"
                    />
                  </div>
                ) : (
                  <span className="text-xs md:text-[0.71875rem] text-slate-400 italic">Cerrado</span>
                )}
              </div>
            ))}
          </div>

          <DialogFooter className="px-4 py-3 pb-[max(1rem,env(safe-area-inset-bottom))] md:py-2.5 border-t border-slate-100 bg-slate-50/50 flex-col-reverse sm:flex-row gap-2 shrink-0">
            <Button
              type="button"
              onClick={() => setScheduleModalOpen(false)}
              className="w-full sm:w-auto h-12 md:h-9 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem] font-semibold"
            >
              {canEdit ? 'Guardar horario' : 'Cerrar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {canEdit && (
        <SaveBar
          className="md:hidden"
          dirty={hasPendingChanges}
          warnOnLeave={false}
          message="Tienes cambios sin publicar"
          savingMessage="Publicando..."
          savedMessage="Publicado"
          errorMessage="Error al publicar"
          saveLabel="Publicar"
          retryLabel="Reintentar"
          onSave={async () => {
            const ok = await handlePublish();
            if (!ok) throw new Error('No se pudo publicar');
          }}
        />
      )}
    </div>
  );
};

/* ============================================================================
   3. AGENTE AI -> FLUJOS Y REGLAS (Copiloto | Chat | Flujo with @xyflow/react)
   ============================================================================ */

interface FlowCanvasInnerProps {
  config: SellerFlowsConfig;
  uiMode?: FlowCanvasMode;
  settings: StoreSettings;
  isMobile?: boolean;
  readOnly?: boolean;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  selectedOrderCreationParentId: string | null;
  highlightedNodeId: string | null;
  addMenuNodeId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  isAutoLayoutRunning?: boolean;
  onSelectNode: (id: string) => void;
  onSelectOrderCreation: (parentNodeId: string) => void;
  onToggleAddMenu: (id: string) => void;
  onCloseAddMenu: () => void;
  onCreatePrearmadoChild: (parentId: string, presetKey: string) => void;
  onCreateCustomChild: (parentId: string, customTitle: string) => void;
  onEditEdge: (edgeId: string) => void;
  onInsertMiddleNode: (edgeId: string) => void;
  onDeleteEdge: (edgeId: string) => void;
  onNodesPositionCommit: (nodes: FlowNodeItem[]) => void;
  onOrderCreationPositionCommit: (parentId: string, pos: { x: number; y: number }) => void;
  onConnectNodes: (source: string, target: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onAutoLayout: (measuredSizes?: ReadonlyMap<string, MeasuredNodeSize>) => Promise<void> | void;
  onConfirmClearCanvas: () => void;
  onDeleteSelectedItem: () => boolean;
  onOpenGuide: () => void;
}

const FLOW_FIT_PADDING = {
  top: '82px',
  right: '24px',
  bottom: '24px',
  left: '24px',
} as const;

const FLOW_FIT_VIEW_OPTIONS = {
  padding: FLOW_FIT_PADDING,
  maxZoom: 0.92,
} as const;

const FLOW_PRO_OPTIONS = { hideAttribution: true } as const;
const FLOW_DEFAULT_EDGE_OPTIONS = { type: 'conditionEdge' } as const;
const FLOW_SNAP_GRID: [number, number] = [10, 10];
const MINI_MAP_MASK_COLOR = 'rgba(248, 250, 252, 0.72)';

function getMiniMapNodeColor(node: Node): string {
  if (node.type === 'startNode') return '#164e43';
  if (node.type === 'endTerminalNode') return '#94a3b8';
  if (node.type === 'orderCreationNode') return '#0f766e';
  return '#cbd5e1';
}

const FlowCanvasInner: React.FC<FlowCanvasInnerProps> = ({
  config,
  uiMode,
  settings,
  isMobile = false,
  readOnly = false,
  selectedNodeId,
  selectedEdgeId,
  selectedOrderCreationParentId,
  highlightedNodeId,
  addMenuNodeId,
  canUndo,
  canRedo,
  isAutoLayoutRunning = false,
  onSelectNode,
  onSelectOrderCreation,
  onToggleAddMenu,
  onCloseAddMenu,
  onCreatePrearmadoChild,
  onCreateCustomChild,
  onEditEdge,
  onInsertMiddleNode,
  onDeleteEdge,
  onNodesPositionCommit,
  onOrderCreationPositionCommit,
  onConnectNodes,
  onUndo,
  onRedo,
  onAutoLayout,
  onConfirmClearCanvas,
  onDeleteSelectedItem,
  onOpenGuide,
}) => {
  const { zoomIn, zoomOut, fitView, getZoom, getNodes } = useReactFlow();
  const [zoomPct, setZoomPct] = useState(85);
  const [clearConfirmInline, setClearConfirmInline] = useState(false);
  const [showMiniMap, setShowMiniMap] = useState(true);
  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<Node>([]);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const userAdjustedViewportRef = useRef(false);
  const hasInitialFitRef = useRef(false);
  const autoFitRafRef = useRef<number | null>(null);
  const autoFitTimerRef = useRef<number | null>(null);
  const lastObservedSizeRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });

  const callbacksRef = useRef<FlowConfigCallbacks>({
    onSelectNode,
    onToggleAddMenu,
    onCloseAddMenu,
    onCreatePrearmadoChild,
    onCreateCustomChild,
    onSelectOrderCreation,
    onEditEdge,
    onInsertMiddleNode,
    onDeleteEdge,
  });
  callbacksRef.current = {
    onSelectNode,
    onToggleAddMenu,
    onCloseAddMenu,
    onCreatePrearmadoChild,
    onCreateCustomChild,
    onSelectOrderCreation,
    onEditEdge,
    onInsertMiddleNode,
    onDeleteEdge,
  };

  const stableFlowCallbacks = useMemo<FlowConfigCallbacks>(
    () => ({
      onSelectNode: (id) => callbacksRef.current.onSelectNode(id),
      onToggleAddMenu: (id) => callbacksRef.current.onToggleAddMenu(id),
      onCloseAddMenu: () => callbacksRef.current.onCloseAddMenu(),
      onCreatePrearmadoChild: (parentId, presetKey) =>
        callbacksRef.current.onCreatePrearmadoChild(parentId, presetKey),
      onCreateCustomChild: (parentId, customTitle) =>
        callbacksRef.current.onCreateCustomChild(parentId, customTitle),
      onSelectOrderCreation: (parentNodeId) =>
        callbacksRef.current.onSelectOrderCreation(parentNodeId),
      onEditEdge: (edgeId) => callbacksRef.current.onEditEdge(edgeId),
      onInsertMiddleNode: (edgeId) => callbacksRef.current.onInsertMiddleNode(edgeId),
      onDeleteEdge: (edgeId) => callbacksRef.current.onDeleteEdge(edgeId),
    }),
    []
  );

  const availablePresetsKey = useMemo(
    () =>
      PREARMADO_FLOW_PRESETS.filter(
        (preset) => !config.nodes.some((n) => n.kind !== 'start' && isNodeUsingPreset(n, preset.key))
      )
        .map((p) => p.key)
        .join(','),
    [config.nodes]
  );

  const availablePresets = useMemo(() => {
    const allowed = new Set(availablePresetsKey ? availablePresetsKey.split(',') : []);
    return PREARMADO_FLOW_PRESETS.filter((p) => allowed.has(p.key));
  }, [availablePresetsKey]);

  const orderCreationRequirements = useMemo(
    () => extractOrderCreationRequirements(settings),
    [settings.shippingZones]
  );

  const flowContextValue = useMemo<FlowConfigContextValue>(
    () => ({
      availablePresets,
      orderCreationRequirements,
      callbacks: stableFlowCallbacks,
    }),
    [availablePresets, orderCreationRequirements, stableFlowCallbacks]
  );

  const runAutoFit = useCallback(
    (duration = 0) => {
      if (autoFitTimerRef.current !== null) {
        window.clearTimeout(autoFitTimerRef.current);
        autoFitTimerRef.current = null;
      }
      if (autoFitRafRef.current !== null) {
        window.cancelAnimationFrame(autoFitRafRef.current);
      }
      autoFitRafRef.current = window.requestAnimationFrame(() => {
        autoFitRafRef.current = null;
        void fitView({
          padding: FLOW_FIT_PADDING,
          maxZoom: 0.92,
          duration,
        }).then(() => {
          setZoomPct(Math.round(getZoom() * 100));
        });
      });
    },
    [fitView, getZoom]
  );

  useEffect(() => {
    return () => {
      if (autoFitTimerRef.current !== null) {
        window.clearTimeout(autoFitTimerRef.current);
        autoFitTimerRef.current = null;
      }
      if (autoFitRafRef.current !== null) {
        window.cancelAnimationFrame(autoFitRafRef.current);
        autoFitRafRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!hasInitialFitRef.current && rfNodes.length > 0) {
      hasInitialFitRef.current = true;
      if (autoFitTimerRef.current !== null) window.clearTimeout(autoFitTimerRef.current);
      autoFitTimerRef.current = window.setTimeout(() => {
        autoFitTimerRef.current = null;
        runAutoFit(0);
      }, 60);
    }
  }, [rfNodes.length, runAutoFit]);

  useEffect(() => {
    userAdjustedViewportRef.current = false;
    if (autoFitTimerRef.current !== null) window.clearTimeout(autoFitTimerRef.current);
    autoFitTimerRef.current = window.setTimeout(() => {
      autoFitTimerRef.current = null;
      runAutoFit(220);
    }, 60);
  }, [uiMode, config.mode, runAutoFit]);

  useEffect(() => {
    const el = canvasWrapperRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const nextW = Math.round(entry.contentRect.width);
      const nextH = Math.round(entry.contentRect.height);
      if (nextW <= 0 || nextH <= 0) return;
      if (
        lastObservedSizeRef.current.width === nextW &&
        lastObservedSizeRef.current.height === nextH
      ) {
        return;
      }
      lastObservedSizeRef.current = { width: nextW, height: nextH };
      if (userAdjustedViewportRef.current) return;
      runAutoFit(0);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, [runAutoFit]);

  const isLockedCanvas = isMobile || readOnly;

  // Step (a): Precompute missing-edge Map and midpoint anti-overlap offsets, then derive base node/edge skeletons
  const missingEdgeByNodeMap = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const edge of config.edges) {
      if (isEdgeMissingCondition(edge)) {
        map.set(edge.from, true);
      }
    }
    return map;
  }, [config.edges]);

  const edgeLabelOffsets = useMemo(
    () => computeEdgeLabelOffsets(config.nodes, config.edges),
    [config.nodes, config.edges]
  );

  const hasEndTarget = useMemo(
    () => config.edges.some((e) => e.to === '__end__'),
    [config.edges]
  );

  const endTerminalPosition = useMemo(
    () => (hasEndTarget ? computeEndTerminalPosition(config.nodes, config.edges) : null),
    [hasEndTarget, config.nodes, config.edges]
  );

  const baseNodes = useMemo<Node[]>(() => {
    const stepNodes: Node[] = config.nodes.map((node) =>
      node.kind === 'start'
        ? {
            id: node.id,
            type: 'startNode',
            position: { x: node.x, y: node.y },
            data: { label: node.title },
            draggable: !isLockedCanvas,
          }
        : {
            id: node.id,
            type: 'flowStepNode',
            position: { x: node.x, y: node.y },
            zIndex: 1,
            data: {
              flowNode: node,
              isSelected: false,
              isHighlighted: false,
              isAddMenuOpen: false,
              isReadOnly: isLockedCanvas,
              hasMissingEdgeFromHere: Boolean(missingEdgeByNodeMap.get(node.id)),
            } satisfies FlowStepNodeData,
            draggable: !isLockedCanvas,
          }
    );

    const checkoutNodes = config.nodes.filter(
      (n) => n.kind !== 'start' && isCheckoutNode(n)
    );
    const systemNodes: Node[] = checkoutNodes.map((cn) => ({
      id: `order-creation-${cn.id}`,
      type: 'orderCreationNode',
      position: cn.orderCreationPosition || {
        x: cn.x + 276 + ORDER_CREATION_GAP_X,
        y: cn.y + ORDER_CREATION_OFFSET_Y,
      },
      zIndex: 1,
      data: {
        parentNodeId: cn.id,
        isSelected: false,
      } satisfies OrderCreationNodeData,
      draggable: !isLockedCanvas,
    }));

    const endNodes: Node[] = endTerminalPosition
      ? [
          {
            id: '__end__',
            type: 'endTerminalNode',
            position: endTerminalPosition,
            data: { label: 'Terminar conversación' },
            draggable: false,
            selectable: false,
          },
        ]
      : [];

    return [...stepNodes, ...systemNodes, ...endNodes];
  }, [config.nodes, endTerminalPosition, isLockedCanvas, missingEdgeByNodeMap]);

  const baseEdges = useMemo<Edge[]>(() => {
    const standardEdges: Edge[] = config.edges.map((edge) => ({
      id: edge.id,
      source: edge.from,
      target: edge.to,
      type: 'conditionEdge',
      data: {
        edge,
        isSelected: false,
        isReadOnly: isLockedCanvas,
        labelOffsetY: edgeLabelOffsets.get(edge.id) ?? 0,
      } satisfies ConditionEdgeData,
    }));

    const checkoutNodes = config.nodes.filter(
      (n) => n.kind !== 'start' && isCheckoutNode(n)
    );
    const systemEdges: Edge[] = checkoutNodes.map((cn) => ({
      id: `sys-edge-order-${cn.id}`,
      source: cn.id,
      sourceHandle: 'order-link-out',
      target: `order-creation-${cn.id}`,
      type: 'systemDashedEdge',
      selectable: false,
    }));

    return [...standardEdges, ...systemEdges];
  }, [config.edges, config.nodes, edgeLabelOffsets, isLockedCanvas]);

  // Step (b): Apply selection / highlight / add-menu flags with shallow node reuse
  useEffect(() => {
    setRfNodes((prevNodes) => {
      const prevById = new Map(prevNodes.map((n) => [n.id, n]));
      let anyChanged = prevNodes.length !== baseNodes.length;

      const nextNodes = baseNodes.map((base, idx) => {
        const prev = prevById.get(base.id);

        if (base.type === 'flowStepNode') {
          const baseData = base.data as FlowStepNodeData;
          const isAddOpen = !isLockedCanvas && addMenuNodeId === base.id;
          const isSelected = selectedNodeId === base.id;
          const isHighlighted = highlightedNodeId === base.id;
          const nextZIndex = isAddOpen ? 60 : isSelected ? 20 : 1;

          if (prev && prev.type === 'flowStepNode') {
            const pd = prev.data as FlowStepNodeData;
            if (
              prev.position.x === base.position.x &&
              prev.position.y === base.position.y &&
              prev.draggable === base.draggable &&
              prev.zIndex === nextZIndex &&
              pd.flowNode === baseData.flowNode &&
              pd.isSelected === isSelected &&
              pd.isHighlighted === isHighlighted &&
              pd.isAddMenuOpen === isAddOpen &&
              pd.hasMissingEdgeFromHere === baseData.hasMissingEdgeFromHere &&
              pd.isReadOnly === baseData.isReadOnly
            ) {
              if (prevNodes[idx] !== prev) anyChanged = true;
              return prev;
            }
          }

          anyChanged = true;
          return {
            ...base,
            zIndex: nextZIndex,
            data: {
              ...baseData,
              isSelected,
              isHighlighted,
              isAddMenuOpen: isAddOpen,
            } satisfies FlowStepNodeData,
          };
        }

        if (base.type === 'orderCreationNode') {
          const baseData = base.data as OrderCreationNodeData;
          const isSelected = selectedOrderCreationParentId === baseData.parentNodeId;
          const nextZIndex = isSelected ? 20 : 1;

          if (prev && prev.type === 'orderCreationNode') {
            const pd = prev.data as OrderCreationNodeData;
            if (
              prev.position.x === base.position.x &&
              prev.position.y === base.position.y &&
              prev.draggable === base.draggable &&
              prev.zIndex === nextZIndex &&
              pd.parentNodeId === baseData.parentNodeId &&
              pd.isSelected === isSelected
            ) {
              if (prevNodes[idx] !== prev) anyChanged = true;
              return prev;
            }
          }

          anyChanged = true;
          return {
            ...base,
            zIndex: nextZIndex,
            data: {
              ...baseData,
              isSelected,
            } satisfies OrderCreationNodeData,
          };
        }

        if (
          prev &&
          prev.type === base.type &&
          prev.position.x === base.position.x &&
          prev.position.y === base.position.y &&
          prev.draggable === base.draggable &&
          prev.selectable === base.selectable &&
          prev.data?.label === base.data?.label
        ) {
          if (prevNodes[idx] !== prev) anyChanged = true;
          return prev;
        }

        anyChanged = true;
        return base;
      });

      return anyChanged ? nextNodes : prevNodes;
    });
  }, [
    baseNodes,
    isLockedCanvas,
    selectedNodeId,
    selectedOrderCreationParentId,
    highlightedNodeId,
    addMenuNodeId,
    setRfNodes,
  ]);

  useEffect(() => {
    setRfEdges((prevEdges) => {
      const prevById = new Map(prevEdges.map((e) => [e.id, e]));
      let anyChanged = prevEdges.length !== baseEdges.length;

      const nextEdges = baseEdges.map((base, idx) => {
        const prev = prevById.get(base.id);

        if (base.type === 'conditionEdge') {
          const baseData = base.data as ConditionEdgeData;
          const isSelected = selectedEdgeId === base.id;

          if (prev && prev.type === 'conditionEdge') {
            const pd = prev.data as ConditionEdgeData | undefined;
            if (
              prev.source === base.source &&
              prev.target === base.target &&
              pd?.edge === baseData.edge &&
              pd?.isSelected === isSelected &&
              pd?.isReadOnly === baseData.isReadOnly &&
              (pd?.labelOffsetY ?? 0) === (baseData.labelOffsetY ?? 0)
            ) {
              if (prevEdges[idx] !== prev) anyChanged = true;
              return prev;
            }
          }

          anyChanged = true;
          return {
            ...base,
            data: {
              ...baseData,
              isSelected,
            } satisfies ConditionEdgeData,
          };
        }

        if (
          prev &&
          prev.type === base.type &&
          prev.source === base.source &&
          prev.target === base.target &&
          prev.sourceHandle === base.sourceHandle &&
          prev.selectable === base.selectable
        ) {
          if (prevEdges[idx] !== prev) anyChanged = true;
          return prev;
        }

        anyChanged = true;
        return base;
      });

      return anyChanged ? nextEdges : prevEdges;
    });
  }, [baseEdges, selectedEdgeId, setRfEdges]);

  const onNodeDragStop: OnNodeDrag = useCallback(
    (_event, draggedNode, draggedNodes) => {
      const movedNodes = draggedNodes && draggedNodes.length > 0 ? draggedNodes : [draggedNode];
      const orderCreationMoves = movedNodes.filter((n) => n.id.startsWith('order-creation-'));
      const regularMoves = movedNodes.filter(
        (n) => !n.id.startsWith('order-creation-') && n.id !== '__end__'
      );

      if (orderCreationMoves.length === 1 && regularMoves.length === 0) {
        const ocNode = orderCreationMoves[0];
        const parentId = ocNode.id.replace('order-creation-', '');
        const nextPos = {
          x: Math.round(ocNode.position.x),
          y: Math.round(ocNode.position.y),
        };
        const parentNode = config.nodes.find((n) => n.id === parentId);
        const prevPos = parentNode?.orderCreationPosition || {
          x: (parentNode?.x ?? 0) + 276 + ORDER_CREATION_GAP_X,
          y: (parentNode?.y ?? 0) + ORDER_CREATION_OFFSET_Y,
        };
        if (nextPos.x === prevPos.x && nextPos.y === prevPos.y) return;
        onOrderCreationPositionCommit(parentId, nextPos);
        return;
      }

      if (regularMoves.length === 0) return;
      const moveById = new Map(
        regularMoves.map((n) => [
          n.id,
          { x: Math.round(n.position.x), y: Math.round(n.position.y) },
        ])
      );
      let hasDelta = false;
      const updated = config.nodes.map((n) => {
        const nextPos = moveById.get(n.id);
        if (!nextPos) return n;
        if (nextPos.x === n.x && nextPos.y === n.y) return n;
        hasDelta = true;
        return { ...n, x: nextPos.x, y: nextPos.y };
      });
      if (!hasDelta) return;
      onNodesPositionCommit(updated);
    },
    [config.nodes, onNodesPositionCommit, onOrderCreationPositionCommit]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (
        !connection.source ||
        !connection.target ||
        connection.source === connection.target ||
        connection.target.startsWith('order-creation-') ||
        connection.source.startsWith('order-creation-')
      ) {
        return;
      }
      onConnectNodes(connection.source, connection.target);
    },
    [onConnectNodes]
  );

  const handleMoveEnd = useCallback(
    (event: MouseEvent | TouchEvent | null, viewport: { zoom: number }) => {
      if (event) userAdjustedViewportRef.current = true;
      setZoomPct(Math.round(viewport.zoom * 100));
    },
    []
  );

  const handleTriggerAutoLayout = useCallback(async () => {
    if (isAutoLayoutRunning) return;
    userAdjustedViewportRef.current = false;
    const measured = new Map<string, MeasuredNodeSize>();
    for (const rfNode of getNodes()) {
      const w = rfNode.measured?.width;
      const h = rfNode.measured?.height;
      if (typeof w === 'number' && typeof h === 'number' && w > 0 && h > 0) {
        measured.set(rfNode.id, { width: w, height: h });
      }
    }
    await onAutoLayout(measured);
    runAutoFit(250);
  }, [getNodes, isAutoLayoutRunning, onAutoLayout, runAutoFit]);

  return (
    <TooltipProvider delayDuration={160}>
      <FlowConfigContext.Provider value={flowContextValue}>
        <div ref={canvasWrapperRef} className="relative w-full h-full bg-background" onClick={onCloseAddMenu}>
          <ReactFlow
            nodes={rfNodes}
            edges={rfEdges}
            nodeTypes={FLOW_NODE_TYPES}
            edgeTypes={FLOW_EDGE_TYPES}
            defaultEdgeOptions={FLOW_DEFAULT_EDGE_OPTIONS}
            connectionLineComponent={CustomDashedConnectionLine}
            nodesDraggable={!isMobile && !readOnly}
            nodesConnectable={!isMobile && !readOnly}
            onNodesChange={onNodesChange}
            onNodeDragStop={onNodeDragStop}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onlyRenderVisibleElements
            snapToGrid
            snapGrid={FLOW_SNAP_GRID}
            deleteKeyCode={null}
            fitView
            fitViewOptions={FLOW_FIT_VIEW_OPTIONS}
            minZoom={0.3}
            maxZoom={1.5}
            onMoveEnd={handleMoveEnd}
            proOptions={FLOW_PRO_OPTIONS}
          >
            <Background variant={BackgroundVariant.Dots} gap={18} size={1.1} color="#cbd5e1" />

            {!isMobile && showMiniMap && (
              <MiniMap
                pannable
                zoomable
                nodeColor={getMiniMapNodeColor}
                maskColor={MINI_MAP_MASK_COLOR}
                className="!hidden lg:!block !bg-white/95 !border !border-slate-200/90 !rounded-xl !shadow-sm"
              />
            )}

            <Panel position="top-left" className="!m-3 flex flex-col gap-2">
              <div className="inline-flex items-center gap-0.5 rounded-2xl bg-white border border-slate-200/90 shadow-md px-2 py-1.5 text-sm md:text-[0.78125rem]">
                {!isMobile && !readOnly && (
                  <>
                    <button
                      type="button"
                      onClick={onUndo}
                      disabled={!canUndo}
                      title="Deshacer (Ctrl+Z)"
                      className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                    >
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M9 14L4 9l5-5" />
                        <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      onClick={onRedo}
                      disabled={!canRedo}
                      title="Rehacer (Ctrl+Shift+Z)"
                      className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                    >
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M15 14l5-5-5-5" />
                        <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
                      </svg>
                    </button>

                    <div className="w-px h-4 bg-slate-200 mx-1" />
                  </>
                )}

                {!isMobile && (
                  <button
                    type="button"
                    onClick={() => {
                      zoomOut();
                      setZoomPct((z) => Math.max(45, z - 10));
                    }}
                    className="px-2 py-1 rounded-lg hover:bg-slate-100 text-slate-700 font-bold cursor-pointer"
                  >
                    −
                  </button>
                )}

                <span className="px-2 text-xs md:text-[0.78125rem] font-semibold text-slate-800 tabular-nums min-w-[2.625rem] text-center">
                  {zoomPct}%
                </span>

                {!isMobile && (
                  <button
                    type="button"
                    onClick={() => {
                      zoomIn();
                      setZoomPct((z) => Math.min(150, z + 10));
                    }}
                    className="px-2 py-1 rounded-lg hover:bg-slate-100 text-slate-700 font-bold cursor-pointer"
                  >
                    +
                  </button>
                )}

                <div className="w-px h-4 bg-slate-200 mx-1" />

                <button
                  type="button"
                  onClick={() => {
                    userAdjustedViewportRef.current = false;
                    runAutoFit(250);
                  }}
                  title="Ajustar vista"
                  className="h-11 w-11 md:h-auto md:w-auto flex items-center justify-center md:p-1.5 rounded-xl md:rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer select-none"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                  </svg>
                </button>

                {!isMobile && (
                  <button
                    type="button"
                    onClick={() => setShowMiniMap((v) => !v)}
                    title={showMiniMap ? 'Ocultar minimapa' : 'Mostrar minimapa'}
                    aria-pressed={showMiniMap}
                    className={`hidden lg:flex items-center justify-center p-1.5 rounded-lg cursor-pointer select-none transition-colors ${
                      showMiniMap
                        ? 'text-[#164e43] bg-[#ecfdf5]'
                        : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
                      <line x1="9" y1="3" x2="9" y2="18" />
                      <line x1="15" y1="6" x2="15" y2="21" />
                    </svg>
                  </button>
                )}

                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      void handleTriggerAutoLayout();
                    }}
                    disabled={isAutoLayoutRunning}
                    title={isAutoLayoutRunning ? 'Organizando flujo...' : 'Organizar jerarquía'}
                    className="h-11 w-11 md:h-auto md:w-auto flex items-center justify-center md:p-1.5 rounded-xl md:rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-50 cursor-pointer select-none"
                  >
                    {isAutoLayoutRunning ? (
                      <svg className="w-4 h-4 animate-spin text-[#164e43]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="9" className="opacity-25" />
                        <path d="M21 12a9 9 0 0 0-9-9" strokeLinecap="round" />
                      </svg>
                    ) : (
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="9" y="3" width="6" height="4" rx="1" />
                        <rect x="3" y="17" width="6" height="4" rx="1" />
                        <rect x="15" y="17" width="6" height="4" rx="1" />
                        <path d="M12 7v5M6 17v-3a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v3" />
                      </svg>
                    )}
                  </button>
                )}

                {!isMobile && !readOnly && (
                  <>
                    <div className="w-px h-4 bg-slate-200 mx-1" />

                    {clearConfirmInline ? (
                      <div className="inline-flex items-center gap-1.5 pl-1 pr-0.5 animate-fade-in">
                        <span className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                          ¿Borrar todo?
                        </span>
                        <button
                          type="button"
                          onClick={() => setClearConfirmInline(false)}
                          aria-label="Cancelar borrado"
                          className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                        >
                          <IoCloseOutline className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setClearConfirmInline(false);
                            onConfirmClearCanvas();
                          }}
                          aria-label="Confirmar borrar todo"
                          className="p-1 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer"
                        >
                          <IoCheckmarkOutline className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          const deletedSelected = onDeleteSelectedItem();
                          if (!deletedSelected) {
                            setClearConfirmInline(true);
                          }
                        }}
                        title={selectedNodeId || selectedEdgeId ? 'Eliminar elemento seleccionado (Supr)' : 'Borrar todo'}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <IoTrashOutline className="w-4 h-4" />
                      </button>
                    )}
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={onOpenGuide}
                className="self-start min-h-11 md:min-h-0 inline-flex items-center gap-1.5 px-3.5 md:px-3 py-2 md:py-1.5 rounded-full bg-white border border-slate-200/90 shadow-sm text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer select-none active:scale-[0.98]"
              >
                <IoHelpCircleOutline className="w-4 h-4 text-slate-500" />
                <span>Ver la guía</span>
              </button>
            </Panel>
          </ReactFlow>
        </div>
      </FlowConfigContext.Provider>
    </TooltipProvider>
  );
};

interface CopilotMessage {
  id: string;
  role: 'user' | 'maya';
  text: string;
  time: string;
  isError?: boolean;
  appliedSummary?: string;
  pendingOperations?: FlowCopilotOperation[];
  suggestedProducts?: Product[];
}

interface CopilotSessionRecord {
  id: string;
  title: string;
  messages: CopilotMessage[];
}

export const AgenteFlujosView: React.FC<SharedSellerSubViewProps> = ({
  settings,
  products = [],
  onNavigateSubTab,
}) => {
  const perms = resolveStorePermissions(settings);
  const canEdit = perms.canConfigureSellerAgent;
  const [config, setConfig] = useState<SellerFlowsConfig>(
    () =>
      loadWorkspaceConfig(settings.username, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.whatsappNumber,
        country: settings.country,
      }).flows
  );
  const configRef = useRef(config);
  configRef.current = config;
  const [workspacePane, setWorkspacePane] = useState<FlowCanvasMode>(() =>
    canEdit ? 'copiloto' : 'chat'
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [selectedOrderCreationParentId, setSelectedOrderCreationParentId] = useState<string | null>(
    null
  );
  const [highlightedNodeId, setHighlightedNodeId] = useState<string | null>(null);
  const [addMenuNodeId, setAddMenuNodeId] = useState<string | null>(null);
  const [hasUnsaved, setHasUnsaved] = useState<boolean>(
    () => loadWorkspaceConfig(settings.username).sellerOverview.hasUnpublishedDraft ?? true
  );
  const [lastSavedAt, setLastSavedAt] = useState<number>(() => Date.now());
  const [relativeSaveLabel, setRelativeSaveLabel] = useState<string>('Guardado ahora');
  const [undoStack, setUndoStack] = useState<SellerFlowsConfig[]>([]);
  const [redoStack, setRedoStack] = useState<SellerFlowsConfig[]>([]);
  const undoStackRef = useRef<SellerFlowsConfig[]>(undoStack);
  undoStackRef.current = undoStack;
  const redoStackRef = useRef<SellerFlowsConfig[]>(redoStack);
  redoStackRef.current = redoStack;
  const [isAutoLayoutRunning, setIsAutoLayoutRunning] = useState(false);
  const autoLayoutInFlightRef = useRef(false);
  const saveDebounceTimerRef = useRef<number | null>(null);
  const pendingFlowSaveRef = useRef<{
    slug: string | undefined;
    flows: SellerFlowsConfig;
    markDirty: boolean;
  } | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [tutorialsOpen, setTutorialsOpen] = useState(false);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [textRulesOpen, setTextRulesOpen] = useState(false);
  const [isNodeDrawerWide, setIsNodeDrawerWide] = useState(false);
  const [topMenuOpen, setTopMenuOpen] = useState(false);
  const [isMobileView, setIsMobileView] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );

  // Copiloto UI state
  const [copilotInput, setCopilotInput] = useState('');
  const [isCopilotTyping, setIsCopilotTyping] = useState(false);
  const [copilotAuthOpen, setCopilotAuthOpen] = useState(false);
  const [copilotHistoryOpen, setCopilotHistoryOpen] = useState(false);
  const [showTestChip, setShowTestChip] = useState(true);
  const [isListeningMic, setIsListeningMic] = useState(false);
  const [sentPromptsHistory, setSentPromptsHistory] = useState<string[]>([]);
  const [promptHistoryCursor, setPromptHistoryCursor] = useState<number>(-1);
  const [copilotSessions, setCopilotSessions] = useState<CopilotSessionRecord[]>([
    { id: 'session-1', title: 'Conversación actual', messages: [] },
  ]);
  const [activeCopilotSessionId, setActiveCopilotSessionId] = useState('session-1');
  const productsRef = useRef<Product[]>(products);
  productsRef.current = products;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 1023px)');
    const syncViewport = () => setIsMobileView(mq.matches);
    syncViewport();
    mq.addEventListener('change', syncViewport);
    return () => mq.removeEventListener('change', syncViewport);
  }, []);

  useEffect(() => {
    if (!canEdit) return;
    if (config.copilotAutoApply && config.copilotAutoApplyExpiresAt) {
      const expMs = new Date(config.copilotAutoApplyExpiresAt).getTime();
      if (Number.isFinite(expMs) && expMs <= Date.now()) {
        {
          const next = {
            ...configRef.current,
            copilotAutoApply: false,
            copilotAutoApplyExpiresAt: null,
          };
          configRef.current = next;
          setConfig(next);
          saveWorkspaceConfigSection(settings.username, 'flows', next);
        }
      }
    }
    let cancelled = false;
    fetchCopilotSessionsApi(settings.username, settings.id).then((res) => {
      if (cancelled || !res.success || !Array.isArray(res.sessions) || res.sessions.length === 0) {
        return;
      }
      const catalogProds = productsRef.current;
      const mapped: CopilotSessionRecord[] = res.sessions.map((s) => ({
        id: s.id,
        title: s.title,
        messages: s.messages.map((m) => ({
          id: m.id,
          role: m.role,
          text: m.text,
          time: m.time,
          isError: m.isError,
          appliedSummary: m.appliedSummary,
          pendingOperations: m.pendingOperations,
          suggestedProducts:
            m.suggestedProductIds && m.suggestedProductIds.length > 0
              ? catalogProds.filter((p) => m.suggestedProductIds!.includes(p.id))
              : undefined,
        })),
      }));
      setCopilotSessions(mapped);
      setActiveCopilotSessionId((prevId) =>
        mapped.some((s) => s.id === prevId) ? prevId : mapped[0].id
      );
    });
    return () => {
      cancelled = true;
    };
  }, [settings.username, settings.id]);

  const copilotHistory = useMemo(
    () => copilotSessions.find((s) => s.id === activeCopilotSessionId)?.messages || [],
    [copilotSessions, activeCopilotSessionId]
  );

  const setCopilotHistory = useCallback(
    (updater: (prev: CopilotMessage[]) => CopilotMessage[], targetSessionId?: string) => {
      const targetId = targetSessionId || activeCopilotSessionId;
      setCopilotSessions((prevSessions) =>
        prevSessions.map((sess) => {
          if (sess.id !== targetId) return sess;
          const nextMsgs = updater(sess.messages);
          const firstUser = nextMsgs.find((m) => m.role === 'user')?.text;
          return {
            ...sess,
            title: firstUser ? firstUser.slice(0, 34) : sess.title,
            messages: nextMsgs,
          };
        })
      );
    },
    [activeCopilotSessionId]
  );

  // Live Chat simulator state (starts clean so Turn 1 evaluates isFirstMessageEver through the real AI engine)
  const [simInput, setSimInput] = useState('');
  const [isSimTyping, setIsSimTyping] = useState(false);
  const [simTestMode, setSimTestMode] = useState<'borrador' | 'publicado'>('borrador');
  const [simConvState, setSimConvState] = useState<AgentConversationState>({
    currentNodeId: 'saludo',
    turnCount: 0,
    collectedData: {},
  });
  const [activeFlowLabel, setActiveFlowLabel] = useState<string>('Saludo');
  const [simMessages, setSimMessages] = useState<
    Array<{
      id: string;
      sender: 'user' | 'bot';
      text: string;
      time: string;
      stepTitle?: string;
      sources?: string[];
      suggestedProducts?: Product[];
      mediaAttachments?: OutboundMediaAttachmentDTO[];
    }>
  >([]);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const copilotEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sync = (evt?: Event) => {
      const detail = (evt as CustomEvent<{ section?: string }> | undefined)?.detail;
      if (detail?.section === 'flows') return;
      const latest = loadWorkspaceConfig(settings.username, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.whatsappNumber,
        country: settings.country,
      });
      setConfig(latest.flows);
      setHasUnsaved(Boolean(latest.sellerOverview?.hasUnpublishedDraft));
    };
    window.addEventListener('lidini:workspace-cfg-changed', sync);
    return () => window.removeEventListener('lidini:workspace-cfg-changed', sync);
  }, [settings.username, settings.businessName, settings.email, settings.whatsappNumber, settings.country]);

  useEffect(() => {
    const updateLabel = () => {
      const diffMin = Math.floor((Date.now() - lastSavedAt) / 60000);
      setRelativeSaveLabel(
        diffMin < 1
          ? 'Guardado ahora'
          : diffMin === 1
            ? 'Guardado hace 1 min'
            : `Guardado hace ${diffMin} min`
      );
    };
    updateLabel();
    const timer = window.setInterval(updateLabel, 15000);
    return () => window.clearInterval(timer);
  }, [lastSavedAt]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [simMessages, isSimTyping]);

  useEffect(() => {
    copilotEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [copilotHistory]);

  const clearPendingFlowSave = useCallback(() => {
    if (saveDebounceTimerRef.current !== null) {
      window.clearTimeout(saveDebounceTimerRef.current);
      saveDebounceTimerRef.current = null;
    }
    pendingFlowSaveRef.current = null;
  }, []);

  const flushPendingFlowSave = useCallback(() => {
    if (saveDebounceTimerRef.current !== null) {
      window.clearTimeout(saveDebounceTimerRef.current);
      saveDebounceTimerRef.current = null;
    }
    const pending = pendingFlowSaveRef.current;
    if (!pending) return;
    pendingFlowSaveRef.current = null;
    saveWorkspaceConfigSection(pending.slug, 'flows', pending.flows);
    if (pending.markDirty) {
      markSellerDraftDirty(pending.slug, true);
    }
  }, []);

  const scheduleDebouncedFlowSave = useCallback(
    (slug: string | undefined, nextFlows: SellerFlowsConfig, markDirty: boolean) => {
      const currentPending = pendingFlowSaveRef.current;
      const prevDirty =
        currentPending && currentPending.slug === slug ? currentPending.markDirty : false;
      pendingFlowSaveRef.current = {
        slug,
        flows: nextFlows,
        markDirty: prevDirty || markDirty,
      };
      if (saveDebounceTimerRef.current !== null) {
        window.clearTimeout(saveDebounceTimerRef.current);
      }
      saveDebounceTimerRef.current = window.setTimeout(() => {
        saveDebounceTimerRef.current = null;
        const pending = pendingFlowSaveRef.current;
        if (!pending) return;
        pendingFlowSaveRef.current = null;
        saveWorkspaceConfigSection(pending.slug, 'flows', pending.flows);
        if (pending.markDirty) {
          markSellerDraftDirty(pending.slug, true);
        }
      }, 700);
    },
    []
  );

  useEffect(() => {
    const handleBeforeUnload = () => flushPendingFlowSave();
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      flushPendingFlowSave();
    };
  }, [flushPendingFlowSave]);

  const updateFlows = useCallback(
    (updater: (prev: SellerFlowsConfig) => SellerFlowsConfig, pushUndo = true) => {
      if (!canEdit) return;
      const prev = configRef.current;
      if (pushUndo) {
        setUndoStack((h) => [...h.slice(-14), prev]);
        setRedoStack([]);
      }
      const next = updater(prev);
      configRef.current = next;
      setConfig(next);
      scheduleDebouncedFlowSave(settings.username, next, pushUndo);
      if (pushUndo) {
        setHasUnsaved(true);
        setLastSavedAt(Date.now());
        setRelativeSaveLabel('Guardado ahora');
      }
    },
    [settings.username, canEdit, scheduleDebouncedFlowSave]
  );

  const selectedNode = useMemo(
    () => config.nodes.find((n) => n.id === selectedNodeId) || null,
    [config.nodes, selectedNodeId]
  );

  const editingEdge = useMemo(
    () => config.edges.find((e) => e.id === selectedEdgeId) || null,
    [config.edges, selectedEdgeId]
  );

  const edgeSourceNode = useMemo(
    () => (editingEdge ? config.nodes.find((n) => n.id === editingEdge.from) || null : null),
    [config.nodes, editingEdge]
  );

  const edgeTargetNode = useMemo(
    () => (editingEdge ? config.nodes.find((n) => n.id === editingEdge.to) || null : null),
    [config.nodes, editingEdge]
  );

  const diagnostics = useMemo(
    () =>
      analyzeFlowDiagnostics({
        nodes: config.nodes,
        edges: config.edges,
        settings,
        products,
      }),
    [config.nodes, config.edges, settings, products]
  );

  const plainTextRules = useMemo(() => {
    const bundle = loadWorkspaceConfig(settings.username, {
      storeName: settings.businessName,
      email: settings.email,
      phone: settings.whatsappNumber,
      country: settings.country,
    });
    return generatePlainTextRules({
      nodes: config.nodes,
      edges: config.edges,
      settings,
      personality: bundle.personality,
      messages: bundle.messages,
    });
  }, [config.nodes, config.edges, settings]);

  const effectivePlainTextRules = config.textRulesOverride?.trim()
    ? config.textRulesOverride
    : plainTextRules;

  const handlePublish = async () => {
    if (!canEdit) return;
    flushPendingFlowSave();
    const stamp = new Date().toISOString();
    const nextWithStamp: SellerFlowsConfig = { ...configRef.current, lastPublishedAt: stamp };
    configRef.current = nextWithStamp;
    setConfig(nextWithStamp);
    saveWorkspaceConfigSection(settings.username, 'flows', nextWithStamp);
    const ok = await publishAgentSnapshot(settings.username, stamp, settings.id);
    if (!ok) {
      setHasUnsaved(true);
      setRelativeSaveLabel('Sin publicar en servidor');
      notifyAction('No se pudo publicar el flujo en el servidor. Inténtalo de nuevo.', 'error');
      return;
    }
    setHasUnsaved(false);
    setLastSavedAt(Date.now());
    setRelativeSaveLabel('Guardado ahora');
    notifyAction('Flujos y reglas publicados en vivo', 'success');
  };

  const handleUndo = useCallback(() => {
    if (!canEdit) return;
    const h = undoStackRef.current;
    if (h.length === 0) return;
    const last = h[h.length - 1];
    const current = configRef.current;
    setUndoStack(h.slice(0, -1));
    setRedoStack((r) => [...r, current]);
    configRef.current = last;
    setConfig(last);
    scheduleDebouncedFlowSave(settings.username, last, true);
  }, [canEdit, settings.username, scheduleDebouncedFlowSave]);

  const handleRedo = useCallback(() => {
    if (!canEdit) return;
    const r = redoStackRef.current;
    if (r.length === 0) return;
    const next = r[r.length - 1];
    const current = configRef.current;
    setRedoStack(r.slice(0, -1));
    setUndoStack((u) => [...u.slice(-14), current]);
    configRef.current = next;
    setConfig(next);
    scheduleDebouncedFlowSave(settings.username, next, true);
  }, [canEdit, settings.username, scheduleDebouncedFlowSave]);

  const handleAutoLayout = useCallback(
    async (measuredSizes?: ReadonlyMap<string, MeasuredNodeSize>) => {
      if (!canEdit || autoLayoutInFlightRef.current) return;
      autoLayoutInFlightRef.current = true;
      setIsAutoLayoutRunning(true);
      try {
        const snapshot = configRef.current;
        const laidOutNodes = await computeElkFlowLayout({
          nodes: snapshot.nodes,
          edges: snapshot.edges,
          measuredSizes,
        });
        const coordsById = new Map(
          laidOutNodes.map((n) => [
            n.id,
            { x: n.x, y: n.y, orderCreationPosition: n.orderCreationPosition },
          ])
        );
        updateFlows((prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) => {
            const nextCoords = coordsById.get(n.id);
            if (!nextCoords) return n;
            return {
              ...n,
              x: nextCoords.x,
              y: nextCoords.y,
              ...(nextCoords.orderCreationPosition
                ? { orderCreationPosition: nextCoords.orderCreationPosition }
                : {}),
            };
          }),
        }), true);
        notifyAction('Jerarquía del flujo organizada', 'info');
      } catch {
        notifyAction('No se pudo reorganizar el flujo en este momento.', 'error');
      } finally {
        autoLayoutInFlightRef.current = false;
        setIsAutoLayoutRunning(false);
      }
    },
    [canEdit, updateFlows]
  );

  const clearOtherDrawers = () => {
    setAddMenuNodeId(null);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setSelectedOrderCreationParentId(null);
    setAnalysisOpen(false);
  };

  const handleSelectNode = useCallback((id: string) => {
    setSelectedEdgeId(null);
    setSelectedOrderCreationParentId(null);
    setAnalysisOpen(false);
    setAddMenuNodeId(null);
    setSelectedNodeId(id);
  }, []);

  const handleSelectOrderCreation = useCallback((parentNodeId: string) => {
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setAnalysisOpen(false);
    setAddMenuNodeId(null);
    setSelectedOrderCreationParentId(parentNodeId);
  }, []);

  const handleEditEdge = useCallback((edgeId: string) => {
    setSelectedNodeId(null);
    setSelectedOrderCreationParentId(null);
    setAnalysisOpen(false);
    setAddMenuNodeId(null);
    setSelectedEdgeId(edgeId);
  }, []);

  const handleCreatePrearmadoChild = useCallback(
    (parentId: string, presetKey: string) => {
      const preset = PREARMADO_FLOW_PRESETS.find((p) => p.key === presetKey);
      if (!preset) return;
      const parent = config.nodes.find((n) => n.id === parentId);
      const siblingCount = config.edges.filter((e) => e.from === parentId).length;
      const newId = `${preset.key}-${Date.now()}`;
      const newNode: FlowNodeItem = {
        id: newId,
        kind: 'flow',
        presetKey: preset.key,
        title: preset.title,
        subtitle: preset.subtitle,
        categoryBadge: preset.categoryBadge,
        iconKind: preset.iconKind,
        accessibleFromAnywhere: preset.accessibleFromAnywhere,
        prompt: preset.prompt,
        stepsInstructions: preset.stepsInstructions,
        additionalInstructions: preset.additionalInstructions,
        active: true,
        x: (parent?.x ?? 250) + (siblingCount % 2 === 0 ? -150 : 180),
        y: (parent?.y ?? 300) + 235,
        sendMode: preset.key === 'catalogo' ? 'texto_y_multimedia' : 'texto',
        messages: [...preset.messages],
        dataSlots: [...preset.dataSlots],
        mediaItems: [],
        ...(preset.productPresentation ? { productPresentation: { ...preset.productPresentation } } : {}),
      };
      const newEdge: FlowEdgeItem = {
        id: `edge-${Date.now()}`,
        from: parentId,
        to: newId,
        condition: preset.defaultCondition || 'El cliente ya dio los datos que pide este paso.',
        conditionType: 'ai_conversation',
        autoSkipMatch: 'all',
        autoSkipRules: [{ id: `askip-${Date.now()}`, kind: 'required_fields_filled' }],
      };
      updateFlows((prev) => ({
        ...prev,
        nodes: [...prev.nodes, newNode],
        edges: [...prev.edges, newEdge],
      }));
      clearOtherDrawers();
      setSelectedNodeId(newId);
      notifyAction(`Paso "${preset.title}" agregado al flujo`, 'success');
    },
    [config.nodes, config.edges, updateFlows]
  );

  const handleCreateCustomChild = useCallback(
    (parentId: string, customTitle: string) => {
      const parent = config.nodes.find((n) => n.id === parentId);
      const siblingCount = config.edges.filter((e) => e.from === parentId).length;
      const newId = `custom-${Date.now()}`;
      const edgeId = `edge-${Date.now() + 1}`;
      const newNode: FlowNodeItem = {
        id: newId,
        kind: 'flow',
        title: customTitle,
        subtitle: 'Flujo',
        categoryBadge: 'Flujo',
        iconKind: 'sparkle',
        accessibleFromAnywhere: false,
        prompt: '',
        stepsInstructions: '',
        additionalInstructions: '',
        active: true,
        x: (parent?.x ?? 250) + (siblingCount % 2 === 0 ? -150 : 180),
        y: (parent?.y ?? 300) + 235,
        sendMode: 'texto',
        messages: [],
        dataSlots: [],
        mediaItems: [],
      };
      const newEdge: FlowEdgeItem = {
        id: edgeId,
        from: parentId,
        to: newId,
        condition: 'El cliente ya dio los datos que pide este paso.',
        conditionType: 'ai_conversation',
        autoSkipMatch: 'all',
        autoSkipRules: [{ id: `askip-${Date.now()}`, kind: 'required_fields_filled' }],
      };
      updateFlows((prev) => ({
        ...prev,
        nodes: [...prev.nodes, newNode],
        edges: [...prev.edges, newEdge],
      }));
      clearOtherDrawers();
      setSelectedNodeId(newId);
      notifyAction(`Flujo "${customTitle}" agregado`, 'success');
    },
    [config.nodes, config.edges, updateFlows]
  );

  const handleInsertMiddleNode = useCallback(
    (edgeId: string) => {
      const targetEdge = config.edges.find((e) => e.id === edgeId);
      if (!targetEdge) return;
      const fromNode = config.nodes.find((n) => n.id === targetEdge.from);
      const toNode = config.nodes.find((n) => n.id === targetEdge.to);
      const midId = `flujo-${Date.now()}`;
      const midNode: FlowNodeItem = {
        id: midId,
        kind: 'flow',
        title: 'Flujo intermedio',
        subtitle: 'Flujo',
        categoryBadge: 'Flujo',
        iconKind: 'sparkle',
        accessibleFromAnywhere: false,
        prompt: '',
        stepsInstructions: '',
        additionalInstructions: '',
        active: true,
        x: Math.round(((fromNode?.x ?? 250) + (toNode?.x ?? 250)) / 2),
        y: Math.round(((fromNode?.y ?? 200) + (toNode?.y ?? 450)) / 2),
        sendMode: 'texto',
        messages: [],
        dataSlots: [],
        mediaItems: [],
      };
      const edgeToMid: FlowEdgeItem = {
        id: `edge-${Date.now()}-a`,
        from: targetEdge.from,
        to: midId,
        condition: targetEdge.condition,
        conditionType: targetEdge.conditionType || 'ai_conversation',
        structuredRules: targetEdge.structuredRules,
        autoSkipMatch: targetEdge.autoSkipMatch,
        autoSkipRules: targetEdge.autoSkipRules,
      };
      const midToTarget: FlowEdgeItem = {
        id: `edge-${Date.now()}-b`,
        from: midId,
        to: targetEdge.to,
        condition: 'El cliente ya dio los datos que pide este paso.',
        conditionType: 'ai_conversation',
        autoSkipMatch: 'all',
        autoSkipRules: [{ id: `askip-${Date.now() + 2}`, kind: 'required_fields_filled' }],
      };

      updateFlows((prev) => ({
        ...prev,
        nodes: [...prev.nodes, midNode],
        edges: [...prev.edges.filter((e) => e.id !== edgeId), edgeToMid, midToTarget],
      }));
      clearOtherDrawers();
      setSelectedNodeId(midId);
      notifyAction('Paso insertado en la ruta', 'success');
    },
    [config.edges, config.nodes, updateFlows]
  );

  const handleDeleteEdge = useCallback(
    (edgeId: string) => {
      updateFlows((prev) => ({
        ...prev,
        edges: prev.edges.filter((e) => e.id !== edgeId),
      }));
      if (selectedEdgeId === edgeId) setSelectedEdgeId(null);
      notifyAction('Ruta eliminada');
    },
    [selectedEdgeId, updateFlows]
  );

  const handleDeleteSelectedItem = useCallback((): boolean => {
    if (selectedNodeId && selectedNodeId !== 'start' && selectedNodeId !== 'saludo') {
      updateFlows((prev) => ({
        ...prev,
        nodes: prev.nodes.filter((n) => n.id !== selectedNodeId),
        edges: prev.edges.filter((e) => e.from !== selectedNodeId && e.to !== selectedNodeId),
      }));
      setSelectedNodeId(null);
      notifyAction('Paso eliminado del flujo');
      return true;
    }
    if (selectedEdgeId) {
      handleDeleteEdge(selectedEdgeId);
      return true;
    }
    return false;
  }, [selectedNodeId, selectedEdgeId, updateFlows, handleDeleteEdge]);

  const handleConfirmClearCanvas = useCallback(() => {
    if (!canEdit) return;
    const startNode =
      config.nodes.find((n) => n.kind === 'start') || DEFAULT_FLOW_NODES[0];
    const saludoNode =
      config.nodes.find((n) => n.kind === 'greeting' || n.id === 'saludo') ||
      DEFAULT_FLOW_NODES[1];
    updateFlows((prev) => ({
      ...prev,
      nodes: [startNode, { ...saludoNode, x: 255, y: 112 }],
      edges: [
        {
          id: 'e-start-saludo',
          from: startNode.id,
          to: saludoNode.id,
          condition: '',
          conditionType: 'ai_conversation',
        },
      ],
    }));
    clearOtherDrawers();
    notifyAction('Canvas reiniciado al paso Saludo', 'info');
  }, [config.nodes, updateFlows, canEdit]);

  const handleDiscardToLastPublished = () => {
    if (!canEdit) return;
    clearPendingFlowSave();
    setTopMenuOpen(false);
    const bundle = loadWorkspaceConfig(settings.username, {
      storeName: settings.businessName,
      email: settings.email,
      phone: settings.whatsappNumber,
      country: settings.country,
    });
    const restoredFlows: SellerFlowsConfig = bundle.publishedAgent?.flows
      ? { ...bundle.publishedAgent.flows, mode: 'flujo' }
      : {
          ...config,
          mode: 'flujo',
          nodes: DEFAULT_FLOW_NODES,
          edges: DEFAULT_FLOW_EDGES,
        };
    configRef.current = restoredFlows;
    setConfig(restoredFlows);
    saveWorkspaceConfigSection(settings.username, 'flows', restoredFlows);
    markSellerDraftDirty(settings.username, false);
    setHasUnsaved(false);
    clearOtherDrawers();
    notifyAction(
      bundle.publishedAgent?.flows
        ? 'Cambios descartados — restaurado a la última publicación'
        : 'Cambios descartados al flujo base',
      'info'
    );
  };

  const handleToggleAddMenu = useCallback((id: string) => {
    setAddMenuNodeId((prev) => (prev === id ? null : id));
  }, []);

  const handleCloseAddMenu = useCallback(() => {
    setAddMenuNodeId(null);
  }, []);

  const handleNodesPositionCommit = useCallback(
    (nodes: FlowNodeItem[]) => {
      updateFlows((prev) => ({ ...prev, nodes }), true);
    },
    [updateFlows]
  );

  const handleOrderCreationPositionCommit = useCallback(
    (parentId: string, pos: { x: number; y: number }) => {
      updateFlows(
        (prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) =>
            n.id === parentId ? { ...n, orderCreationPosition: pos } : n
          ),
        }),
        true
      );
    },
    [updateFlows]
  );

  const handleConnectNodes = useCallback(
    (source: string, target: string) => {
      const newEdgeId = `edge-${Date.now()}`;
      updateFlows((prev) => ({
        ...prev,
        edges: [
          ...prev.edges,
          {
            id: newEdgeId,
            from: source,
            to: target,
            condition: '',
            conditionType: 'ai_conversation',
          },
        ],
      }));
      handleEditEdge(newEdgeId);
      notifyAction('Ruta conectada — define cuándo se activa', 'info');
    },
    [handleEditEdge, updateFlows]
  );

  const handleOpenGuide = useCallback(() => {
    setGuideOpen(true);
  }, []);

  useEffect(() => {
    if (!canEdit) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || guideOpen || tutorialsOpen || textRulesOpen) return;
      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable
        ) {
          return;
        }
      }

      if (event.ctrlKey || event.metaKey) {
        const keyLower = event.key.toLowerCase();
        if (keyLower === 'z') {
          event.preventDefault();
          if (event.shiftKey) {
            handleRedo();
          } else {
            handleUndo();
          }
          return;
        }
        if (keyLower === 'y') {
          event.preventDefault();
          handleRedo();
          return;
        }
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (isMobileView && workspacePane !== 'flujo') return;
        const deleted = handleDeleteSelectedItem();
        if (deleted) {
          event.preventDefault();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    canEdit,
    guideOpen,
    tutorialsOpen,
    textRulesOpen,
    isMobileView,
    workspacePane,
    handleUndo,
    handleRedo,
    handleDeleteSelectedItem,
  ]);

  const findMatchedProductsInText = useCallback(
    (text: string): Product[] => {
      if (!text || products.length === 0) return [];
      const lower = text.toLowerCase();
      const matched = products.filter(
        (p) =>
          !p.isArchived &&
          p.isAvailable !== false &&
          p.productType !== 'Oculto:' &&
          (lower.includes(p.name.toLowerCase()) ||
            (p.category && lower.includes(p.category.toLowerCase())))
      );
      if (matched.length > 0) return matched.slice(0, 4);
      if (/productos disponibles|cat[aá]logo|te muestro|opciones/i.test(lower)) {
        return products
          .filter((p) => !p.isArchived && p.isAvailable !== false && p.productType !== 'Oculto:')
          .slice(0, 3);
      }
      return [];
    },
    [products]
  );

  const handleSendSimMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = simInput.trim();
    if (!q || isSimTyping) return;
    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const userMsg = { id: `u-${Date.now()}`, sender: 'user' as const, text: q, time: timeStr };
    const recentHistory = simMessages.slice(-8).map((m) => ({
      sender: m.sender === 'user' ? 'client' : 'ai',
      text: m.text,
    }));

    setSimMessages((prev) => [...prev, userMsg]);
    setSimInput('');
    setIsSimTyping(true);

    const bundle = loadWorkspaceConfig(settings.username, {
      storeName: settings.businessName,
      email: settings.email,
      phone: settings.whatsappNumber,
      country: settings.country,
    });
    const draftBundle = { ...bundle, flows: config };

    const apiRes = await simulateChatbotApi(
      {
        message: q,
        mode: simTestMode,
        draftOverride: simTestMode === 'borrador' ? serializeAgentBundleForBackend(draftBundle) : undefined,
        conversationState: simConvState,
        recentHistory,
        customerName: 'Cliente de prueba',
      },
      settings.username,
      settings.id
    );

    if (apiRes.success) {
      if (apiRes.nextState) setSimConvState(apiRes.nextState);
      const nextNodeId = apiRes.activeNodeId || simConvState.currentNodeId;
      const nextStepTitle = apiRes.activeNodeTitle || activeFlowLabel;
      if (nextNodeId) setHighlightedNodeId(nextNodeId);
      if (nextStepTitle) setActiveFlowLabel(nextStepTitle);

      const baseTs = Date.now();
      if (apiRes.outboundMessages && apiRes.outboundMessages.length > 0) {
        const total = apiRes.outboundMessages.length;
        const nextBubbles = apiRes.outboundMessages.map((om, idx) => ({
          id: `b-${baseTs}-${idx + 1}`,
          sender: 'bot' as const,
          text: (om.text || '').trim() || om.media?.title || '',
          time: timeStr,
          stepTitle: idx === total - 1 ? nextStepTitle : undefined,
          sources: idx === total - 1 ? apiRes.matchedSources : undefined,
          ...(om.media ? { mediaAttachments: [om.media] } : {}),
        }));
        setSimMessages((prev) => [...prev, ...nextBubbles]);
        setIsSimTyping(false);
        return;
      }

      if (apiRes.replyMessages && apiRes.replyMessages.length > 0) {
        const total = apiRes.replyMessages.length;
        const nextBubbles = apiRes.replyMessages.map((msgText, idx) => ({
          id: `b-${baseTs}-${idx + 1}`,
          sender: 'bot' as const,
          text: msgText,
          time: timeStr,
          stepTitle: idx === total - 1 ? nextStepTitle : undefined,
          sources: idx === total - 1 ? apiRes.matchedSources : undefined,
          ...(idx === total - 1 && apiRes.mediaAttachments?.length
            ? { mediaAttachments: apiRes.mediaAttachments }
            : {}),
        }));
        setSimMessages((prev) => [...prev, ...nextBubbles]);
        setIsSimTyping(false);
        return;
      }

      const botText = apiRes.replyText?.trim()
        ? apiRes.replyText
        : apiRes.skippedAsPersonal
          ? '(Sin respuesta automática: mensaje detectado como conversación personal)'
          : '(La IA no devolvió texto para este turno)';

      setSimMessages((prev) => [
        ...prev,
        {
          id: `b-${baseTs + 1}`,
          sender: 'bot',
          text: botText,
          time: timeStr,
          stepTitle: apiRes.skippedAsPersonal ? 'Filtro anti-spam' : nextStepTitle,
          sources: apiRes.matchedSources,
          suggestedProducts: findMatchedProductsInText(botText),
          ...(apiRes.mediaAttachments?.length
            ? { mediaAttachments: apiRes.mediaAttachments }
            : {}),
        },
      ]);
      setIsSimTyping(false);
      return;
    }

    const errText = apiRes.error || 'No se pudo obtener respuesta de la IA en este momento.';
    notifyAction(errText, 'info');
    setSimMessages((prev) => [
      ...prev,
      {
        id: `b-${Date.now() + 1}`,
        sender: 'bot',
        text: `⚠️ ${errText}`,
        time: timeStr,
        stepTitle: 'Error IA',
      },
    ]);
    setIsSimTyping(false);
  };

  const applyCopilotOperations = (
    operations: FlowCopilotOperation[],
    baseFlows: SellerFlowsConfig
  ): { nextFlows: SellerFlowsConfig; summary: string; highlightNodeId?: string } => {
    let nodes = [...baseFlows.nodes];
    let edges = [...baseFlows.edges];
    const summaries: string[] = [];
    let highlightNodeId: string | undefined;

    const findNodeIndex = (nodeId?: string, titleHint?: string) => {
      if (nodeId) {
        const byId = nodes.findIndex((n) => n.id === nodeId);
        if (byId >= 0) return byId;
      }
      if (titleHint) {
        const hint = titleHint.trim().toLowerCase();
        const byTitle = nodes.findIndex(
          (n) => n.title.toLowerCase().includes(hint) || hint.includes(n.title.toLowerCase())
        );
        if (byTitle >= 0) return byTitle;
      }
      return -1;
    };

    for (const op of operations) {
      const mappedSlots = Array.isArray(op.structuredSlots)
        ? op.structuredSlots.map((s, sIdx) => ({
            id: `slot-${Date.now()}-${sIdx}`,
            name: String(s.name || `slot_${sIdx + 1}`).trim(),
            type: (s.type || 'Texto') as any,
            required: Boolean(s.required),
            description: s.description || 'Dato que tu vendedor IA debe recoger del cliente.',
          }))
        : undefined;
      const mappedRules = Array.isArray(op.autoRules)
        ? op.autoRules.slice(0, 5).map((r, rIdx) => ({
            id: `arule-${Date.now()}-${rIdx}`,
            when: r.when || '',
            action: r.action || 'send_product',
            ...(r.productId ? { productId: r.productId } : {}),
            ...(r.categoryName ? { categoryName: r.categoryName } : {}),
            ...(r.customInstruction ? { customInstruction: r.customInstruction } : {}),
          }))
        : undefined;

      if (op.action === 'add_node') {
        const newId = `flow-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        const anchor =
          nodes.find((n) => n.id === op.connectAfterNodeId) ||
          nodes.find((n) => n.id === 'asesoria') ||
          nodes[nodes.length - 1];
        const kind: FlowNodeItem['kind'] =
          op.uiKind === 'greeting' || op.uiKind === 'handoff' ? op.uiKind : 'flow';
        const newNode: FlowNodeItem = {
          id: newId,
          kind,
          title: op.title?.trim() || 'Nuevo flujo',
          subtitle: op.subtitle?.trim() || (kind === 'handoff' ? 'Transferencia' : 'Flujo'),
          categoryBadge: kind === 'handoff' ? 'Transferencia' : kind === 'greeting' ? 'Entrada' : 'Flujo',
          iconKind: kind === 'handoff' ? 'handoff' : kind === 'greeting' ? 'flag' : 'sparkle',
          accessibleFromAnywhere: Boolean(op.accessibleFromAnywhere),
          prompt: op.promptText?.trim() || '',
          stepsInstructions: op.stepsInstructions?.trim() || '',
          additionalInstructions: op.additionalInstructions?.trim() || '',
          active: op.isActive !== false,
          x: (anchor?.x ?? 250) + 180,
          y: (anchor?.y ?? 310) + 210,
          sendMode: 'texto',
          messages: Array.isArray(op.messages) ? op.messages.filter(Boolean) : [],
          dataSlots: mappedSlots ? mappedSlots.map((s) => s.name) : [],
          ...(mappedSlots ? { structuredSlots: mappedSlots } : {}),
          ...(mappedRules ? { autoRules: mappedRules } : {}),
          ...(op.productPresentation
            ? {
                productPresentation: {
                  presentationMode: op.productPresentation.presentationMode || 'detalle',
                  photoCaptionMode: op.productPresentation.photoCaptionMode || 'nombre_precio',
                  minPhotos: op.productPresentation.minPhotos ?? 1,
                  maxPhotos: op.productPresentation.maxPhotos ?? 5,
                },
              }
            : {}),
          mediaItems: [],
        };
        nodes = [...nodes, newNode];
        if (anchor) {
          edges = [
            ...edges,
            {
              id: `edge-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              from: anchor.id,
              to: newId,
              condition: op.edgeCondition?.trim() || `El cliente consulta por ${newNode.title}`,
              conditionType: op.edgeConditionType || 'ai_conversation',
              ...(op.autoSkipMatch ? { autoSkipMatch: op.autoSkipMatch } : {}),
              ...(Array.isArray(op.autoSkipRules)
                ? {
                    autoSkipRules: op.autoSkipRules.map((ar, aIdx) => ({
                      id: `askip-${Date.now()}-${aIdx}`,
                      kind: ar.kind,
                      ...(ar.tools ? { tools: ar.tools } : {}),
                    })),
                  }
                : {}),
            },
          ];
        }
        highlightNodeId = newId;
        summaries.push(`Paso "${newNode.title}" agregado`);
      } else if (op.action === 'update_node') {
        const idx = findNodeIndex(op.nodeId, op.targetTitleHint || op.title);
        if (idx >= 0) {
          const cur = nodes[idx];
          const updated: FlowNodeItem = {
            ...cur,
            title: op.title?.trim() || cur.title,
            subtitle: op.subtitle?.trim() || cur.subtitle,
            prompt: op.promptText !== undefined ? op.promptText : cur.prompt,
            stepsInstructions:
              op.stepsInstructions !== undefined ? op.stepsInstructions : cur.stepsInstructions,
            additionalInstructions:
              op.additionalInstructions !== undefined
                ? op.additionalInstructions
                : cur.additionalInstructions,
            accessibleFromAnywhere:
              op.accessibleFromAnywhere !== undefined
                ? op.accessibleFromAnywhere
                : cur.accessibleFromAnywhere,
            active: op.isActive !== undefined ? op.isActive : cur.active,
            messages:
              Array.isArray(op.messages) && op.messages.length > 0 ? op.messages : cur.messages,
            ...(mappedSlots
              ? {
                  structuredSlots: mappedSlots,
                  dataSlots: mappedSlots.map((s) => s.name),
                }
              : {}),
            ...(mappedRules ? { autoRules: mappedRules } : {}),
            ...(op.productPresentation
              ? {
                  productPresentation: {
                    presentationMode:
                      op.productPresentation.presentationMode ||
                      cur.productPresentation?.presentationMode ||
                      'detalle',
                    photoCaptionMode:
                      op.productPresentation.photoCaptionMode ||
                      cur.productPresentation?.photoCaptionMode ||
                      'nombre_precio',
                    minPhotos:
                      op.productPresentation.minPhotos ?? cur.productPresentation?.minPhotos ?? 1,
                    maxPhotos:
                      op.productPresentation.maxPhotos ?? cur.productPresentation?.maxPhotos ?? 5,
                  },
                }
              : {}),
          };
          nodes[idx] = updated;
          highlightNodeId = updated.id;
          summaries.push(`Paso "${updated.title}" actualizado`);
        }
      } else if (op.action === 'toggle_node') {
        const idx = findNodeIndex(op.nodeId, op.targetTitleHint);
        if (idx >= 0 && nodes[idx].kind !== 'start') {
          const nextActive = op.isActive !== undefined ? op.isActive : !nodes[idx].active;
          nodes[idx] = { ...nodes[idx], active: nextActive };
          highlightNodeId = nodes[idx].id;
          summaries.push(`${nodes[idx].title} ${nextActive ? 'activado' : 'desactivado'}`);
        }
      } else if (op.action === 'delete_node') {
        const idx = findNodeIndex(op.nodeId, op.targetTitleHint);
        if (idx >= 0 && nodes[idx].kind !== 'start') {
          const target = nodes[idx];
          nodes = nodes.filter((n) => n.id !== target.id);
          edges = edges.filter((e) => e.from !== target.id && e.to !== target.id);
          summaries.push(`Paso "${target.title}" eliminado`);
        }
      } else if (op.action === 'add_edge' && op.edgeFrom && op.edgeTo) {
        edges = [
          ...edges,
          {
            id: `edge-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            from: op.edgeFrom,
            to: op.edgeTo,
            condition: op.edgeCondition || '',
            conditionType: op.edgeConditionType || 'ai_conversation',
            ...(op.autoSkipMatch ? { autoSkipMatch: op.autoSkipMatch } : {}),
            ...(Array.isArray(op.autoSkipRules)
              ? {
                  autoSkipRules: op.autoSkipRules.map((ar, aIdx) => ({
                    id: `askip-${Date.now()}-${aIdx}`,
                    kind: ar.kind,
                    ...(ar.tools ? { tools: ar.tools } : {}),
                  })),
                }
              : {}),
          },
        ];
        summaries.push('Nueva ruta conectada');
      }
    }

    return {
      nextFlows: { ...baseFlows, nodes, edges },
      summary: summaries.join(' · ') || 'Cambios aplicados al borrador',
      highlightNodeId,
    };
  };

  const handleToggleSpeechInput = () => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      notifyAction('Dictado por voz no soportado en este navegador. Escribe tu instrucción para Maya.', 'info');
      return;
    }
    if (isListeningMic) {
      setIsListeningMic(false);
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = 'es-PE';
      rec.interimResults = false;
      rec.onresult = (event: any) => {
        const transcript = event?.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          setCopilotInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
        setIsListeningMic(false);
      };
      rec.onerror = () => setIsListeningMic(false);
      rec.onend = () => setIsListeningMic(false);
      setIsListeningMic(true);
      rec.start();
    } catch {
      setIsListeningMic(false);
    }
  };

  const handleNewCopilotConversation = async () => {
    if (!canEdit) return;
    const tempId = `local-${Date.now()}`;
    setCopilotSessions((prev) => [
      { id: tempId, title: 'Nueva conversación', messages: [] },
      ...prev,
    ]);
    setActiveCopilotSessionId(tempId);
    setCopilotHistoryOpen(false);
    const created = await createCopilotSessionApi(
      'Nueva conversación',
      settings.username,
      settings.id
    );
    if (created.success && created.session?.id) {
      const realId = created.session.id;
      setCopilotSessions((prev) =>
        prev.map((s) => (s.id === tempId ? { ...s, id: realId } : s))
      );
      setActiveCopilotSessionId((cur) => (cur === tempId ? realId : cur));
    }
  };

  const sendCopilotPrompt = async (rawPrompt: string) => {
    if (!canEdit) return;
    const prompt = rawPrompt.trim();
    if (!prompt || isCopilotTyping) return;

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const autoApplied = Boolean(config.copilotAutoApply);
    setSentPromptsHistory((prev) => [...prev.slice(-19), prompt]);
    setPromptHistoryCursor(-1);
    setCopilotInput('');
    setIsCopilotTyping(true);

    const recentForApi = copilotHistory.slice(-6).map((h) => ({
      role: h.role === 'user' ? 'user' : 'assistant',
      text: h.text,
    }));

    let targetSessionId = activeCopilotSessionId;
    const tempUserMsgId = `cu-${Date.now()}`;
    setCopilotHistory(
      (prev) => [...prev, { id: tempUserMsgId, role: 'user', text: prompt, time: timeStr }],
      targetSessionId
    );

    if (targetSessionId === 'session-1' || targetSessionId.startsWith('local-')) {
      const created = await createCopilotSessionApi(
        prompt.slice(0, 40),
        settings.username,
        settings.id
      );
      if (created.success && created.session?.id) {
        const prevSessionId = targetSessionId;
        targetSessionId = created.session.id;
        setCopilotSessions((prev) =>
          prev.map((s) => (s.id === prevSessionId ? { ...s, id: targetSessionId } : s))
        );
        setActiveCopilotSessionId(targetSessionId);
      }
    }

    const bundle = loadWorkspaceConfig(settings.username, {
      storeName: settings.businessName,
      email: settings.email,
      phone: settings.whatsappNumber,
      country: settings.country,
    });

    const apiRes = await flowsCopilotApi(
      {
        prompt,
        flows: config,
        personality: bundle.personality,
        recentHistory: recentForApi,
        sessionId: targetSessionId.startsWith('local-') || targetSessionId === 'session-1' ? undefined : targetSessionId,
        timeLabel: timeStr,
        autoApplied,
      },
      settings.username,
      settings.id
    );

    setIsCopilotTyping(false);

    if (!apiRes.success) {
      setCopilotHistory(
        (prev) => [
          ...prev,
          {
            id: apiRes.mayaMessageId || `cm-${Date.now() + 1}`,
            role: 'maya',
            text: apiRes.error || 'La IA no pudo procesar tu instrucción en este momento.',
            time: timeStr,
            isError: true,
          },
        ],
        targetSessionId
      );
      return;
    }

    const ops = Array.isArray(apiRes.operations) ? apiRes.operations : [];
    const replyText = apiRes.replyText || 'Propuesta generada.';
    const matchedProds = findMatchedProductsInText(`${prompt} ${replyText}`);
    const mayaMsgId = apiRes.mayaMessageId || `cm-${Date.now() + 1}`;

    if (ops.length > 0 && autoApplied) {
      let computedSummary = 'Cambios aplicados al borrador';
      let computedHighlight: string | undefined;
      updateFlows((prev) => {
        const res = applyCopilotOperations(ops, prev);
        computedSummary = res.summary;
        computedHighlight = res.highlightNodeId;
        return res.nextFlows;
      });
      if (computedHighlight) setHighlightedNodeId(computedHighlight);
      setCopilotHistory(
        (prev) => [
          ...prev,
          {
            id: mayaMsgId,
            role: 'maya',
            text: replyText,
            time: timeStr,
            appliedSummary: computedSummary,
            suggestedProducts: matchedProds,
          },
        ],
        targetSessionId
      );
      if (apiRes.mayaMessageId && targetSessionId && !targetSessionId.startsWith('local-')) {
        void markCopilotMessageAppliedApi(
          targetSessionId,
          apiRes.mayaMessageId,
          computedSummary,
          settings.username,
          settings.id
        );
      }
      return;
    }

    setCopilotHistory(
      (prev) => [
        ...prev,
        {
          id: mayaMsgId,
          role: 'maya',
          text: replyText,
          time: timeStr,
          pendingOperations: ops.length > 0 ? ops : undefined,
          suggestedProducts: matchedProds,
        },
      ],
      targetSessionId
    );
  };

  const handleSendCopilot = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = copilotInput.trim();
    if (!prompt) {
      handleToggleSpeechInput();
      return;
    }
    await sendCopilotPrompt(prompt);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col rounded-none md:rounded-2xl border-0 md:border md:border-slate-200/90 bg-white overflow-hidden pb-[max(3.5rem,calc(3.5rem+env(safe-area-inset-bottom)))] md:pb-0">
      {/* Mobile Top Bar (< lg) matching 163618 / 163628 (Emerald theme, zero purple) */}
      <div className="flex lg:hidden px-2.5 py-1.5 border-b border-slate-200/80 bg-white items-center justify-between gap-2 shrink-0 relative">
        <button
          type="button"
          onClick={() => setTutorialsOpen(true)}
          className="inline-flex items-center gap-1.5 min-h-11 md:min-h-0 px-3 py-1.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer shrink-0 select-none active:scale-[0.98]"
        >
          <span className="w-5 h-5 rounded-full border border-[#bbf7d0] bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
            <svg className="w-2.5 h-2.5 translate-x-[0.03125rem]" viewBox="0 0 16 16" fill="currentColor">
              <path d="M4.5 2.8a.6.6 0 0 1 .9-.52l8 4.9a.6.6 0 0 1 0 1.04l-8 4.9a.6.6 0 0 1-.9-.52V2.8Z" />
            </svg>
          </span>
          <span className="tabular-nums">1</span>
        </button>

        <div className="inline-flex items-center p-1 rounded-full bg-slate-100 border border-slate-200/70">
          <button
            type="button"
            onClick={() => setWorkspacePane('copiloto')}
            aria-label="Modo Copiloto y Chat"
            className={`w-11 h-11 md:w-9 md:h-8 rounded-full flex items-center justify-center transition-all cursor-pointer select-none active:scale-[0.98] ${
              workspacePane === 'copiloto' || workspacePane === 'chat'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <IoChatbubbleEllipsesOutline className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setWorkspacePane('flujo')}
            aria-label="Modo Flujo"
            className={`w-11 h-11 md:w-9 md:h-8 rounded-full flex items-center justify-center transition-all cursor-pointer select-none active:scale-[0.98] ${
              workspacePane === 'flujo'
                ? 'bg-white text-[#164e43] shadow-xs'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <rect x="9" y="3" width="6" height="4" rx="1" />
              <rect x="3" y="17" width="6" height="4" rx="1" />
              <rect x="15" y="17" width="6" height="4" rx="1" />
              <path d="M12 7v5M6 17v-3a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v3" />
            </svg>
          </button>
        </div>

        <div className="flex items-center gap-1.5 relative shrink-0">
          {canEdit ? (
            <button
              type="button"
              onClick={handlePublish}
              className="inline-flex items-center gap-1.5 min-h-11 px-4 py-1.5 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-semibold shadow-2xs cursor-pointer select-none active:scale-[0.98]"
            >
              <IoCloudUploadOutline className="w-4 h-4" />
              <span>Publicar</span>
            </button>
          ) : (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-xs font-semibold">
              Solo lectura
            </span>
          )}

          <button
            type="button"
            onClick={() => setTopMenuOpen((v) => !v)}
            aria-label="Más opciones"
            className="w-11 h-11 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer select-none active:scale-[0.98]"
          >
            <IoEllipsisVerticalOutline className="w-4 h-4" />
          </button>

          {topMenuOpen && (
            <div className="absolute right-0 top-12 z-50 w-64 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-slate-200 bg-white shadow-2xl p-1.5 space-y-0.5">
              <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between text-xs">
                <span className="font-medium text-slate-600">{relativeSaveLabel}</span>
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <span className={`w-2 h-2 rounded-full ${hasUnsaved ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                  {hasUnsaved ? 'Sin publicar' : 'Publicado'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTopMenuOpen(false);
                  clearOtherDrawers();
                  setAnalysisOpen(true);
                }}
                className="w-full min-h-11 text-left px-3 py-2 rounded-xl hover:bg-slate-50 text-sm font-semibold text-slate-800 flex items-center justify-between cursor-pointer select-none"
              >
                <span>Analizar flujo</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 text-xs font-bold">
                  {diagnostics.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTopMenuOpen(false);
                  setWorkspacePane('chat');
                }}
                className="w-full min-h-11 flex items-center text-left px-3 py-2 rounded-xl hover:bg-slate-50 text-sm font-semibold text-slate-800 cursor-pointer select-none"
              >
                Chat de prueba en vivo
              </button>
              <button
                type="button"
                onClick={() => {
                  setTopMenuOpen(false);
                  setTextRulesOpen(true);
                }}
                className="w-full min-h-11 flex items-center text-left px-3 py-2 rounded-xl hover:bg-slate-50 text-sm font-semibold text-slate-800 cursor-pointer select-none"
              >
                Tus reglas en texto
              </button>
              {canEdit && (
                <button
                  type="button"
                  onClick={handleDiscardToLastPublished}
                  className="w-full min-h-11 text-left px-3 py-2 rounded-xl hover:bg-rose-50/70 transition-colors cursor-pointer select-none"
                >
                  <p className="text-sm font-semibold text-rose-700">Descartar cambios</p>
                  <p className="text-xs text-slate-400">Vuelve a la última publicación</p>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Read-Only Flujo Notice Banner */}
      {workspacePane === 'flujo' && (
        <div className="lg:hidden px-3 py-1.5 bg-slate-100/95 border-b border-slate-200/70 text-center text-xs font-medium text-slate-600 shrink-0">
          El flujo se lee acá; para armarlo, ábrelo desde la computadora.
        </div>
      )}

      {/* Desktop Top Bar (lg+) */}
      <div className="hidden lg:flex px-3.5 py-1.5 border-b border-slate-200/80 bg-white flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500">Vista</span>
          <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 border border-slate-200/60">
            {(
              [
                ...(canEdit ? [['copiloto', 'Copiloto'] as [FlowCanvasMode, string]] : []),
                ['chat', 'Chat'] as [FlowCanvasMode, string],
                ['flujo', 'Flujo'] as [FlowCanvasMode, string],
              ] as Array<[FlowCanvasMode, string]>
            ).map(([mId, label]) => {
              const active = workspacePane === mId;
              return (
                <button
                  key={mId}
                  type="button"
                  onClick={() => setWorkspacePane(mId)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[0.78125rem] font-semibold transition-all cursor-pointer select-none ${
                    active ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mId === 'copiloto' && <IoLayersOutline className="w-3.5 h-3.5" />}
                  {mId === 'chat' && <IoChatbubbleEllipsesOutline className="w-3.5 h-3.5" />}
                  {mId === 'flujo' && <IoSparklesOutline className="w-3.5 h-3.5 text-[#164e43]" />}
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setTutorialsOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[0.78125rem] font-medium text-slate-800 cursor-pointer select-none"
          >
            <IoSchoolOutline className="w-3.5 h-3.5 text-[#164e43]" />
            <span>Tutoriales</span>
            <span className="text-[0.6875rem] font-semibold text-slate-500 tabular-nums">1</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 relative">
          {!canEdit && (
            <span className="px-3 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-xs font-semibold">
              Solo lectura · Rol Usuario
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              clearOtherDrawers();
              setAnalysisOpen(true);
            }}
            className="px-3 py-1 rounded-full bg-amber-50 border border-amber-200/80 text-amber-800 text-xs font-semibold cursor-pointer tabular-nums hover:bg-amber-100/70 transition-colors select-none"
          >
            {diagnostics.length} {diagnostics.length === 1 ? 'aviso' : 'avisos'}
          </button>

          {canEdit && (
            <>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ecfdf5] border border-[#bbf7d0] text-[#15803d] text-xs font-medium">
                <IoCheckmarkCircleOutline className="w-3.5 h-3.5 shrink-0" />
                <span>{relativeSaveLabel}</span>
              </span>

              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 px-1.5">
                <span className={`w-2 h-2 rounded-full ${hasUnsaved ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                <span>{hasUnsaved ? 'Cambios sin publicar' : 'Publicado'}</span>
              </span>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              clearOtherDrawers();
              setAnalysisOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[0.78125rem] font-semibold text-slate-800 cursor-pointer select-none"
          >
            <IoSparklesOutline className="w-3.5 h-3.5 text-[#164e43]" />
            <span>Analizar</span>
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={handlePublish}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[0.78125rem] font-semibold shadow-2xs cursor-pointer select-none active:scale-[0.98]"
            >
              <IoCloudUploadOutline className="w-3.5 h-3.5" />
              <span>Publicar</span>
            </button>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => setTopMenuOpen((v) => !v)}
              className="w-8 h-8 rounded-xl border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer select-none"
            >
              <IoEllipsisVerticalOutline className="w-4 h-4" />
            </button>
            {topMenuOpen && (
              <div className="hidden lg:block absolute right-0 top-10 z-30 w-56 rounded-2xl border border-slate-200 bg-white shadow-xl p-1.5 space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setTopMenuOpen(false);
                    setTextRulesOpen(true);
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer select-none"
                >
                  <p className="text-[0.78125rem] font-semibold text-slate-900">Tus reglas en texto</p>
                  <p className="text-[0.6875rem] text-slate-400">
                    {canEdit ? 'Ver, copiar o editar en texto' : 'Ver o copiar reglas en texto'}
                  </p>
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={handleDiscardToLastPublished}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-rose-50/70 transition-colors cursor-pointer select-none"
                  >
                    <p className="text-[0.78125rem] font-semibold text-slate-900">Descartar cambios</p>
                    <p className="text-[0.6875rem] text-slate-400">Vuelve a la última publicación</p>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden relative">
        {/* Left Split Pane for Copiloto (Maya BETA) */}
        {canEdit && workspacePane === 'copiloto' && (
          <div className="w-full lg:w-[40%] xl:w-[38%] flex-1 lg:flex-none lg:h-full lg:border-r border-slate-200/90 bg-white flex flex-col min-h-0 overflow-hidden shrink-0">
            <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between gap-2 text-xs relative shrink-0">
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="hidden sm:inline text-sm font-bold text-slate-900">Maya</span>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 text-xs md:text-[0.625rem] font-bold tracking-wide">
                  BETA
                </span>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-3 text-slate-700 font-medium min-w-0 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => void handleNewCopilotConversation()}
                  className="inline-flex items-center gap-1 min-h-11 md:min-h-0 px-2 md:px-0 hover:text-[#164e43] cursor-pointer whitespace-nowrap shrink-0 select-none"
                >
                  <IoAddOutline className="w-3.5 h-3.5" />
                  <span>Nueva conversación</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCopilotHistoryOpen((v) => !v)}
                  className="inline-flex items-center gap-1 min-h-11 md:min-h-0 px-2 md:px-0 hover:text-[#164e43] cursor-pointer whitespace-nowrap shrink-0 select-none"
                >
                  <IoTimeOutline className="w-3.5 h-3.5" />
                  <span>Historial</span>
                </button>

                <button
                  type="button"
                  onClick={() => openGlobalFeedbackModal()}
                  className="inline-flex items-center gap-1 min-h-11 md:min-h-0 px-2 md:px-0 hover:text-[#164e43] cursor-pointer whitespace-nowrap shrink-0 select-none"
                >
                  <IoStarOutline className="w-3.5 h-3.5" />
                  <span>Dar mi opinión</span>
                </button>
              </div>

              {copilotHistoryOpen && (
                <div className="absolute right-3 top-12 md:top-10 z-30 w-64 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 bg-white shadow-xl p-2 space-y-1 text-xs">
                  <p className="px-2 py-1 font-bold text-slate-900">Conversaciones recientes</p>
                  {copilotSessions.map((sess) => (
                    <button
                      key={sess.id}
                      type="button"
                      onClick={() => {
                        setActiveCopilotSessionId(sess.id);
                        setCopilotHistoryOpen(false);
                      }}
                      className={`w-full min-h-11 md:min-h-0 text-left px-2.5 py-2 md:py-1.5 rounded-lg flex items-center justify-between gap-2 cursor-pointer select-none ${
                        sess.id === activeCopilotSessionId
                          ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="truncate">{sess.title}</span>
                      <span className="text-xs md:text-[0.65625rem] opacity-70">{sess.messages.length}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-2.5 sm:p-3 space-y-2 bg-white flex flex-col">
              {copilotHistory.length === 0 && (
                <div className="flex-1 flex flex-col items-center justify-center py-2 px-2 text-center">
                  <div className="w-10 h-10 rounded-2xl bg-[#ecfdf5] border border-[#bbf7d0] text-[#164e43] flex items-center justify-center shadow-xs mb-1.5">
                    <IoSparklesOutline className="w-5 h-5" />
                  </div>
                  <h3 className="text-xl sm:text-[1.375rem] font-extrabold tracking-tight text-slate-900 leading-none">
                    Maya
                  </h3>
                  <p className="mt-1 text-sm md:text-[0.84375rem] font-semibold text-slate-700">
                    ¿Qué cambiamos hoy, {settings.businessName || 'tu tienda'}?
                  </p>

                  <div className="mt-2.5 w-full max-w-[24.375rem] rounded-xl border border-slate-200/90 bg-white divide-y divide-slate-200/80 overflow-hidden shadow-2xs text-left">
                    <button
                      type="button"
                      onClick={() =>
                        void sendCopilotPrompt('Ayúdame a mejorar y configurar mi vendedor')
                      }
                      className="w-full min-h-11 px-3 py-2.5 flex items-center gap-2 hover:bg-[#ecfdf5]/50 transition-colors cursor-pointer text-left select-none active:scale-[0.99]"
                    >
                      <IoSparklesOutline className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="text-xs md:text-[0.78125rem] font-medium text-slate-800 leading-snug">
                        Ayúdame a mejorar y configurar mi vendedor
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void sendCopilotPrompt('Cambia cómo saluda mi vendedor a un cliente nuevo')
                      }
                      className="w-full min-h-11 px-3 py-2.5 flex items-center gap-2 hover:bg-[#ecfdf5]/50 transition-colors cursor-pointer text-left select-none active:scale-[0.99]"
                    >
                      <IoCreateOutline className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="text-xs md:text-[0.78125rem] font-medium text-slate-800 leading-snug">
                        Cambia cómo saluda mi vendedor a un cliente nuevo
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void sendCopilotPrompt(
                          'Revisa el chat con un cliente y dime por qué no cerró la venta'
                        )
                      }
                      className="w-full min-h-11 px-3 py-2.5 flex items-center gap-2 hover:bg-[#ecfdf5]/50 transition-colors cursor-pointer text-left select-none active:scale-[0.99]"
                    >
                      <IoEyeOutline className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="text-xs md:text-[0.78125rem] font-medium text-slate-800 leading-snug">
                        Revisa el chat con un cliente y dime por qué no cerró la venta
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void sendCopilotPrompt('Agrega una pregunta frecuente a mi vendedor')
                      }
                      className="w-full min-h-11 px-3 py-2.5 flex items-center gap-2 hover:bg-[#ecfdf5]/50 transition-colors cursor-pointer text-left select-none active:scale-[0.99]"
                    >
                      <IoChatbubbleEllipsesOutline className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="text-xs md:text-[0.78125rem] font-medium text-slate-800 leading-snug">
                        Agrega una pregunta frecuente a mi vendedor
                      </span>
                    </button>
                  </div>
                </div>
              )}
              {copilotHistory.map((item) => (
                <div
                  key={item.id}
                  className={`flex ${item.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2 text-sm md:text-[0.78125rem] leading-snug ${
                      item.role === 'user'
                        ? 'bg-slate-100 text-slate-900'
                        : item.isError
                          ? 'bg-red-50 text-red-800 border border-red-200 shadow-2xs'
                          : 'bg-white text-slate-800 border border-slate-200/80 shadow-2xs'
                    }`}
                  >
                    <p className="whitespace-pre-line">{item.text}</p>

                    {item.suggestedProducts && item.suggestedProducts.length > 0 && (
                      <div className="mt-2.5 rounded-2xl border border-slate-200/80 bg-white p-2.5 space-y-2">
                        <p className="text-xs md:text-[0.71875rem] font-medium text-slate-500 px-0.5">
                          Productos disponibles
                        </p>
                        <div className="space-y-1.5">
                          {item.suggestedProducts.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                setCopilotInput(`Crea una regla automática para el producto "${p.name}"`);
                              }}
                              className="w-full min-h-11 px-3 py-2.5 rounded-xl border border-slate-200/80 bg-white hover:border-[#164e43] hover:bg-[#ecfdf5]/30 flex items-center justify-between gap-2 text-left text-sm md:text-[0.78125rem] font-semibold text-slate-900 cursor-pointer transition-colors select-none active:scale-[0.98]"
                            >
                              <span className="truncate">{p.name}</span>
                              <IoChevronForwardOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {item.appliedSummary && (
                      <p className="mt-1.5 text-xs md:text-[0.71875rem] font-semibold text-[#164e43]">
                        ✓ {item.appliedSummary}
                      </p>
                    )}

                    {item.pendingOperations && item.pendingOperations.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          let computedSummary = 'Aplicado al borrador';
                          let computedHighlight: string | undefined;
                          updateFlows((prev) => {
                            const res = applyCopilotOperations(item.pendingOperations!, prev);
                            computedSummary = res.summary;
                            computedHighlight = res.highlightNodeId;
                            return res.nextFlows;
                          });
                          if (computedHighlight) setHighlightedNodeId(computedHighlight);
                          setCopilotHistory((prev) =>
                            prev.map((m) =>
                              m.id === item.id
                                ? {
                                    ...m,
                                    pendingOperations: undefined,
                                    appliedSummary: computedSummary,
                                  }
                                : m
                            )
                          );
                          if (
                            activeCopilotSessionId &&
                            !activeCopilotSessionId.startsWith('local-') &&
                            activeCopilotSessionId !== 'session-1'
                          ) {
                            void markCopilotMessageAppliedApi(
                              activeCopilotSessionId,
                              item.id,
                              computedSummary,
                              settings.username,
                              settings.id
                            );
                          }
                          notifyAction('Cambio aplicado al borrador del flujo', 'success');
                        }}
                        className="mt-2 min-h-11 md:min-h-0 px-3 py-2 md:py-1 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs md:text-[0.71875rem] font-semibold cursor-pointer select-none active:scale-[0.98]"
                      >
                        Aplicar al flujo
                      </button>
                    )}

                    <div className="mt-1.5 flex items-center justify-between gap-3 text-xs md:text-[0.65625rem] text-slate-400">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(item.text).catch(() => {});
                          notifyAction('Mensaje copiado');
                        }}
                        className="relative before:absolute before:-inset-2.5 md:before:hidden hover:text-slate-600 cursor-pointer"
                      >
                        <IoCopyOutline className="w-3.5 h-3.5" />
                      </button>
                      <span className="tabular-nums">{item.time}</span>
                    </div>
                  </div>
                </div>
              ))}
              {isCopilotTyping && (
                <div className="flex justify-start">
                  <TypingDotsBubble variant="pill" ariaLabel="Maya está escribiendo" />
                </div>
              )}
              <div ref={copilotEndRef} />
            </div>

            <div className="p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] md:pb-2.5 border-t border-slate-100 bg-white space-y-1.5 relative shrink-0">
              {showTestChip && (
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-50 border border-slate-200/80 text-xs font-medium text-slate-600">
                    <button
                      type="button"
                      onClick={() => setWorkspacePane('chat')}
                      className="relative before:absolute before:-inset-y-2 before:-inset-x-1 md:before:hidden hover:text-[#164e43] cursor-pointer select-none"
                    >
                      + Chat de prueba
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowTestChip(false)}
                      aria-label="Ocultar acceso rápido"
                      className="relative before:absolute before:-inset-2.5 md:before:hidden text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <IoCloseOutline className="w-3.5 h-3.5" />
                    </button>
                  </span>
                </div>
              )}

              <form onSubmit={handleSendCopilot} className="flex items-center gap-2">
                <Popover open={copilotAuthOpen} onOpenChange={setCopilotAuthOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Autorizaciones de Maya"
                      className={`w-11 h-11 md:w-8 md:h-8 rounded-full shrink-0 select-none active:scale-[0.98] ${
                        copilotAuthOpen
                          ? 'bg-[#ecfdf5] text-[#164e43] hover:bg-[#ecfdf5] hover:text-[#164e43]'
                          : 'text-slate-500 hover:bg-slate-100'
                      }`}
                    >
                      <IoEllipsisHorizontal className="w-4 h-4" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    side="top"
                    align="start"
                    sideOffset={10}
                    className="w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl border-slate-200 shadow-2xl p-4 space-y-2.5"
                  >
                    <p className="text-sm md:text-[0.78125rem] font-semibold text-slate-700">
                      Autorizaciones (24 h)
                    </p>
                    <Label
                      htmlFor="copilot-auto-apply"
                      className="flex items-start gap-2.5 cursor-pointer select-none font-normal"
                    >
                      <Checkbox
                        id="copilot-auto-apply"
                        checked={Boolean(config.copilotAutoApply)}
                        onCheckedChange={(val) => {
                          const checked = Boolean(val);
                          const nextExpiry = checked
                            ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
                            : null;
                          updateFlows(
                            (prev) => ({
                              ...prev,
                              copilotAutoApply: checked,
                              copilotAutoApplyExpiresAt: nextExpiry,
                            }),
                            false
                          );
                          void updateCopilotAuthApi(checked, settings.username, settings.id);
                        }}
                        className="mt-0.5 data-[state=checked]:bg-[#164e43] data-[state=checked]:border-[#164e43]"
                      />
                      <div>
                        <p className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">
                          Aplicar cambios automáticamente
                        </p>
                        <p className="text-xs text-slate-500 leading-snug mt-0.5">
                          Maya aplica al borrador cada revisión completa que termine
                        </p>
                      </div>
                    </Label>
                  </PopoverContent>
                </Popover>

                <div className="flex-1 flex items-center gap-2 px-3 py-1 md:py-1.5 rounded-full border border-slate-200/90 bg-white focus-within:border-[#164e43]">
                  <button
                    type="button"
                    onClick={() => setTextRulesOpen(true)}
                    title="Ver reglas en texto"
                    className="h-9 w-9 md:h-auto md:w-auto md:p-1 flex items-center justify-center rounded-full text-slate-400 hover:text-[#164e43] cursor-pointer shrink-0 select-none"
                  >
                    <IoDocumentTextOutline className="w-4 h-4" />
                  </button>
                  <Input
                    type="text"
                    value={copilotInput}
                    onChange={(e) => setCopilotInput(e.target.value)}
                    placeholder="¡Pregúntale algo a Maya!"
                    className="flex-1 min-w-0 h-10 md:h-auto border-0 shadow-none bg-transparent px-0 py-0 text-base md:text-[0.8125rem] text-slate-900 placeholder:text-slate-400 focus-visible:ring-0"
                  />
                  {sentPromptsHistory.length > 0 && (
                    <div className="flex flex-col -my-1 shrink-0">
                      <button
                        type="button"
                        title="Mensaje anterior"
                        onClick={() => {
                          const nextIdx =
                            promptHistoryCursor < 0
                              ? sentPromptsHistory.length - 1
                              : Math.max(0, promptHistoryCursor - 1);
                          setPromptHistoryCursor(nextIdx);
                          setCopilotInput(sentPromptsHistory[nextIdx] || '');
                        }}
                        className="px-1 py-0.5 text-slate-400 hover:text-slate-700 cursor-pointer leading-none"
                      >
                        <IoChevronUpOutline className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        title="Mensaje siguiente"
                        onClick={() => {
                          if (promptHistoryCursor < 0) return;
                          const nextIdx = promptHistoryCursor + 1;
                          if (nextIdx >= sentPromptsHistory.length) {
                            setPromptHistoryCursor(-1);
                            setCopilotInput('');
                          } else {
                            setPromptHistoryCursor(nextIdx);
                            setCopilotInput(sentPromptsHistory[nextIdx] || '');
                          }
                        }}
                        className="px-1 py-0.5 text-slate-400 hover:text-slate-700 cursor-pointer leading-none"
                      >
                        <IoChevronDownOutline className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>

                <Button
                  type="submit"
                  size="icon"
                  aria-label={copilotInput.trim() ? 'Enviar a Maya' : 'Dictar por voz'}
                  className={`w-11 h-11 md:w-9 md:h-9 rounded-full text-white shrink-0 select-none active:scale-[0.98] ${
                    isListeningMic
                      ? 'bg-rose-600 hover:bg-rose-700 animate-pulse'
                      : 'bg-slate-900 hover:bg-[#164e43]'
                  }`}
                >
                  {copilotInput.trim() ? (
                    <IoSend className="w-4 h-4" />
                  ) : (
                    <IoMicOutline className="w-4 h-4" />
                  )}
                </Button>
              </form>
            </div>
          </div>
        )}

        {/* Left Split Pane for Live Chat Mode */}
        {workspacePane === 'chat' && (
          <div className="w-full lg:w-[40%] xl:w-[38%] flex-1 lg:flex-none lg:h-full lg:border-r border-slate-200/90 bg-white flex flex-col min-h-0 overflow-hidden shrink-0">
            <div className="px-3 py-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setWorkspacePane('copiloto')}
                  className="lg:hidden inline-flex items-center gap-1 min-h-11 px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer select-none active:scale-[0.98]"
                >
                  <IoArrowBackOutline className="w-3.5 h-3.5" />
                  <span>Maya</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHighlightedNodeId('saludo');
                    setActiveFlowLabel('Saludo');
                    setSimConvState({ currentNodeId: 'saludo', turnCount: 0, collectedData: {} });
                    setSimMessages([]);
                  }}
                  className="inline-flex items-center gap-1 min-h-11 md:min-h-0 px-2 md:px-0 font-semibold text-slate-700 hover:text-[#164e43] cursor-pointer select-none"
                >
                  <IoAddOutline className="w-4 h-4" />
                  <span>Nueva</span>
                </button>
                <div className="inline-flex items-center p-0.5 rounded-full bg-slate-100 border border-slate-200/70">
                  {(['borrador', 'publicado'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        if (m === simTestMode) return;
                        setSimTestMode(m);
                        setHighlightedNodeId('saludo');
                        setActiveFlowLabel('Saludo');
                        setSimConvState({ currentNodeId: 'saludo', turnCount: 0, collectedData: {} });
                        setSimMessages([]);
                      }}
                      className={`min-h-10 md:min-h-0 px-3 md:px-2.5 py-1.5 md:py-0.5 rounded-full text-xs md:text-[0.6875rem] font-semibold capitalize cursor-pointer transition-colors select-none ${
                        simTestMode === m
                          ? 'bg-[#164e43] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 text-slate-500">
                <IoStarOutline className="w-3.5 h-3.5 text-[#164e43]" />
                <span>Paso: {activeFlowLabel}</span>
              </span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-3.5 space-y-2.5 bg-slate-50/40">
              {simMessages.length === 0 && !isSimTyping && (
                <div className="py-6 text-center space-y-1.5 px-3">
                  <p className="text-sm md:text-[0.8125rem] font-semibold text-slate-700">
                    Simulador en vivo con tu Agente AI
                  </p>
                  <p className="text-xs text-slate-500">
                    {simTestMode === 'publicado'
                      ? 'Probando la versión Publicada (exactamente igual a WhatsApp).'
                      : 'Probando tu Borrador actual (Personalidad, Mensajes, Flujos y FAQs sin publicar).'}
                  </p>
                </div>
              )}
              {simMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-sm md:text-[0.78125rem] shadow-2xs whitespace-pre-line ${
                      msg.sender === 'user'
                        ? 'bg-[#164e43] text-white'
                        : 'bg-white border border-slate-200/80 text-slate-800'
                    }`}
                  >
                    <p className="leading-snug">{msg.text}</p>
                    {msg.sender === 'bot' &&
                      msg.mediaAttachments &&
                      msg.mediaAttachments.length > 0 && (
                        <div className="mt-2 space-y-1.5">
                          {msg.mediaAttachments.map((media, mIdx) => {
                            if (media.type === 'image') {
                              return (
                                <a
                                  key={`${media.url}-${mIdx}`}
                                  href={media.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="block rounded-xl overflow-hidden border border-slate-200 bg-slate-50"
                                >
                                  <img
                                    src={media.url}
                                    alt={media.title}
                                    className="w-full max-h-44 object-cover"
                                  />
                                  <div className="px-2.5 py-1 text-xs md:text-[0.6875rem] font-medium text-slate-700 truncate">
                                    {media.title}
                                  </div>
                                </a>
                              );
                            }
                            if (media.type === 'audio') {
                              return (
                                <div
                                  key={`${media.url}-${mIdx}`}
                                  className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-2 space-y-1.5"
                                >
                                  <div className="text-xs md:text-[0.6875rem] font-semibold text-[#164e43] truncate">
                                    {media.title || 'Audio'}
                                  </div>
                                  <AudioPlayerBox src={media.url} />
                                </div>
                              );
                            }
                            if (media.type === 'video') {
                              return (
                                <div
                                  key={`${media.url}-${mIdx}`}
                                  className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50"
                                >
                                  <VideoPlayerBox
                                    src={media.url}
                                    title={media.title || 'Video'}
                                    className="rounded-none"
                                    mediaClassName="max-h-44"
                                  />
                                  <div className="px-2.5 py-1 text-xs md:text-[0.6875rem] font-medium text-slate-700 truncate">
                                    {media.title || 'Video'}
                                  </div>
                                </div>
                              );
                            }
                            return (
                              <a
                                key={`${media.url}-${mIdx}`}
                                href={media.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center justify-between gap-2 min-h-11 md:min-h-0 px-2.5 py-1.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-xs md:text-[0.71875rem] font-semibold text-[#164e43] hover:bg-emerald-50 transition-colors"
                              >
                                <span className="truncate">
                                  {media.type === 'pdf' ? '📄 ' : '🔗 '}
                                  {media.title}
                                </span>
                                <span className="text-xs md:text-[0.625rem] uppercase tracking-wide shrink-0 opacity-75">
                                  {media.type === 'pdf' ? 'PDF' : 'Abrir'}
                                </span>
                              </a>
                            );
                          })}
                        </div>
                      )}
                    {msg.sender === 'bot' &&
                      msg.suggestedProducts &&
                      msg.suggestedProducts.length > 0 && (
                        <div className="mt-2.5 rounded-2xl border border-slate-200/80 bg-white p-2.5 space-y-2">
                          <p className="text-xs md:text-[0.71875rem] font-medium text-slate-500 px-0.5">
                            Productos disponibles
                          </p>
                          <div className="space-y-1.5">
                            {msg.suggestedProducts.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() =>
                                  setSimInput(`Quiero saber más sobre ${p.name}`)
                                }
                                className="w-full min-h-11 px-3 py-2 rounded-xl border border-slate-200/80 bg-white hover:border-[#164e43] hover:bg-[#ecfdf5]/30 flex items-center justify-between gap-2 text-left text-sm md:text-[0.78125rem] font-semibold text-slate-900 cursor-pointer transition-colors select-none active:scale-[0.98]"
                              >
                                <span className="truncate">{p.name}</span>
                                <IoChevronForwardOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    {msg.sender === 'bot' && msg.sources && msg.sources.length > 0 && (
                      <p className="mt-1.5 text-xs md:text-[0.65625rem] text-slate-400">
                        Fuentes: {msg.sources.join(' · ')}
                      </p>
                    )}
                    <div
                      className={`mt-1 flex items-center justify-between gap-3 text-xs md:text-[0.65625rem] ${
                        msg.sender === 'user' ? 'text-emerald-100' : 'text-slate-400'
                      }`}
                    >
                      {msg.stepTitle ? (
                        <span className="text-xs md:text-[0.65625rem] text-[#164e43] font-medium">
                          {msg.stepTitle}
                        </span>
                      ) : (
                        <span />
                      )}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(msg.text).catch(() => {});
                            notifyAction('Mensaje copiado');
                          }}
                          className="relative before:absolute before:-inset-2.5 md:before:hidden hover:opacity-80 cursor-pointer"
                        >
                          <IoCopyOutline className="w-3 h-3" />
                        </button>
                        <span className="tabular-nums">{msg.time}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
              {isSimTyping && (
                <div className="flex justify-start">
                  <TypingDotsBubble variant="pill" ariaLabel="El vendedor está escribiendo" />
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <form onSubmit={handleSendSimMessage} className="p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:p-2.5 border-t border-slate-200 bg-white flex gap-2 shrink-0">
              <Input
                type="text"
                value={simInput}
                onChange={(e) => setSimInput(e.target.value)}
                placeholder="Prueba preguntando por productos, pagos o envíos..."
                className="flex-1 h-11 md:h-auto px-3.5 py-2 md:py-1.5 rounded-full border-slate-200 bg-slate-50 text-base md:text-[0.8125rem] focus-visible:border-[#164e43] focus-visible:bg-white"
              />
              <Button
                type="submit"
                size="icon"
                aria-label="Enviar mensaje de simulación"
                className="w-11 h-11 md:w-9 md:h-9 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white shrink-0 select-none active:scale-[0.98]"
              >
                <IoPaperPlaneOutline className="w-4 h-4" />
              </Button>
            </form>
          </div>
        )}

        {/* Right Interactive React Flow Canvas (Always shown on lg+, on mobile only in flujo mode) */}
        <div
          className={`${
            workspacePane === 'flujo' ? 'block' : 'hidden lg:block'
          } flex-1 min-h-0 min-w-0 relative overflow-hidden`}
        >
          <ReactFlowProvider>
            <FlowCanvasInner
              config={config}
              uiMode={workspacePane}
              settings={settings}
              isMobile={isMobileView}
              readOnly={!canEdit}
              selectedNodeId={selectedNodeId}
              selectedEdgeId={selectedEdgeId}
              selectedOrderCreationParentId={selectedOrderCreationParentId}
              highlightedNodeId={highlightedNodeId}
              addMenuNodeId={addMenuNodeId}
              canUndo={undoStack.length > 0}
              canRedo={redoStack.length > 0}
              isAutoLayoutRunning={isAutoLayoutRunning}
              onSelectNode={handleSelectNode}
              onSelectOrderCreation={handleSelectOrderCreation}
              onToggleAddMenu={handleToggleAddMenu}
              onCloseAddMenu={handleCloseAddMenu}
              onCreatePrearmadoChild={handleCreatePrearmadoChild}
              onCreateCustomChild={handleCreateCustomChild}
              onEditEdge={handleEditEdge}
              onInsertMiddleNode={handleInsertMiddleNode}
              onDeleteEdge={handleDeleteEdge}
              onNodesPositionCommit={handleNodesPositionCommit}
              onOrderCreationPositionCommit={handleOrderCreationPositionCommit}
              onConnectNodes={handleConnectNodes}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onAutoLayout={handleAutoLayout}
              onConfirmClearCanvas={handleConfirmClearCanvas}
              onDeleteSelectedItem={handleDeleteSelectedItem}
              onOpenGuide={handleOpenGuide}
            />
          </ReactFlowProvider>
        </div>

        {/* RIGHT DRAWERS (accessible across all modes on mobile & desktop) */}
          {selectedOrderCreationParentId && (
            <OrderCreationReadOnlyDrawer
              settings={settings}
              onClose={() => setSelectedOrderCreationParentId(null)}
            />
          )}

          {editingEdge && (
            <EdgeInspectorDrawer
              key={editingEdge.id}
              edge={editingEdge}
              nodes={config.nodes}
              sourceNode={edgeSourceNode}
              targetNode={edgeTargetNode}
              onUpdateEdge={(edgeId, updater) =>
                updateFlows((prev) => ({
                  ...prev,
                  edges: prev.edges.map((ed) => (ed.id === edgeId ? updater(ed) : ed)),
                }))
              }
              onDeleteEdge={handleDeleteEdge}
              onSelectNode={handleSelectNode}
              onClose={() => setSelectedEdgeId(null)}
            />
          )}

          {selectedNode && selectedNode.kind !== 'start' && (
            <NodeInspectorDrawer
              key={selectedNode.id}
              node={selectedNode}
              settings={settings}
              products={products}
              isWide={isNodeDrawerWide}
              onToggleWide={() => setIsNodeDrawerWide((w) => !w)}
              onUpdateNode={(nodeId, updater) =>
                updateFlows((prev) => ({
                  ...prev,
                  nodes: prev.nodes.map((n) => (n.id === nodeId ? updater(n) : n)),
                }))
              }
              onDuplicateNode={(node) => {
                const copyId = `${node.id}-copy-${Date.now()}`;
                updateFlows((prev) => ({
                  ...prev,
                  nodes: [
                    ...prev.nodes,
                    {
                      ...node,
                      id: copyId,
                      title: `${node.title} (copia)`,
                      x: node.x + 60,
                      y: node.y + 60,
                    },
                  ],
                }));
                setSelectedNodeId(copyId);
              }}
              onDeleteNode={(nodeId) => {
                updateFlows((prev) => ({
                  ...prev,
                  nodes: prev.nodes.filter((n) => n.id !== nodeId),
                  edges: prev.edges.filter((e) => e.from !== nodeId && e.to !== nodeId),
                }));
                setSelectedNodeId(null);
                notifyAction('Paso eliminado del flujo');
              }}
              onAddGreetingLinkToCatalog={(url) => {
                const existing = loadWorkspaceConfig(settings.username);
                const alreadyExists = existing.visualCatalog.draftItems.some(
                  (it) => it.url === url
                );
                if (!alreadyExists) {
                  saveWorkspaceConfigSection(settings.username, 'visualCatalog', {
                    ...existing.visualCatalog,
                    customized: true,
                    draftItems: [
                      ...existing.visualCatalog.draftItems,
                      {
                        id: `vc-saludo-${Date.now()}`,
                        type: 'link',
                        title: 'Enlace del saludo',
                        url,
                        description: 'Agregado desde el nodo Saludo',
                      },
                    ],
                  });
                }
              }}
              onNavigateSubTab={onNavigateSubTab}
              onClose={() => setSelectedNodeId(null)}
            />
          )}

          <FlowAnalysisDrawer
            open={analysisOpen}
            diagnostics={diagnostics}
            onClose={() => setAnalysisOpen(false)}
            onSelectNode={handleSelectNode}
            onSelectEdge={handleEditEdge}
            onNavigateSubTab={onNavigateSubTab}
          />
      </div>

      <TextRulesModal
        open={textRulesOpen}
        rulesText={effectivePlainTextRules}
        customRulesOverride={config.textRulesOverride}
        onSaveOverride={(nextText) =>
          updateFlows((prev) => ({ ...prev, textRulesOverride: nextText }))
        }
        onResetOverride={() =>
          updateFlows((prev) => ({ ...prev, textRulesOverride: null }))
        }
        onClose={() => setTextRulesOpen(false)}
      />

      <GuideAndTutorialsModals
        guideOpen={guideOpen}
        tutorialsOpen={tutorialsOpen}
        onCloseGuide={() => setGuideOpen(false)}
        onCloseTutorials={() => setTutorialsOpen(false)}
      />
    </div>
  );
};


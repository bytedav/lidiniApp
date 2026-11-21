import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  BaseEdge,
  EdgeLabelRenderer,
  Handle,
  Position,
  getBezierPath,
  useNodesState,
  useEdgesState,
  addEdge,
  useReactFlow,
  Panel,
  type Node,
  type Edge,
  type NodeProps,
  type EdgeProps,
  type OnNodeDrag,
  type Connection,
  type ConnectionLineComponentProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ConfiguracionSubTab, Product, StoreSettings } from '../../types';
import {
  DEFAULT_FLOW_EDGES,
  DEFAULT_FLOW_NODES,
  FlowCanvasMode,
  FlowConditionType,
  FlowEdgeItem,
  FlowNodeItem,
  FlowStructuredRule,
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
  flowsCopilotApi,
  simulateChatbotApi,
} from '../../services/chatbotService';
import { SellerPageHeader, SaveSyncStatus } from './SellerPageHeader';
import { notifyAction } from '../../components/ActionToast';
import {
  IoAddOutline,
  IoBagHandleOutline,
  IoBusinessOutline,
  IoCarOutline,
  IoChatbubbleEllipsesOutline,
  IoCheckmarkCircleOutline,
  IoCheckmarkOutline,
  IoChevronDownOutline,
  IoCloseOutline,
  IoCloudUploadOutline,
  IoCopyOutline,
  IoCreateOutline,
  IoEllipsisHorizontal,
  IoEllipsisVerticalOutline,
  IoFlashOutline,
  IoHappyOutline,
  IoHelpCircleOutline,
  IoImageOutline,
  IoLayersOutline,
  IoMicOutline,
  IoPaperPlaneOutline,
  IoPencilOutline,
  IoRefreshOutline,
  IoSchoolOutline,
  IoSend,
  IoSparklesOutline,
  IoStarOutline,
  IoSwapHorizontalOutline,
  IoTimeOutline,
  IoTrashOutline,
  IoWarningOutline,
} from '../../components/Icons';

interface SharedSellerSubViewProps {
  settings: StoreSettings;
  products?: Product[];
  productsCount?: number;
  onNavigateSubTab: (tab: ConfiguracionSubTab) => void;
}

/* ============================================================================
   1. AGENTE AI -> PERSONALIDAD
   ============================================================================ */

export const AgentePersonalidadView: React.FC<SharedSellerSubViewProps> = ({
  settings,
  products = [],
  productsCount = 0,
  onNavigateSubTab,
}) => {
  const [config, setConfig] = useState<SellerPersonalityConfig>(
    () =>
      loadWorkspaceConfig(settings.username, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.whatsappNumber,
        country: settings.country,
      }).personality
  );
  const [saveStatus, setSaveStatus] = useState<SaveSyncStatus>('synced');
  const [hasPendingChanges, setHasPendingChanges] = useState(false);
  const [toneInfoOpen, setToneInfoOpen] = useState(false);
  const [previewReply, setPreviewReply] = useState<string | null>(null);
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
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      saveWorkspaceConfigSection(settings.username, 'personality', next);
      return next;
    });
    markSellerDraftDirty(settings.username, true);
    setHasPendingChanges(true);
    setSaveStatus('unsaved');
  };

  const handlePublish = async () => {
    setSaveStatus('saving');
    const stamp = new Date().toISOString();
    setConfig((prev) => {
      const next = { ...prev, lastPublishedAt: stamp };
      saveWorkspaceConfigSection(settings.username, 'personality', next);
      return next;
    });
    const ok = await publishAgentSnapshot(settings.username, stamp, settings.id);
    setHasPendingChanges(false);
    setSaveStatus('saved-now');
    notifyAction(
      ok
        ? 'Personalidad del vendedor publicada en vivo'
        : 'Personalidad guardada localmente (reintenta publicar al reconectar)',
      ok ? 'success' : 'info'
    );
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
    <div className="max-w-5xl mx-auto space-y-5 animate-fade-in">
      <SellerPageHeader
        title="Personalidad"
        subtitle="Cómo conversa tu vendedor, ofrece productos y cierra ventas."
        saveStatus={saveStatus}
        lastPublishedAt={config.lastPublishedAt || settings.lastPublishedAt}
        hasPendingChanges={hasPendingChanges}
        onPublish={handlePublish}
        settings={settings}
        productsCount={productsCount}
        onNavigateSubTab={onNavigateSubTab}
        hideWebinar
      />

      {/* Información base */}
      <section className="rounded-2xl border border-slate-200/85 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/50">
          <h2 className="text-[14px] font-semibold text-slate-900">Información base</h2>
        </div>
        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-[12.5px] font-medium text-slate-700 mb-1.5">
              Nombre del vendedor
            </label>
            <input
              type="text"
              value={config.sellerName}
              onChange={(e) => patchConfig({ sellerName: e.target.value })}
              placeholder="Ej: Maya"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-[13.5px] text-slate-900 outline-none focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15 transition-all"
            />
          </div>
          <div>
            <label className="block text-[12.5px] font-medium text-slate-700 mb-1.5">Género</label>
            <div className="relative">
              <select
                value={config.gender}
                onChange={(e) =>
                  patchConfig({ gender: e.target.value as SellerPersonalityConfig['gender'] })
                }
                className="w-full appearance-none px-3.5 py-2.5 pr-9 rounded-xl border border-slate-200 bg-white text-[13.5px] text-slate-900 outline-none focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15 transition-all cursor-pointer"
              >
                <option value="Femenino">Femenino</option>
                <option value="Masculino">Masculino</option>
                <option value="Neutro">Neutro</option>
              </select>
              <IoChevronDownOutline className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        </div>
      </section>

      {/* Tono de voz y lenguaje */}
      <section className="rounded-2xl border border-slate-200/85 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/50 flex items-center gap-2 relative">
          <h2 className="text-[14px] font-semibold text-slate-900">Tono de voz y lenguaje</h2>
          <button
            type="button"
            onClick={() => setToneInfoOpen((v) => !v)}
            className="text-slate-400 hover:text-slate-600 cursor-pointer"
            aria-label="Más información sobre el tono de voz"
          >
            <IoHelpCircleOutline className="w-4 h-4" />
          </button>
          {toneInfoOpen && (
            <div className="absolute left-5 top-11 z-20 max-w-xs rounded-xl border border-slate-200 bg-white shadow-xl p-3 text-[12px] text-slate-600">
              Define la personalidad con la que Maya redacta saludos, responde consultas y hace seguimiento.
            </div>
          )}
        </div>
        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {toneOptions.map((item) => {
            const selected = config.tone === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => patchConfig({ tone: item.id })}
                className={`text-left rounded-xl p-4 border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                  selected
                    ? 'border-[#164e43] bg-[#ecfdf5]/50 shadow-2xs'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={selected ? 'text-[#164e43]' : 'text-slate-500'}>
                      {item.icon}
                    </span>
                    <span
                      className={`text-[13.5px] font-semibold ${
                        selected ? 'text-[#164e43]' : 'text-slate-900'
                      }`}
                    >
                      {item.label}
                    </span>
                  </div>
                  <p className="text-[12.5px] text-slate-500 leading-snug">{item.description}</p>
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
        <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/50">
          <h2 className="text-[14px] font-semibold text-slate-900">Largo de las respuestas</h2>
        </div>
        <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {lengthOptions.map((item) => {
            const selected = config.responseLength === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => patchConfig({ responseLength: item.id })}
                className={`text-left rounded-xl p-4 border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                  selected
                    ? 'border-[#164e43] bg-[#ecfdf5]/50 shadow-2xs'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-400 text-xs font-bold">=</span>
                    <span
                      className={`text-[13.5px] font-semibold ${
                        selected ? 'text-[#164e43]' : 'text-slate-900'
                      }`}
                    >
                      {item.label}
                    </span>
                  </div>
                  <p className="text-[12.5px] text-slate-500 leading-snug">{item.description}</p>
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
        <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/50">
          <h2 className="text-[14px] font-semibold text-slate-900">Uso de emojis y estilo comercial</h2>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {emojiOptions.map((item) => {
              const selected = config.emojiUsage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => patchConfig({ emojiUsage: item.id })}
                  className={`text-left rounded-xl p-4 border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                    selected
                      ? 'border-[#164e43] bg-[#ecfdf5]/50 shadow-2xs'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="space-y-1">
                    <span
                      className={`block text-[13.5px] font-semibold ${
                        selected ? 'text-[#164e43]' : 'text-slate-900'
                      }`}
                    >
                      {item.label}
                    </span>
                    <p className="text-[12.5px] text-slate-500 leading-snug">{item.description}</p>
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

          <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200/80 cursor-pointer hover:bg-slate-50/70">
              <div>
                <p className="text-[13px] font-semibold text-slate-800">Llamar al cliente por su nombre</p>
                <p className="text-[12px] text-slate-500">Usa el nombre del perfil de WhatsApp cuando esté disponible.</p>
              </div>
              <input
                type="checkbox"
                checked={config.useCustomerName}
                onChange={(e) => patchConfig({ useCustomerName: e.target.checked })}
                className="sr-only"
              />
              <span
                className={`w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                  config.useCustomerName ? 'bg-[#164e43]' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                    config.useCustomerName ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </span>
            </label>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200/80 cursor-pointer hover:bg-slate-50/70">
              <div>
                <p className="text-[13px] font-semibold text-slate-800">Evitar frases robóticas</p>
                <p className="text-[12px] text-slate-500">Evita respuestas de asistente genérico o listas excesivas.</p>
              </div>
              <input
                type="checkbox"
                checked={config.avoidRobotPhrases}
                onChange={(e) => patchConfig({ avoidRobotPhrases: e.target.checked })}
                className="sr-only"
              />
              <span
                className={`w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                  config.avoidRobotPhrases ? 'bg-[#164e43]' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                    config.avoidRobotPhrases ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </span>
            </label>
          </div>

          <div>
            <label className="block text-[12.5px] font-medium text-slate-700 mb-1.5">
              Indicaciones adicionales del estilo de habla (opcional)
            </label>
            <textarea
              rows={3}
              value={config.customInstructions}
              onChange={(e) => patchConfig({ customInstructions: e.target.value })}
              placeholder="Ej: Tutear siempre al cliente, usar modismos locales suaves y ofrecer envíos en el primer contacto."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-[13px] text-slate-900 outline-none focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15 resize-y"
            />
          </div>

          {/* Real AI Tone Preview */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[#164e43]">
                Prueba con IA real ({config.sellerName || 'Maya'} · {config.tone})
              </p>
              {previewError ? (
                <p className="text-[12.5px] text-red-700 leading-relaxed">{previewError}</p>
              ) : previewReply ? (
                <p className="text-[13px] text-slate-700 leading-relaxed whitespace-pre-line">
                  {previewReply}
                </p>
              ) : (
                <p className="text-[12.5px] text-slate-500 leading-relaxed">
                  Pulsa &quot;Probar con IA&quot; para generar una respuesta en vivo usando tu personalidad, mensajes y flujos configurados.
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isTestingPreview}
                onClick={async () => {
                  setIsTestingPreview(true);
                  setPreviewError(null);
                  const bundle = loadWorkspaceConfig(settings.username, {
                    storeName: settings.businessName,
                    email: settings.email,
                    phone: settings.whatsappNumber,
                    country: settings.country,
                  });
                  const draftBundle = { ...bundle, personality: config };
                  const res = await simulateChatbotApi(
                    {
                      message: 'Hola, ¿qué productos tienes?',
                      mode: 'borrador',
                      draftOverride: serializeAgentBundleForBackend(draftBundle),
                      customerName: 'Cliente de prueba',
                    },
                    settings.username,
                    settings.id
                  );
                  if (res.success && res.replyText) {
                    setPreviewReply(res.replyText);
                  } else {
                    setPreviewReply(null);
                    setPreviewError(
                      res.error || 'No se pudo obtener respuesta de la IA en este momento.'
                    );
                  }
                  setIsTestingPreview(false);
                }}
                className="px-3.5 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[12.5px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                {isTestingPreview ? 'Generando...' : 'Probar con IA'}
              </button>
              <button
                type="button"
                onClick={() => onNavigateSubTab('agente-flujos')}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-[#164e43] text-[12.5px] font-semibold text-[#164e43] transition-colors cursor-pointer"
              >
                Personalizar flujo
              </button>
            </div>
          </div>
        </div>
      </section>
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
  productsCount = 0,
  onNavigateSubTab,
}) => {
  const [config, setConfig] = useState<SellerMessagesConfig>(
    () =>
      loadWorkspaceConfig(settings.username, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.whatsappNumber,
        country: settings.country,
      }).messages
  );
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
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      saveWorkspaceConfigSection(settings.username, 'messages', next);
      return next;
    });
    markSellerDraftDirty(settings.username, true);
    setHasPendingChanges(true);
    setSaveStatus('unsaved');
  };

  const handlePublish = async () => {
    setSaveStatus('saving');
    const stamp = new Date().toISOString();
    setConfig((prev) => {
      const next = { ...prev, lastPublishedAt: stamp };
      saveWorkspaceConfigSection(settings.username, 'messages', next);
      return next;
    });
    const ok = await publishAgentSnapshot(settings.username, stamp, settings.id);
    setHasPendingChanges(false);
    setSaveStatus('saved-now');
    notifyAction(
      ok
        ? 'Reglas y mensajes publicados en vivo'
        : 'Mensajes guardados localmente (reintenta publicar al reconectar)',
      ok ? 'success' : 'info'
    );
  };

  const toggleSituation = (label: string) => {
    const exists = config.handoffSituations.includes(label);
    const next = exists
      ? config.handoffSituations.filter((item) => item !== label)
      : [...config.handoffSituations, label];
    patchConfig({ handoffSituations: next });
  };

  const addCustomSituation = () => {
    const val = customSituationInput.trim();
    if (!val) return;
    if (!config.handoffSituations.includes(val)) {
      patchConfig({ handoffSituations: [...config.handoffSituations, val] });
    }
    setCustomSituationInput('');
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5 animate-fade-in">
      <SellerPageHeader
        title="Mensajes"
        subtitle="Define las reglas o mensajes que guían a tu vendedor."
        saveStatus={saveStatus}
        lastPublishedAt={config.lastPublishedAt || settings.lastPublishedAt}
        hasPendingChanges={hasPendingChanges}
        onPublish={handlePublish}
        settings={settings}
        productsCount={productsCount}
        onNavigateSubTab={onNavigateSubTab}
        hideWebinar
      />

      {/* Mensaje inicial */}
      <section className="rounded-2xl border border-slate-200/85 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/50">
          <h2 className="text-[14px] font-semibold text-slate-900">Mensaje inicial</h2>
          <p className="text-[12.5px] text-slate-500 mt-0.5">
            Define cómo inicia la conversación tu vendedor con el cliente.
          </p>
        </div>
        <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[13.5px] text-slate-600">Se edita en Flujos y Reglas, en Saludo.</p>
          <button
            type="button"
            onClick={() => onNavigateSubTab('agente-flujos')}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-semibold text-slate-800 transition-colors cursor-pointer"
          >
            Editar saludo
          </button>
        </div>
      </section>

      {/* Derivación a atención humana */}
      <section className="rounded-2xl border border-slate-200/85 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/50">
          <h2 className="text-[14px] font-semibold text-slate-900">Derivación a atención humana</h2>
          <p className="text-[12.5px] text-slate-500 mt-0.5">
            Cuándo y cómo el vendedor transfiere la conversación a una persona.
          </p>
        </div>

        <div className="p-5 space-y-5">
          {/* Situaciones para derivar */}
          <div className="space-y-2.5 relative">
            <div className="flex items-center gap-1.5">
              <label className="text-[13px] font-semibold text-slate-900">Situaciones para derivar</label>
              <button
                type="button"
                onClick={() => setShowSituationsTooltip((v) => !v)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <IoHelpCircleOutline className="w-4 h-4" />
              </button>
              {showSituationsTooltip && (
                <div className="absolute left-0 top-7 z-20 max-w-xs rounded-xl border border-slate-200 bg-white shadow-xl p-3 text-[12px] text-slate-600">
                  Cuando ocurra cualquiera de estas situaciones, Maya marcará la conversación como pendiente de atención humana.
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 bg-white">
              {config.handoffSituations.map((chip) => (
                <span
                  key={chip}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ecfdf5] text-[#164e43] border border-[#bbf7d0] text-[12px] font-medium"
                >
                  <span>{chip}</span>
                  <button
                    type="button"
                    onClick={() => toggleSituation(chip)}
                    className="hover:text-[#062019] cursor-pointer"
                    aria-label={`Quitar ${chip}`}
                  >
                    <IoCloseOutline className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
              <input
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
                className="flex-1 min-w-[180px] text-[12.5px] text-slate-800 outline-none py-0.5 bg-transparent"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {SUGGESTED_HANDOFF_SITUATIONS.filter((s) => !config.handoffSituations.includes(s)).map(
                (sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => toggleSituation(sug)}
                    className="px-3 py-1 rounded-full border border-slate-200 bg-white hover:border-[#164e43] hover:text-[#164e43] text-[12px] font-medium text-slate-700 transition-colors cursor-pointer"
                  >
                    {sug}
                  </button>
                )
              )}
            </div>
          </div>

          {/* Pausar al transferir */}
          <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-4 relative">
            <div className="flex items-center gap-1.5">
              <span className="text-[13px] font-semibold text-slate-900">Pausar al transferir</span>
              <button
                type="button"
                onClick={() => setShowPauseTooltip((v) => !v)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <IoHelpCircleOutline className="w-4 h-4" />
              </button>
              {showPauseTooltip && (
                <div className="absolute left-0 top-9 z-20 max-w-xs rounded-xl border border-slate-200 bg-white shadow-xl p-3 text-[12.5px] text-slate-700">
                  El vendedor se pausa automáticamente cuando transfiere la conversación.
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => patchConfig({ pauseOnTransfer: !config.pauseOnTransfer })}
              aria-label="Pausar al transferir"
              className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                config.pauseOnTransfer ? 'bg-[#164e43]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                  config.pauseOnTransfer ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Mensaje al derivar */}
          <div className="pt-4 border-t border-slate-100 space-y-2">
            <label className="block text-[13px] font-semibold text-slate-900">
              Mensaje al derivar <span className="text-slate-400 font-normal">(Opcional)</span>
            </label>
            <textarea
              rows={2}
              value={config.transferMessage}
              onChange={(e) => patchConfig({ transferMessage: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-[13.5px] text-slate-900 outline-none focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15 resize-y"
            />
          </div>
        </div>
      </section>

      {/* Horario fuera de atención */}
      <section className="rounded-2xl border border-slate-200/85 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[14px] font-semibold text-slate-900">Horario fuera de atención</h2>
            <p className="text-[12.5px] text-slate-500 mt-0.5">
              Define cuándo enviar un aviso automático fuera del horario operativo.
            </p>
          </div>
          <button
            type="button"
            onClick={() => patchConfig({ offlineEnabled: !config.offlineEnabled })}
            className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
              config.offlineEnabled ? 'bg-[#164e43]' : 'bg-slate-300'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                config.offlineEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/60 px-4 py-3">
            <div className="flex items-center gap-2.5 text-[13px] text-slate-700">
              <IoTimeOutline className="w-4 h-4 text-[#164e43]" />
              <span>
                {config.offlineSchedule.filter((d) => d.enabled).length} días con horario activo configurado
              </span>
            </div>
            <button
              type="button"
              onClick={() => setScheduleModalOpen(true)}
              className="px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-[#164e43] text-[12.5px] font-semibold text-[#164e43] transition-colors cursor-pointer"
            >
              Días y horario
            </button>
          </div>

          {config.offlineEnabled && (
            <div>
              <label className="block text-[12.5px] font-medium text-slate-700 mb-1.5">
                Mensaje fuera de horario
              </label>
              <textarea
                rows={2}
                value={config.offlineMessage}
                onChange={(e) => patchConfig({ offlineMessage: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-[13px] text-slate-900 outline-none focus:border-[#164e43]"
              />
            </div>
          )}
        </div>
      </section>

      {/* Modal Días y horario */}
      {scheduleModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[150] bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4 animate-fade-in"
            onClick={() => setScheduleModalOpen(false)}
          >
            <div
              className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden animate-scale-in"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="text-[16px] font-bold text-slate-900">Días y horario</h3>
                  <p className="text-[12.5px] text-slate-500">
                    Configura el horario en que el vendedor atiende en tiempo real.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setScheduleModalOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 space-y-2.5 max-h-[65dvh] overflow-y-auto">
                {config.offlineSchedule.map((row, idx) => (
                  <div
                    key={row.day}
                    className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-slate-200/80 bg-white"
                  >
                    <label className="flex items-center gap-2.5 min-w-[120px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={row.enabled}
                        onChange={(e) => {
                          const next = config.offlineSchedule.map((r, i) =>
                            i === idx ? { ...r, enabled: e.target.checked } : r
                          );
                          patchConfig({ offlineSchedule: next });
                        }}
                        className="accent-[#164e43] w-4 h-4 rounded"
                      />
                      <span className="text-[13px] font-semibold text-slate-800">{row.day}</span>
                    </label>

                    {row.enabled ? (
                      <div className="flex items-center gap-2 text-[12.5px]">
                        <input
                          type="time"
                          value={row.from}
                          onChange={(e) => {
                            const next = config.offlineSchedule.map((r, i) =>
                              i === idx ? { ...r, from: e.target.value } : r
                            );
                            patchConfig({ offlineSchedule: next });
                          }}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-800"
                        />
                        <span className="text-slate-400">a</span>
                        <input
                          type="time"
                          value={row.to}
                          onChange={(e) => {
                            const next = config.offlineSchedule.map((r, i) =>
                              i === idx ? { ...r, to: e.target.value } : r
                            );
                            patchConfig({ offlineSchedule: next });
                          }}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-800"
                        />
                      </div>
                    ) : (
                      <span className="text-[12px] text-slate-400 italic">Cerrado</span>
                    )}
                  </div>
                ))}
              </div>

              <div className="px-5 py-3.5 border-t border-slate-100 flex justify-end gap-2 bg-slate-50/50">
                <button
                  type="button"
                  onClick={() => setScheduleModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer"
                >
                  Guardar horario
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

/* ============================================================================
   3. AGENTE AI -> FLUJOS Y REGLAS (Copiloto | Chat | Flujo with @xyflow/react)
   ============================================================================ */

interface FlowStepNodeData extends Record<string, unknown> {
  flowNode: FlowNodeItem;
  isSelected: boolean;
  isHighlighted: boolean;
  isAddMenuOpen: boolean;
  hasMissingEdgeFromHere: boolean;
  onSelect: (id: string) => void;
  onToggleAddMenu: (id: string) => void;
  onCloseAddMenu: () => void;
  onCreatePrearmadoChild: (parentId: string, presetKey: string) => void;
  onCreateCustomChild: (parentId: string, customTitle: string) => void;
}

interface StartNodeData extends Record<string, unknown> {
  label: string;
}

interface ConditionEdgeData extends Record<string, unknown> {
  edge: FlowEdgeItem;
  isSelected: boolean;
  onEdit: (edgeId: string) => void;
  onInsertMiddle: (edgeId: string) => void;
  onDelete: (edgeId: string) => void;
}

function isEdgeMissingCondition(edge: FlowEdgeItem): boolean {
  if (edge.from === 'start') return false;
  const cType = edge.conditionType || 'ai_conversation';
  if (cType === 'all_instructions') return false;
  if (cType === 'structured_conditions') {
    return !edge.structuredRules || edge.structuredRules.length === 0;
  }
  return !edge.condition || !edge.condition.trim();
}

const StartPillNode: React.FC<NodeProps<Node<StartNodeData>>> = ({ data }) => (
  <div className="relative px-4 py-1.5 rounded-full bg-white border border-slate-200/90 shadow-xs flex items-center gap-2 select-none">
    <svg className="w-3 h-3 text-[#164e43]" viewBox="0 0 16 16" fill="currentColor">
      <path d="M4.5 2.8a.6.6 0 0 1 .9-.52l8 4.9a.6.6 0 0 1 0 1.04l-8 4.9a.6.6 0 0 1-.9-.52V2.8Z" />
    </svg>
    <span className="text-[12.5px] font-semibold text-slate-900">{data.label}</span>
    <Handle
      type="source"
      position={Position.Bottom}
      className="!w-2.5 !h-2.5 !bg-white !border-2 !border-slate-300 hover:!border-[#164e43]"
    />
  </div>
);

const renderNodeIconBadge = (flowNode: FlowNodeItem) => {
  const iconKind =
    flowNode.iconKind ||
    (flowNode.kind === 'greeting'
      ? 'flag'
      : flowNode.kind === 'handoff'
        ? 'handoff'
        : flowNode.id === 'recomendacion'
          ? 'bag'
          : 'sparkle');

  if (iconKind === 'bag' || iconKind === 'cart') {
    return (
      <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 border border-amber-200/60 flex items-center justify-center shrink-0">
        <IoBagHandleOutline className="w-4 h-4" />
      </span>
    );
  }
  if (iconKind === 'flag') {
    return (
      <span className="w-8 h-8 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 21V4" />
          <path d="M5 4h11l-2 4 2 4H5" />
        </svg>
      </span>
    );
  }
  if (iconKind === 'handoff') {
    return (
      <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
        <IoSwapHorizontalOutline className="w-4 h-4" />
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
  return (
    <span className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
      <IoSparklesOutline className="w-4 h-4" />
    </span>
  );
};

const FlowStepCardNode: React.FC<NodeProps<Node<FlowStepNodeData>>> = ({ data }) => {
  const {
    flowNode,
    isSelected,
    isHighlighted,
    isAddMenuOpen,
    onSelect,
    onToggleAddMenu,
    onCloseAddMenu,
    onCreatePrearmadoChild,
    onCreateCustomChild,
  } = data;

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
  const subtitleFull = `${subtitleBase}${flowNode.accessibleFromAnywhere ? ' · desde cualquier flujo' : ''}${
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
      onClick={() => onSelect(flowNode.id)}
      className={`relative w-[276px] rounded-2xl bg-white border p-3.5 pb-4 shadow-xs transition-all cursor-pointer select-none ${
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
        className="!w-2.5 !h-2.5 !bg-white !border-2 !border-slate-300 hover:!border-[#164e43]"
      />

      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {renderNodeIconBadge(flowNode)}
          <div className="min-w-0">
            <p className="text-[13.5px] font-bold text-slate-900 truncate">{flowNode.title}</p>
            <p className="text-[11.5px] text-slate-500 truncate">{subtitleFull}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelect(flowNode.id);
          }}
          aria-label={`Editar ${flowNode.title}`}
          className="p-1 rounded-lg text-slate-400 hover:text-[#164e43] hover:bg-[#ecfdf5] shrink-0 cursor-pointer transition-colors"
        >
          <IoCreateOutline className="w-4 h-4" />
        </button>
      </div>

      {showPromptBox && (
        <div
          className={`mt-3 rounded-xl px-3 py-2 text-[11.5px] leading-relaxed line-clamp-4 border ${
            hasPrompt
              ? 'bg-slate-50/90 border-slate-100 text-slate-600'
              : 'bg-slate-50/70 border-slate-100 text-slate-400'
          }`}
        >
          {hasPrompt ? flowNode.prompt : 'Describe qué debe lograr tu vendedor en este paso'}
        </div>
      )}

      {/* Draggable bottom source handles + centered "+" add child button */}
      <Handle
        type="source"
        position={Position.Bottom}
        id="src-main"
        style={{ left: '50%' }}
        className="!w-2.5 !h-2.5 !bg-white !border-2 !border-slate-300 hover:!border-[#164e43] !-bottom-1"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="src-left"
        style={{ left: '28%' }}
        className="!w-2 !h-2 !bg-slate-200 !border !border-white hover:!bg-[#164e43] !-bottom-1"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="src-right"
        style={{ left: '72%' }}
        className="!w-2 !h-2 !bg-slate-200 !border !border-white hover:!bg-[#164e43] !-bottom-1"
      />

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

      {/* Inline PREARMADO / CUSTOM Child Creation Popover (matches screenshots bba92d0b & 090b356c) */}
      {isAddMenuOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="nodrag nopan nowheel absolute left-1/2 top-full mt-4 -translate-x-1/2 z-50 w-[236px] rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden text-left animate-scale-in"
        >
          <div className="px-3.5 pt-3 pb-1.5 flex items-center justify-between">
            <span className="text-[10.5px] font-bold tracking-wider uppercase text-slate-400">
              Prearmado
            </span>
            <button
              type="button"
              onClick={onCloseAddMenu}
              className="p-0.5 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <IoCloseOutline className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="px-1.5 pb-2 space-y-0.5 max-h-44 overflow-y-auto">
            {PREARMADO_FLOW_PRESETS.map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={() => onCreatePrearmadoChild(flowNode.id, preset.key)}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-[#ecfdf5]/70 text-[13px] font-medium text-slate-800 hover:text-[#164e43] transition-colors cursor-pointer text-left"
              >
                <IoCheckmarkCircleOutline className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="truncate">{preset.title}</span>
              </button>
            ))}
          </div>

          <div className="border-t border-slate-100 px-3.5 pt-2.5 pb-3 space-y-2">
            <div className="text-[10.5px] font-bold tracking-wider uppercase text-slate-400">
              Custom
            </div>
            {!customInputMode ? (
              <button
                type="button"
                onClick={() => setCustomInputMode(true)}
                className="w-full flex items-center gap-2.5 px-2 py-1.5 -mx-1 rounded-xl hover:bg-[#ecfdf5]/70 text-[13px] font-medium text-slate-800 hover:text-[#164e43] transition-colors cursor-pointer text-left"
              >
                <IoSparklesOutline className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Flujo custom</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <input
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
                  placeholder="Nombre del flujo..."
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border-2 border-[#164e43] bg-white text-[13px] text-slate-900 outline-none"
                />
                <button
                  type="button"
                  onClick={submitCustomChild}
                  disabled={!customTitle.trim()}
                  aria-label="Crear flujo custom"
                  className="w-8 h-8 rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-45 text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                >
                  <IoCheckmarkOutline className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const CustomDashedConnectionLine: React.FC<ConnectionLineComponentProps> = ({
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
      <path
        fill="none"
        stroke="#164e43"
        strokeWidth={2}
        strokeDasharray="6 4"
        d={edgePath}
      />
      <circle cx={toX} cy={toY} r={4} fill="#164e43" />
      <g transform={`translate(${toX + 12}, ${toY - 12})`}>
        <rect x={0} y={0} width={88} height={24} rx={6} fill="#1e293b" />
        <text
          x={44}
          y={15}
          textAnchor="middle"
          fill="#ffffff"
          fontSize="11"
          fontWeight="600"
        >
          Ruta entrante
        </text>
      </g>
    </g>
  );
};

const ConditionBezierEdge: React.FC<EdgeProps<Edge<ConditionEdgeData>>> = ({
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
  const [insertTooltip, setInsertTooltip] = useState(false);

  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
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

  const showToolbar = !isStartEdge && (hovered || Boolean(data?.isSelected));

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
            onMouseLeave={() => {
              setHovered(false);
              setInsertTooltip(false);
            }}
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all',
            }}
            className="nodrag nopan z-20 flex flex-col items-center gap-1.5"
          >
            {missing ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  data?.onEdit(id);
                }}
                title="falta definir cuándo"
                className={`px-3 py-1 rounded-full bg-[#fde68a] border text-[#92400e] text-[11.5px] font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer transition-all ${
                  data?.isSelected
                    ? 'border-[#164e43] ring-2 ring-[#164e43]/20'
                    : 'border-amber-300/90 hover:border-amber-500'
                }`}
              >
                <IoWarningOutline className="w-3.5 h-3.5 shrink-0" />
                <span className="whitespace-nowrap">falta definir cuándo</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  data?.onEdit(id);
                }}
                title="Clic para editar ruta y condición"
                className={`max-w-[245px] px-3 py-1.5 rounded-full bg-white border shadow-xs text-[11.5px] text-slate-600 flex items-center gap-1.5 cursor-pointer transition-all ${
                  data?.isSelected
                    ? 'border-[#164e43] ring-2 ring-[#164e43]/20'
                    : 'border-slate-200/90 hover:border-[#164e43]'
                }`}
              >
                <span className="font-semibold text-slate-800 shrink-0">Si</span>
                <span className="truncate">{summaryText}</span>
              </button>
            )}

            {/* Floating 3-button Action Bar on Hover/Select (matches screenshots cbf0a739 & 4b29ddc3) */}
            {showToolbar && (
              <div className="relative inline-flex items-center gap-0.5 rounded-xl bg-white border border-slate-200 shadow-lg p-1 animate-fade-in">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    data?.onEdit(id);
                  }}
                  title="Editar condición"
                  className="p-1.5 rounded-lg text-slate-600 hover:text-[#164e43] hover:bg-[#ecfdf5] cursor-pointer transition-colors"
                >
                  <IoPencilOutline className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseEnter={() => setInsertTooltip(true)}
                  onMouseLeave={() => setInsertTooltip(false)}
                  onClick={(e) => {
                    e.stopPropagation();
                    data?.onInsertMiddle(id);
                  }}
                  aria-label="Insertar flujo aquí"
                  className="p-1.5 rounded-lg text-slate-600 hover:text-[#164e43] hover:bg-[#ecfdf5] cursor-pointer transition-colors"
                >
                  <IoAddOutline className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    data?.onDelete(id);
                  }}
                  title="Eliminar ruta"
                  className="p-1.5 rounded-lg text-rose-600 bg-rose-50/70 hover:bg-rose-100 cursor-pointer transition-colors"
                >
                  <IoTrashOutline className="w-3.5 h-3.5" />
                </button>

                {insertTooltip && (
                  <div className="absolute left-1/2 top-full mt-1.5 -translate-x-1/2 px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11px] font-medium whitespace-nowrap shadow-lg pointer-events-none">
                    Insertar flujo aquí
                  </div>
                )}
              </div>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
};

const FLOW_NODE_TYPES = {
  startNode: StartPillNode,
  flowStepNode: FlowStepCardNode,
};

const FLOW_EDGE_TYPES = {
  conditionEdge: ConditionBezierEdge,
};

interface FlowCanvasInnerProps {
  config: SellerFlowsConfig;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  highlightedNodeId: string | null;
  addMenuNodeId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  onSelectNode: (id: string) => void;
  onToggleAddMenu: (id: string) => void;
  onCloseAddMenu: () => void;
  onCreatePrearmadoChild: (parentId: string, presetKey: string) => void;
  onCreateCustomChild: (parentId: string, customTitle: string) => void;
  onEditEdge: (edgeId: string) => void;
  onInsertMiddleNode: (edgeId: string) => void;
  onDeleteEdge: (edgeId: string) => void;
  onNodesPositionCommit: (nodes: FlowNodeItem[]) => void;
  onConnectNodes: (source: string, target: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onAutoLayout: () => void;
  onAddNode: () => void;
  onDeleteSelectedOrReset: () => void;
  onOpenGuide: () => void;
}

const FLOW_FIT_PADDING = {
  top: '82px',
  right: '24px',
  bottom: '24px',
  left: '24px',
} as const;

const FlowCanvasInner: React.FC<FlowCanvasInnerProps> = ({
  config,
  selectedNodeId,
  selectedEdgeId,
  highlightedNodeId,
  addMenuNodeId,
  canUndo,
  canRedo,
  onSelectNode,
  onToggleAddMenu,
  onCloseAddMenu,
  onCreatePrearmadoChild,
  onCreateCustomChild,
  onEditEdge,
  onInsertMiddleNode,
  onDeleteEdge,
  onNodesPositionCommit,
  onConnectNodes,
  onUndo,
  onRedo,
  onAutoLayout,
  onAddNode,
  onDeleteSelectedOrReset,
  onOpenGuide,
}) => {
  const { zoomIn, zoomOut, fitView, getZoom } = useReactFlow();
  const [zoomPct, setZoomPct] = useState(85);
  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<Node>([]);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const userAdjustedViewportRef = useRef(false);
  const hasInitialFitRef = useRef(false);

  const runAutoFit = useCallback(
    (duration = 0) => {
      window.requestAnimationFrame(() => {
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
    if (!hasInitialFitRef.current && rfNodes.length > 0) {
      hasInitialFitRef.current = true;
      const timer = window.setTimeout(() => runAutoFit(0), 60);
      return () => window.clearTimeout(timer);
    }
  }, [rfNodes.length, runAutoFit]);

  useEffect(() => {
    userAdjustedViewportRef.current = false;
    const timer = window.setTimeout(() => runAutoFit(220), 60);
    return () => window.clearTimeout(timer);
  }, [config.mode, runAutoFit]);

  useEffect(() => {
    const el = canvasWrapperRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let frameId = 0;
    const observer = new ResizeObserver(() => {
      if (userAdjustedViewportRef.current) return;
      window.cancelAnimationFrame(frameId);
      frameId = window.requestAnimationFrame(() => runAutoFit(0));
    });
    observer.observe(el);
    return () => {
      window.cancelAnimationFrame(frameId);
      observer.disconnect();
    };
  }, [runAutoFit]);

  useEffect(() => {
    setRfNodes(
      config.nodes.map((node) => {
        const isAddOpen = addMenuNodeId === node.id;
        return node.kind === 'start'
          ? {
              id: node.id,
              type: 'startNode',
              position: { x: node.x, y: node.y },
              data: { label: node.title },
              draggable: true,
            }
          : {
              id: node.id,
              type: 'flowStepNode',
              position: { x: node.x, y: node.y },
              zIndex: isAddOpen ? 60 : selectedNodeId === node.id ? 20 : 1,
              data: {
                flowNode: node,
                isSelected: selectedNodeId === node.id,
                isHighlighted: highlightedNodeId === node.id,
                isAddMenuOpen: isAddOpen,
                hasMissingEdgeFromHere: config.edges.some(
                  (ed) => ed.from === node.id && isEdgeMissingCondition(ed)
                ),
                onSelect: onSelectNode,
                onToggleAddMenu,
                onCloseAddMenu,
                onCreatePrearmadoChild,
                onCreateCustomChild,
              },
              draggable: true,
            };
      })
    );
  }, [
    config.nodes,
    config.edges,
    selectedNodeId,
    highlightedNodeId,
    addMenuNodeId,
    onSelectNode,
    onToggleAddMenu,
    onCloseAddMenu,
    onCreatePrearmadoChild,
    onCreateCustomChild,
    setRfNodes,
  ]);

  useEffect(() => {
    setRfEdges(
      config.edges.map((edge) => ({
        id: edge.id,
        source: edge.from,
        target: edge.to,
        type: 'conditionEdge',
        data: {
          edge,
          isSelected: selectedEdgeId === edge.id,
          onEdit: onEditEdge,
          onInsertMiddle: onInsertMiddleNode,
          onDelete: onDeleteEdge,
        },
      }))
    );
  }, [config.edges, selectedEdgeId, onEditEdge, onInsertMiddleNode, onDeleteEdge, setRfEdges]);

  const onNodeDragStop: OnNodeDrag = useCallback(
    (_event, draggedNode) => {
      const updated = config.nodes.map((n) =>
        n.id === draggedNode.id
          ? { ...n, x: Math.round(draggedNode.position.x), y: Math.round(draggedNode.position.y) }
          : n
      );
      onNodesPositionCommit(updated);
    },
    [config.nodes, onNodesPositionCommit]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target || connection.source === connection.target) return;
      onConnectNodes(connection.source, connection.target);
    },
    [onConnectNodes]
  );

  return (
    <div ref={canvasWrapperRef} className="relative w-full h-full bg-[#f5f6f8]" onClick={onCloseAddMenu}>
      <ReactFlow
        nodes={rfNodes}
        edges={rfEdges}
        nodeTypes={FLOW_NODE_TYPES}
        edgeTypes={FLOW_EDGE_TYPES}
        connectionLineComponent={CustomDashedConnectionLine}
        onNodesChange={onNodesChange}
        onNodeDragStop={onNodeDragStop}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        fitView
        fitViewOptions={{ padding: FLOW_FIT_PADDING, maxZoom: 0.92 }}
        minZoom={0.3}
        maxZoom={1.5}
        onMoveEnd={(event, viewport) => {
          if (event) userAdjustedViewportRef.current = true;
          setZoomPct(Math.round(viewport.zoom * 100));
        }}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1.1} color="#cbd5e1" />

        <Panel position="top-left" className="!m-3 flex flex-col gap-2">
          <div className="inline-flex items-center gap-0.5 rounded-2xl bg-white border border-slate-200/90 shadow-md px-2 py-1.5 text-[12.5px]">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title="Deshacer"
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
              title="Rehacer"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 14l5-5-5-5" />
                <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
              </svg>
            </button>

            <div className="w-px h-4 bg-slate-200 mx-1" />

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
            <span className="px-1.5 text-[12.5px] font-semibold text-slate-800 tabular-nums min-w-[42px] text-center">
              {zoomPct}%
            </span>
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

            <div className="w-px h-4 bg-slate-200 mx-1" />

            <button
              type="button"
              onClick={() => {
                userAdjustedViewportRef.current = false;
                runAutoFit(250);
              }}
              title="Ajustar vista"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
              </svg>
            </button>

            <button
              type="button"
              onClick={() => {
                userAdjustedViewportRef.current = false;
                onAutoLayout();
                window.setTimeout(() => runAutoFit(250), 60);
              }}
              title="Organizar jerarquía"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="9" y="3" width="6" height="4" rx="1" />
                <rect x="3" y="17" width="6" height="4" rx="1" />
                <rect x="15" y="17" width="6" height="4" rx="1" />
                <path d="M12 7v5M6 17v-3a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v3" />
              </svg>
            </button>

            <button
              type="button"
              onClick={onAddNode}
              title="Agregar nuevo paso"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#ecfdf5] text-[#164e43] text-[12px] font-semibold hover:bg-[#d1fae5] cursor-pointer ml-0.5"
            >
              <IoAddOutline className="w-3.5 h-3.5" />
              <span>Paso</span>
            </button>

            <div className="w-px h-4 bg-slate-200 mx-1" />

            <button
              type="button"
              onClick={onDeleteSelectedOrReset}
              title={selectedNodeId ? 'Eliminar paso seleccionado' : 'Descartar cambios'}
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
            >
              <IoTrashOutline className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenGuide}
            className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-slate-200/90 shadow-sm text-[12px] font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            <IoHelpCircleOutline className="w-4 h-4 text-slate-500" />
            <span>Ver la guía</span>
          </button>
        </Panel>
      </ReactFlow>
    </div>
  );
};

export const AgenteFlujosView: React.FC<SharedSellerSubViewProps> = ({
  settings,
  products = [],
}) => {
  const [config, setConfig] = useState<SellerFlowsConfig>(
    () =>
      loadWorkspaceConfig(settings.username, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.whatsappNumber,
        country: settings.country,
      }).flows
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [highlightedNodeId, setHighlightedNodeId] = useState<string | null>(null);
  const [addMenuNodeId, setAddMenuNodeId] = useState<string | null>(null);
  const [hasUnsaved, setHasUnsaved] = useState<boolean>(
    () =>
      loadWorkspaceConfig(settings.username).sellerOverview.hasUnpublishedDraft ?? true
  );
  const [savedNowTick, setSavedNowTick] = useState(true);
  const [undoStack, setUndoStack] = useState<SellerFlowsConfig[]>([]);
  const [redoStack, setRedoStack] = useState<SellerFlowsConfig[]>([]);
  const [guideOpen, setGuideOpen] = useState(false);
  const [tutorialsOpen, setTutorialsOpen] = useState(false);
  const [noticesOpen, setNoticesOpen] = useState(false);
  const [nodeMenuOpen, setNodeMenuOpen] = useState(false);
  const [edgeMenuOpen, setEdgeMenuOpen] = useState(false);
  const [conditionDropdownOpen, setConditionDropdownOpen] = useState(false);
  const [isNodeDrawerWide, setIsNodeDrawerWide] = useState(false);
  const [openHelpTooltip, setOpenHelpTooltip] = useState<string | null>(null);
  const [topMenuOpen, setTopMenuOpen] = useState(false);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [analyzeReport, setAnalyzeReport] = useState<string[] | null>(null);
  const [recordingAudio, setRecordingAudio] = useState(false);
  const [newSlotText, setNewSlotText] = useState('');
  const [showSlotInput, setShowSlotInput] = useState(false);

  // Copiloto UI state
  const [copilotInput, setCopilotInput] = useState('');
  const [isCopilotTyping, setIsCopilotTyping] = useState(false);
  const [copilotAuthOpen, setCopilotAuthOpen] = useState(false);
  const [copilotHistoryOpen, setCopilotHistoryOpen] = useState(false);
  const [showTestChip, setShowTestChip] = useState(true);
  const [copilotHistory, setCopilotHistory] = useState<
    Array<{
      id: string;
      role: 'user' | 'maya';
      text: string;
      time: string;
      isError?: boolean;
      appliedSummary?: string;
      pendingOperations?: FlowCopilotOperation[];
    }>
  >([]);

  // Live Chat simulator state
  const [simInput, setSimInput] = useState('');
  const [isSimTyping, setIsSimTyping] = useState(false);
  const [simTestMode, setSimTestMode] = useState<'borrador' | 'publicado'>('borrador');
  const [simConvState, setSimConvState] = useState<AgentConversationState>({
    currentNodeId: 'saludo',
    turnCount: 0,
    collectedData: {},
  });
  const [activeFlowLabel, setActiveFlowLabel] = useState<string>('Saludo');
  const initialGreetingMsg = config.nodes.find((n) => n.id === 'saludo')?.messages?.[0]?.trim();
  const [simMessages, setSimMessages] = useState<
    Array<{ id: string; sender: 'user' | 'bot'; text: string; time: string; stepTitle?: string; sources?: string[] }>
  >(() =>
    initialGreetingMsg
      ? [
          {
            id: 'm1',
            sender: 'bot',
            text: initialGreetingMsg,
            time: '09:50',
            stepTitle: 'Saludo',
          },
        ]
      : []
  );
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
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [simMessages, isSimTyping]);

  useEffect(() => {
    copilotEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [copilotHistory]);

  const updateFlows = useCallback(
    (updater: (prev: SellerFlowsConfig) => SellerFlowsConfig, pushUndo = true) => {
      setConfig((prev) => {
        if (pushUndo) {
          setUndoStack((h) => [...h.slice(-14), prev]);
          setRedoStack([]);
        }
        const next = updater(prev);
        saveWorkspaceConfigSection(settings.username, 'flows', next);
        return next;
      });
      if (pushUndo) {
        markSellerDraftDirty(settings.username, true);
        setHasUnsaved(true);
        setSavedNowTick(true);
      }
    },
    [settings.username]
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

  const noticesList = useMemo(() => {
    const items: Array<{ label: string; nodeId?: string; edgeId?: string }> = [];
    config.edges.forEach((ed) => {
      if (isEdgeMissingCondition(ed)) {
        const fromTitle = config.nodes.find((n) => n.id === ed.from)?.title || 'Paso';
        const toTitle = config.nodes.find((n) => n.id === ed.to)?.title || 'Paso';
        items.push({
          label: `Ruta "${fromTitle} → ${toTitle}": falta definir cuándo se activa.`,
          edgeId: ed.id,
        });
      }
    });
    config.nodes.forEach((n) => {
      if (n.kind !== 'start' && n.kind !== 'greeting' && !n.prompt?.trim()) {
        items.push({
          label: `Paso "${n.title}" aún no tiene objetivo configurado.`,
          nodeId: n.id,
        });
      }
      if (!n.active && n.kind !== 'start') {
        items.push({
          label: `El paso "${n.title}" está desactivado temporalmente.`,
          nodeId: n.id,
        });
      }
    });
    if (hasUnsaved) {
      items.push({ label: 'Los cambios del borrador aún no están publicados para clientes.' });
    }
    return items;
  }, [config.nodes, config.edges, hasUnsaved]);

  const handlePublish = async () => {
    const stamp = new Date().toISOString();
    updateFlows((prev) => ({ ...prev, lastPublishedAt: stamp }), false);
    const ok = await publishAgentSnapshot(settings.username, stamp, settings.id);
    setHasUnsaved(false);
    setSavedNowTick(true);
    notifyAction(
      ok
        ? 'Flujos y reglas publicados en vivo'
        : 'Flujo guardado localmente (reintenta publicar al reconectar)',
      ok ? 'success' : 'info'
    );
  };

  const handleUndo = () => {
    setUndoStack((h) => {
      if (h.length === 0) return h;
      const last = h[h.length - 1];
      setRedoStack((r) => [...r, config]);
      setConfig(last);
      saveWorkspaceConfigSection(settings.username, 'flows', last);
      return h.slice(0, -1);
    });
  };

  const handleRedo = () => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const next = r[r.length - 1];
      setUndoStack((u) => [...u, config]);
      setConfig(next);
      saveWorkspaceConfigSection(settings.username, 'flows', next);
      return r.slice(0, -1);
    });
  };

  const handleAutoLayout = () => {
    updateFlows((prev) => {
      const startNodes = prev.nodes.filter((n) => n.kind === 'start');
      const greetingNodes = prev.nodes.filter((n) => n.kind === 'greeting');
      const otherNodes = prev.nodes.filter((n) => n.kind !== 'start' && n.kind !== 'greeting');
      const arranged: FlowNodeItem[] = [];

      startNodes.forEach((n, idx) => arranged.push({ ...n, x: 340 + idx * 180, y: 24 }));
      greetingNodes.forEach((n, idx) => arranged.push({ ...n, x: 255 + idx * 320, y: 112 }));
      otherNodes.forEach((n, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        arranged.push({
          ...n,
          x: col === 0 ? 70 : 450,
          y: 310 + row * 235,
        });
      });

      return { ...prev, nodes: arranged };
    });
    notifyAction('Jerarquía del flujo organizada', 'info');
  };

  const handleSelectNode = useCallback((id: string) => {
    setSelectedEdgeId(null);
    setAddMenuNodeId(null);
    setNodeMenuOpen(false);
    setSelectedNodeId(id);
  }, []);

  const handleEditEdge = useCallback((edgeId: string) => {
    setSelectedNodeId(null);
    setAddMenuNodeId(null);
    setEdgeMenuOpen(false);
    setConditionDropdownOpen(false);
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
        sendMode: 'texto',
        messages: [...preset.messages],
        dataSlots: [...preset.dataSlots],
        mediaItems: [],
      };
      const newEdge: FlowEdgeItem = {
        id: `edge-${Date.now()}`,
        from: parentId,
        to: newId,
        condition: preset.defaultCondition,
        conditionType: 'ai_conversation',
      };
      updateFlows((prev) => ({
        ...prev,
        nodes: [...prev.nodes, newNode],
        edges: [...prev.edges, newEdge],
      }));
      setAddMenuNodeId(null);
      setSelectedEdgeId(null);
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
        condition: '',
        conditionType: 'ai_conversation',
      };
      updateFlows((prev) => ({
        ...prev,
        nodes: [...prev.nodes, newNode],
        edges: [...prev.edges, newEdge],
      }));
      setAddMenuNodeId(null);
      setSelectedNodeId(null);
      setSelectedEdgeId(edgeId);
      notifyAction(`Flujo "${customTitle}" creado — define cuándo pasa la ruta`, 'info');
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
      };
      const midToTarget: FlowEdgeItem = {
        id: `edge-${Date.now()}-b`,
        from: midId,
        to: targetEdge.to,
        condition: '',
        conditionType: 'ai_conversation',
      };

      updateFlows((prev) => ({
        ...prev,
        nodes: [...prev.nodes, midNode],
        edges: [...prev.edges.filter((e) => e.id !== edgeId), edgeToMid, midToTarget],
      }));
      setSelectedEdgeId(null);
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

  const handleAddCustomNode = () => {
    const id = `flow-${Date.now()}`;
    const edgeId = `edge-${Date.now() + 1}`;
    const newNode: FlowNodeItem = {
      id,
      kind: 'flow',
      title: 'Nuevo paso',
      subtitle: 'Flujo',
      categoryBadge: 'Flujo',
      iconKind: 'sparkle',
      accessibleFromAnywhere: false,
      prompt: '',
      stepsInstructions: '',
      additionalInstructions: '',
      active: true,
      x: 420,
      y: 520,
      sendMode: 'texto',
      messages: [],
      dataSlots: [],
      mediaItems: [],
    };
    const newEdge: FlowEdgeItem = {
      id: edgeId,
      from: 'asesoria',
      to: id,
      condition: '',
      conditionType: 'ai_conversation',
    };
    updateFlows((prev) => ({
      ...prev,
      nodes: [...prev.nodes, newNode],
      edges: [...prev.edges, newEdge],
    }));
    setSelectedEdgeId(null);
    setSelectedNodeId(id);
    notifyAction('Paso añadido al flujo', 'success');
  };

  const handleDeleteSelectedOrReset = () => {
    if (selectedNodeId && selectedNodeId !== 'start') {
      updateFlows((prev) => ({
        ...prev,
        nodes: prev.nodes.filter((n) => n.id !== selectedNodeId),
        edges: prev.edges.filter((e) => e.from !== selectedNodeId && e.to !== selectedNodeId),
      }));
      setSelectedNodeId(null);
      notifyAction('Paso eliminado del flujo');
      return;
    }
    if (selectedEdgeId) {
      handleDeleteEdge(selectedEdgeId);
      return;
    }
    setDiscardConfirmOpen(true);
  };

  const handleDiscardAll = () => {
    const resetCfg: SellerFlowsConfig = {
      ...config,
      nodes: DEFAULT_FLOW_NODES,
      edges: DEFAULT_FLOW_EDGES,
    };
    setConfig(resetCfg);
    saveWorkspaceConfigSection(settings.username, 'flows', resetCfg);
    setHasUnsaved(false);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setDiscardConfirmOpen(false);
    notifyAction('Cambios descartados al flujo base');
  };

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

      const botText = apiRes.replyText?.trim()
        ? apiRes.replyText
        : apiRes.skippedAsPersonal
          ? '(Sin respuesta automática: mensaje detectado como conversación personal)'
          : '(La IA no devolvió texto para este turno)';

      setSimMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now() + 1}`,
          sender: 'bot',
          text: botText,
          time: timeStr,
          stepTitle: apiRes.skippedAsPersonal ? 'Filtro anti-spam' : nextStepTitle,
          sources: apiRes.matchedSources,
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
          dataSlots: [],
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
              condition: op.edgeCondition?.trim() || `Si · El cliente consulta por ${newNode.title}`,
              conditionType: op.edgeConditionType || 'ai_conversation',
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

  const handleSendCopilot = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = copilotInput.trim();
    if (!prompt || isCopilotTyping) return;
    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const autoApplied = Boolean(config.copilotAutoApply);
    setCopilotInput('');
    setIsCopilotTyping(true);

    const recentForApi = copilotHistory.slice(-6).map((h) => ({
      role: h.role === 'user' ? 'user' : 'assistant',
      text: h.text,
    }));

    setCopilotHistory((prev) => [
      ...prev,
      { id: `cu-${Date.now()}`, role: 'user', text: prompt, time: timeStr },
    ]);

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
      },
      settings.username,
      settings.id
    );

    setIsCopilotTyping(false);

    if (!apiRes.success) {
      setCopilotHistory((prev) => [
        ...prev,
        {
          id: `cm-${Date.now() + 1}`,
          role: 'maya',
          text:
            apiRes.error || 'La IA no pudo procesar tu instrucción en este momento.',
          time: timeStr,
          isError: true,
        },
      ]);
      return;
    }

    const ops = Array.isArray(apiRes.operations) ? apiRes.operations : [];
    const replyText = apiRes.replyText || 'Propuesta generada.';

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
      setCopilotHistory((prev) => [
        ...prev,
        {
          id: `cm-${Date.now() + 1}`,
          role: 'maya',
          text: replyText,
          time: timeStr,
          appliedSummary: computedSummary,
        },
      ]);
      return;
    }

    setCopilotHistory((prev) => [
      ...prev,
      {
        id: `cm-${Date.now() + 1}`,
        role: 'maya',
        text: replyText,
        time: timeStr,
        pendingOperations: ops.length > 0 ? ops : undefined,
      },
    ]);
  };

  const renderConditionTypeLabel = (type?: FlowConditionType) => {
    if (type === 'all_instructions') return 'Cuando el agente cumple todas las instrucciones del paso';
    if (type === 'structured_conditions')
      return 'Cuando se cumplen ciertas condiciones (datos, acciones, valores)';
    return 'El vendedor decide en base a la conversación';
  };

  const sourceExposesConditions = Boolean(
    edgeSourceNode &&
      (edgeSourceNode.dataSlots.length > 0 ||
        edgeSourceNode.prompt?.trim() ||
        edgeSourceNode.stepsInstructions?.trim())
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
      {/* Top Bar */}
      <div className="px-3 sm:px-4 py-2 border-b border-slate-200/80 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-[12.5px] font-medium text-slate-500">Modo</span>
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/60">
            {(
              [
                ['copiloto', 'Copiloto'],
                ['chat', 'Chat'],
                ['flujo', 'Flujo'],
              ] as Array<[FlowCanvasMode, string]>
            ).map(([mId, label]) => {
              const active = config.mode === mId;
              return (
                <button
                  key={mId}
                  type="button"
                  onClick={() => updateFlows((p) => ({ ...p, mode: mId }), false)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[12.5px] font-semibold transition-all cursor-pointer ${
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[12.5px] font-medium text-slate-800 cursor-pointer"
          >
            <IoSchoolOutline className="w-3.5 h-3.5 text-[#164e43]" />
            <span>Tutoriales</span>
            <span className="text-[11px] font-semibold text-slate-500 tabular-nums">1</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 relative">
          <button
            type="button"
            onClick={() => setNoticesOpen((v) => !v)}
            className="px-3 py-1 rounded-full bg-amber-50 border border-amber-200/80 text-amber-800 text-[12px] font-semibold cursor-pointer tabular-nums hover:bg-amber-100/70 transition-colors"
          >
            {noticesList.length} {noticesList.length === 1 ? 'aviso' : 'avisos'}
          </button>

          {noticesOpen && (
            <div className="absolute right-0 top-10 z-40 w-80 rounded-2xl border border-slate-200 bg-white shadow-2xl p-3 space-y-2 animate-scale-in">
              <div className="flex items-center justify-between px-1">
                <p className="text-[12.5px] font-bold text-slate-900">Avisos del flujo</p>
                <button
                  type="button"
                  onClick={() => setNoticesOpen(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </button>
              </div>
              {noticesList.map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setNoticesOpen(false);
                    if (item.edgeId) handleEditEdge(item.edgeId);
                    else if (item.nodeId) handleSelectNode(item.nodeId);
                  }}
                  className="w-full text-left text-[12px] text-amber-950 bg-amber-50/80 hover:bg-amber-100/80 border border-amber-200/60 rounded-xl px-3 py-2 cursor-pointer transition-colors"
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

          {savedNowTick && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ecfdf5] border border-[#bbf7d0] text-[#15803d] text-[12px] font-medium">
              <IoCheckmarkCircleOutline className="w-3.5 h-3.5 shrink-0" />
              <span>Guardado ahora</span>
            </span>
          )}

          <span className="inline-flex items-center gap-1.5 text-[12px] text-slate-500 px-1.5">
            <span className={`w-2 h-2 rounded-full ${hasUnsaved ? 'bg-amber-500' : 'bg-emerald-500'}`} />
            <span>{hasUnsaved ? 'Cambios sin publicar' : 'Publicado'}</span>
          </span>

          <button
            type="button"
            onClick={() => {
              const missingEdges = config.edges.filter(isEdgeMissingCondition).length;
              const emptyNodes = config.nodes.filter(
                (n) => n.kind !== 'start' && n.kind !== 'greeting' && !n.prompt?.trim()
              ).length;
              setAnalyzeReport([
                `Pasos activos: ${config.nodes.filter((n) => n.active && n.kind !== 'start').length} de ${
                  config.nodes.filter((n) => n.kind !== 'start').length
                }`,
                missingEdges > 0
                  ? `⚠ ${missingEdges} ruta(s) sin condición definida ("falta definir cuándo").`
                  : '✓ Todas las rutas tienen condición configurada.',
                emptyNodes > 0
                  ? `⚠ ${emptyNodes} paso(s) aún no tienen objetivo definido.`
                  : '✓ Todos los pasos cuentan con objetivo definido.',
                'Sin bucles infinitos bloqueantes detectados.',
              ]);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[12.5px] font-semibold text-slate-800 cursor-pointer"
          >
            <IoSparklesOutline className="w-3.5 h-3.5 text-[#164e43]" />
            <span>Analizar</span>
          </button>

          <button
            type="button"
            onClick={handlePublish}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[12.5px] font-semibold shadow-2xs cursor-pointer"
          >
            <IoCloudUploadOutline className="w-3.5 h-3.5" />
            <span>Publicar</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setTopMenuOpen((v) => !v)}
              className="w-8 h-8 rounded-xl border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              <IoEllipsisVerticalOutline className="w-4 h-4" />
            </button>
            {topMenuOpen && (
              <div className="absolute right-0 top-10 z-30 w-52 rounded-xl border border-slate-200 bg-white shadow-xl py-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setTopMenuOpen(false);
                    handleAddCustomNode();
                  }}
                  className="w-full text-left px-3.5 py-2 text-[12.5px] text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  + Agregar paso de flujo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTopMenuOpen(false);
                    setDiscardConfirmOpen(true);
                  }}
                  className="w-full text-left px-3.5 py-2 text-[12.5px] text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  Descartar cambios
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden relative">
        {/* Left Split Pane for Copiloto */}
        {config.mode === 'copiloto' && (
          <div className="w-full lg:w-[40%] xl:w-[38%] h-[46%] lg:h-full border-b lg:border-b-0 lg:border-r border-slate-200/90 bg-white flex flex-col min-h-0 overflow-hidden shrink-0">
            <div className="px-4 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[12.5px] relative shrink-0">
              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[10.5px] font-bold tracking-wide">
                BETA
              </span>
              <div className="flex items-center gap-3.5 text-slate-700 font-medium">
                <button
                  type="button"
                  onClick={() => {
                    setCopilotHistory([
                      {
                        id: `reset-${Date.now()}`,
                        role: 'maya',
                        text: 'Nueva sesión iniciada. Dime qué cambio quieres probar en tu flujo.',
                        time: 'Ahora',
                      },
                    ]);
                  }}
                  className="inline-flex items-center gap-1 hover:text-[#164e43] cursor-pointer"
                >
                  <IoAddOutline className="w-4 h-4" />
                  <span>Nueva conversación</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCopilotHistoryOpen((v) => !v)}
                  className="inline-flex items-center gap-1 hover:text-[#164e43] cursor-pointer"
                >
                  <IoTimeOutline className="w-3.5 h-3.5" />
                  <span>Historial</span>
                </button>

                <button
                  type="button"
                  onClick={() => openGlobalFeedbackModal()}
                  className="inline-flex items-center gap-1 hover:text-[#164e43] cursor-pointer"
                >
                  <IoStarOutline className="w-3.5 h-3.5" />
                  <span>Dar mi opinión</span>
                </button>
              </div>

              {copilotHistoryOpen && (
                <div className="absolute right-3 top-10 z-30 w-60 rounded-xl border border-slate-200 bg-white shadow-xl p-2 space-y-1 text-[12px]">
                  <p className="px-2 py-1 font-bold text-slate-900">Conversaciones recientes</p>
                  <button
                    type="button"
                    onClick={() => setCopilotHistoryOpen(false)}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg bg-[#ecfdf5] text-[#164e43] font-medium cursor-pointer"
                  >
                    Sesión actual ({copilotHistory.length} mensajes)
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-3 bg-white">
              {copilotHistory.length === 0 && (
                <div className="py-10 text-center space-y-2 px-4">
                  <p className="text-[13px] font-semibold text-slate-800">
                    Copiloto IA para Flujos y Reglas
                  </p>
                  <p className="text-[12px] text-slate-500">
                    Pídele a la IA agregar pasos, actualizar mensajes o conectar reglas comerciales en tu flujo.
                  </p>
                </div>
              )}
              {copilotHistory.map((item) => (
                <div
                  key={item.id}
                  className={`flex ${item.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-[13px] leading-relaxed ${
                      item.role === 'user'
                        ? 'bg-slate-100 text-slate-900'
                        : item.isError
                          ? 'bg-red-50 text-red-800 border border-red-200 shadow-2xs'
                          : 'bg-white text-slate-800 border border-slate-200/80 shadow-2xs'
                    }`}
                  >
                    <p className="whitespace-pre-line">{item.text}</p>
                    {item.appliedSummary && (
                      <p className="mt-1.5 text-[11.5px] font-semibold text-[#164e43]">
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
                          notifyAction('Cambio aplicado al borrador del flujo', 'success');
                        }}
                        className="mt-2 px-3 py-1 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-[11.5px] font-semibold cursor-pointer"
                      >
                        Aplicar al flujo
                      </button>
                    )}
                    <div className="mt-1.5 flex items-center justify-between gap-3 text-[10.5px] text-slate-400">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(item.text).catch(() => {});
                          notifyAction('Mensaje copiado');
                        }}
                        className="hover:text-slate-600 cursor-pointer"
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
                  <div className="px-4 py-2.5 rounded-2xl bg-white border border-slate-200/80 shadow-2xs flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" />
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce [animation-delay:0.15s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce [animation-delay:0.3s]" />
                  </div>
                </div>
              )}
              <div ref={copilotEndRef} />
            </div>

            <div className="p-3 border-t border-slate-100 bg-white space-y-2 relative shrink-0">
              {showTestChip && (
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-50 border border-slate-200/80 text-[12px] font-medium text-slate-600">
                    <button
                      type="button"
                      onClick={() => updateFlows((p) => ({ ...p, mode: 'chat' }), false)}
                      className="hover:text-[#164e43] cursor-pointer"
                    >
                      + Chat de prueba
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowTestChip(false)}
                      aria-label="Ocultar acceso rápido"
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <IoCloseOutline className="w-3.5 h-3.5" />
                    </button>
                  </span>
                </div>
              )}

              {copilotAuthOpen && (
                <div className="absolute left-3 bottom-16 z-30 w-72 rounded-2xl bg-white border border-slate-200 shadow-2xl p-4 space-y-2.5 animate-scale-in">
                  <p className="text-[12.5px] font-semibold text-slate-700">
                    Autorizaciones (24 h)
                  </p>
                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(config.copilotAutoApply)}
                      onChange={(e) =>
                        updateFlows(
                          (prev) => ({ ...prev, copilotAutoApply: e.target.checked }),
                          false
                        )
                      }
                      className="mt-0.5 w-4 h-4 rounded accent-[#164e43] cursor-pointer"
                    />
                    <div>
                      <p className="text-[13px] font-semibold text-slate-900">
                        Aplicar cambios automáticamente
                      </p>
                      <p className="text-[12px] text-slate-500 leading-snug mt-0.5">
                        Maya aplica al borrador cada revisión completa que termine
                      </p>
                    </div>
                  </label>
                </div>
              )}

              <form onSubmit={handleSendCopilot} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCopilotAuthOpen((v) => !v)}
                  aria-label="Autorizaciones de Maya"
                  className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                    copilotAuthOpen
                      ? 'bg-[#ecfdf5] text-[#164e43]'
                      : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  <IoEllipsisHorizontal className="w-4 h-4" />
                </button>

                <div className="flex-1 flex items-center gap-2 px-3.5 py-2 rounded-full border border-slate-200/90 bg-white focus-within:border-[#164e43]">
                  <IoSparklesOutline className="w-4 h-4 text-[#164e43] shrink-0" />
                  <input
                    type="text"
                    value={copilotInput}
                    onChange={(e) => setCopilotInput(e.target.value)}
                    placeholder="¡Pregúntale algo a Maya!"
                    className="flex-1 bg-transparent text-[13px] text-slate-900 outline-none placeholder:text-slate-400"
                  />
                </div>

                <button
                  type="submit"
                  aria-label={copilotInput.trim() ? 'Enviar a Maya' : 'Dictar por voz'}
                  className="w-9 h-9 rounded-full bg-slate-900 hover:bg-[#164e43] text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                >
                  {copilotInput.trim() ? (
                    <IoSend className="w-4 h-4" />
                  ) : (
                    <IoMicOutline className="w-4 h-4" />
                  )}
                </button>
              </form>
            </div>
          </div>
        )}

        {/* Left Split Pane for Live Chat Mode */}
        {config.mode === 'chat' && (
          <div className="w-full lg:w-[40%] xl:w-[38%] h-[46%] lg:h-full border-b lg:border-b-0 lg:border-r border-slate-200/90 bg-white flex flex-col min-h-0 overflow-hidden shrink-0">
            <div className="px-4 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[12px] shrink-0">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setHighlightedNodeId('saludo');
                    setActiveFlowLabel('Saludo');
                    setSimConvState({ currentNodeId: 'saludo', turnCount: 0, collectedData: {} });
                    const configuredGreeting = config.nodes
                      .find((n) => n.id === 'saludo')
                      ?.messages?.[0]
                      ?.trim();
                    setSimMessages(
                      configuredGreeting
                        ? [
                            {
                              id: `reset-${Date.now()}`,
                              sender: 'bot',
                              text: configuredGreeting,
                              time: '09:50',
                              stepTitle: 'Saludo',
                            },
                          ]
                        : []
                    );
                  }}
                  className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-[#164e43] cursor-pointer"
                >
                  <IoAddOutline className="w-4 h-4" />
                  <span>Nueva</span>
                </button>
                <div className="inline-flex items-center p-0.5 rounded-full bg-slate-100 border border-slate-200/70">
                  {(['borrador', 'publicado'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setSimTestMode(m)}
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize cursor-pointer transition-colors ${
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

            <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-3 bg-slate-50/40">
              {simMessages.length === 0 && !isSimTyping && (
                <div className="py-10 text-center space-y-2 px-4">
                  <p className="text-[13px] font-semibold text-slate-700">
                    Simulador en vivo con tu Agente AI
                  </p>
                  <p className="text-[12px] text-slate-500">
                    Escribe como un cliente para probar las respuestas reales según tu Personalidad, Mensajes y Flujos.
                  </p>
                </div>
              )}
              {simMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-[13px] shadow-2xs whitespace-pre-line ${
                      msg.sender === 'user'
                        ? 'bg-[#164e43] text-white'
                        : 'bg-white border border-slate-200/80 text-slate-800'
                    }`}
                  >
                    <p className="leading-snug">{msg.text}</p>
                    {msg.sender === 'bot' && msg.sources && msg.sources.length > 0 && (
                      <p className="mt-1.5 text-[10.5px] text-slate-400">
                        Fuentes: {msg.sources.join(' · ')}
                      </p>
                    )}
                    <div
                      className={`mt-1 flex items-center justify-between gap-3 text-[10.5px] ${
                        msg.sender === 'user' ? 'text-emerald-100' : 'text-slate-400'
                      }`}
                    >
                      {msg.stepTitle ? (
                        <span className="text-[10.5px] text-[#164e43] font-medium">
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
                          className="hover:opacity-80 cursor-pointer"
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
                  <div className="px-4 py-2.5 rounded-2xl bg-white border border-slate-200/80 shadow-2xs flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" />
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce [animation-delay:0.15s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce [animation-delay:0.3s]" />
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <form onSubmit={handleSendSimMessage} className="p-2.5 sm:p-3 border-t border-slate-200 bg-white flex gap-2 shrink-0">
              <input
                type="text"
                value={simInput}
                onChange={(e) => setSimInput(e.target.value)}
                placeholder="Prueba preguntando por productos, pagos o envíos..."
                className="flex-1 px-4 py-2 rounded-full border border-slate-200 bg-slate-50 text-[13px] outline-none focus:border-[#164e43] focus:bg-white"
              />
              <button
                type="submit"
                className="w-9 h-9 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                <IoPaperPlaneOutline className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}

        {/* Right Interactive React Flow Canvas */}
        <div className="flex-1 min-h-0 min-w-0 relative overflow-hidden">
          <ReactFlowProvider>
            <FlowCanvasInner
              config={config}
              selectedNodeId={selectedNodeId}
              selectedEdgeId={selectedEdgeId}
              highlightedNodeId={highlightedNodeId}
              addMenuNodeId={addMenuNodeId}
              canUndo={undoStack.length > 0}
              canRedo={redoStack.length > 0}
              onSelectNode={handleSelectNode}
              onToggleAddMenu={(id) =>
                setAddMenuNodeId((prev) => (prev === id ? null : id))
              }
              onCloseAddMenu={() => setAddMenuNodeId(null)}
              onCreatePrearmadoChild={handleCreatePrearmadoChild}
              onCreateCustomChild={handleCreateCustomChild}
              onEditEdge={handleEditEdge}
              onInsertMiddleNode={handleInsertMiddleNode}
              onDeleteEdge={handleDeleteEdge}
              onNodesPositionCommit={(nodes) =>
                updateFlows((prev) => ({ ...prev, nodes }), true)
              }
              onConnectNodes={(source, target) => {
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
              }}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onAutoLayout={handleAutoLayout}
              onAddNode={handleAddCustomNode}
              onDeleteSelectedOrReset={handleDeleteSelectedOrReset}
              onOpenGuide={() => setGuideOpen(true)}
            />
          </ReactFlowProvider>

          {/* ================================================================
              RIGHT SLIDE-OVER DRAWER 1: ROUTE / EDGE INSPECTOR
              (Matches screenshots eabef2a8, 0187c362, e436cc65, a569282d, 93f2ed6d, d78f953c)
             ================================================================ */}
          {editingEdge && (
            <div className="fixed md:absolute top-0 right-0 bottom-0 z-40 w-full max-w-[400px] bg-white border-l border-slate-200 shadow-2xl flex flex-col animate-fade-in">
              <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-[15.5px] font-bold text-slate-900 truncate">
                    {edgeSourceNode?.title || 'Flujo'}
                  </h3>
                  <p className="text-[12.5px] text-slate-500 truncate">
                    {edgeSourceNode?.title || 'Origen'} → {edgeTargetNode?.title || 'Destino'}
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
                          updateFlows((prev) => ({
                            ...prev,
                            edges: prev.edges.map((ed) =>
                              ed.id === editingEdge.id
                                ? { ...ed, from: ed.to, to: ed.from }
                                : ed
                            ),
                          }));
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
                          handleDeleteEdge(editingEdge.id);
                        }}
                        className="w-full text-left px-3 py-2 text-[12.5px] text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        Eliminar ruta
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedEdgeId(null);
                      setEdgeMenuOpen(false);
                      setConditionDropdownOpen(false);
                    }}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[12.5px] font-semibold cursor-pointer"
                  >
                    <IoCheckmarkOutline className="w-3.5 h-3.5" />
                    <span>Listo</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {isEdgeMissingCondition(editingEdge) && (
                  <div className="rounded-xl bg-[#fde68a]/70 border border-amber-300/80 px-3.5 py-3 flex items-start gap-2.5 text-[12.5px] text-[#78350f]">
                    <IoWarningOutline className="w-4 h-4 shrink-0 mt-0.5 text-[#92400e]" />
                    <span className="leading-snug">
                      Esta ruta no tiene condición, así que tu vendedor nunca la va a tomar. Escribe abajo cuándo debería pasar.
                    </span>
                  </div>
                )}

                {/* Hacia Dropdown */}
                <div>
                  <label className="block text-[12.5px] font-semibold text-slate-700 mb-1.5">
                    Hacia
                  </label>
                  <div className="relative">
                    <select
                      value={editingEdge.to}
                      onChange={(e) =>
                        updateFlows((prev) => ({
                          ...prev,
                          edges: prev.edges.map((ed) =>
                            ed.id === editingEdge.id ? { ...ed, to: e.target.value } : ed
                          ),
                        }))
                      }
                      className="w-full appearance-none px-3.5 py-2.5 pr-9 rounded-xl border border-slate-200 bg-white text-[13px] font-medium text-slate-900 outline-none focus:border-[#164e43] cursor-pointer"
                    >
                      {config.nodes
                        .filter((n) => n.kind !== 'start' && n.id !== editingEdge.from)
                        .map((node) => {
                          const hasDupTitle =
                            config.nodes.filter((x) => x.title === node.title).length > 1;
                          return (
                            <option key={node.id} value={node.id}>
                              {hasDupTitle ? `${node.title} (${node.id})` : node.title}
                            </option>
                          );
                        })}
                    </select>
                    <IoChevronDownOutline className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                {/* ¿Cuándo pasa esta ruta? Custom Dropdown */}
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
                    <span className="truncate">
                      {renderConditionTypeLabel(editingEdge.conditionType)}
                    </span>
                    <IoChevronDownOutline className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>

                  {conditionDropdownOpen && (
                    <div className="mt-1.5 rounded-xl border border-slate-200 bg-white shadow-xl py-1.5 z-30">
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
                        const selected =
                          (editingEdge.conditionType || 'ai_conversation') === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setConditionDropdownOpen(false);
                              updateFlows((prev) => ({
                                ...prev,
                                edges: prev.edges.map((ed) =>
                                  ed.id === editingEdge.id
                                    ? { ...ed, conditionType: opt.id }
                                    : ed
                                ),
                              }));
                            }}
                            className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-[12.5px] cursor-pointer transition-colors ${
                              selected
                                ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                                : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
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

                {/* Mode 1: AI decides based on conversation */}
                {(editingEdge.conditionType || 'ai_conversation') === 'ai_conversation' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <label className="text-[12.5px] font-semibold text-slate-800">Condición</label>
                      {!editingEdge.condition?.trim() && (
                        <span className="w-2 h-2 rounded-full bg-amber-600" />
                      )}
                    </div>
                    <textarea
                      rows={3}
                      value={editingEdge.condition}
                      onChange={(e) =>
                        updateFlows((prev) => ({
                          ...prev,
                          edges: prev.edges.map((ed) =>
                            ed.id === editingEdge.id ? { ...ed, condition: e.target.value } : ed
                          ),
                        }))
                      }
                      placeholder="cuando el cliente ya eligió qué comprar"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-[13px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43] resize-y"
                    />
                    {!editingEdge.condition?.trim() && (
                      <p className="text-[12px] text-[#92400e] leading-snug">
                        Esta ruta no tiene ni intención ni una condición automática, así que nunca se activará.
                      </p>
                    )}
                  </div>
                )}

                {/* Mode 2: All instructions completed */}
                {editingEdge.conditionType === 'all_instructions' && (
                  <div className="rounded-xl border border-[#bbf7d0] bg-[#ecfdf5]/60 p-3.5 text-[12.5px] text-[#164e43] leading-relaxed">
                    Maya avanzará automáticamente por esta ruta apenas complete todas las instrucciones definidas en{' '}
                    <strong>{edgeSourceNode?.title || 'el paso anterior'}</strong>.
                  </div>
                )}

                {/* Mode 3: Structured Conditions */}
                {editingEdge.conditionType === 'structured_conditions' && (
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[13px] font-bold text-slate-900">Condiciones</span>
                      {sourceExposesConditions && (
                        <button
                          type="button"
                          onClick={() => {
                            const newRule: FlowStructuredRule = {
                              id: `rule-${Date.now()}`,
                              field: edgeSourceNode?.dataSlots?.[0] || 'Mensaje del cliente',
                              operator: 'contains',
                              value: '',
                            };
                            updateFlows((prev) => ({
                              ...prev,
                              edges: prev.edges.map((ed) =>
                                ed.id === editingEdge.id
                                  ? {
                                      ...ed,
                                      structuredRules: [...(ed.structuredRules || []), newRule],
                                    }
                                  : ed
                              ),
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
                        {edgeSourceNode && edgeSourceNode.kind !== 'start' && (
                          <button
                            type="button"
                            onClick={() => handleSelectNode(edgeSourceNode.id)}
                            className="px-3 py-1.5 rounded-xl border border-slate-200 hover:border-[#164e43] text-[12px] font-semibold text-[#164e43] cursor-pointer"
                          >
                            Configurar "{edgeSourceNode.title}"
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {(editingEdge.structuredRules || []).length === 0 && (
                          <p className="text-[12px] text-slate-500">
                            Agrega al menos una regla usando los datos recopilados o palabras clave del paso.
                          </p>
                        )}
                        {(editingEdge.structuredRules || []).map((rule) => (
                          <div
                            key={rule.id}
                            className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2"
                          >
                            <div className="flex items-center gap-1.5">
                              <select
                                value={rule.field}
                                onChange={(e) =>
                                  updateFlows((prev) => ({
                                    ...prev,
                                    edges: prev.edges.map((ed) =>
                                      ed.id === editingEdge.id
                                        ? {
                                            ...ed,
                                            structuredRules: (ed.structuredRules || []).map((r) =>
                                              r.id === rule.id ? { ...r, field: e.target.value } : r
                                            ),
                                          }
                                        : ed
                                    ),
                                  }))
                                }
                                className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[12px]"
                              >
                                {(edgeSourceNode?.dataSlots || []).map((slot) => (
                                  <option key={slot} value={slot}>
                                    Dato: {slot}
                                  </option>
                                ))}
                                <option value="Mensaje del cliente">Mensaje del cliente</option>
                                <option value="Objetivo cumplido">Objetivo cumplido</option>
                              </select>
                              <button
                                type="button"
                                onClick={() =>
                                  updateFlows((prev) => ({
                                    ...prev,
                                    edges: prev.edges.map((ed) =>
                                      ed.id === editingEdge.id
                                        ? {
                                            ...ed,
                                            structuredRules: (ed.structuredRules || []).filter(
                                              (r) => r.id !== rule.id
                                            ),
                                          }
                                        : ed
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
                                  updateFlows((prev) => ({
                                    ...prev,
                                    edges: prev.edges.map((ed) =>
                                      ed.id === editingEdge.id
                                        ? {
                                            ...ed,
                                            structuredRules: (ed.structuredRules || []).map((r) =>
                                              r.id === rule.id
                                                ? {
                                                    ...r,
                                                    operator: e.target.value as FlowStructuredRule['operator'],
                                                  }
                                                : r
                                            ),
                                          }
                                        : ed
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
                                    updateFlows((prev) => ({
                                      ...prev,
                                      edges: prev.edges.map((ed) =>
                                        ed.id === editingEdge.id
                                          ? {
                                              ...ed,
                                              structuredRules: (ed.structuredRules || []).map((r) =>
                                                r.id === rule.id ? { ...r, value: e.target.value } : r
                                              ),
                                            }
                                          : ed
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
              </div>
            </div>
          )}

          {/* ================================================================
              RIGHT SLIDE-OVER DRAWER 2: NODE INSPECTOR
              (Matches screenshot c84fa341 with Objetivo, Accesible desde cualquier punto, Pasos, Instrucciones adicionales, etc.)
             ================================================================ */}
          {selectedNode && selectedNode.kind !== 'start' && (
            <div
              className={`fixed md:absolute top-0 right-0 bottom-0 z-40 w-full ${
                isNodeDrawerWide ? 'max-w-[500px]' : 'max-w-[390px]'
              } bg-white border-l border-slate-200 shadow-2xl flex flex-col animate-fade-in transition-all`}
            >
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
                <input
                  type="text"
                  value={selectedNode.title}
                  onChange={(e) =>
                    updateFlows((prev) => ({
                      ...prev,
                      nodes: prev.nodes.map((n) =>
                        n.id === selectedNode.id ? { ...n, title: e.target.value } : n
                      ),
                    }))
                  }
                  className="text-[15.5px] font-bold text-slate-900 outline-none bg-transparent min-w-0 flex-1"
                />
                <div className="flex items-center gap-1 relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsNodeDrawerWide((w) => !w)}
                    title={isNodeDrawerWide ? 'Vista compacta' : 'Ampliar panel'}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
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
                          updateFlows((prev) => ({
                            ...prev,
                            nodes: prev.nodes.map((n) =>
                              n.id === selectedNode.id ? { ...n, active: !n.active } : n
                            ),
                          }));
                        }}
                        className="w-full text-left px-3 py-2 text-[12.5px] text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        {selectedNode.active ? 'Desactivar paso' : 'Activar paso'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNodeMenuOpen(false);
                          const copyId = `${selectedNode.id}-copy-${Date.now()}`;
                          updateFlows((prev) => ({
                            ...prev,
                            nodes: [
                              ...prev.nodes,
                              {
                                ...selectedNode,
                                id: copyId,
                                title: `${selectedNode.title} (copia)`,
                                x: selectedNode.x + 60,
                                y: selectedNode.y + 60,
                              },
                            ],
                          }));
                          setSelectedNodeId(copyId);
                        }}
                        className="w-full text-left px-3 py-2 text-[12.5px] text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Duplicar paso
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNodeMenuOpen(false);
                          updateFlows((prev) => ({
                            ...prev,
                            nodes: prev.nodes.filter((n) => n.id !== selectedNode.id),
                            edges: prev.edges.filter(
                              (e) => e.from !== selectedNode.id && e.to !== selectedNode.id
                            ),
                          }));
                          setSelectedNodeId(null);
                          notifyAction('Paso eliminado del flujo');
                        }}
                        className="w-full text-left px-3 py-2 text-[12.5px] text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        Eliminar paso
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedNodeId(null);
                      setNodeMenuOpen(false);
                      setOpenHelpTooltip(null);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[12.5px] font-semibold cursor-pointer"
                  >
                    <IoCheckmarkOutline className="w-3.5 h-3.5" />
                    <span>Listo</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {/* 1. Objetivo (?) */}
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
                    value={selectedNode.prompt}
                    onChange={(e) =>
                      updateFlows((prev) => ({
                        ...prev,
                        nodes: prev.nodes.map((n) =>
                          n.id === selectedNode.id ? { ...n, prompt: e.target.value } : n
                        ),
                      }))
                    }
                    placeholder="Describe qué debe lograr tu vendedor en este paso"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-[12.5px] text-slate-800 outline-none focus:border-[#164e43] resize-y"
                  />
                </div>

                {/* 2. Accesible desde cualquier punto (?) toggle */}
                <div className="flex items-center justify-between gap-3 py-1 relative">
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
                      updateFlows((prev) => ({
                        ...prev,
                        nodes: prev.nodes.map((n) =>
                          n.id === selectedNode.id
                            ? { ...n, accessibleFromAnywhere: !n.accessibleFromAnywhere }
                            : n
                        ),
                      }))
                    }
                    aria-label="Accesible desde cualquier punto"
                    className={`w-10 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                      selectedNode.accessibleFromAnywhere ? 'bg-[#164e43]' : 'bg-slate-200'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                        selectedNode.accessibleFromAnywhere ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
                {openHelpTooltip === 'accesible' && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                    Si está activado, Maya puede activar este flujo en cualquier momento de la conversación cuando el cliente lo mencione.
                  </div>
                )}

                {/* 3. Pasos (?) */}
                <div>
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <label className="text-[12.5px] font-semibold text-slate-700">Pasos</label>
                    <button
                      type="button"
                      onClick={() => setOpenHelpTooltip((v) => (v === 'pasos' ? null : 'pasos'))}
                      className="text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <IoHelpCircleOutline className="w-4 h-4" />
                    </button>
                  </div>
                  {openHelpTooltip === 'pasos' && (
                    <div className="mb-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                      Instrucciones paso a paso que sigue Maya durante este bloque de atención.
                    </div>
                  )}
                  <textarea
                    rows={5}
                    value={selectedNode.stepsInstructions || ''}
                    onChange={(e) =>
                      updateFlows((prev) => ({
                        ...prev,
                        nodes: prev.nodes.map((n) =>
                          n.id === selectedNode.id
                            ? { ...n, stepsInstructions: e.target.value }
                            : n
                        ),
                      }))
                    }
                    placeholder="Instrucciones (procedimiento)&#10;&#10;1. Identifica la necesidad del cliente.&#10;2. Recomienda opciones concretas."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/40 text-[12.5px] text-slate-800 leading-relaxed outline-none focus:border-[#164e43] focus:bg-white resize-y"
                  />
                </div>

                {/* 4. Instrucciones adicionales (?) */}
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
                      Aclaraciones, límites o excepciones puntuales para este flujo.
                    </div>
                  )}
                  <textarea
                    rows={2}
                    value={selectedNode.additionalInstructions || ''}
                    onChange={(e) =>
                      updateFlows((prev) => ({
                        ...prev,
                        nodes: prev.nodes.map((n) =>
                          n.id === selectedNode.id
                            ? { ...n, additionalInstructions: e.target.value }
                            : n
                        ),
                      }))
                    }
                    placeholder="Ej: aclaraciones o excepciones para este flujo."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/40 text-[12.5px] text-slate-800 outline-none focus:border-[#164e43] focus:bg-white resize-y"
                  />
                </div>

                {/* 5. Mensajes guía */}
                <div className="pt-3 border-t border-slate-100 space-y-2.5">
                  <label className="block text-[12.5px] font-semibold text-slate-700">
                    Mensajes guía
                  </label>
                  {selectedNode.messages.map((msg, i) => (
                    <div key={i} className="relative group">
                      <textarea
                        rows={2}
                        value={msg}
                        onChange={(e) =>
                          updateFlows((prev) => ({
                            ...prev,
                            nodes: prev.nodes.map((n) =>
                              n.id === selectedNode.id
                                ? {
                                    ...n,
                                    messages: n.messages.map((m, idx) =>
                                      idx === i ? e.target.value : m
                                    ),
                                  }
                                : n
                            ),
                          }))
                        }
                        className="w-full px-3 py-2 pr-8 rounded-xl border border-slate-200 text-[12.5px] text-slate-800 outline-none focus:border-[#164e43]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateFlows((prev) => ({
                            ...prev,
                            nodes: prev.nodes.map((n) =>
                              n.id === selectedNode.id
                                ? { ...n, messages: n.messages.filter((_, idx) => idx !== i) }
                                : n
                            ),
                          }))
                        }
                        title="Quitar mensaje"
                        className="absolute right-2 top-2 p-1 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <IoCloseOutline className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRecordingAudio((r) => !r);
                        notifyAction(
                          !recordingAudio
                            ? 'Nota de voz de muestra grabada y adjuntada'
                            : 'Grabación detenida',
                          'success'
                        );
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[12px] font-medium cursor-pointer ${
                        recordingAudio
                          ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <IoMicOutline className="w-3.5 h-3.5" />
                      <span>{recordingAudio ? 'Audio adjunto' : 'Grabar audio'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        updateFlows((prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) =>
                            n.id === selectedNode.id
                              ? { ...n, messages: [...n.messages, 'Nuevo mensaje de seguimiento...'] }
                              : n
                          ),
                        }))
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-[12px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <IoAddOutline className="w-3.5 h-3.5" />
                      <span>Agregar mensaje</span>
                    </button>
                  </div>
                </div>

                {/* 6. Cómo se envía */}
                <div className="pt-3 border-t border-slate-100">
                  <label className="block text-[12.5px] font-semibold text-slate-700 mb-1.5">
                    Cómo se envía
                  </label>
                  <select
                    value={selectedNode.sendMode}
                    onChange={(e) =>
                      updateFlows((prev) => ({
                        ...prev,
                        nodes: prev.nodes.map((n) =>
                          n.id === selectedNode.id
                            ? { ...n, sendMode: e.target.value as FlowNodeItem['sendMode'] }
                            : n
                        ),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-[12.5px] text-slate-800 outline-none focus:border-[#164e43]"
                  >
                    <option value="texto">Solo texto natural adaptado</option>
                    <option value="audio_opcional">Texto + audio cuando aplique</option>
                    <option value="texto_y_multimedia">Texto + foto de producto</option>
                  </select>
                </div>

                {/* 7. Datos del cliente & Multimedia */}
                <div className="pt-3 border-t border-slate-100 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[12.5px] font-semibold text-slate-700">Datos del cliente</span>
                    <button
                      type="button"
                      onClick={() => setShowSlotInput((v) => !v)}
                      className="text-[12px] font-semibold text-[#164e43] hover:underline cursor-pointer"
                    >
                      + Datos
                    </button>
                  </div>
                  {showSlotInput && (
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={newSlotText}
                        onChange={(e) => setNewSlotText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && newSlotText.trim()) {
                            e.preventDefault();
                            updateFlows((prev) => ({
                              ...prev,
                              nodes: prev.nodes.map((n) =>
                                n.id === selectedNode.id
                                  ? { ...n, dataSlots: [...n.dataSlots, newSlotText.trim()] }
                                  : n
                              ),
                            }));
                            setNewSlotText('');
                            setShowSlotInput(false);
                          }
                        }}
                        placeholder="Ej: Distrito"
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-[12px]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newSlotText.trim()) return;
                          updateFlows((prev) => ({
                            ...prev,
                            nodes: prev.nodes.map((n) =>
                              n.id === selectedNode.id
                                ? { ...n, dataSlots: [...n.dataSlots, newSlotText.trim()] }
                                : n
                            ),
                          }));
                          setNewSlotText('');
                          setShowSlotInput(false);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#164e43] text-white text-[12px] font-semibold cursor-pointer"
                      >
                        Añadir
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    {selectedNode.dataSlots.map((slot, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11.5px] font-medium"
                      >
                        {slot}
                        <button
                          type="button"
                          onClick={() =>
                            updateFlows((prev) => ({
                              ...prev,
                              nodes: prev.nodes.map((n) =>
                                n.id === selectedNode.id
                                  ? { ...n, dataSlots: n.dataSlots.filter((_, i) => i !== idx) }
                                  : n
                              ),
                            }))
                          }
                          className="cursor-pointer"
                        >
                          <IoCloseOutline className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>

                  <div className="pt-2 flex items-center justify-between">
                    <span className="text-[12.5px] font-semibold text-slate-700">Multimedia</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateFlows((prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) =>
                            n.id === selectedNode.id
                              ? {
                                  ...n,
                                  mediaItems: [
                                    ...n.mediaItems,
                                    `Imagen de catálogo #${n.mediaItems.length + 1}`,
                                  ],
                                }
                              : n
                          ),
                        }))
                      }
                      className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#164e43] hover:underline cursor-pointer"
                    >
                      <IoImageOutline className="w-3.5 h-3.5" />
                      <span>+ Multimedia</span>
                    </button>
                  </div>
                  {selectedNode.mediaItems.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedNode.mediaItems.map((media, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11.5px] font-medium"
                        >
                          {media}
                          <button
                            type="button"
                            onClick={() =>
                              updateFlows((prev) => ({
                                ...prev,
                                nodes: prev.nodes.map((n) =>
                                  n.id === selectedNode.id
                                    ? {
                                        ...n,
                                        mediaItems: n.mediaItems.filter((_, i) => i !== idx),
                                      }
                                    : n
                                ),
                              }))
                            }
                            className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <IoCloseOutline className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Discard Confirm Modal */}
      {discardConfirmOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[150] bg-slate-900/45 flex items-center justify-center p-4"
            onClick={() => setDiscardConfirmOpen(false)}
          >
            <div
              className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-[16px] font-bold text-slate-900">¿Descartar cambios?</h3>
              <p className="text-[13px] text-slate-600">
                Se restaurará la estructura inicial del flujo publicado para Maya.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDiscardConfirmOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-[12.5px] font-semibold text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleDiscardAll}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  Descartar
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Analyze Modal */}
      {analyzeReport &&
        createPortal(
          <div
            className="fixed inset-0 z-[150] bg-slate-900/45 flex items-center justify-center p-4"
            onClick={() => setAnalyzeReport(null)}
          >
            <div
              className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-[16px] font-bold text-slate-900">Análisis del flujo de Maya</h3>
              <ul className="space-y-2 text-[13px] text-slate-700">
                {analyzeReport.map((line, i) => (
                  <li
                    key={i}
                    className={`p-2.5 rounded-xl font-medium ${
                      line.startsWith('⚠')
                        ? 'bg-amber-50 text-amber-900 border border-amber-200/70'
                        : 'bg-[#ecfdf5] text-[#164e43]'
                    }`}
                  >
                    {line}
                  </li>
                ))}
              </ul>
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setAnalyzeReport(null)}
                  className="px-4 py-2 rounded-xl bg-[#164e43] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Guide & Tutorials Modal */}
      {(guideOpen || tutorialsOpen) &&
        createPortal(
          <div
            className="fixed inset-0 z-[150] bg-slate-900/45 flex items-center justify-center p-4"
            onClick={() => {
              setGuideOpen(false);
              setTutorialsOpen(false);
            }}
          >
            <div
              className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-[16px] font-bold text-slate-900">
                {tutorialsOpen ? 'Tutoriales de Flujos y Reglas' : 'Guía rápida del canvas'}
              </h3>
              <p className="text-[13px] text-slate-600 leading-relaxed">
                Haz clic en el botón <strong>+</strong> inferior de cualquier paso para añadir un flujo <strong>Prearmado</strong> o <strong>Custom</strong>. Arrastra desde los puntos inferiores para conectar rutas, haz clic en las condiciones para configurar cuándo se activan, y prueba todo en vivo en <strong>Chat</strong> o <strong>Copiloto</strong> antes de pulsar <strong>Publicar</strong>.
              </p>
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setGuideOpen(false);
                    setTutorialsOpen(false);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#164e43] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

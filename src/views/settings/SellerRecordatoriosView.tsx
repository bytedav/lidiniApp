import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/button';
import { SaveBar } from '../../components/ui/save-bar';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import { Switch } from '../../components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '../../components/ui/tabs';
import { Textarea } from '../../components/ui/textarea';
import { ConfiguracionSubTab, StoreSettings } from '../../types';
import {
  loadWorkspaceConfig,
  markSellerDraftDirty,
  publishAgentSnapshot,
  ReminderCustomRule,
  ReminderStepConfig,
  ReminderTemperatureKey,
  saveWorkspaceConfigSection,
  SellerRemindersConfig,
} from '../../services/workspaceConfigService';
import {
  fetchRemindersPreviewApi,
  generateReminderMessageApi,
  type GenerateReminderMessageResponse,
} from '../../services/chatbotService';
import { SellerPageHeader, SaveSyncStatus } from './SellerPageHeader';
import { notifyAction } from '../../components/ActionToast';
import { deleteImageFromR2, uploadImageToR2 } from '../../services/r2Service';
import { resolveStorePermissions } from '../../utils/rolePermissions';
import {
  IoAddOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoHappyOutline,
  IoImageOutline,
  IoLockClosedOutline,
  IoRefreshOutline,
  IoSparklesOutline,
  IoTrashOutline,
} from '../../components/Icons';

interface SellerRecordatoriosViewProps {
  settings: StoreSettings;
  onNavigateSubTab: (tab: ConfiguracionSubTab) => void;
}

function buildFixedReminderRules(sellerName: string): string[] {
  const safeName = sellerName.trim() || 'el vendedor';
  return [
    'Si el cliente dijo explícitamente que no está interesado ("no gracias", "no me interesa"), nunca se envía recordatorio.',
    'Si el cliente ya completó el pago o tiene un pedido confirmado en curso, el seguimiento se detiene automáticamente.',
    `Si un asesor humano intervino manualmente en el chat en las últimas 2 horas, ${safeName} respeta la pausa.`,
    'Nunca se envía más de 1 primer recordatorio (y 1 segundo recordatorio solo para clientes Caliente) por conversación abierta.',
    'Siempre se respeta la ventana horaria permitida de mensajes de WhatsApp (24h).',
  ];
}

const QUICK_EMOJIS = ['🙌', '😊', '✨', '💚', '🛍️', '🚚', '👇', '💬'];

const SCENARIO_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'no-pago', label: 'No pagó' },
  { id: 'pregunta', label: 'Hizo una pregunta' },
  { id: 'interes', label: 'Mostró interés' },
  { id: 'pensar', label: 'Lo va a pensar' },
  { id: 'ya-pago', label: 'Ya pagó' },
  { id: 'dijo-no', label: 'Dijo que no' },
];

export const SellerRecordatoriosView: React.FC<SellerRecordatoriosViewProps> = ({
  settings,
  onNavigateSubTab,
}) => {
  const perms = resolveStorePermissions(settings);
  const canEdit = perms.canConfigureSellerAgent;
  const [config, setConfig] = useState<SellerRemindersConfig>(
    () =>
      loadWorkspaceConfig(settings.username, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.whatsappNumber,
        country: settings.country,
      }).reminders
  );
  const [sellerName, setSellerName] = useState<string>(
    () =>
      loadWorkspaceConfig(settings.username, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.whatsappNumber,
        country: settings.country,
      }).personality.sellerName || 'Maya'
  );
  const configRef = useRef(config);
  configRef.current = config;
  const pendingUploadedUrlsRef = useRef<Set<string>>(new Set());
  const [saveStatus, setSaveStatus] = useState<SaveSyncStatus>('synced');
  const [hasPendingChanges, setHasPendingChanges] = useState(false);
  const [remindersPreview, setRemindersPreview] = useState<{
    enabled?: boolean;
    activeRulesCount?: number;
    candidatesCount?: number;
    candidates?: Array<{
      conversationId: string;
      customerName: string;
      leadTemperature?: string | null;
      lastMessageAt: string;
    }>;
  } | null>(null);

  useEffect(() => {
    const sync = (evt?: Event) => {
      const detail = (evt as CustomEvent<{ section?: string }> | undefined)?.detail;
      if (detail?.section === 'reminders') return;
      const ws = loadWorkspaceConfig(settings.username, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.whatsappNumber,
        country: settings.country,
      });
      setConfig(ws.reminders);
      setSellerName(ws.personality.sellerName || 'Maya');
    };
    sync();
    window.addEventListener('lidini:workspace-cfg-changed', sync);
    return () => window.removeEventListener('lidini:workspace-cfg-changed', sync);
  }, [settings.username, settings.businessName, settings.email, settings.whatsappNumber, settings.country]);

  useEffect(() => {
    if (!settings.username && !settings.id) return;
    void fetchRemindersPreviewApi(settings.username, settings.id).then((res) => {
      if (res.success) {
        setRemindersPreview({
          enabled: res.enabled,
          activeRulesCount: res.activeRulesCount,
          candidatesCount: res.candidates?.length || 0,
          candidates: res.candidates || [],
        });
      }
    }).catch(() => {});
  }, [settings.username, settings.id, saveStatus]);

  // Interactive modals
  const [editingStyleTarget, setEditingStyleTarget] = useState<'first' | 'second' | null>(null);
  const [styleDraft, setStyleDraft] = useState('');
  const [exampleModalTarget, setExampleModalTarget] = useState<'first' | 'second' | null>(null);
  const [activeExampleScenario, setActiveExampleScenario] = useState('no-pago');
  const [selectedCandidateConvId, setSelectedCandidateConvId] = useState<string>('');
  const [exampleLoading, setExampleLoading] = useState(false);
  const [exampleResult, setExampleResult] = useState<GenerateReminderMessageResponse | null>(null);
  const [whenModalTarget, setWhenModalTarget] = useState<'first' | 'second' | null>(null);
  const [newRuleModalOpen, setNewRuleModalOpen] = useState(false);
  const [ruleWhen, setRuleWhen] = useState('');
  const [ruleWhat, setRuleWhat] = useState('');
  const [fixedRulesModalOpen, setFixedRulesModalOpen] = useState(false);
  const [templatesPickerTarget, setTemplatesPickerTarget] = useState<'first' | 'second' | null>(null);
  const [aiTemplatesLoading, setAiTemplatesLoading] = useState(false);
  const [aiTemplatesError, setAiTemplatesError] = useState<string | null>(null);
  const [aiTemplateSuggestions, setAiTemplateSuggestions] = useState<string[]>([]);
  const [emojiPickerTarget, setEmojiPickerTarget] = useState<'first' | 'second' | null>(null);

  const runAiExamplePreview = async (
    stepKey: 'first' | 'second',
    scenarioKey: string,
    conversationId?: string
  ) => {
    const stepCfg = config.steps[config.activeTemp][stepKey];
    const ws = loadWorkspaceConfig(settings.username);
    setExampleLoading(true);
    setExampleResult(null);
    try {
      const res = await generateReminderMessageApi(
        {
          temperature: config.activeTemp,
          stepKey,
          sellerWrites: stepCfg.sellerWrites,
          writingStyle: stepCfg.writingStyle,
          fixedMessage: stepCfg.fixedMessage,
          sendCases: stepCfg.sendCases,
          customRules: stepCfg.customRules,
          attachmentName: stepCfg.attachmentName,
          scenarioKey,
          ...(conversationId ? { conversationId } : {}),
          mode: 'generate',
          draftOverride: {
            personality: ws.personality,
            faqs: ws.faqs,
          },
        },
        settings.username,
        settings.id
      );
      setExampleResult(res);
    } finally {
      setExampleLoading(false);
    }
  };

  const handleRequestAiTemplateSuggestions = async (stepKey: 'first' | 'second') => {
    if (!canEdit) return;
    if (templatesPickerTarget === stepKey && aiTemplateSuggestions.length > 0) {
      setTemplatesPickerTarget(null);
      return;
    }
    const stepCfg = config.steps[config.activeTemp][stepKey];
    const ws = loadWorkspaceConfig(settings.username);
    setTemplatesPickerTarget(stepKey);
    setAiTemplatesLoading(true);
    setAiTemplatesError(null);
    setAiTemplateSuggestions([]);
    try {
      const res = await generateReminderMessageApi(
        {
          temperature: config.activeTemp,
          stepKey,
          sellerWrites: false,
          writingStyle: stepCfg.writingStyle,
          sendCases: stepCfg.sendCases,
          customRules: stepCfg.customRules,
          mode: 'suggest_template',
          draftOverride: {
            personality: ws.personality,
            faqs: ws.faqs,
          },
        },
        settings.username,
        settings.id
      );
      if (!res.success) {
        setAiTemplatesError(res.error || 'No se pudieron generar sugerencias con IA.');
        return;
      }
      const list =
        Array.isArray(res.suggestions) && res.suggestions.length > 0
          ? res.suggestions
          : res.messageText
            ? [res.messageText]
            : [];
      if (list.length === 0) {
        setAiTemplatesError('La IA no devolvió borradores para este paso.');
      } else {
        setAiTemplateSuggestions(list);
      }
    } finally {
      setAiTemplatesLoading(false);
    }
  };

  const fixedRulesList = buildFixedReminderRules(sellerName);

  const activeTemp = config.activeTemp;
  const currentSteps = config.steps[activeTemp];

  const updateStep = (stepKey: 'first' | 'second', patch: Partial<ReminderStepConfig>) => {
    if (!canEdit) return;
    if (stepKey === 'second' && activeTemp !== 'caliente') {
      return;
    }
    setConfig((prev) => {
      const next: SellerRemindersConfig = {
        ...prev,
        steps: {
          ...prev.steps,
          [prev.activeTemp]: {
            ...prev.steps[prev.activeTemp],
            [stepKey]: {
              ...prev.steps[prev.activeTemp][stepKey],
              ...patch,
            },
          },
        },
      };
      saveWorkspaceConfigSection(settings.username, 'reminders', next);
      return next;
    });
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
      saveWorkspaceConfigSection(settings.username, 'reminders', next);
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
    notifyAction('Configuración de recordatorios publicada', 'success');
    return true;
  };

  const renderStepCard = (stepKey: 'first' | 'second', indexNum: 1 | 2, title: string) => {
    const step = currentSteps[stepKey];
    const activeCasesCount = Object.values(step.sendCases).filter(Boolean).length;
    const isSecondLockedForTemp = stepKey === 'second' && activeTemp !== 'caliente';
    const isStepEnabled = !isSecondLockedForTemp && step.enabled;

    return (
      <div
        className={`rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs ${
          isSecondLockedForTemp ? 'opacity-75' : ''
        }`}
      >
        {/* Top Row */}
        <div className="min-h-14 md:min-h-0 px-3 sm:px-3.5 py-2.5 md:py-2 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 md:w-5 md:h-5 rounded-full border border-slate-200 bg-slate-50 text-xs md:text-[0.6875rem] font-bold text-slate-700 flex items-center justify-center shrink-0">
              {indexNum}
            </span>
            <span className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">{title}</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-400">
              {isSecondLockedForTemp
                ? 'Solo disponible en Caliente'
                : !isStepEnabled
                  ? stepKey === 'first'
                    ? 'Desactivado'
                    : 'Sin segundo recordatorio'
                  : step.delayLabel}
            </span>
            <Switch
              disabled={!canEdit || isSecondLockedForTemp}
              title={
                !canEdit
                  ? 'Solo lectura'
                  : isSecondLockedForTemp
                    ? 'El segundo recordatorio solo está disponible en la opción Caliente'
                    : `Activar ${title}`
              }
              checked={isStepEnabled}
              onCheckedChange={() => {
                if (!canEdit || isSecondLockedForTemp) return;
                updateStep(stepKey, { enabled: !step.enabled });
              }}
              aria-label={`Activar ${title}`}
              className="data-[state=checked]:bg-[#164e43]"
            />
          </div>
        </div>

        {isStepEnabled && (
          <>
            {/* El vendedor escribe Toggle Row */}
            <div className="min-h-12 md:min-h-0 px-3 sm:px-3.5 py-2 md:py-1.5 bg-[#ecfdf5]/80 border-b border-[#bbf7d0]/70 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <IoSparklesOutline className="w-4 h-4 md:w-3.5 md:h-3.5 text-[#164e43]" />
                <span className="text-sm md:text-[0.78125rem] font-semibold text-[#164e43]">El vendedor escribe</span>
                {!step.sellerWrites && (
                  <span className="px-2 py-0.5 rounded-full bg-white text-[#164e43] border border-[#bbf7d0] text-xs md:text-[0.65625rem] font-semibold">
                    Nuevo
                  </span>
                )}
              </div>

              <Switch
                aria-label="El vendedor escribe"
                disabled={!canEdit}
                checked={step.sellerWrites}
                onCheckedChange={(checked) => updateStep(stepKey, { sellerWrites: checked })}
                className="data-[state=checked]:bg-[#164e43]"
              />
            </div>

            {step.sellerWrites ? (
              <div className="divide-y divide-slate-100">
                {/* Cómo escribe */}
                <div className="p-3 sm:p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm md:text-[0.78125rem] font-medium text-slate-600">Cómo escribe</span>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingStyleTarget(stepKey);
                          setStyleDraft(step.writingStyle);
                        }}
                        className="relative before:absolute before:-inset-2 md:before:hidden text-sm md:text-[0.8125rem] font-semibold text-[#164e43] hover:underline cursor-pointer"
                      >
                        Editar
                      </button>
                    )}
                  </div>

                  {editingStyleTarget === stepKey ? (
                    <div className="space-y-2">
                      <Textarea
                        rows={2}
                        value={styleDraft}
                        onChange={(e) => setStyleDraft(e.target.value)}
                        className="px-3.5 py-2.5 rounded-xl border-[#164e43] text-base md:text-[0.8125rem] text-slate-900 shadow-none focus-visible:border-[#164e43]"
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setEditingStyleTarget(null)}
                          className="h-11 md:h-8 rounded-lg text-sm md:text-xs font-semibold text-slate-600"
                        >
                          Cancelar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            updateStep(stepKey, { writingStyle: styleDraft.trim() || step.writingStyle });
                            setEditingStyleTarget(null);
                          }}
                          className="h-11 md:h-8 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-xs font-semibold"
                        >
                          Guardar
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-slate-100/90 px-3 py-2 text-sm md:text-[0.78125rem] text-slate-800 leading-snug">
                      {step.writingStyle}
                    </div>
                  )}

                  <p className="hidden md:block text-[0.6875rem] text-slate-400">ⓘ Texto estándar · puedes cambiarlo</p>
                </div>

                {/* Ver ejemplo */}
                <button
                  type="button"
                  onClick={() => {
                    setExampleModalTarget(stepKey);
                    setActiveExampleScenario('no-pago');
                    setSelectedCandidateConvId('');
                    void runAiExamplePreview(stepKey, 'no-pago');
                  }}
                  className="w-full min-h-12 md:min-h-0 px-3 sm:px-3.5 py-2.5 md:py-2 flex items-center justify-between gap-2 hover:bg-slate-50/70 transition-colors cursor-pointer text-left select-none"
                >
                  <span className="inline-flex items-center gap-2 text-sm md:text-[0.78125rem] font-semibold text-slate-900">
                    <IoSparklesOutline className="w-5 h-5 md:w-4 md:h-4 text-[#164e43]" />
                    <span>Probar con IA</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs md:text-[0.78125rem] text-slate-500">
                    <span>Simular escenario</span>
                    <IoChevronForwardOutline className="w-5 h-5 md:w-4 md:h-4" />
                  </span>
                </button>

                {/* Cuándo enviar */}
                <button
                  type="button"
                  onClick={() => setWhenModalTarget(stepKey)}
                  className="w-full min-h-12 md:min-h-0 px-3 sm:px-3.5 py-2.5 md:py-2 flex items-center justify-between gap-2 hover:bg-slate-50/70 transition-colors cursor-pointer text-left select-none"
                >
                  <span className="text-sm md:text-[0.78125rem] font-semibold text-slate-900">Cuándo enviar</span>
                  <span className="inline-flex items-center gap-1 text-xs md:text-[0.78125rem] text-slate-500">
                    <span>{activeCasesCount} de 4 casos</span>
                    <IoChevronForwardOutline className="w-5 h-5 md:w-4 md:h-4" />
                  </span>
                </button>

                {/* 5 reglas fijas */}
                <div className="min-h-12 md:min-h-0 px-3 sm:px-3.5 py-2 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-sm md:text-[0.78125rem] font-semibold text-slate-800">
                    <IoLockClosedOutline className="w-4 h-4 md:w-3.5 md:h-3.5 text-slate-400" />
                    <span>5 reglas fijas</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setFixedRulesModalOpen(true)}
                    className="relative before:absolute before:-inset-2 md:before:hidden text-sm md:text-[0.78125rem] font-semibold text-[#164e43] hover:underline cursor-pointer"
                  >
                    Ver
                  </button>
                </div>

                {/* Footer action */}
                {canEdit && (
                  <div className="px-3 sm:px-3.5 py-2 md:py-1.5 text-xs md:text-[0.71875rem] text-slate-500 flex flex-wrap items-center gap-1.5 bg-slate-50/40">
                    <span>Se aplica cuando publiques tu vendedor ·</span>
                    <button
                      type="button"
                      onClick={handlePublish}
                      className="relative before:absolute before:-inset-2 md:before:hidden font-semibold text-[#164e43] hover:underline cursor-pointer"
                    >
                      Publicar
                    </button>
                  </div>
                )}
              </div>
            ) : (
              /* Fixed message editor */
              <div className="p-3 sm:p-3.5 space-y-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-2.5 space-y-2">
                  <Textarea
                    rows={3}
                    maxLength={500}
                    disabled={!canEdit}
                    value={step.fixedMessage}
                    onChange={(e) => updateStep(stepKey, { fixedMessage: e.target.value })}
                    placeholder="Escribe el mensaje fijo que enviará tu tienda..."
                    className="border-0 shadow-none bg-transparent px-0 py-0 text-base md:text-[0.84375rem] text-slate-900 resize-none focus-visible:ring-0 disabled:opacity-75"
                  />
                  {canEdit && (
                    <div className="flex flex-wrap items-center justify-between gap-2 relative">
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => void handleRequestAiTemplateSuggestions(stepKey)}
                          className="inline-flex min-h-11 md:min-h-0 items-center gap-1.5 px-3.5 md:px-3 py-1.5 md:py-1 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                        >
                          <IoSparklesOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
                          <span>Sugerir con IA</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setEmojiPickerTarget((prev) => (prev === stepKey ? null : stepKey))
                          }
                          className="h-11 w-11 md:h-auto md:w-auto inline-flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer"
                          title="Insertar emoji"
                          aria-label="Insertar emoji"
                        >
                          <IoHappyOutline className="w-5 h-5 md:w-4 md:h-4" />
                        </button>

                        <span className="hidden sm:inline text-xs text-slate-400">
                          Genera borradores con la personalidad de {sellerName}
                        </span>
                      </div>

                    <span className="text-xs text-slate-400 tabular-nums">
                      {step.fixedMessage.length}/500
                    </span>

                    {emojiPickerTarget === stepKey && (
                      <div className="absolute left-0 sm:left-24 bottom-12 md:bottom-9 z-20 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white shadow-xl p-2 flex flex-wrap gap-1">
                        {QUICK_EMOJIS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => {
                              updateStep(stepKey, { fixedMessage: `${step.fixedMessage} ${em}`.trim() });
                              setEmojiPickerTarget(null);
                            }}
                            className="w-11 h-11 md:w-8 md:h-8 rounded-lg hover:bg-slate-100 text-base cursor-pointer"
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    )}

                    {templatesPickerTarget === stepKey && (
                      <div className="absolute left-0 bottom-12 md:bottom-9 z-20 w-[calc(100vw-2rem)] sm:w-96 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 bg-white shadow-xl p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-100">
                          <span className="text-xs md:text-[0.71875rem] font-semibold text-slate-700">
                            Sugerencias generadas por IA
                          </span>
                          <button
                            type="button"
                            onClick={() => setTemplatesPickerTarget(null)}
                            className="h-11 w-11 md:h-7 md:w-7 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                            aria-label="Cerrar sugerencias"
                          >
                            <IoCloseOutline className="w-5 h-5 md:w-4 md:h-4" />
                          </button>
                        </div>
                        {aiTemplatesLoading ? (
                          <div className="py-4 text-center text-xs text-slate-500">
                            Generando propuestas con la personalidad y catálogo real...
                          </div>
                        ) : aiTemplatesError ? (
                          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                            {aiTemplatesError}
                          </div>
                        ) : (
                          aiTemplateSuggestions.map((tpl, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                updateStep(stepKey, { fixedMessage: tpl });
                                setTemplatesPickerTarget(null);
                              }}
                              className="w-full min-h-11 md:min-h-0 text-left px-3 py-2.5 md:py-2 rounded-lg text-xs text-slate-700 hover:bg-[#ecfdf5] hover:text-[#164e43] cursor-pointer"
                            >
                              {tpl}
                            </button>
                          ))
                        )}
                      </div>
                    )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Attachment Footer */}
            {canEdit ? (
              <label className="min-h-12 md:min-h-0 px-3 sm:px-3.5 py-2.5 md:py-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs font-semibold text-[#164e43] hover:bg-slate-50/70 cursor-pointer">
                <span className="inline-flex items-center gap-2">
                  <IoImageOutline className="w-5 h-5 md:w-4 md:h-4 shrink-0" />
                  <span>
                    {step.attachmentName
                      ? `Archivo adjunto: ${step.attachmentName}`
                      : 'Adjuntar imagen, video o PDF (opcional)'}
                  </span>
                </span>
                <input
                  type="file"
                  accept="image/*,video/*,application/pdf"
                  className="sr-only"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.currentTarget.value = '';
                    if (!file) return;
                    const res = await uploadImageToR2(file, 'faq-media', step.attachmentUrl);
                    if (!res.success || !res.url) {
                      notifyAction(res.error || 'No se pudo subir el archivo adjunto.', 'error');
                      return;
                    }
                    pendingUploadedUrlsRef.current.add(res.url);
                    updateStep(stepKey, { attachmentName: file.name, attachmentUrl: res.url });
                    notifyAction(`Adjunto "${file.name}" cargado`, 'success');
                  }}
                />
                {step.attachmentName && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      if (
                        step.attachmentUrl &&
                        pendingUploadedUrlsRef.current.has(step.attachmentUrl)
                      ) {
                        const urlToDelete = step.attachmentUrl;
                        pendingUploadedUrlsRef.current.delete(urlToDelete);
                        const usedInOtherStep = Object.entries(currentSteps).some(
                          ([k, s]) => k !== stepKey && s?.attachmentUrl === urlToDelete
                        );
                        if (!usedInOtherStep && urlToDelete.startsWith('http')) {
                          void deleteImageFromR2(urlToDelete);
                        }
                      }
                      updateStep(stepKey, { attachmentName: undefined, attachmentUrl: undefined });
                    }}
                    aria-label="Quitar archivo adjunto"
                    className="h-11 w-11 md:h-auto md:w-auto inline-flex items-center justify-center text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <IoTrashOutline className="w-5 h-5 md:w-4 md:h-4" />
                  </button>
                )}
              </label>
            ) : step.attachmentName ? (
              <div className="min-h-12 md:min-h-0 px-3 sm:px-3.5 py-2 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-600">
                <IoImageOutline className="w-5 h-5 md:w-4 md:h-4 text-slate-400" />
                <span>Archivo adjunto: {step.attachmentName}</span>
              </div>
            ) : null}
          </>
        )}
      </div>
    );
  };

  const modalStepKey = whenModalTarget || 'first';
  const modalStep = currentSteps[modalStepKey];

  return (
    <div className="w-full space-y-2.5 animate-fade-in">
      <SellerPageHeader
        title="Recordatorios"
        saveStatus={saveStatus}
        lastPublishedAt={config.lastPublishedAt || settings.lastPublishedAt}
        hasPendingChanges={hasPendingChanges}
        onPublish={handlePublish}
        settings={settings}
        onNavigateSubTab={onNavigateSubTab}
      />

      {/* 7-day metric banner */}
      <div className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-2 md:px-3 md:py-1.5 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
        <span>
          {remindersPreview && remindersPreview.activeRulesCount
            ? `Reglas publicadas activas: ${remindersPreview.activeRulesCount} · Conversaciones elegibles ahora en bandeja IA: ${remindersPreview.candidatesCount || 0}`
            : 'Publica tus reglas de seguimiento para evaluar conversaciones abiertas en tu bandeja IA.'}
        </span>
      </div>

      {/* Temperature Tabs */}
      <Tabs
        value={config.activeTemp}
        onValueChange={(val) => {
          const id = val as ReminderTemperatureKey;
          const next = { ...configRef.current, activeTemp: id };
          configRef.current = next;
          setConfig(next);
          if (canEdit) {
            saveWorkspaceConfigSection(settings.username, 'reminders', next);
          }
        }}
        className="w-full"
      >
        <TabsList className="grid w-full grid-cols-3 h-11 md:h-9 p-0.5 rounded-xl bg-slate-200/70 border border-slate-200/80">
          {(
            [
              ['frio', 'Frío'],
              ['tibio', 'Tibio'],
              ['caliente', 'Caliente'],
            ] as Array<[ReminderTemperatureKey, string]>
          ).map(([id, label]) => (
            <TabsTrigger
              key={id}
              value={id}
              className="rounded-lg text-base md:text-[0.78125rem] font-semibold select-none data-[state=active]:bg-white data-[state=active]:text-[#164e43] data-[state=active]:shadow-2xs"
            >
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="space-y-2.5">
        {renderStepCard('first', 1, 'Primer recordatorio')}
        {renderStepCard('second', 2, 'Segundo recordatorio')}
      </div>

      {/* Modal Probar con IA */}
      <Dialog
        open={Boolean(exampleModalTarget)}
        onOpenChange={(open) => {
          if (!open) setExampleModalTarget(null);
        }}
      >
        <DialogContent className="h-dvh w-full max-w-none rounded-none md:h-auto md:max-w-[35rem] md:rounded-2xl p-0 overflow-hidden gap-0 flex flex-col">
          <DialogHeader className="px-4 md:px-3.5 py-3 md:py-2.5 border-b border-slate-100 text-left shrink-0">
            <div className="flex items-center gap-2 pr-8">
              <DialogTitle className="text-base md:text-[0.9375rem] font-bold text-slate-900">Prueba real con IA</DialogTitle>
              <span className="text-xs text-slate-400">
                {exampleModalTarget === 'first' ? '1.er recordatorio' : '2.do recordatorio'}
              </span>
            </div>
            <DialogDescription className="sr-only">
              Simula cómo el vendedor IA redactará el recordatorio según el escenario.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 p-4 md:p-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3 md:space-y-2.5 md:max-h-[75dvh] overflow-y-auto">
            <div className="flex flex-wrap gap-2 md:gap-1.5">
              {SCENARIO_OPTIONS.map((sc) => {
                const active = !selectedCandidateConvId && sc.id === activeExampleScenario;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    disabled={exampleLoading}
                    onClick={() => {
                      if (!exampleModalTarget) return;
                      setSelectedCandidateConvId('');
                      setActiveExampleScenario(sc.id);
                      void runAiExamplePreview(exampleModalTarget, sc.id);
                    }}
                    className={`min-h-11 md:min-h-0 px-3.5 py-2 md:py-1.5 rounded-full border text-sm md:text-[0.78125rem] font-medium cursor-pointer transition-colors disabled:opacity-60 select-none ${
                      active
                        ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43] font-semibold'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {sc.label}
                  </button>
                );
              })}
            </div>

            {remindersPreview?.candidates && remindersPreview.candidates.length > 0 && (
              <div className="space-y-1">
                <Label className="block text-xs md:text-[0.71875rem] font-semibold text-slate-600">
                  O probar con una conversación abierta real:
                </Label>
                <Select
                  value={selectedCandidateConvId || '__sim__'}
                  onValueChange={(val) => {
                    if (!exampleModalTarget) return;
                    const convId = val === '__sim__' ? '' : val;
                    setSelectedCandidateConvId(convId);
                    if (convId) {
                      void runAiExamplePreview(exampleModalTarget, 'custom', convId);
                    } else {
                      void runAiExamplePreview(exampleModalTarget, activeExampleScenario);
                    }
                  }}
                >
                  <SelectTrigger className="w-full h-11 md:h-9 px-3 py-2 rounded-xl border-slate-200 text-base md:text-[0.78125rem] bg-white shadow-none focus:border-[#164e43]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__sim__">-- Escenario simulado con tu catálogo real --</SelectItem>
                    {remindersPreview.candidates.map((cand) => (
                      <SelectItem key={cand.conversationId} value={cand.conversationId}>
                        {cand.customerName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="rounded-2xl bg-slate-50/75 border border-slate-200/80 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs md:text-[0.71875rem] text-slate-500">
                <span>
                  Evaluado con Personalidad de {sellerName}, reglas y catálogo real
                </span>
                <button
                  type="button"
                  disabled={exampleLoading}
                  onClick={() => {
                    if (!exampleModalTarget) return;
                    void runAiExamplePreview(
                      exampleModalTarget,
                      selectedCandidateConvId ? 'custom' : activeExampleScenario,
                      selectedCandidateConvId || undefined
                    );
                  }}
                  className="relative before:absolute before:-inset-2 md:before:hidden inline-flex items-center gap-1 text-[#164e43] font-semibold hover:underline cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <IoRefreshOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
                  <span>Regenerar</span>
                </button>
              </div>

              {exampleLoading ? (
                <div className="py-4 text-center text-sm md:text-[0.78125rem] text-slate-500">
                  Generando evaluación y mensaje con IA real...
                </div>
              ) : exampleResult && !exampleResult.success ? (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-sm md:text-[0.78125rem] text-rose-700">
                  {exampleResult.error || 'No se pudo generar el recordatorio con IA.'}
                </div>
              ) : exampleResult ? (
                <>
                  {exampleResult.sampleConversation &&
                    exampleResult.sampleConversation.map((m, idx) => (
                      <div
                        key={idx}
                        className={`flex flex-col ${m.who === 'store' ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm md:text-[0.78125rem] leading-snug ${
                            m.who === 'store'
                              ? 'bg-[#164e43] text-white'
                              : 'bg-white border border-slate-200 text-slate-800'
                          }`}
                        >
                          {m.text}
                        </div>
                      </div>
                    ))}

                  {exampleResult.shouldSend === false ? (
                    <div className="rounded-xl bg-white border border-slate-200 p-3.5 text-sm md:text-[0.78125rem] text-slate-700">
                      🚫 {exampleResult.blockedReason || 'Este caso está bloqueado o desactivado: no se enviará recordatorio.'}
                    </div>
                  ) : (
                    <div className="flex flex-col items-end">
                      <span className="text-xs md:text-[0.6875rem] font-semibold text-[#164e43] mb-1">
                        ✨ {sellerName} escribiría
                      </span>
                      <div className="max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm md:text-[0.78125rem] leading-snug bg-[#ecfdf5] text-[#062019] border border-[#bbf7d0]">
                        {exampleResult.messageText}
                      </div>
                    </div>
                  )}
                </>
              ) : null}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Cuándo enviar */}
      <Dialog
        open={Boolean(whenModalTarget)}
        onOpenChange={(open) => {
          if (!open) setWhenModalTarget(null);
        }}
      >
        <DialogContent className="h-dvh w-full max-w-none rounded-none md:h-auto md:max-w-[35rem] md:rounded-2xl p-0 overflow-hidden gap-0 flex flex-col">
          <DialogHeader className="px-4 md:px-3.5 py-3 md:py-2.5 border-b border-slate-100 text-left shrink-0">
            <DialogTitle className="text-base md:text-[0.9375rem] font-bold text-slate-900">Cuándo enviar</DialogTitle>
            <DialogDescription className="sr-only">
              Selecciona los casos y reglas personalizadas para enviar recordatorios.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 divide-y divide-slate-100 md:max-h-[75dvh] overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]">
            {(
              [
                [
                  'noPago',
                  'No pagó todavía',
                  'Recordarle el pago con cariño. Si pidió los datos de pago, mandarlos de nuevo.',
                ],
                ['hizoPregunta', 'Hizo una pregunta', 'Responder lo que quedó pendiente.'],
                ['mostroInteres', 'Mostró interés', 'Retomar con una pregunta simple.'],
                ['loVaAPensar', 'Lo va a pensar', 'Escribir con calma, sin presionar.'],
              ] as Array<[keyof ReminderStepConfig['sendCases'], string, string]>
            ).map(([key, label, sub]) => {
              const checked = modalStep.sendCases[key];
              return (
                <div key={key} className="min-h-14 md:min-h-0 px-4 md:px-3.5 py-3 md:py-2 flex items-start justify-between gap-2.5">
                  <div className="space-y-0.5">
                    <p className="text-sm md:text-[0.8125rem] font-semibold text-slate-900">{label}</p>
                    <p className="text-xs md:text-[0.71875rem] text-[#164e43]">✨ {sub}</p>
                  </div>
                  <Switch
                    aria-label={label}
                    disabled={!canEdit}
                    checked={checked}
                    onCheckedChange={(val) =>
                      updateStep(modalStepKey, {
                        sendCases: { ...modalStep.sendCases, [key]: val },
                      })
                    }
                    className="data-[state=checked]:bg-[#164e43] shrink-0"
                  />
                </div>
              );
            })}

            <div className="p-4 md:p-3.5 space-y-2.5 md:space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-base md:text-[0.84375rem] font-bold text-slate-900">Tus reglas</span>
                {canEdit && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={modalStep.customRules.length >= 3}
                    onClick={() => {
                      setRuleWhen('');
                      setRuleWhat('');
                      setNewRuleModalOpen(true);
                    }}
                    className="h-11 md:h-8 px-3 md:px-2.5 rounded-xl border-slate-200 bg-white hover:border-[#164e43] text-sm md:text-xs font-semibold text-slate-800"
                  >
                    <IoAddOutline className="w-5 h-5 md:w-4 md:h-4" />
                    <span>Regla</span>
                  </Button>
                )}
              </div>

              {modalStep.customRules.length === 0 ? (
                <p className="text-xs text-slate-400">Todavía no tienes reglas.</p>
              ) : (
                <div className="space-y-1.5">
                  {modalStep.customRules.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-xl border border-slate-200 p-3 md:p-2.5 flex items-start justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">{r.when}</p>
                        <p className="text-slate-600">{r.whatToDo}</p>
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() =>
                            updateStep(modalStepKey, {
                              customRules: modalStep.customRules.filter((x) => x.id !== r.id),
                            })
                          }
                          aria-label="Eliminar regla"
                          className="h-11 w-11 md:h-auto md:w-auto inline-flex items-center justify-center text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                        >
                          <IoTrashOutline className="w-5 h-5 md:w-4 md:h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="min-h-12 md:min-h-0 rounded-xl border border-slate-200 px-3 py-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <IoLockClosedOutline className="w-4 h-4 text-slate-400" />
                  <span>5 reglas fijas</span>
                </span>
                <button
                  type="button"
                  onClick={() => setFixedRulesModalOpen(true)}
                  className="relative before:absolute before:-inset-2 md:before:hidden text-xs font-semibold text-[#164e43] hover:underline cursor-pointer"
                >
                  Ver
                </button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Nueva regla */}
      <Dialog open={newRuleModalOpen} onOpenChange={setNewRuleModalOpen}>
        <DialogContent className="h-dvh w-full max-w-none rounded-none md:h-auto md:max-w-[35rem] md:rounded-2xl p-0 overflow-hidden gap-0 flex flex-col">
          <DialogHeader className="px-4 md:px-3.5 py-3 md:py-2.5 border-b border-slate-100 text-left shrink-0">
            <div className="flex items-center gap-2 pr-8">
              <DialogTitle className="text-base md:text-[0.9375rem] font-bold text-slate-900">Nueva regla</DialogTitle>
              <span className="text-xs text-slate-400">
                {modalStep.customRules.length + 1} de 3 reglas
              </span>
            </div>
            <DialogDescription className="sr-only">
              Define cuándo se activa la regla y qué debe responder el vendedor.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 p-4 md:p-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3 md:space-y-2.5 overflow-y-auto">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <Label className="font-semibold text-slate-800">¿Cuándo?</Label>
                <span className="text-slate-400">{ruleWhen.length}/80</span>
              </div>
              <Input
                type="text"
                maxLength={80}
                value={ruleWhen}
                onChange={(e) => setRuleWhen(e.target.value)}
                placeholder="Ej.: si pregunta por el envío"
                className="h-11 md:h-9 px-3 rounded-xl border-slate-200 text-base md:text-[0.8125rem] shadow-none focus-visible:border-[#164e43]"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {[
                  'Si pide fotos',
                  'Si pregunta el pedido mínimo',
                  'Si pregunta por el envío',
                  'Siempre',
                ].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setRuleWhen(chip)}
                    className={`min-h-10 md:min-h-0 px-3 md:px-2.5 py-1 md:py-0.5 rounded-full border text-xs md:text-[0.71875rem] font-medium cursor-pointer ${
                      ruleWhen === chip
                        ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <Label className="font-semibold text-slate-800">¿Qué hace?</Label>
                <span className="text-slate-400">{ruleWhat.length}/200</span>
              </div>
              <Textarea
                rows={3}
                maxLength={200}
                value={ruleWhat}
                onChange={(e) => setRuleWhat(e.target.value)}
                placeholder="Ej.: recordar que enviamos el mismo día a Lima y por agencia a provincia"
                className="px-3 py-2 rounded-xl border-slate-200 text-base md:text-[0.8125rem] shadow-none focus-visible:border-[#164e43]"
              />
            </div>

            <p className="hidden md:flex items-center gap-1.5 text-[0.71875rem] text-slate-400">
              <IoLockClosedOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
              <span>Las reglas fijas ganan a las tuyas</span>
            </p>

            <Button
              type="button"
              disabled={!ruleWhen.trim() || !ruleWhat.trim()}
              onClick={() => {
                const newRule: ReminderCustomRule = {
                  id: `rule-${Date.now()}`,
                  when: ruleWhen.trim(),
                  whatToDo: ruleWhat.trim(),
                };
                updateStep(modalStepKey, {
                  customRules: [...modalStep.customRules, newRule],
                });
                setNewRuleModalOpen(false);
                notifyAction('Regla guardada correctamente', 'success');
              }}
              className="w-full h-12 md:h-9 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.8125rem] font-semibold"
            >
              Guardar regla
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal 5 reglas fijas */}
      <Dialog open={fixedRulesModalOpen} onOpenChange={setFixedRulesModalOpen}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-[25rem] rounded-2xl p-4 sm:p-5 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-2.5 gap-0">
          <DialogHeader className="text-left">
            <DialogTitle className="text-base md:text-[0.9375rem] font-bold text-slate-900">
              5 reglas fijas de seguridad
            </DialogTitle>
            <DialogDescription className="sr-only">
              Reglas de protección aplicadas automáticamente a todos los recordatorios.
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-1.5 text-xs text-slate-700">
            {fixedRulesList.map((rule, i) => (
              <li key={i} className="p-2.5 md:p-2 rounded-xl bg-slate-50 border border-slate-200/70">
                {i + 1}. {rule}
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button
              type="button"
              onClick={() => setFixedRulesModalOpen(false)}
              className="w-full sm:w-auto h-12 md:h-9 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-xs font-semibold"
            >
              Entendido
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

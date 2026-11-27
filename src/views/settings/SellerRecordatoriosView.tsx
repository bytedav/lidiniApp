import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/button';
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

  const handlePublish = async () => {
    if (!canEdit) return;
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
      return;
    }
    setHasPendingChanges(false);
    setSaveStatus('saved-now');
    notifyAction('Configuración de recordatorios publicada', 'success');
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
        <div className="px-3 sm:px-3.5 py-2 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-5 h-5 rounded-full border border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-700 flex items-center justify-center shrink-0">
              {indexNum}
            </span>
            <span className="text-[13px] font-semibold text-slate-900">{title}</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[12px] font-medium text-slate-400">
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
            <div className="px-3 sm:px-3.5 py-1.5 bg-[#ecfdf5]/80 border-b border-[#bbf7d0]/70 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <IoSparklesOutline className="w-3.5 h-3.5 text-[#164e43]" />
                <span className="text-[12.5px] font-semibold text-[#164e43]">El vendedor escribe</span>
                {!step.sellerWrites && (
                  <span className="px-2 py-0.5 rounded-full bg-white text-[#164e43] border border-[#bbf7d0] text-[10.5px] font-semibold">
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
                    <span className="text-[12.5px] font-medium text-slate-600">Cómo escribe</span>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingStyleTarget(stepKey);
                          setStyleDraft(step.writingStyle);
                        }}
                        className="text-[13px] font-semibold text-[#164e43] hover:underline cursor-pointer"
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
                        className="px-3.5 py-2.5 rounded-xl border-[#164e43] text-[13px] text-slate-900 shadow-none focus-visible:border-[#164e43]"
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setEditingStyleTarget(null)}
                          className="rounded-lg text-[12px] font-semibold text-slate-600"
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
                          className="rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-[12px] font-semibold"
                        >
                          Guardar
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-slate-100/90 px-3 py-2 text-[12.5px] text-slate-800 leading-snug">
                      {step.writingStyle}
                    </div>
                  )}

                  <p className="text-[11px] text-slate-400">ⓘ Texto estándar · puedes cambiarlo</p>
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
                  className="w-full px-3 sm:px-3.5 py-2 flex items-center justify-between gap-2 hover:bg-slate-50/70 transition-colors cursor-pointer text-left"
                >
                  <span className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-slate-900">
                    <IoSparklesOutline className="w-4 h-4 text-[#164e43]" />
                    <span>Probar con IA</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[12.5px] text-slate-500">
                    <span>Simular escenario</span>
                    <IoChevronForwardOutline className="w-4 h-4" />
                  </span>
                </button>

                {/* Cuándo enviar */}
                <button
                  type="button"
                  onClick={() => setWhenModalTarget(stepKey)}
                  className="w-full px-3 sm:px-3.5 py-2 flex items-center justify-between gap-2 hover:bg-slate-50/70 transition-colors cursor-pointer text-left"
                >
                  <span className="text-[12.5px] font-semibold text-slate-900">Cuándo enviar</span>
                  <span className="inline-flex items-center gap-1 text-[12.5px] text-slate-500">
                    <span>{activeCasesCount} de 4 casos</span>
                    <IoChevronForwardOutline className="w-4 h-4" />
                  </span>
                </button>

                {/* 5 reglas fijas */}
                <div className="px-3 sm:px-3.5 py-2 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-slate-800">
                    <IoLockClosedOutline className="w-3.5 h-3.5 text-slate-400" />
                    <span>5 reglas fijas</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setFixedRulesModalOpen(true)}
                    className="text-[12.5px] font-semibold text-[#164e43] hover:underline cursor-pointer"
                  >
                    Ver
                  </button>
                </div>

                {/* Footer action */}
                {canEdit && (
                  <div className="px-3 sm:px-3.5 py-1.5 text-[11.5px] text-slate-500 flex flex-wrap items-center gap-1.5 bg-slate-50/40">
                    <span>Se aplica cuando publiques tu vendedor ·</span>
                    <button
                      type="button"
                      onClick={handlePublish}
                      className="font-semibold text-[#164e43] hover:underline cursor-pointer"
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
                    className="border-0 shadow-none bg-transparent px-0 py-0 text-[13.5px] text-slate-900 resize-none focus-visible:ring-0 disabled:opacity-75"
                  />
                  {canEdit && (
                    <div className="flex flex-wrap items-center justify-between gap-2 relative">
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => void handleRequestAiTemplateSuggestions(stepKey)}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-semibold cursor-pointer"
                        >
                          <IoSparklesOutline className="w-3.5 h-3.5" />
                          <span>Sugerir con IA</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setEmojiPickerTarget((prev) => (prev === stepKey ? null : stepKey))
                          }
                          className="text-slate-500 hover:text-slate-800 cursor-pointer"
                          title="Insertar emoji"
                        >
                          <IoHappyOutline className="w-4 h-4" />
                        </button>

                        <span className="hidden sm:inline text-[12px] text-slate-400">
                          Genera borradores con la personalidad de {sellerName}
                        </span>
                      </div>

                    <span className="text-[12px] text-slate-400 tabular-nums">
                      {step.fixedMessage.length}/500
                    </span>

                    {emojiPickerTarget === stepKey && (
                      <div className="absolute left-24 bottom-9 z-20 rounded-xl border border-slate-200 bg-white shadow-xl p-2 flex gap-1">
                        {QUICK_EMOJIS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => {
                              updateStep(stepKey, { fixedMessage: `${step.fixedMessage} ${em}`.trim() });
                              setEmojiPickerTarget(null);
                            }}
                            className="w-8 h-8 rounded-lg hover:bg-slate-100 text-base cursor-pointer"
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    )}

                    {templatesPickerTarget === stepKey && (
                      <div className="absolute left-0 bottom-9 z-20 w-80 sm:w-96 rounded-xl border border-slate-200 bg-white shadow-xl p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-100">
                          <span className="text-[11.5px] font-semibold text-slate-700">
                            Sugerencias generadas por IA
                          </span>
                          <button
                            type="button"
                            onClick={() => setTemplatesPickerTarget(null)}
                            className="text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            <IoCloseOutline className="w-4 h-4" />
                          </button>
                        </div>
                        {aiTemplatesLoading ? (
                          <div className="py-4 text-center text-[12px] text-slate-500">
                            Generando propuestas con la personalidad y catálogo real...
                          </div>
                        ) : aiTemplatesError ? (
                          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[12px] text-rose-700">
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
                              className="w-full text-left px-3 py-2 rounded-lg text-[12px] text-slate-700 hover:bg-[#ecfdf5] hover:text-[#164e43] cursor-pointer"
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
              <label className="px-3 sm:px-3.5 py-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[12px] font-semibold text-[#164e43] hover:bg-slate-50/70 cursor-pointer">
                <span className="inline-flex items-center gap-2">
                  <IoImageOutline className="w-4 h-4" />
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
                    updateStep(stepKey, { attachmentName: file.name, attachmentUrl: res.url });
                    notifyAction(`Adjunto "${file.name}" cargado`, 'success');
                  }}
                />
                {step.attachmentName && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      if (step.attachmentUrl && step.attachmentUrl.startsWith('http')) {
                        void deleteImageFromR2(step.attachmentUrl);
                      }
                      updateStep(stepKey, { attachmentName: undefined, attachmentUrl: undefined });
                    }}
                    className="text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <IoTrashOutline className="w-4 h-4" />
                  </button>
                )}
              </label>
            ) : step.attachmentName ? (
              <div className="px-3 sm:px-3.5 py-2 border-t border-slate-100 flex items-center gap-2 text-[12px] text-slate-600">
                <IoImageOutline className="w-4 h-4 text-slate-400" />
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
        subtitle="Seguimiento automático según la intención de compra de cada conversación."
        saveStatus={saveStatus}
        lastPublishedAt={config.lastPublishedAt || settings.lastPublishedAt}
        hasPendingChanges={hasPendingChanges}
        onPublish={handlePublish}
        settings={settings}
        onNavigateSubTab={onNavigateSubTab}
      />

      {/* 7-day metric banner */}
      <div className="rounded-xl border border-slate-200/80 bg-white px-3 py-1.5 text-[12px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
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
        <TabsList className="grid w-full grid-cols-3 h-8.5 p-0.5 rounded-xl bg-slate-200/70 border border-slate-200/80">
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
              className="rounded-lg text-[12.5px] font-semibold data-[state=active]:bg-white data-[state=active]:text-[#164e43] data-[state=active]:shadow-2xs"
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
        <DialogContent className="sm:max-w-md rounded-2xl p-0 overflow-hidden gap-0">
          <DialogHeader className="px-3.5 py-2.5 border-b border-slate-100 text-left">
            <div className="flex items-center gap-2 pr-6">
              <DialogTitle className="text-[15px] font-bold text-slate-900">Prueba real con IA</DialogTitle>
              <span className="text-[12px] text-slate-400">
                {exampleModalTarget === 'first' ? '1.er recordatorio' : '2.do recordatorio'}
              </span>
            </div>
            <DialogDescription className="sr-only">
              Simula cómo el vendedor IA redactará el recordatorio según el escenario.
            </DialogDescription>
          </DialogHeader>

          <div className="p-3.5 space-y-2.5 max-h-[75dvh] overflow-y-auto">
            <div className="flex flex-wrap gap-1.5">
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
                    className={`px-3.5 py-1.5 rounded-full border text-[12.5px] font-medium cursor-pointer transition-colors disabled:opacity-60 ${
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
                <Label className="block text-[11.5px] font-semibold text-slate-600">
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
                  <SelectTrigger className="w-full h-auto px-3 py-2 rounded-xl border-slate-200 text-[12.5px] bg-white shadow-none focus:border-[#164e43]">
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
              <div className="flex items-center justify-between text-[11.5px] text-slate-500">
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
                  className="inline-flex items-center gap-1 text-[#164e43] font-semibold hover:underline cursor-pointer disabled:opacity-50"
                >
                  <IoRefreshOutline className="w-3.5 h-3.5" />
                  <span>Regenerar</span>
                </button>
              </div>

              {exampleLoading ? (
                <div className="py-4 text-center text-[12.5px] text-slate-500">
                  Generando evaluación y mensaje con IA real...
                </div>
              ) : exampleResult && !exampleResult.success ? (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-[12.5px] text-rose-700">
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
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[12.5px] leading-snug ${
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
                    <div className="rounded-xl bg-white border border-slate-200 p-3.5 text-[12.5px] text-slate-700">
                      🚫 {exampleResult.blockedReason || 'Este caso está bloqueado o desactivado: no se enviará recordatorio.'}
                    </div>
                  ) : (
                    <div className="flex flex-col items-end">
                      <span className="text-[11px] font-semibold text-[#164e43] mb-1">
                        ✨ {sellerName} escribiría
                      </span>
                      <div className="max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[12.5px] leading-snug bg-[#ecfdf5] text-[#062019] border border-[#bbf7d0]">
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
        <DialogContent className="sm:max-w-md rounded-2xl p-0 overflow-hidden gap-0">
          <DialogHeader className="px-3.5 py-2.5 border-b border-slate-100 text-left">
            <DialogTitle className="text-[15px] font-bold text-slate-900">Cuándo enviar</DialogTitle>
            <DialogDescription className="sr-only">
              Selecciona los casos y reglas personalizadas para enviar recordatorios.
            </DialogDescription>
          </DialogHeader>

          <div className="divide-y divide-slate-100 max-h-[75dvh] overflow-y-auto">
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
                <div key={key} className="px-3.5 py-2 flex items-start justify-between gap-2.5">
                  <div className="space-y-0.5">
                    <p className="text-[13px] font-semibold text-slate-900">{label}</p>
                    <p className="text-[11.5px] text-[#164e43]">✨ {sub}</p>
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

            <div className="p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13.5px] font-bold text-slate-900">Tus reglas</span>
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
                    className="h-8 px-2.5 rounded-xl border-slate-200 bg-white hover:border-[#164e43] text-[12px] font-semibold text-slate-800"
                  >
                    <IoAddOutline className="w-4 h-4" />
                    <span>Regla</span>
                  </Button>
                )}
              </div>

              {modalStep.customRules.length === 0 ? (
                <p className="text-[12px] text-slate-400">Todavía no tienes reglas.</p>
              ) : (
                <div className="space-y-1.5">
                  {modalStep.customRules.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-xl border border-slate-200 p-2.5 flex items-start justify-between gap-2 text-[12px]"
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
                          className="text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <IoTrashOutline className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="rounded-xl border border-slate-200 px-3 py-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-[12px] font-semibold text-slate-800">
                  <IoLockClosedOutline className="w-4 h-4 text-slate-400" />
                  <span>5 reglas fijas</span>
                </span>
                <button
                  type="button"
                  onClick={() => setFixedRulesModalOpen(true)}
                  className="text-[12px] font-semibold text-[#164e43] hover:underline cursor-pointer"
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
        <DialogContent className="sm:max-w-md rounded-2xl p-0 overflow-hidden gap-0">
          <DialogHeader className="px-3.5 py-2.5 border-b border-slate-100 text-left">
            <div className="flex items-center gap-2 pr-6">
              <DialogTitle className="text-[15px] font-bold text-slate-900">Nueva regla</DialogTitle>
              <span className="text-[12px] text-slate-400">
                {modalStep.customRules.length + 1} de 3 reglas
              </span>
            </div>
            <DialogDescription className="sr-only">
              Define cuándo se activa la regla y qué debe responder el vendedor.
            </DialogDescription>
          </DialogHeader>

          <div className="p-3.5 space-y-2.5">
            <div>
              <div className="flex items-center justify-between text-[12px] mb-1">
                <Label className="font-semibold text-slate-800">¿Cuándo?</Label>
                <span className="text-slate-400">{ruleWhen.length}/80</span>
              </div>
              <Input
                type="text"
                maxLength={80}
                value={ruleWhen}
                onChange={(e) => setRuleWhen(e.target.value)}
                placeholder="Ej.: si pregunta por el envío"
                className="h-9 px-3 rounded-xl border-slate-200 text-[13px] shadow-none focus-visible:border-[#164e43]"
              />
              <div className="flex flex-wrap gap-1.5 mt-1.5">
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
                    className={`px-2.5 py-0.5 rounded-full border text-[11.5px] font-medium cursor-pointer ${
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
              <div className="flex items-center justify-between text-[12px] mb-1">
                <Label className="font-semibold text-slate-800">¿Qué hace?</Label>
                <span className="text-slate-400">{ruleWhat.length}/200</span>
              </div>
              <Textarea
                rows={3}
                maxLength={200}
                value={ruleWhat}
                onChange={(e) => setRuleWhat(e.target.value)}
                placeholder="Ej.: recordar que enviamos el mismo día a Lima y por agencia a provincia"
                className="px-3 py-2 rounded-xl border-slate-200 text-[13px] shadow-none focus-visible:border-[#164e43]"
              />
            </div>

            <p className="text-[11.5px] text-slate-400 flex items-center gap-1.5">
              <IoLockClosedOutline className="w-3.5 h-3.5" />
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
              className="w-full h-9 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold"
            >
              Guardar regla
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal 5 reglas fijas */}
      <Dialog open={fixedRulesModalOpen} onOpenChange={setFixedRulesModalOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-3.5 sm:p-4 space-y-2.5 gap-0">
          <DialogHeader className="text-left">
            <DialogTitle className="text-[15px] font-bold text-slate-900">
              5 reglas fijas de seguridad
            </DialogTitle>
            <DialogDescription className="sr-only">
              Reglas de protección aplicadas automáticamente a todos los recordatorios.
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-1.5 text-[12px] text-slate-700">
            {fixedRulesList.map((rule, i) => (
              <li key={i} className="p-2 rounded-xl bg-slate-50 border border-slate-200/70">
                {i + 1}. {rule}
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button
              type="button"
              onClick={() => setFixedRulesModalOpen(false)}
              className="rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[12px] font-semibold"
            >
              Entendido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

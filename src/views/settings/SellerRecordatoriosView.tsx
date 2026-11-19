import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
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
import { fetchRemindersPreviewApi } from '../../services/chatbotService';
import { SellerPageHeader, SaveSyncStatus, formatPublishedTimestamp } from './SellerPageHeader';
import { notifyAction } from '../../components/ActionToast';
import {
  IoAddOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoHappyOutline,
  IoImageOutline,
  IoLockClosedOutline,
  IoSparklesOutline,
  IoTrashOutline,
} from '../../components/Icons';

interface SellerRecordatoriosViewProps {
  settings: StoreSettings;
  productsCount?: number;
  onNavigateSubTab: (tab: ConfiguracionSubTab) => void;
}

const FIXED_REMINDER_RULES = [
  'Si el cliente dijo explícitamente que no está interesado ("no gracias", "no me interesa"), nunca se envía recordatorio.',
  'Si el cliente ya completó el pago o tiene un pedido confirmado en curso, el seguimiento se detiene automáticamente.',
  'Si un asesor humano intervino manualmente en el chat en las últimas 2 horas, Maya respeta la pausa.',
  'Nunca se envía más de 1 primer recordatorio (y 1 segundo recordatorio solo para clientes Caliente) por conversación abierta.',
  'Siempre se respeta la ventana horaria permitida de mensajes de WhatsApp (24h).',
];

const REMINDER_TEMPLATES = [
  '¡Hola! Separamos tu consulta por un momento 😊 ¿Te gustaría que te ayude a confirmar tu pedido o ver otro modelo?',
  'Gracias por tu interés 🙌 Estás a un paso de tener tu pedido listo. ¿Hay algo que te impida concretar? Estoy aquí para ayudarte.',
  '¡Hola! Quería saber si lograste revisar el catálogo. Si tienes alguna duda con talla o envío, me avisas.',
];

const QUICK_EMOJIS = ['🙌', '😊', '✨', '💚', '🛍️', '🚚', '👇', '💬'];

const EXAMPLE_SCENARIOS: Array<{
  id: string;
  label: string;
  messages: Array<{ who: 'client' | 'store' | 'fixed' | 'ai'; text: string }>;
  blockedNote?: string;
}> = [
  {
    id: 'no-pago',
    label: 'No pagó',
    messages: [
      { who: 'client', text: 'Hola, quiero las zapatillas blancas en talla 38' },
      { who: 'store', text: '¡Hola! Sí las tenemos en 38. El total con envío es S/ 120.' },
      { who: 'client', text: 'Perfecto, ¿cómo pago?' },
      {
        who: 'store',
        text: 'Puedes hacer el pago por Yape o transferencia. Cuando lo hagas, mándame el comprobante y despacho tu pedido.',
      },
      { who: 'client', text: 'Dale, en un rato hago el pago' },
      {
        who: 'ai',
        text: '¡Hola! Te recuerdo con cariño que sigo atenta por si deseas enviarme tu comprobante para alistar tu despacho hoy mismo 💚',
      },
    ],
  },
  {
    id: 'pregunta',
    label: 'Hizo una pregunta',
    messages: [
      { who: 'client', text: '¿Hacen envíos hoy a Miraflores?' },
      { who: 'store', text: 'Sí, si confirmas antes de la 1:00 pm te llega hoy mismo antes de las 6:00 pm.' },
      { who: 'ai', text: '¡Hola! ¿Te gustaría que separemos tu envío para el despacho de hoy? 🚚' },
    ],
  },
  {
    id: 'interes',
    label: 'Mostró interés',
    messages: [
      { who: 'client', text: 'Me encantó el modelo negro mate' },
      { who: 'store', text: '¡Excelente elección! Quedan pocas unidades disponibles.' },
      { who: 'ai', text: '¿Quieres que te reserve una unidad en negro mate antes que se agoten? ✨' },
    ],
  },
  {
    id: 'pensar',
    label: 'Lo va a pensar',
    messages: [
      { who: 'client', text: 'Déjame pensarlo y te confirmo' },
      { who: 'store', text: '¡Claro! Aquí estoy cuando lo decidas.' },
      { who: 'ai', text: '¡Hola! Sin compromiso, te cuento que seguimos con stock disponible por si te animas 😊' },
    ],
  },
  {
    id: 'ya-pago',
    label: 'Ya pagó',
    messages: [],
    blockedNote: 'Ya completó el pago: el vendedor no escribe y no sale ningún recordatorio. Es una regla fija.',
  },
  {
    id: 'dijo-no',
    label: 'Dijo que no',
    messages: [],
    blockedNote: 'Dijo que no quiere: el vendedor no escribe y no sale nada. Es una regla fija.',
  },
];

export const SellerRecordatoriosView: React.FC<SellerRecordatoriosViewProps> = ({
  settings,
  productsCount = 0,
  onNavigateSubTab,
}) => {
  const [config, setConfig] = useState<SellerRemindersConfig>(
    () =>
      loadWorkspaceConfig(settings.username, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.whatsappNumber,
        country: settings.country,
      }).reminders
  );
  const [saveStatus, setSaveStatus] = useState<SaveSyncStatus>('synced');
  const [hasPendingChanges, setHasPendingChanges] = useState(false);
  const [remindersPreview, setRemindersPreview] = useState<{
    enabled?: boolean;
    activeRulesCount?: number;
    candidatesCount?: number;
  } | null>(null);

  useEffect(() => {
    const sync = () => {
      setConfig(
        loadWorkspaceConfig(settings.username, {
          storeName: settings.businessName,
          email: settings.email,
          phone: settings.whatsappNumber,
          country: settings.country,
        }).reminders
      );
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
        });
      }
    }).catch(() => {});
  }, [settings.username, settings.id, saveStatus]);

  // Interactive modals
  const [editingStyleTarget, setEditingStyleTarget] = useState<'first' | 'second' | null>(null);
  const [styleDraft, setStyleDraft] = useState('');
  const [exampleModalTarget, setExampleModalTarget] = useState<'first' | 'second' | null>(null);
  const [activeExampleScenario, setActiveExampleScenario] = useState('no-pago');
  const [whenModalTarget, setWhenModalTarget] = useState<'first' | 'second' | null>(null);
  const [newRuleModalOpen, setNewRuleModalOpen] = useState(false);
  const [ruleWhen, setRuleWhen] = useState('');
  const [ruleWhat, setRuleWhat] = useState('');
  const [fixedRulesModalOpen, setFixedRulesModalOpen] = useState(false);
  const [templatesPickerTarget, setTemplatesPickerTarget] = useState<'first' | 'second' | null>(null);
  const [emojiPickerTarget, setEmojiPickerTarget] = useState<'first' | 'second' | null>(null);

  const activeTemp = config.activeTemp;
  const currentSteps = config.steps[activeTemp];

  const updateStep = (stepKey: 'first' | 'second', patch: Partial<ReminderStepConfig>) => {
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
    setSaveStatus('saving');
    const stamp = formatPublishedTimestamp(new Date());
    setConfig((prev) => {
      const next = { ...prev, lastPublishedAt: stamp };
      saveWorkspaceConfigSection(settings.username, 'reminders', next);
      return next;
    });
    await publishAgentSnapshot(settings.username, stamp, settings.id);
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
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-6 h-6 rounded-full border border-slate-200 bg-slate-50 text-[12px] font-bold text-slate-700 flex items-center justify-center shrink-0">
              {indexNum}
            </span>
            <span className="text-[14px] font-semibold text-slate-900">{title}</span>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[12.5px] font-medium text-slate-400">
              {isSecondLockedForTemp
                ? 'Solo disponible en Caliente'
                : !isStepEnabled
                  ? 'Sin segundo recordatorio'
                  : step.delayLabel}
            </span>
            <button
              type="button"
              disabled={isSecondLockedForTemp}
              title={
                isSecondLockedForTemp
                  ? 'El segundo recordatorio solo está disponible en la opción Caliente'
                  : `Activar ${title}`
              }
              onClick={() => {
                if (isSecondLockedForTemp) return;
                updateStep(stepKey, { enabled: !step.enabled });
              }}
              className={`w-11 h-6 rounded-full p-0.5 transition-colors ${
                isSecondLockedForTemp
                  ? 'bg-slate-200 cursor-not-allowed'
                  : isStepEnabled
                    ? 'bg-[#164e43] cursor-pointer'
                    : 'bg-slate-300 cursor-pointer'
              }`}
              aria-label={`Activar ${title}`}
              aria-disabled={isSecondLockedForTemp}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                  isStepEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        {isStepEnabled && (
          <>
            {/* El vendedor escribe Toggle Row */}
            <div className="px-5 py-3 bg-[#ecfdf5]/80 border-b border-[#bbf7d0]/70 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <IoSparklesOutline className="w-4 h-4 text-[#164e43]" />
                <span className="text-[13px] font-semibold text-[#164e43]">El vendedor escribe</span>
                {!step.sellerWrites && (
                  <span className="px-2 py-0.5 rounded-full bg-white text-[#164e43] border border-[#bbf7d0] text-[11px] font-semibold">
                    Nuevo
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => updateStep(stepKey, { sellerWrites: !step.sellerWrites })}
                className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                  step.sellerWrites ? 'bg-[#164e43]' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                    step.sellerWrites ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {step.sellerWrites ? (
              <div className="divide-y divide-slate-100">
                {/* Cómo escribe */}
                <div className="p-5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-medium text-slate-600">Cómo escribe</span>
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
                  </div>

                  {editingStyleTarget === stepKey ? (
                    <div className="space-y-2">
                      <textarea
                        rows={2}
                        value={styleDraft}
                        onChange={(e) => setStyleDraft(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#164e43] text-[13px] text-slate-900 outline-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingStyleTarget(null)}
                          className="px-3 py-1 rounded-lg border border-slate-200 text-[12px] font-semibold text-slate-600 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            updateStep(stepKey, { writingStyle: styleDraft.trim() || step.writingStyle });
                            setEditingStyleTarget(null);
                          }}
                          className="px-3 py-1 rounded-lg bg-[#164e43] text-white text-[12px] font-semibold cursor-pointer"
                        >
                          Guardar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-slate-100/90 px-4 py-3 text-[13px] text-slate-800 leading-snug">
                      {step.writingStyle}
                    </div>
                  )}

                  <p className="text-[11.5px] text-slate-400">ⓘ Texto estándar · puedes cambiarlo</p>
                </div>

                {/* Ver ejemplo */}
                <button
                  type="button"
                  onClick={() => {
                    setExampleModalTarget(stepKey);
                    setActiveExampleScenario('no-pago');
                  }}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-2 hover:bg-slate-50/70 transition-colors cursor-pointer text-left"
                >
                  <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-slate-900">
                    <IoSparklesOutline className="w-4 h-4 text-[#164e43]" />
                    <span>Ver ejemplo</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[13px] text-slate-500">
                    <span>No pagó</span>
                    <IoChevronForwardOutline className="w-4 h-4" />
                  </span>
                </button>

                {/* Cuándo enviar */}
                <button
                  type="button"
                  onClick={() => setWhenModalTarget(stepKey)}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-2 hover:bg-slate-50/70 transition-colors cursor-pointer text-left"
                >
                  <span className="text-[13px] font-semibold text-slate-900">Cuándo enviar</span>
                  <span className="inline-flex items-center gap-1 text-[13px] text-slate-500">
                    <span>{activeCasesCount} de 4 casos</span>
                    <IoChevronForwardOutline className="w-4 h-4" />
                  </span>
                </button>

                {/* 5 reglas fijas */}
                <div className="px-5 py-3.5 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-slate-800">
                    <IoLockClosedOutline className="w-4 h-4 text-slate-400" />
                    <span>5 reglas fijas</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setFixedRulesModalOpen(true)}
                    className="text-[13px] font-semibold text-[#164e43] hover:underline cursor-pointer"
                  >
                    Ver
                  </button>
                </div>

                {/* Footer action */}
                <div className="px-5 py-3 text-[12px] text-slate-500 flex flex-wrap items-center gap-1.5 bg-slate-50/40">
                  <span>Se aplica cuando publiques tu vendedor ·</span>
                  <button
                    type="button"
                    onClick={handlePublish}
                    className="font-semibold text-[#164e43] hover:underline cursor-pointer"
                  >
                    Publicar
                  </button>
                </div>
              </div>
            ) : (
              /* Fixed message editor */
              <div className="p-5 space-y-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-3">
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={step.fixedMessage}
                    onChange={(e) => updateStep(stepKey, { fixedMessage: e.target.value })}
                    placeholder="Escribe el mensaje fijo que enviará tu tienda..."
                    className="w-full bg-transparent text-[13.5px] text-slate-900 outline-none resize-none"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 relative">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setTemplatesPickerTarget((prev) => (prev === stepKey ? null : stepKey))
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-semibold cursor-pointer"
                      >
                        <IoSparklesOutline className="w-3.5 h-3.5" />
                        <span>Plantillas</span>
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
                        Haz clic en &quot;Plantillas&quot; para sugerencias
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
                      <div className="absolute left-0 bottom-9 z-20 w-80 rounded-xl border border-slate-200 bg-white shadow-xl p-2 space-y-1">
                        {REMINDER_TEMPLATES.map((tpl, idx) => (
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
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Attachment Footer */}
            <label className="px-5 py-3 border-t border-slate-100 flex items-center justify-between gap-2 text-[12.5px] font-semibold text-[#164e43] hover:bg-slate-50/70 cursor-pointer">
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
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    updateStep(stepKey, { attachmentName: file.name });
                    notifyAction(`Adjunto "${file.name}" cargado`, 'success');
                  }
                }}
              />
              {step.attachmentName && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    updateStep(stepKey, { attachmentName: undefined });
                  }}
                  className="text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <IoTrashOutline className="w-4 h-4" />
                </button>
              )}
            </label>
          </>
        )}
      </div>
    );
  };

  const selectedScenario =
    EXAMPLE_SCENARIOS.find((s) => s.id === activeExampleScenario) || EXAMPLE_SCENARIOS[0];
  const modalStepKey = whenModalTarget || 'first';
  const modalStep = currentSteps[modalStepKey];

  return (
    <div className="max-w-4xl mx-auto space-y-5 animate-fade-in">
      <SellerPageHeader
        title="Recordatorios"
        subtitle="Seguimiento automático según la intención de compra de cada conversación."
        saveStatus={saveStatus}
        lastPublishedAt={config.lastPublishedAt || settings.lastPublishedAt}
        hasPendingChanges={hasPendingChanges}
        onPublish={handlePublish}
        settings={settings}
        productsCount={productsCount}
        onNavigateSubTab={onNavigateSubTab}
        hideWebinar
      />

      {/* 7-day metric banner */}
      <div className="rounded-xl border border-slate-200/80 bg-white px-4 py-3 text-[12.5px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
        <span>
          {remindersPreview && remindersPreview.activeRulesCount
            ? `Reglas publicadas activas: ${remindersPreview.activeRulesCount} · Conversaciones elegibles ahora en bandeja IA: ${remindersPreview.candidatesCount || 0}`
            : 'Publica tus reglas de seguimiento para evaluar conversaciones abiertas en tu bandeja IA.'}
        </span>
      </div>

      {/* Temperature Tabs */}
      <div className="grid grid-cols-3 border-b border-slate-200">
        {(
          [
            ['frio', 'Frío'],
            ['tibio', 'Tibio'],
            ['caliente', 'Caliente'],
          ] as Array<[ReminderTemperatureKey, string]>
        ).map(([id, label]) => {
          const active = config.activeTemp === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() =>
                setConfig((prev) => {
                  const next = { ...prev, activeTemp: id };
                  saveWorkspaceConfigSection(settings.username, 'reminders', next);
                  return next;
                })
              }
              className={`py-3 text-[13.5px] font-semibold border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-[#164e43] text-slate-900'
                  : 'border-transparent text-slate-400 hover:text-slate-700'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      <div className="space-y-4">
        {renderStepCard('first', 1, 'Primer recordatorio')}
        {renderStepCard('second', 2, 'Segundo recordatorio')}
      </div>

      {/* Modal Ver ejemplo */}
      {exampleModalTarget &&
        createPortal(
          <div
            className="fixed inset-0 z-[150] bg-slate-900/45 flex items-center justify-center p-4 animate-fade-in"
            onClick={() => setExampleModalTarget(null)}
          >
            <div
              className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden animate-scale-in"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-[16px] font-bold text-slate-900">Ejemplo</h3>
                  <span className="text-[13px] text-slate-400">
                    {exampleModalTarget === 'first' ? '1.er recordatorio' : '2.do recordatorio'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setExampleModalTarget(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 space-y-4 max-h-[75dvh] overflow-y-auto">
                <div className="flex flex-wrap gap-2">
                  {EXAMPLE_SCENARIOS.map((sc) => {
                    const active = sc.id === activeExampleScenario;
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => setActiveExampleScenario(sc.id)}
                        className={`px-3.5 py-1.5 rounded-full border text-[12.5px] font-medium cursor-pointer transition-colors ${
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

                <div className="rounded-2xl bg-[#f8fafc] border border-slate-200/80 p-4 space-y-2.5">
                  <p className="text-center text-[11.5px] text-slate-400">Ejemplo inventado.</p>
                  {selectedScenario.blockedNote ? (
                    <div className="rounded-xl bg-white border border-slate-200 p-3.5 text-[12.5px] text-slate-700">
                      🚫 {selectedScenario.blockedNote}
                    </div>
                  ) : (
                    selectedScenario.messages.map((m, idx) => (
                      <div
                        key={idx}
                        className={`flex flex-col ${
                          m.who === 'store' || m.who === 'ai' ? 'items-end' : 'items-start'
                        }`}
                      >
                        {m.who === 'ai' && (
                          <span className="text-[11px] font-semibold text-[#164e43] mb-1">
                            ✨ El vendedor escribiría
                          </span>
                        )}
                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[12.5px] leading-snug ${
                            m.who === 'store'
                              ? 'bg-[#164e43] text-white'
                              : m.who === 'ai'
                                ? 'bg-[#ecfdf5] text-[#062019] border border-[#bbf7d0]'
                                : 'bg-white border border-slate-200 text-slate-800'
                          }`}
                        >
                          {m.text}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal Cuándo enviar */}
      {whenModalTarget &&
        createPortal(
          <div
            className="fixed inset-0 z-[150] bg-slate-900/45 flex items-center justify-center p-4 animate-fade-in"
            onClick={() => setWhenModalTarget(null)}
          >
            <div
              className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden animate-scale-in"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="text-[16px] font-bold text-slate-900">Cuándo enviar</h3>
                <button
                  type="button"
                  onClick={() => setWhenModalTarget(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>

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
                    <div key={key} className="px-5 py-3.5 flex items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        <p className="text-[13.5px] font-semibold text-slate-900">{label}</p>
                        <p className="text-[12px] text-[#164e43]">✨ {sub}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateStep(modalStepKey, {
                            sendCases: { ...modalStep.sendCases, [key]: !checked },
                          })
                        }
                        className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                          checked ? 'bg-[#164e43]' : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                            checked ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}

                <div className="p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-bold text-slate-900">Tus reglas</span>
                    <button
                      type="button"
                      disabled={modalStep.customRules.length >= 3}
                      onClick={() => {
                        setRuleWhen('');
                        setRuleWhat('');
                        setNewRuleModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-[#164e43] text-[12.5px] font-semibold text-slate-800 disabled:opacity-40 cursor-pointer"
                    >
                      <IoAddOutline className="w-4 h-4" />
                      <span>Regla</span>
                    </button>
                  </div>

                  {modalStep.customRules.length === 0 ? (
                    <p className="text-[12.5px] text-slate-400">Todavía no tienes reglas.</p>
                  ) : (
                    <div className="space-y-2">
                      {modalStep.customRules.map((r) => (
                        <div
                          key={r.id}
                          className="rounded-xl border border-slate-200 p-3 flex items-start justify-between gap-2 text-[12.5px]"
                        >
                          <div>
                            <p className="font-semibold text-slate-900">{r.when}</p>
                            <p className="text-slate-600">{r.whatToDo}</p>
                          </div>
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
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="rounded-xl border border-slate-200 px-3.5 py-2.5 flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-slate-800">
                      <IoLockClosedOutline className="w-4 h-4 text-slate-400" />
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
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal Nueva regla */}
      {newRuleModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[160] bg-slate-900/50 flex items-center justify-center p-4 animate-fade-in"
            onClick={() => setNewRuleModalOpen(false)}
          >
            <div
              className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden animate-scale-in"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-[16px] font-bold text-slate-900">Nueva regla</h3>
                  <span className="text-[12.5px] text-slate-400">
                    {modalStep.customRules.length + 1} de 3 reglas
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setNewRuleModalOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <div>
                  <div className="flex items-center justify-between text-[12.5px] mb-1.5">
                    <span className="font-semibold text-slate-800">¿Cuándo?</span>
                    <span className="text-slate-400">{ruleWhen.length}/80</span>
                  </div>
                  <input
                    type="text"
                    maxLength={80}
                    value={ruleWhen}
                    onChange={(e) => setRuleWhen(e.target.value)}
                    placeholder="Ej.: si pregunta por el envío"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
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
                        className={`px-3 py-1 rounded-full border text-[12px] font-medium cursor-pointer ${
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
                  <div className="flex items-center justify-between text-[12.5px] mb-1.5">
                    <span className="font-semibold text-slate-800">¿Qué hace?</span>
                    <span className="text-slate-400">{ruleWhat.length}/200</span>
                  </div>
                  <textarea
                    rows={3}
                    maxLength={200}
                    value={ruleWhat}
                    onChange={(e) => setRuleWhat(e.target.value)}
                    placeholder="Ej.: recordar que enviamos el mismo día a Lima y por agencia a provincia"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
                  />
                </div>

                <p className="text-[12px] text-slate-400 flex items-center gap-1.5">
                  <IoLockClosedOutline className="w-3.5 h-3.5" />
                  <span>Las reglas fijas ganan a las tuyas</span>
                </p>

                <button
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
                  className="w-full py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-45 text-white text-[13.5px] font-semibold cursor-pointer"
                >
                  Guardar regla
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal 5 reglas fijas */}
      {fixedRulesModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[160] bg-slate-900/45 flex items-center justify-center p-4 animate-fade-in"
            onClick={() => setFixedRulesModalOpen(false)}
          >
            <div
              className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-bold text-slate-900">5 reglas fijas de seguridad</h3>
                <button
                  type="button"
                  onClick={() => setFixedRulesModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>
              <ul className="space-y-2.5 text-[12.5px] text-slate-700">
                {FIXED_REMINDER_RULES.map((rule, i) => (
                  <li key={i} className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                    {i + 1}. {rule}
                  </li>
                ))}
              </ul>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setFixedRulesModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[#164e43] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

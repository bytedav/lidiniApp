import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IoCloseOutline,
  IoInformationCircleOutline,
  IoTrashOutline,
  IoAddOutline,
} from '../../components/Icons';

export interface SellerPauseRulesState {
  manualResumeMode: string;
  handoffWhenOccurs: string;
  handoffResumeMode: string;
  saleWhenOccurs: string;
  cellReplyWhenOccurs: string;
  cellReplyResumeMode: string;
  historyWhenOccurs: string;
  historyResumeMode: string;
}

export interface SellerChannelsEnabledState {
  whatsapp: boolean;
  instagram: boolean;
  messenger: boolean;
  tiktok: boolean;
}

export interface SellerConfigState {
  sellerActive: boolean;
  channels: SellerChannelsEnabledState;
  rules: SellerPauseRulesState;
}

export const DEFAULT_SELLER_CONFIG: SellerConfigState = {
  sellerActive: true,
  channels: {
    whatsapp: true,
    instagram: true,
    messenger: true,
    tiktok: true,
  },
  rules: {
    manualResumeMode: 'Cuando quites la pausa manualmente',
    handoffWhenOccurs: 'El vendedor se pausa',
    handoffResumeMode: 'Cuando quites la pausa manualmente',
    saleWhenOccurs: 'No se pausa por este motivo',
    cellReplyWhenOccurs: 'El vendedor se pausa',
    cellReplyResumeMode: 'Cuando quites la pausa manualmente',
    historyWhenOccurs: 'El vendedor se pausa',
    historyResumeMode: 'Cuando quites la pausa manualmente',
  },
};

interface SellerConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  configState: SellerConfigState;
  onUpdateConfigState: (updater: (prev: SellerConfigState) => SellerConfigState) => void;
  pausedConversationsCount: number;
  reactivatingAll: boolean;
  onReactivatePausedConversations: () => void;
  excludedPhones: string[];
  onOpenExcludedModal: () => void;
  onRemoveExcludedPhone: (phone: string) => void;
  onNavigateToAgentSection?: (subTab: 'agente-personalidad' | 'agente-mensajes' | 'agente-flujos' | 'vendedor-faq') => void;
}

const WHEN_OCCURS_OPTIONS = [
  'El vendedor se pausa',
  'No se pausa por este motivo',
];

const RESUME_OPTIONS = [
  'Cuando quites la pausa manualmente',
  'Después de 30 minutos',
  'Después de 2 horas',
  'Después de 24 horas',
];

export const SellerConfigModal: React.FC<SellerConfigModalProps> = ({
  isOpen,
  onClose,
  configState,
  onUpdateConfigState,
  pausedConversationsCount,
  reactivatingAll,
  onReactivatePausedConversations,
  excludedPhones,
  onOpenExcludedModal,
  onRemoveExcludedPhone,
  onNavigateToAgentSection,
}) => {
  const [activeTab, setActiveTab] = useState<'general' | 'pausas'>('general');
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [showContactsInfo, setShowContactsInfo] = useState(false);

  if (!isOpen || typeof document === 'undefined') return null;

  const toggleSellerActive = () => {
    onUpdateConfigState((prev) => ({ ...prev, sellerActive: !prev.sellerActive }));
  };

  const toggleChannel = (channel: keyof SellerChannelsEnabledState) => {
    onUpdateConfigState((prev) => ({
      ...prev,
      channels: {
        ...prev.channels,
        [channel]: !prev.channels[channel],
      },
    }));
  };

  const channelList: Array<{
    key: keyof SellerChannelsEnabledState;
    name: string;
    activeDesc: string;
    pausedDesc: string;
  }> = [
    {
      key: 'whatsapp',
      name: 'WhatsApp',
      activeDesc: 'Tu vendedor responde aquí.',
      pausedDesc: 'Pausado en WhatsApp.',
    },
    {
      key: 'instagram',
      name: 'Instagram',
      activeDesc: 'Tu vendedor responde aquí.',
      pausedDesc: 'Pausado en Instagram.',
    },
    {
      key: 'messenger',
      name: 'Messenger',
      activeDesc: 'Tu vendedor responde aquí.',
      pausedDesc: 'Pausado en Messenger.',
    },
    {
      key: 'tiktok',
      name: 'TikTok',
      activeDesc: 'Tu vendedor responde aquí.',
      pausedDesc: 'Pausado en TikTok.',
    },
  ];

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="seller-config-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-[125] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-none sm:rounded-2xl max-w-none sm:max-w-[600px] w-full h-[100dvh] sm:h-auto sm:max-h-[88dvh] flex flex-col shadow-2xl border-0 sm:border sm:border-slate-200 overflow-hidden animate-scale-in"
      >
        {/* Cabecera */}
        <div className="px-5 sm:px-6 pt-[max(1.25rem,env(safe-area-inset-top))] sm:pt-5 pb-3 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2
              id="seller-config-modal-title"
              className="text-lg sm:text-[19px] font-bold text-slate-900 leading-tight"
            >
              Configuración del vendedor
            </h2>
            <p className="text-xs sm:text-[13px] text-slate-500 mt-1">
              Elige dónde puede responder tu vendedor y cuándo se pausa en una conversación.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar configuración del vendedor"
            className="p-2 -mr-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <IoCloseOutline className="w-5 h-5" />
          </button>
        </div>

        {/* Pestañas con línea inferior verde */}
        <div className="grid grid-cols-2 border-b border-slate-200 px-5 sm:px-6 shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveTab('general');
              setEditingRuleId(null);
            }}
            className={`py-2.5 text-xs sm:text-sm transition-colors cursor-pointer relative ${
              activeTab === 'general'
                ? 'font-semibold text-slate-900'
                : 'font-medium text-slate-500 hover:text-slate-800'
            }`}
          >
            General
            {activeTab === 'general' && (
              <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#164e43] rounded-full" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('pausas')}
            className={`py-2.5 text-xs sm:text-sm transition-colors cursor-pointer relative ${
              activeTab === 'pausas'
                ? 'font-semibold text-slate-900'
                : 'font-medium text-slate-500 hover:text-slate-800'
            }`}
          >
            Pausas y reactivación
            {activeTab === 'pausas' && (
              <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#164e43] rounded-full" />
            )}
          </button>
        </div>

        {/* Cuerpo con scroll */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:pb-5 space-y-5">
          {activeTab === 'general' ? (
            <>
              {/* Estado del vendedor */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-bold text-slate-900">Estado del vendedor</h3>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                      configState.sellerActive
                        ? 'bg-[#ecfdf5] text-[#15803d]'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {configState.sellerActive ? 'Activo' : 'Pausado'}
                  </span>
                </div>

                <p className="text-xs sm:text-[13px] text-slate-500 leading-relaxed">
                  {configState.sellerActive
                    ? 'Tu vendedor puede responder en los canales habilitados, excepto en las conversaciones que estén pausadas.'
                    : 'Tu vendedor está pausado globalmente y no enviará respuestas automáticas hasta que lo actives.'}
                </p>

                <button
                  type="button"
                  onClick={toggleSellerActive}
                  className="w-full py-3 sm:py-2.5 px-4 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer shadow-2xs"
                >
                  {configState.sellerActive ? 'Pausar vendedor' : 'Activar vendedor'}
                </button>

                <div className="text-center pt-0.5">
                  <button
                    type="button"
                    disabled={reactivatingAll}
                    onClick={onReactivatePausedConversations}
                    className="text-xs sm:text-[13px] font-semibold text-[#164e43] hover:text-[#123e35] hover:underline disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    {reactivatingAll
                      ? 'Reactivando conversaciones...'
                      : `Reactivar también las conversaciones pausadas${
                          pausedConversationsCount > 0 ? ` (${pausedConversationsCount})` : ''
                        }`}
                  </button>
                </div>
              </div>

              <div className="border-t border-slate-100" />

              {/* Pausar solo en un canal */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Pausar solo en un canal</h3>

                <div className="space-y-2.5">
                  {channelList.map((ch) => {
                    const enabled = configState.channels[ch.key];
                    return (
                      <div
                        key={ch.key}
                        className="rounded-xl border border-slate-200 px-4 py-3.5 flex items-center justify-between gap-4 bg-white"
                      >
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-slate-900">
                            {ch.name}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {enabled ? ch.activeDesc : ch.pausedDesc}
                          </div>
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          aria-label={`Activar vendedor en ${ch.name}`}
                          onClick={() => toggleChannel(ch.key)}
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                            enabled ? 'bg-[#164e43]' : 'bg-slate-200'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                              enabled ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {onNavigateToAgentSection && (
                <>
                  <div className="border-t border-slate-100" />
                  <div className="space-y-2.5">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Agente AI y conocimiento</h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Configura cómo habla y vende tu agente junto con toda la base de datos de tu tienda.
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          ['agente-personalidad', 'Personalidad'],
                          ['agente-mensajes', 'Mensajes'],
                          ['agente-flujos', 'Flujos y Reglas'],
                          ['vendedor-faq', 'Preguntas frecuentes'],
                        ] as const
                      ).map(([subTab, label]) => (
                        <button
                          key={subTab}
                          type="button"
                          onClick={() => {
                            onClose();
                            onNavigateToAgentSection(subTab);
                          }}
                          className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-[#f0fdf4] hover:border-[#164e43] text-left text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
                        >
                          {label} →
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </>
          ) : (
            <div className="space-y-3.5">
              {/* Regla 1: Pausa manual */}
              <div className="rounded-xl border border-slate-200 p-4 bg-white space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900">Pausa manual</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Cuando pausas al vendedor desde una conversación.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingRuleId((id) => (id === 'manual' ? null : 'manual'))}
                    className="px-3 py-1.5 min-h-[36px] rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shrink-0 cursor-pointer transition-colors"
                  >
                    {editingRuleId === 'manual' ? 'Listo' : 'Cambiar'}
                  </button>
                </div>

                {editingRuleId === 'manual' && (
                  <div className="rounded-lg bg-[#f0fdf4] border border-emerald-200 p-3 space-y-2">
                    <label className="block text-[11px] font-semibold text-[#164e43]">
                      Volverá a responder
                    </label>
                    <select
                      value={configState.rules.manualResumeMode}
                      onChange={(e) =>
                        onUpdateConfigState((prev) => ({
                          ...prev,
                          rules: { ...prev.rules, manualResumeMode: e.target.value },
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs text-slate-800 outline-none focus:border-[#164e43]"
                    >
                      {RESUME_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="border-t border-slate-100 pt-2.5 flex items-center justify-between gap-3 text-xs">
                  <span className="text-slate-500">Volverá a responder</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {configState.rules.manualResumeMode}
                  </span>
                </div>
              </div>

              {/* Regla 2: Derivación */}
              <div className="rounded-xl border border-slate-200 p-4 bg-white space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                      Cuando el vendedor deriva una conversación a tu equipo
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Tu vendedor deja que una persona de tu equipo atienda la consulta.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingRuleId((id) => (id === 'handoff' ? null : 'handoff'))}
                    className="px-3 py-1.5 min-h-[36px] rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shrink-0 cursor-pointer transition-colors"
                  >
                    {editingRuleId === 'handoff' ? 'Listo' : 'Cambiar'}
                  </button>
                </div>

                {editingRuleId === 'handoff' && (
                  <div className="rounded-lg bg-[#f0fdf4] border border-emerald-200 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#164e43] mb-1">
                        Cuando esto ocurre
                      </label>
                      <select
                        value={configState.rules.handoffWhenOccurs}
                        onChange={(e) =>
                          onUpdateConfigState((prev) => ({
                            ...prev,
                            rules: { ...prev.rules, handoffWhenOccurs: e.target.value },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs text-slate-800 outline-none focus:border-[#164e43]"
                      >
                        {WHEN_OCCURS_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#164e43] mb-1">
                        Volverá a responder
                      </label>
                      <select
                        value={configState.rules.handoffResumeMode}
                        onChange={(e) =>
                          onUpdateConfigState((prev) => ({
                            ...prev,
                            rules: { ...prev.rules, handoffResumeMode: e.target.value },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs text-slate-800 outline-none focus:border-[#164e43]"
                      >
                        {RESUME_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div className="border-t border-slate-100 pt-2.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500">Cuando esto ocurre</span>
                    <span className="font-semibold text-slate-900 text-right">
                      {configState.rules.handoffWhenOccurs}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500">Volverá a responder</span>
                    <span className="font-semibold text-slate-900 text-right">
                      {configState.rules.handoffResumeMode}
                    </span>
                  </div>
                </div>
              </div>

              {/* Regla 3: Venta registrada */}
              <div className="rounded-xl border border-slate-200 p-4 bg-white space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                      Cuando se registra una venta
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Tu vendedor deja que tu equipo continúe la atención después de la venta.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingRuleId((id) => (id === 'sale' ? null : 'sale'))}
                    className="px-3 py-1.5 min-h-[36px] rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shrink-0 cursor-pointer transition-colors"
                  >
                    {editingRuleId === 'sale' ? 'Listo' : 'Cambiar'}
                  </button>
                </div>

                {editingRuleId === 'sale' && (
                  <div className="rounded-lg bg-[#f0fdf4] border border-emerald-200 p-3 space-y-2">
                    <label className="block text-[11px] font-semibold text-[#164e43]">
                      Cuando esto ocurre
                    </label>
                    <select
                      value={configState.rules.saleWhenOccurs}
                      onChange={(e) =>
                        onUpdateConfigState((prev) => ({
                          ...prev,
                          rules: { ...prev.rules, saleWhenOccurs: e.target.value },
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs text-slate-800 outline-none focus:border-[#164e43]"
                    >
                      {WHEN_OCCURS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="border-t border-slate-100 pt-2.5 flex items-center justify-between gap-3 text-xs">
                  <span className="text-slate-500">Cuando esto ocurre</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {configState.rules.saleWhenOccurs}
                  </span>
                </div>
              </div>

              {/* Regla 4: Respuesta desde celular */}
              <div className="rounded-xl border border-slate-200 p-4 bg-white space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                      Cuando respondes desde tu celular
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Tu vendedor deja que tu equipo responda desde WhatsApp Business, Instagram o TikTok.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingRuleId((id) => (id === 'cell' ? null : 'cell'))}
                    className="px-3 py-1.5 min-h-[36px] rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shrink-0 cursor-pointer transition-colors"
                  >
                    {editingRuleId === 'cell' ? 'Listo' : 'Cambiar'}
                  </button>
                </div>

                {editingRuleId === 'cell' && (
                  <div className="rounded-lg bg-[#f0fdf4] border border-emerald-200 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#164e43] mb-1">
                        Cuando esto ocurre
                      </label>
                      <select
                        value={configState.rules.cellReplyWhenOccurs}
                        onChange={(e) =>
                          onUpdateConfigState((prev) => ({
                            ...prev,
                            rules: { ...prev.rules, cellReplyWhenOccurs: e.target.value },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs text-slate-800 outline-none focus:border-[#164e43]"
                      >
                        {WHEN_OCCURS_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#164e43] mb-1">
                        Volverá a responder
                      </label>
                      <select
                        value={configState.rules.cellReplyResumeMode}
                        onChange={(e) =>
                          onUpdateConfigState((prev) => ({
                            ...prev,
                            rules: { ...prev.rules, cellReplyResumeMode: e.target.value },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs text-slate-800 outline-none focus:border-[#164e43]"
                      >
                        {RESUME_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div className="border-t border-slate-100 pt-2.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500">Cuando esto ocurre</span>
                    <span className="font-semibold text-slate-900 text-right">
                      {configState.rules.cellReplyWhenOccurs}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500">Volverá a responder</span>
                    <span className="font-semibold text-slate-900 text-right">
                      {configState.rules.cellReplyResumeMode}
                    </span>
                  </div>
                </div>
              </div>

              {/* Regla 5: Historial de WhatsApp */}
              <div className="rounded-xl border border-slate-200 p-4 bg-white space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                      Cuando llegan conversaciones de tu historial de WhatsApp
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Clientes de tus chats anteriores que aún no tenían conversación en LIDINI.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingRuleId((id) => (id === 'history' ? null : 'history'))}
                    className="px-3 py-1.5 min-h-[36px] rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shrink-0 cursor-pointer transition-colors"
                  >
                    {editingRuleId === 'history' ? 'Listo' : 'Cambiar'}
                  </button>
                </div>

                {editingRuleId === 'history' && (
                  <div className="rounded-lg bg-[#f0fdf4] border border-emerald-200 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#164e43] mb-1">
                        Cuando esto ocurre
                      </label>
                      <select
                        value={configState.rules.historyWhenOccurs}
                        onChange={(e) =>
                          onUpdateConfigState((prev) => ({
                            ...prev,
                            rules: { ...prev.rules, historyWhenOccurs: e.target.value },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs text-slate-800 outline-none focus:border-[#164e43]"
                      >
                        {WHEN_OCCURS_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#164e43] mb-1">
                        Volverá a responder
                      </label>
                      <select
                        value={configState.rules.historyResumeMode}
                        onChange={(e) =>
                          onUpdateConfigState((prev) => ({
                            ...prev,
                            rules: { ...prev.rules, historyResumeMode: e.target.value },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs text-slate-800 outline-none focus:border-[#164e43]"
                      >
                        {RESUME_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div className="border-t border-slate-100 pt-2.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500">Cuando esto ocurre</span>
                    <span className="font-semibold text-slate-900 text-right">
                      {configState.rules.historyWhenOccurs}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500">Volverá a responder</span>
                    <span className="font-semibold text-slate-900 text-right">
                      {configState.rules.historyResumeMode}
                    </span>
                  </div>
                </div>
              </div>

              {/* Contactos sin vendedor */}
              <div className="rounded-xl border border-slate-200 p-4 bg-white space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                    Contactos sin vendedor
                  </h3>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowContactsInfo((prev) => !prev)}
                      title="Información sobre contactos excluidos"
                      aria-label="Información sobre contactos excluidos"
                      className="p-1 text-slate-400 hover:text-[#164e43] rounded-full hover:bg-[#ecfdf5] transition-colors cursor-pointer"
                    >
                      <IoInformationCircleOutline className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenExcludedModal();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 min-h-[36px] rounded-lg border border-slate-200 bg-white hover:bg-[#f0fdf4] hover:border-emerald-300 text-xs font-semibold text-[#164e43] transition-colors cursor-pointer"
                    >
                      <IoAddOutline className="w-3.5 h-3.5" />
                      <span>Agregar</span>
                    </button>
                  </div>
                </div>

                {showContactsInfo && (
                  <p className="text-[11.5px] text-[#164e43] bg-[#ecfdf5] border border-emerald-200 rounded-lg px-3 py-2 leading-relaxed">
                    Los números agregados aquí nunca recibirán respuestas automáticas de tu vendedor IA y se atenderán de forma personal.
                  </p>
                )}

                <div className="border-t border-slate-100 pt-2.5">
                  {excludedPhones.length === 0 ? (
                    <p className="text-xs text-slate-400">Aún no hay contactos</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {excludedPhones.map((phone) => (
                        <span
                          key={phone}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-xs font-medium tabular-nums"
                        >
                          <span>+{phone}</span>
                          <button
                            type="button"
                            onClick={() => onRemoveExcludedPhone(phone)}
                            aria-label={`Quitar +${phone}`}
                            className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <IoTrashOutline className="w-3.5 h-3.5" />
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
    </div>,
    document.body
  );
};

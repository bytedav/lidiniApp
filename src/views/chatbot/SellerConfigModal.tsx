import React, { useState } from 'react';
import {
  IoInformationCircleOutline,
  IoTrashOutline,
  IoAddOutline,
} from '../../components/Icons';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import { Switch } from '@/src/components/ui/switch';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import { Card } from '@/src/components/ui/card';
import { Label } from '@/src/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/src/components/ui/select';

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
  },
  rules: {
    manualResumeMode: 'Después de 15 minutos',
    handoffWhenOccurs: 'El vendedor se pausa',
    handoffResumeMode: 'Después de 15 minutos',
    saleWhenOccurs: 'No se pausa por este motivo',
    cellReplyWhenOccurs: 'El vendedor se pausa',
    cellReplyResumeMode: 'Después de 15 minutos',
    historyWhenOccurs: 'El vendedor se pausa',
    historyResumeMode: 'Después de 15 minutos',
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
  canConfigureSellerAgent?: boolean;
}

const WHEN_OCCURS_OPTIONS = [
  'El vendedor se pausa',
  'No se pausa por este motivo',
];

const RESUME_OPTIONS = [
  'Cuando quites la pausa manualmente',
  'Después de 15 minutos',
  'Después de 30 minutos',
  'Después de 1 hora',
];

function normalizeResumeModeOption(value: string | null | undefined): string {
  const clean = String(value || '').trim();
  if (RESUME_OPTIONS.includes(clean)) return clean;
  const lower = clean.toLowerCase();
  if (lower.includes('15 min')) return 'Después de 15 minutos';
  if (lower.includes('30 min')) return 'Después de 30 minutos';
  if (lower.includes('1 hora') || lower.includes('2 horas') || lower.includes('24 horas')) {
    return 'Después de 1 hora';
  }
  if (lower.includes('manual')) return 'Cuando quites la pausa manualmente';
  return 'Después de 15 minutos';
}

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
  canConfigureSellerAgent = true,
}) => {
  const [activeTab, setActiveTab] = useState<'general' | 'pausas'>('general');
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [showContactsInfo, setShowContactsInfo] = useState(false);

  const toggleSellerActive = () => {
    if (!canConfigureSellerAgent) return;
    onUpdateConfigState((prev) => ({ ...prev, sellerActive: !prev.sellerActive }));
  };

  const toggleChannel = (channel: keyof SellerChannelsEnabledState) => {
    if (!canConfigureSellerAgent) return;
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
  ];

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="w-full max-w-none md:max-w-[37.5rem] h-dvh md:h-auto md:max-h-[88dvh] rounded-none md:rounded-2xl p-0 gap-0 flex flex-col overflow-hidden border-0 md:border md:border-slate-200">
        {/* Cabecera */}
        <DialogHeader className="px-4 sm:px-5 pt-[max(0.85rem,env(safe-area-inset-top))] md:pt-3.5 pb-2 pr-12 shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <DialogTitle className="text-base sm:text-lg">
              Configuración del vendedor
            </DialogTitle>
            {!canConfigureSellerAgent && (
              <Badge variant="secondary" appearance="light" size="xs">
                Solo lectura · Rol Usuario
              </Badge>
            )}
          </div>
          <DialogDescription className="text-sm md:text-[0.8125rem]">
            Elige dónde puede responder tu vendedor y cuándo se pausa en una conversación.
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={activeTab}
          onValueChange={(val) => {
            setActiveTab(val as 'general' | 'pausas');
            if (val === 'general') setEditingRuleId(null);
          }}
          className="flex-1 min-h-0 flex flex-col overflow-hidden"
        >
          <div className="px-4 sm:px-5 border-b border-slate-200 shrink-0">
            <TabsList className="grid grid-cols-2 w-full bg-transparent p-0 h-auto">
              <TabsTrigger
                value="general"
                className="rounded-none min-h-11 md:min-h-9 py-2 text-sm border-b-2 border-transparent data-[state=active]:border-[#164e43] data-[state=active]:shadow-none data-[state=active]:bg-transparent data-[state=active]:text-slate-900"
              >
                General
              </TabsTrigger>
              <TabsTrigger
                value="pausas"
                className="rounded-none min-h-11 md:min-h-9 py-2 text-sm border-b-2 border-transparent data-[state=active]:border-[#164e43] data-[state=active]:shadow-none data-[state=active]:bg-transparent data-[state=active]:text-slate-900"
              >
                Pausas y reactivación
              </TabsTrigger>
            </TabsList>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-4">
            <TabsContent value="general" className="space-y-3.5 mt-0">
              {/* Estado del vendedor */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2.5">
                  <h3 className="text-sm font-bold text-slate-900">Estado del vendedor</h3>
                  <Badge
                    variant={configState.sellerActive ? 'primary' : 'warning'}
                    appearance="light"
                    size="md"
                  >
                    {configState.sellerActive ? 'Activo' : 'Pausado'}
                  </Badge>
                </div>

                <p className="text-sm md:text-[0.8125rem] text-slate-500 leading-relaxed">
                  {configState.sellerActive
                    ? 'Tu vendedor puede responder en los canales habilitados, excepto en las conversaciones que estén pausadas.'
                    : 'Tu vendedor está pausado globalmente y no enviará respuestas automáticas hasta que lo actives.'}
                </p>

                {canConfigureSellerAgent && (
                  <>
                    <Button
                      type="button"
                      size="default"
                      onClick={toggleSellerActive}
                      className="w-full"
                    >
                      {configState.sellerActive ? 'Pausar vendedor' : 'Activar vendedor'}
                    </Button>

                    <div className="text-center pt-0.5">
                      <Button
                        type="button"
                        variant="link"
                        size="xs"
                        disabled={reactivatingAll}
                        onClick={onReactivatePausedConversations}
                        className="text-[#164e43] hover:text-[#123e35]"
                      >
                        {reactivatingAll
                          ? 'Reactivando conversaciones...'
                          : `Reactivar también las conversaciones pausadas${
                              pausedConversationsCount > 0 ? ` (${pausedConversationsCount})` : ''
                            }`}
                      </Button>
                    </div>
                  </>
                )}
              </div>

              <div className="border-t border-slate-100" />

              {/* Pausar solo en un canal */}
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-slate-900">Pausar solo en un canal</h3>

                <div className="space-y-2">
                  {channelList.map((ch) => {
                    const enabled = configState.channels[ch.key];
                    return (
                      <Card
                        key={ch.key}
                        className="rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 shadow-none"
                      >
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-slate-900">
                            {ch.name}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {enabled ? ch.activeDesc : ch.pausedDesc}
                          </div>
                        </div>

                        <Switch
                          checked={enabled}
                          disabled={!canConfigureSellerAgent}
                          aria-label={`Activar vendedor en ${ch.name}`}
                          onCheckedChange={() => toggleChannel(ch.key)}
                        />
                      </Card>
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
                        <Button
                          key={subTab}
                          type="button"
                          variant="outline"
                          onClick={() => {
                            onClose();
                            onNavigateToAgentSection(subTab);
                          }}
                          className="justify-start hover:bg-[#f0fdf4] hover:border-[#164e43] text-xs"
                        >
                          {label} →
                        </Button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </TabsContent>

            <TabsContent value="pausas" className="space-y-2.5 mt-0">
              {/* Regla 1: Pausa manual */}
              <Card className="rounded-xl p-3 space-y-2.5 shadow-none">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900">Pausa manual</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Cuando pausas al vendedor desde una conversación.
                    </p>
                  </div>
                  {canConfigureSellerAgent && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingRuleId((id) => (id === 'manual' ? null : 'manual'))}
                      className="shrink-0"
                    >
                      {editingRuleId === 'manual' ? 'Listo' : 'Cambiar'}
                    </Button>
                  )}
                </div>

                {canConfigureSellerAgent && editingRuleId === 'manual' && (
                  <div className="rounded-lg bg-[#f0fdf4] border border-emerald-200 p-3 space-y-2">
                    <Label className="block text-xs font-semibold text-[#164e43]">
                      Volverá a responder
                    </Label>
                    <Select
                      value={normalizeResumeModeOption(configState.rules.manualResumeMode)}
                      onValueChange={(val) =>
                        onUpdateConfigState((prev) => ({
                          ...prev,
                          rules: { ...prev.rules, manualResumeMode: val },
                        }))
                      }
                    >
                      <SelectTrigger className="h-11 md:h-8 border-emerald-200 text-base md:text-xs font-normal">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="z-[160]">
                        {RESUME_OPTIONS.map((opt) => (
                          <SelectItem key={opt} value={opt}>
                            {opt}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <div className="border-t border-slate-100 pt-2.5 flex items-center justify-between gap-3 text-xs">
                  <span className="text-slate-500">Volverá a responder</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {normalizeResumeModeOption(configState.rules.manualResumeMode)}
                  </span>
                </div>
              </Card>

              {/* Regla 2: Derivación */}
              <Card className="rounded-xl p-3 space-y-2.5 shadow-none">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                      Cuando el vendedor deriva una conversación a tu equipo
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Tu vendedor deja que una persona de tu equipo atienda la consulta.
                    </p>
                  </div>
                  {canConfigureSellerAgent && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingRuleId((id) => (id === 'handoff' ? null : 'handoff'))}
                      className="shrink-0"
                    >
                      {editingRuleId === 'handoff' ? 'Listo' : 'Cambiar'}
                    </Button>
                  )}
                </div>

                {canConfigureSellerAgent && editingRuleId === 'handoff' && (
                  <div
                    className={`rounded-lg bg-[#f0fdf4] border border-emerald-200 p-3 grid grid-cols-1 ${
                      configState.rules.handoffWhenOccurs !== 'No se pausa por este motivo'
                        ? 'sm:grid-cols-2'
                        : ''
                    } gap-2.5`}
                  >
                    <div className="space-y-1">
                      <Label className="block text-xs font-semibold text-[#164e43]">
                        Cuando esto ocurre
                      </Label>
                      <Select
                        value={configState.rules.handoffWhenOccurs}
                        onValueChange={(val) =>
                          onUpdateConfigState((prev) => ({
                            ...prev,
                            rules: { ...prev.rules, handoffWhenOccurs: val },
                          }))
                        }
                      >
                        <SelectTrigger className="h-11 md:h-8 border-emerald-200 text-base md:text-xs font-normal">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="z-[160]">
                          {WHEN_OCCURS_OPTIONS.map((opt) => (
                            <SelectItem key={opt} value={opt}>
                              {opt}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {configState.rules.handoffWhenOccurs !== 'No se pausa por este motivo' && (
                      <div className="space-y-1">
                        <Label className="block text-xs font-semibold text-[#164e43]">
                          Volverá a responder
                        </Label>
                        <Select
                          value={normalizeResumeModeOption(configState.rules.handoffResumeMode)}
                          onValueChange={(val) =>
                            onUpdateConfigState((prev) => ({
                              ...prev,
                              rules: { ...prev.rules, handoffResumeMode: val },
                            }))
                          }
                        >
                          <SelectTrigger className="h-11 md:h-8 border-emerald-200 text-base md:text-xs font-normal">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="z-[160]">
                            {RESUME_OPTIONS.map((opt) => (
                              <SelectItem key={opt} value={opt}>
                                {opt}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>
                )}

                <div className="border-t border-slate-100 pt-2.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500">Cuando esto ocurre</span>
                    <span className="font-semibold text-slate-900 text-right">
                      {configState.rules.handoffWhenOccurs}
                    </span>
                  </div>
                  {configState.rules.handoffWhenOccurs !== 'No se pausa por este motivo' && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-slate-500">Volverá a responder</span>
                      <span className="font-semibold text-slate-900 text-right">
                        {normalizeResumeModeOption(configState.rules.handoffResumeMode)}
                      </span>
                    </div>
                  )}
                </div>
              </Card>

              {/* Regla 3: Venta registrada */}
              <Card className="rounded-xl p-3 space-y-2.5 shadow-none">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                      Cuando se registra una venta
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Tu vendedor deja que tu equipo continúe la atención después de la venta.
                    </p>
                  </div>
                  {canConfigureSellerAgent && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingRuleId((id) => (id === 'sale' ? null : 'sale'))}
                      className="shrink-0"
                    >
                      {editingRuleId === 'sale' ? 'Listo' : 'Cambiar'}
                    </Button>
                  )}
                </div>

                {canConfigureSellerAgent && editingRuleId === 'sale' && (
                  <div className="rounded-lg bg-[#f0fdf4] border border-emerald-200 p-3 space-y-2">
                    <Label className="block text-xs font-semibold text-[#164e43]">
                      Cuando esto ocurre
                    </Label>
                    <Select
                      value={configState.rules.saleWhenOccurs}
                      onValueChange={(val) =>
                        onUpdateConfigState((prev) => ({
                          ...prev,
                          rules: { ...prev.rules, saleWhenOccurs: val },
                        }))
                      }
                    >
                      <SelectTrigger className="h-11 md:h-8 border-emerald-200 text-base md:text-xs font-normal">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="z-[160]">
                        {WHEN_OCCURS_OPTIONS.map((opt) => (
                          <SelectItem key={opt} value={opt}>
                            {opt}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <div className="border-t border-slate-100 pt-2.5 flex items-center justify-between gap-3 text-xs">
                  <span className="text-slate-500">Cuando esto ocurre</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {configState.rules.saleWhenOccurs}
                  </span>
                </div>
              </Card>

              {/* Regla 4: Respuesta desde celular */}
              <Card className="rounded-xl p-3 space-y-2.5 shadow-none">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                      Cuando respondes desde tu celular
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Tu vendedor deja que tu equipo responda desde WhatsApp Business.
                    </p>
                  </div>
                  {canConfigureSellerAgent && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingRuleId((id) => (id === 'cell' ? null : 'cell'))}
                      className="shrink-0"
                    >
                      {editingRuleId === 'cell' ? 'Listo' : 'Cambiar'}
                    </Button>
                  )}
                </div>

                {canConfigureSellerAgent && editingRuleId === 'cell' && (
                  <div
                    className={`rounded-lg bg-[#f0fdf4] border border-emerald-200 p-3 grid grid-cols-1 ${
                      configState.rules.cellReplyWhenOccurs !== 'No se pausa por este motivo'
                        ? 'sm:grid-cols-2'
                        : ''
                    } gap-2.5`}
                  >
                    <div className="space-y-1">
                      <Label className="block text-xs font-semibold text-[#164e43]">
                        Cuando esto ocurre
                      </Label>
                      <Select
                        value={configState.rules.cellReplyWhenOccurs}
                        onValueChange={(val) =>
                          onUpdateConfigState((prev) => ({
                            ...prev,
                            rules: { ...prev.rules, cellReplyWhenOccurs: val },
                          }))
                        }
                      >
                        <SelectTrigger className="h-11 md:h-8 border-emerald-200 text-base md:text-xs font-normal">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="z-[160]">
                          {WHEN_OCCURS_OPTIONS.map((opt) => (
                            <SelectItem key={opt} value={opt}>
                              {opt}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {configState.rules.cellReplyWhenOccurs !== 'No se pausa por este motivo' && (
                      <div className="space-y-1">
                        <Label className="block text-xs font-semibold text-[#164e43]">
                          Volverá a responder
                        </Label>
                        <Select
                          value={normalizeResumeModeOption(configState.rules.cellReplyResumeMode)}
                          onValueChange={(val) =>
                            onUpdateConfigState((prev) => ({
                              ...prev,
                              rules: { ...prev.rules, cellReplyResumeMode: val },
                            }))
                          }
                        >
                          <SelectTrigger className="h-11 md:h-8 border-emerald-200 text-base md:text-xs font-normal">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="z-[160]">
                            {RESUME_OPTIONS.map((opt) => (
                              <SelectItem key={opt} value={opt}>
                                {opt}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>
                )}

                <div className="border-t border-slate-100 pt-2.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500">Cuando esto ocurre</span>
                    <span className="font-semibold text-slate-900 text-right">
                      {configState.rules.cellReplyWhenOccurs}
                    </span>
                  </div>
                  {configState.rules.cellReplyWhenOccurs !== 'No se pausa por este motivo' && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-slate-500">Volverá a responder</span>
                      <span className="font-semibold text-slate-900 text-right">
                        {normalizeResumeModeOption(configState.rules.cellReplyResumeMode)}
                      </span>
                    </div>
                  )}
                </div>
              </Card>

              {/* Regla 5: Historial de WhatsApp */}
              <Card className="rounded-xl p-3 space-y-2.5 shadow-none">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                      Cuando llegan conversaciones de tu historial de WhatsApp
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Clientes de tus chats anteriores que aún no tenían conversación en LIDINI.
                    </p>
                  </div>
                  {canConfigureSellerAgent && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingRuleId((id) => (id === 'history' ? null : 'history'))}
                      className="shrink-0"
                    >
                      {editingRuleId === 'history' ? 'Listo' : 'Cambiar'}
                    </Button>
                  )}
                </div>

                {canConfigureSellerAgent && editingRuleId === 'history' && (
                  <div
                    className={`rounded-lg bg-[#f0fdf4] border border-emerald-200 p-3 grid grid-cols-1 ${
                      configState.rules.historyWhenOccurs !== 'No se pausa por este motivo'
                        ? 'sm:grid-cols-2'
                        : ''
                    } gap-2.5`}
                  >
                    <div className="space-y-1">
                      <Label className="block text-xs font-semibold text-[#164e43]">
                        Cuando esto ocurre
                      </Label>
                      <Select
                        value={configState.rules.historyWhenOccurs}
                        onValueChange={(val) =>
                          onUpdateConfigState((prev) => ({
                            ...prev,
                            rules: { ...prev.rules, historyWhenOccurs: val },
                          }))
                        }
                      >
                        <SelectTrigger className="h-11 md:h-8 border-emerald-200 text-base md:text-xs font-normal">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="z-[160]">
                          {WHEN_OCCURS_OPTIONS.map((opt) => (
                            <SelectItem key={opt} value={opt}>
                              {opt}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {configState.rules.historyWhenOccurs !== 'No se pausa por este motivo' && (
                      <div className="space-y-1">
                        <Label className="block text-xs font-semibold text-[#164e43]">
                          Volverá a responder
                        </Label>
                        <Select
                          value={normalizeResumeModeOption(configState.rules.historyResumeMode)}
                          onValueChange={(val) =>
                            onUpdateConfigState((prev) => ({
                              ...prev,
                              rules: { ...prev.rules, historyResumeMode: val },
                            }))
                          }
                        >
                          <SelectTrigger className="h-11 md:h-8 border-emerald-200 text-base md:text-xs font-normal">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="z-[160]">
                            {RESUME_OPTIONS.map((opt) => (
                              <SelectItem key={opt} value={opt}>
                                {opt}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>
                )}

                <div className="border-t border-slate-100 pt-2.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500">Cuando esto ocurre</span>
                    <span className="font-semibold text-slate-900 text-right">
                      {configState.rules.historyWhenOccurs}
                    </span>
                  </div>
                  {configState.rules.historyWhenOccurs !== 'No se pausa por este motivo' && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-slate-500">Volverá a responder</span>
                      <span className="font-semibold text-slate-900 text-right">
                        {normalizeResumeModeOption(configState.rules.historyResumeMode)}
                      </span>
                    </div>
                  )}
                </div>
              </Card>

              {/* Contactos sin vendedor */}
              <Card className="rounded-xl p-3 space-y-2.5 shadow-none">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                    Contactos sin vendedor
                  </h3>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => setShowContactsInfo((prev) => !prev)}
                      title="Información sobre contactos excluidos"
                      aria-label="Información sobre contactos excluidos"
                      className="rounded-full text-slate-400 hover:text-[#164e43] hover:bg-[#ecfdf5]"
                    >
                      <IoInformationCircleOutline className="w-4 h-4" />
                    </Button>
                    {canConfigureSellerAgent && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          onClose();
                          onOpenExcludedModal();
                        }}
                        className="text-[#164e43] hover:bg-[#f0fdf4] hover:border-emerald-300"
                      >
                        <IoAddOutline className="w-3.5 h-3.5" />
                        <span>Agregar</span>
                      </Button>
                    )}
                  </div>
                </div>

                {showContactsInfo && (
                  <p className="text-xs text-[#164e43] bg-[#ecfdf5] border border-emerald-200 rounded-lg px-3 py-2 leading-relaxed">
                    Los números agregados aquí nunca recibirán respuestas automáticas de tu vendedor IA y se atenderán de forma personal.
                  </p>
                )}

                <div className="border-t border-slate-100 pt-2.5">
                  {excludedPhones.length === 0 ? (
                    <p className="text-xs text-slate-400">Aún no hay contactos</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {excludedPhones.map((phone) => (
                        <Badge
                          key={phone}
                          variant="secondary"
                          appearance="light"
                          size="md"
                          className="rounded-lg gap-1.5 tabular-nums"
                        >
                          <span>+{phone}</span>
                          {canConfigureSellerAgent && (
                            <button
                              type="button"
                              onClick={() => onRemoveExcludedPhone(phone)}
                              aria-label={`Quitar +${phone}`}
                              className="relative before:content-[''] before:absolute before:-inset-2 md:before:hidden text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <IoTrashOutline className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              </Card>
            </TabsContent>
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
};

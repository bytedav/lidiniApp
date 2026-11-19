import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IoAddOutline,
  IoAlertCircleOutline,
  IoArrowBackOutline,
  IoBookOutline,
  IoCallOutline,
  IoCheckmarkCircle,
  IoCheckmarkCircleOutline,
  IoCheckmarkOutline,
  IoChevronBackOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoCloseCircleOutline,
  IoCloseOutline,
  IoCopyOutline,
  IoCreateOutline,
  IoDocumentTextOutline,
  IoFlashOutline,
  IoHappyOutline,
  IoHelpCircleOutline,
  IoLinkOutline,
  IoLogoWhatsapp,
  IoMegaphoneOutline,
  IoOpenOutline,
  IoPaperPlaneOutline,
  IoPencilOutline,
  IoRefreshOutline,
  IoSendOutline,
  IoTimeOutline,
  IoTrashOutline,
  IoWarningOutline,
} from '../components/Icons';
import { notifyAction } from '../components/ActionToast';
import {
  addCampaignCustomColumnApi,
  createCampaignApi,
  createCampaignTemplateApi,
  deleteCampaignApi,
  deleteCampaignCustomColumnApi,
  deleteCampaignTemplateApi,
  fetchCampaignsBootstrap,
  sendCampaignNowApi,
  submitTemplateToMetaApi,
  syncTemplatesWithMetaApi,
  updateCampaignApi,
  updateCampaignTemplateApi,
} from '../services/campaignService';
import {
  CampaignCustomColumnDTO,
  CampaignDTO,
  CampaignTemplateCategory,
  CampaignTemplateDTO,
  CampaignTemplateStatus,
  CampaignType,
  ContactsWhatsappStatusDTO,
  StoreSettings,
  TeamModulesConfig,
  TemplateButtonDTO,
  TemplateButtonType,
  TemplateVariableDTO,
  TemplateVariableFallbackAction,
} from '../types';
import { EmojiPickerPopover } from './chatbot/EmojiPickerPopover';
import { TemplateStartModal } from './campaigns/TemplateStartModal';
import {
  getButtonValidationError,
  QUICK_VARIABLE_SUGGESTIONS,
  slugifyMetaTemplateName,
  syncVariablesWithText,
  TEMPLATE_PRESETS,
  TEMPLATE_VARIABLE_SOURCE_OPTIONS,
  TemplatePresetDefinition,
  validateTemplateWizard,
} from './campaigns/templatePresets';

import { CampaignsSubTab, isPlainLeftClick, pathFromState } from '../routing/dashboardRoutes';

export interface CampaignsViewProps {
  settings: StoreSettings;
  subTab?: CampaignsSubTab;
  onSubTabChange?: (tab: CampaignsSubTab) => void;
  routeAction?: 'new-campaign' | 'new-template' | null;
  onRouteActionChange?: (action: 'new-campaign' | 'new-template' | null) => void;
  externalAction?: { kind: 'new_campaign' | 'new_automation' | 'sync_meta' | null; tick: number };
  onNavigateToWhatsAppChannel?: () => void;
  onNavigateToShippingSettings?: () => void;
  onTeamModulesSync?: (tm: TeamModulesConfig) => void;
}

type CampaignTypeFilter = 'todas' | 'envio' | 'automatizacion';
type WizardStep = 1 | 2 | 3;

const LANGUAGE_LABELS: Record<string, string> = {
  es: 'español',
  en: 'inglés',
  pt_BR: 'portugués',
};

const LANGUAGE_SELECT_LABELS: Array<{ value: 'es' | 'en' | 'pt_BR'; label: string }> = [
  { value: 'es', label: 'Español' },
  { value: 'en', label: 'Inglés (EN)' },
  { value: 'pt_BR', label: 'Portugués (BR)' },
];

const BUILTIN_AUDIENCE_OPTIONS: Array<{ key: string; label: string; desc: string }> = [
  { key: 'todos', label: 'Todos los contactos activos', desc: 'Todos los contactos con WhatsApp válido que no se dieron de baja.' },
  { key: 'compraron_30d', label: 'Compraron en los últimos 30 días', desc: 'Clientes con al menos un pedido en el último mes.' },
  { key: 'frecuentes', label: 'Clientes frecuentes (2+ pedidos)', desc: 'Compradores recurrentes con dos o más pedidos.' },
  { key: 'sin_confirmar', label: 'Contactos sin confirmar opt-in', desc: 'Contactos nuevos aún sin confirmación explícita.' },
];

const BUTTON_TYPE_OPTIONS: Array<{ value: TemplateButtonType; label: string; hint: string }> = [
  { value: 'quick_reply', label: 'Respuesta rápida', hint: 'Vuelve al chat con este texto' },
  { value: 'url', label: 'Ir a URL', hint: 'Abre un enlace externo (https://...)' },
  { value: 'phone', label: 'Llamar', hint: 'Marca un teléfono con código de país' },
  { value: 'copy_code', label: 'Copiar código', hint: 'Permite copiar un cupón promocional' },
];

function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });
}

function renderFormattedWhatsAppText(
  text: string,
  variables: TemplateVariableDTO[],
  mode: 'examples' | 'variables'
): React.ReactNode[] {
  const substituted = (text || '').replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_m, key) => {
    if (mode === 'variables') return `{{${key}}}`;
    const found = variables.find((v) => v.varKey === key);
    return found?.sampleValue?.trim() ? found.sampleValue.trim() : `{{${key}}}`;
  });

  const lines = substituted.split('\n');
  return lines.map((line, lineIdx) => {
    // Simple WhatsApp inline styling tokenizer (*bold*, _italic_, ~strike~, `code`)
    const tokens = line.split(/(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|`[^`\n]+`)/g);
    return (
      <React.Fragment key={lineIdx}>
        {tokens.map((tok, i) => {
          if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
            return <strong key={i} className="font-semibold">{tok.slice(1, -1)}</strong>;
          }
          if (tok.startsWith('_') && tok.endsWith('_') && tok.length > 2) {
            return <em key={i} className="italic">{tok.slice(1, -1)}</em>;
          }
          if (tok.startsWith('~') && tok.endsWith('~') && tok.length > 2) {
            return <s key={i} className="line-through">{tok.slice(1, -1)}</s>;
          }
          if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
            return (
              <code key={i} className="px-1 py-0.5 rounded bg-slate-100 font-mono text-[12px]">
                {tok.slice(1, -1)}
              </code>
            );
          }
          return <React.Fragment key={i}>{tok}</React.Fragment>;
        })}
        {lineIdx < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
}

function getTemplateStatusBadge(status: CampaignTemplateStatus) {
  switch (status) {
    case 'aprobada':
      return {
        label: 'Aprobada',
        className: 'bg-[#ecfdf5] text-[#164e43] border border-[#164e43]/20',
      };
    case 'pendiente':
      return {
        label: 'En revisión',
        className: 'bg-amber-50 text-amber-800 border border-amber-200',
      };
    case 'rechazada':
      return {
        label: 'Rechazada',
        className: 'bg-rose-600 text-white',
      };
    case 'no_enviada':
      return {
        label: 'No enviada a revisión',
        className: 'bg-[#991b1b] text-white',
      };
    case 'borrador':
    default:
      return {
        label: 'Borrador · sin enviar',
        className: 'bg-white text-slate-700 border border-slate-200',
      };
  }
}

function getCampaignStatusBadge(status: CampaignDTO['status']) {
  switch (status) {
    case 'activo':
      return { label: 'Activo', className: 'bg-[#ecfdf5] text-[#164e43] border border-[#164e43]/25' };
    case 'enviado':
      return { label: 'Enviado', className: 'bg-[#ecfdf5] text-[#164e43] border border-[#164e43]/25' };
    case 'programado':
      return { label: 'Programado', className: 'bg-amber-50 text-amber-800 border border-amber-200' };
    case 'borrador':
      return { label: 'Borrador', className: 'bg-slate-100 text-slate-700 border border-slate-200' };
    case 'apagado':
    default:
      return { label: 'Apagado', className: 'bg-white text-slate-700 border border-slate-200' };
  }
}

const WhatsAppDisconnectedIllustration: React.FC = () => (
  <svg
    viewBox="0 0 180 120"
    className="w-36 h-24 mx-auto"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <rect x="26" y="16" width="128" height="88" rx="22" fill="#f0fdf4" stroke="#d1fae5" strokeWidth="2" />
    <path
      d="M52 74c0-17.673 14.327-32 32-32h12c17.673 0 32 14.327 32 32 0 10.2-4.78 19.28-12.22 25.13l-1.98 6.87-8.2-3.44A32.2 32.2 0 0 1 96 106H84c-17.673 0-32-14.327-32-32Z"
      fill="#ffffff"
      stroke="#164e43"
      strokeWidth="2.5"
    />
    <path
      d="M78 65.5c-.4-.9-.8-.9-1.2-.9h-1c-.4 0-1 .15-1.5.75-.5.6-1.9 1.85-1.9 4.5s1.95 5.2 2.2 5.55c.25.35 3.75 6 9.25 8.15 4.55 1.78 5.5 1.43 6.5 1.33 1-.1 3.2-1.3 3.65-2.55.45-1.25.45-2.3.3-2.55-.15-.25-.5-.4-1.05-.65s-3.2-1.6-3.7-1.78c-.5-.18-.85-.25-1.2.28-.35.53-1.4 1.78-1.72 2.13-.32.35-.63.4-1.18.12-.55-.28-2.32-.85-4.42-2.72-1.63-1.45-2.73-3.25-3.05-3.8-.32-.55-.03-.85.24-1.12.25-.25.55-.65.82-.98.27-.33.36-.55.55-.92.18-.38.09-.7-.05-.98-.14-.28-1.22-2.96-1.72-4.08Z"
      fill="#10b981"
    />
    <circle cx="136" cy="34" r="16" fill="#fef2f2" stroke="#fecaca" strokeWidth="2" />
    <path d="M130.5 28.5l11 11M141.5 28.5l-11 11" stroke="#b91c1c" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
);

export const CampaignsView: React.FC<CampaignsViewProps> = ({
  settings,
  subTab: controlledSubTab,
  onSubTabChange,
  routeAction,
  onRouteActionChange,
  externalAction,
  onNavigateToWhatsAppChannel,
  onNavigateToShippingSettings,
  onTeamModulesSync,
}) => {
  const storeSlug = settings.username || '';

  const [loading, setLoading] = useState(true);
  const [campaigns, setCampaigns] = useState<CampaignDTO[]>([]);
  const [templates, setTemplates] = useState<CampaignTemplateDTO[]>([]);
  const [customColumns, setCustomColumns] = useState<CampaignCustomColumnDTO[]>([]);
  const [segments, setSegments] = useState<Array<{ id: string; name: string }>>([]);
  const [shalomConnected, setShalomConnected] = useState(false);
  const [shalomAccountUser, setShalomAccountUser] = useState<string | null>(null);
  const [hasMetaCredentials, setHasMetaCredentials] = useState(false);
  const [reachableContactsCount, setReachableContactsCount] = useState(0);
  const [whatsappStatus, setWhatsappStatus] = useState<ContactsWhatsappStatusDTO>({
    connectionStatus: 'disconnected',
    connectedPhone: null,
    isEnabled: false,
    hasConnectedBefore: false,
  });

  const [internalSubTab, setInternalSubTab] = useState<CampaignsSubTab>(
    controlledSubTab ?? 'campanas'
  );
  const subTab = controlledSubTab ?? internalSubTab;
  const setSubTab = useCallback(
    (next: CampaignsSubTab) => {
      setInternalSubTab(next);
      onSubTabChange?.(next);
    },
    [onSubTabChange]
  );
  useEffect(() => {
    if (controlledSubTab) setInternalSubTab(controlledSubTab);
  }, [controlledSubTab]);
  const [typeFilter, setTypeFilter] = useState<CampaignTypeFilter>('todas');

  // Modals / Drawers
  const [isStartModalOpen, setIsStartModalOpen] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isSyncingMeta, setIsSyncingMeta] = useState(false);

  // Add column modal
  const [addColScope, setAddColScope] = useState<'campaigns' | 'templates' | null>(null);
  const [newColLabel, setNewColLabel] = useState('');
  const [savingCol, setSavingCol] = useState(false);

  // Confirm delete modal
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<
    | { kind: 'campaign'; id: string; label: string }
    | { kind: 'template'; id: string; label: string }
    | { kind: 'column'; id: string; label: string }
    | null
  >(null);
  const [deletingTarget, setDeletingTarget] = useState(false);

  // Campaign create / edit modal
  const [campaignModalOpen, setCampaignModalOpen] = useState(false);
  const [editingCampaignId, setEditingCampaignId] = useState<string | null>(null);
  const [campName, setCampName] = useState('');
  const [campType, setCampType] = useState<CampaignType>('envio');
  const [campBuiltinSeg, setCampBuiltinSeg] = useState<string>('todos');
  const [campSegmentId, setCampSegmentId] = useState<string>('');
  const [campScheduleMode, setCampScheduleMode] = useState<'now' | 'later' | 'auto'>('now');
  const [campScheduledAt, setCampScheduledAt] = useState('');
  const [campWhenLabel, setCampWhenLabel] = useState('');
  const [campMessageMode, setCampMessageMode] = useState<'custom' | 'template'>('custom');
  const [campTemplateId, setCampTemplateId] = useState<string>('');
  const [campCustomMessage, setCampCustomMessage] = useState('Hola {{name}}, tenemos novedades y promociones para ti en nuestra tienda.');
  const [savingCampaign, setSavingCampaign] = useState(false);
  const [sendingCampaignId, setSendingCampaignId] = useState<string | null>(null);

  // Shalom drawer
  const [shalomDrawerCampaign, setShalomDrawerCampaign] = useState<CampaignDTO | null>(null);
  const [shalomActive, setShalomActive] = useState(false);
  const [shalomNotifyDispatch, setShalomNotifyDispatch] = useState(true);
  const [shalomNotifyArrival, setShalomNotifyArrival] = useState(true);
  const [shalomDispatchMsg, setShalomDispatchMsg] = useState('');
  const [shalomArrivalMsg, setShalomArrivalMsg] = useState('');
  const [savingShalom, setSavingShalom] = useState(false);

  // 3-Step Template Wizard
  const [wizardTemplate, setWizardTemplate] = useState<CampaignTemplateDTO | null>(null);
  const [wizardStep, setWizardStep] = useState<WizardStep>(1);
  const [previewMode, setPreviewMode] = useState<'examples' | 'variables'>('examples');
  const [metaNameManuallyEdited, setMetaNameManuallyEdited] = useState(false);
  const [headerDropdownOpen, setHeaderDropdownOpen] = useState(false);
  const [buttonsSectionOpen, setButtonsSectionOpen] = useState(false);
  const [footerSectionOpen, setFooterSectionOpen] = useState(false);
  const [varPopoverOpen, setVarPopoverOpen] = useState(false);
  const [customVarKeyInput, setCustomVarKeyInput] = useState('');
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [activeHelpHint, setActiveHelpHint] = useState<'header' | 'body' | 'buttons' | 'footer' | 'metaName' | 'category' | null>(null);
  const [externalDetailsOpen, setExternalDetailsOpen] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [lastSavedLabel, setLastSavedLabel] = useState<string>('Borrador guardado · ahora');
  const [submittingMeta, setSubmittingMeta] = useState(false);
  const [resubmittingId, setResubmittingId] = useState<string | null>(null);

  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const headerDropdownRef = useRef<HTMLDivElement | null>(null);
  const varPopoverRef = useRef<HTMLDivElement | null>(null);
  const emojiPopoverRef = useRef<HTMLDivElement | null>(null);

  const loadData = useCallback(async () => {
    if (!storeSlug) return;
    setLoading(true);
    const res = await fetchCampaignsBootstrap(storeSlug);
    if (res.success && res.data) {
      setCampaigns(res.data.campaigns || []);
      setTemplates(res.data.templates || []);
      setCustomColumns(res.data.customColumns || []);
      setSegments(res.data.segments || []);
      setShalomConnected(Boolean(res.data.shalomConnected));
      setShalomAccountUser(res.data.shalomAccountUser || null);
      setHasMetaCredentials(Boolean(res.data.hasMetaCredentials));
      setReachableContactsCount(Number(res.data.reachableContactsCount || 0));
      setWhatsappStatus(res.data.whatsappStatus);
      if (res.data.teamModules && onTeamModulesSync) {
        onTeamModulesSync(res.data.teamModules);
      }
    } else if (res.error) {
      notifyAction(res.error, 'error');
    }
    setLoading(false);
  }, [storeSlug, onTeamModulesSync]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Close small editor popovers on outside click
  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (headerDropdownRef.current && !headerDropdownRef.current.contains(target)) {
        setHeaderDropdownOpen(false);
      }
      if (varPopoverRef.current && !varPopoverRef.current.contains(target)) {
        setVarPopoverOpen(false);
      }
      if (emojiPopoverRef.current && !emojiPopoverRef.current.contains(target)) {
        setEmojiPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);

  const openNewCampaignModal = useCallback(
    (
      presetType: CampaignType = 'envio',
      existing?: CampaignDTO,
      opts?: { skipRouteSync?: boolean }
    ) => {
      setWizardTemplate(null);
      if (!opts?.skipRouteSync) {
        setSubTab('campanas');
      } else {
        setInternalSubTab('campanas');
      }
      if (existing) {
        setEditingCampaignId(existing.id);
        setCampName(existing.name);
        setCampType(existing.type);
        setCampBuiltinSeg(existing.builtinSegmentKey || 'todos');
        setCampSegmentId(existing.segmentId || '');
        if (existing.type === 'automatizacion') {
          setCampScheduleMode('auto');
        } else if (existing.scheduledAt) {
          setCampScheduleMode('later');
          setCampScheduledAt(existing.scheduledAt.slice(0, 16));
        } else {
          setCampScheduleMode('now');
          setCampScheduledAt('');
        }
        setCampWhenLabel(existing.whenLabel || '');
        if (existing.templateId) {
          setCampMessageMode('template');
          setCampTemplateId(existing.templateId);
        } else {
          setCampMessageMode('custom');
          setCampTemplateId(templates[0]?.id || '');
        }
        setCampCustomMessage(
          existing.customMessage ||
            'Hola {{name}}, tenemos novedades y promociones para ti en nuestra tienda.'
        );
      } else {
        setEditingCampaignId(null);
        setCampName('');
        setCampType(presetType);
        setCampBuiltinSeg('todos');
        setCampSegmentId('');
        setCampScheduleMode(presetType === 'automatizacion' ? 'auto' : 'now');
        setCampScheduledAt('');
        setCampWhenLabel(presetType === 'automatizacion' ? 'Al confirmar un pedido' : '');
        setCampMessageMode('custom');
        setCampTemplateId(templates[0]?.id || '');
        setCampCustomMessage(
          presetType === 'automatizacion'
            ? 'Hola {{name}}, gracias por tu pedido. Te avisaremos apenas esté listo para envío.'
            : 'Hola {{name}}, tenemos una promo especial para ti esta semana. ¡Visítanos en nuestra tienda!'
        );
        if (!opts?.skipRouteSync) {
          onRouteActionChange?.('new-campaign');
        }
      }
      setCampaignModalOpen(true);
    },
    [templates, setSubTab, onRouteActionChange]
  );

  const closeCampaignModal = useCallback(() => {
    setCampaignModalOpen(false);
    if (routeAction === 'new-campaign') {
      onRouteActionChange?.(null);
    }
  }, [routeAction, onRouteActionChange]);

  const closeStartModal = useCallback(() => {
    setIsStartModalOpen(false);
    if (routeAction === 'new-template') {
      onRouteActionChange?.(null);
    }
  }, [routeAction, onRouteActionChange]);

  useEffect(() => {
    if (routeAction === 'new-campaign') {
      openNewCampaignModal('envio', undefined, { skipRouteSync: true });
    } else if (routeAction === 'new-template') {
      setInternalSubTab('plantillas');
      setWizardTemplate(null);
      setIsStartModalOpen(true);
    } else if (routeAction === null) {
      setCampaignModalOpen((prev) => (prev && !editingCampaignId ? false : prev));
      setIsStartModalOpen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeAction]);

  const handleSyncWithMeta = useCallback(async () => {
    if (!storeSlug || isSyncingMeta) return;
    setIsSyncingMeta(true);
    const res = await syncTemplatesWithMetaApi(storeSlug);
    setIsSyncingMeta(false);
    if (!res.success) {
      notifyAction(res.error || 'No se pudo sincronizar con Meta.', 'error');
      return;
    }
    if (!res.hasMetaCredentials) {
      notifyAction(
        res.message || 'Las credenciales de WhatsApp/Meta aún no están configuradas.',
        'info'
      );
      return;
    }
    notifyAction(
      res.synced && res.synced > 0
        ? `Sincronización completada (${res.synced} plantilla${res.synced === 1 ? '' : 's'}).`
        : 'Plantillas sincronizadas con Meta.',
      'success'
    );
    void loadData();
  }, [storeSlug, isSyncingMeta, loadData]);

  // Handle quick actions from Command Palette / Header
  const lastProcessedTickRef = useRef<number>(0);
  useEffect(() => {
    if (!externalAction || !externalAction.kind || externalAction.tick === lastProcessedTickRef.current) {
      return;
    }
    lastProcessedTickRef.current = externalAction.tick;
    if (externalAction.kind === 'new_campaign') {
      openNewCampaignModal('envio');
    } else if (externalAction.kind === 'new_automation') {
      openNewCampaignModal('automatizacion');
    } else if (externalAction.kind === 'sync_meta') {
      setWizardTemplate(null);
      setSubTab('plantillas');
      void handleSyncWithMeta();
    }
  }, [externalAction, openNewCampaignModal, handleSyncWithMeta, setSubTab]);

  const filteredCampaigns = useMemo(() => {
    if (typeFilter === 'todas') return campaigns;
    return campaigns.filter((c) => c.type === typeFilter);
  }, [campaigns, typeFilter]);

  const campaignCustomCols = useMemo(
    () => customColumns.filter((c) => c.tableScope === 'campaigns' && c.isVisible),
    [customColumns]
  );

  const templateCustomCols = useMemo(
    () => customColumns.filter((c) => c.tableScope === 'templates' && c.isVisible),
    [customColumns]
  );

  // Open wizard for existing template or preset
  const openTemplateInWizard = (tpl: CampaignTemplateDTO) => {
    setWizardTemplate(tpl);
    setWizardStep(1);
    setPreviewMode('examples');
    setMetaNameManuallyEdited(false);
    setButtonsSectionOpen((tpl.buttons || []).length > 0);
    setFooterSectionOpen(Boolean((tpl.footerText || '').trim()));
    setHeaderDropdownOpen(false);
    setVarPopoverOpen(false);
    setEmojiPickerOpen(false);
    setActiveHelpHint(null);
    setLastSavedLabel('Borrador guardado · ahora');
  };

  const handleSelectPresetAndCreate = async (preset: TemplatePresetDefinition) => {
    setIsStartModalOpen(false);
    if (!storeSlug) return;

    // If editing an existing template and user clicked "Empezar de otro modelo", update draft fields in place
    if (wizardTemplate) {
      const updatedVars = syncVariablesWithText(
        preset.headerText,
        preset.bodyText,
        preset.buttons,
        preset.variables
      );
      const nextDraft: CampaignTemplateDTO = {
        ...wizardTemplate,
        presetKey: preset.presetKey,
        name: preset.title,
        metaName: slugifyMetaTemplateName(preset.title),
        category: preset.category,
        language: preset.language,
        headerType: preset.headerType,
        headerText: preset.headerText,
        bodyText: preset.bodyText,
        footerText: preset.footerText,
        buttons: preset.buttons.map((b, idx) => ({ ...b, sortOrder: idx })),
        variables: updatedVars,
      };
      setWizardTemplate(nextDraft);
      setButtonsSectionOpen(nextDraft.buttons.length > 0);
      setFooterSectionOpen(Boolean(nextDraft.footerText.trim()));
      setMetaNameManuallyEdited(false);
      setSavingDraft(true);
      const res = await updateCampaignTemplateApi(storeSlug, wizardTemplate.id, {
        name: nextDraft.name,
        metaName: nextDraft.metaName,
        category: nextDraft.category,
        language: nextDraft.language,
        headerType: nextDraft.headerType,
        headerText: nextDraft.headerText,
        bodyText: nextDraft.bodyText,
        footerText: nextDraft.footerText,
        buttons: nextDraft.buttons,
        variables: nextDraft.variables,
      });
      setSavingDraft(false);
      if (res.success && res.template) {
        setTemplates((prev) => prev.map((t) => (t.id === res.template!.id ? res.template! : t)));
        setWizardTemplate(res.template);
        setLastSavedLabel('Borrador guardado · ahora');
      }
      return;
    }

    const res = await createCampaignTemplateApi(storeSlug, {
      presetKey: preset.presetKey,
      name: preset.title,
      metaName: slugifyMetaTemplateName(preset.title),
      category: preset.category,
      language: preset.language,
      headerType: preset.headerType,
      headerText: preset.headerText,
      bodyText: preset.bodyText,
      footerText: preset.footerText,
      buttons: preset.buttons,
      variables: preset.variables,
    });

    if (!res.success || !res.template) {
      notifyAction(res.error || 'No se pudo crear la plantilla.', 'error');
      return;
    }

    setTemplates((prev) => [res.template!, ...prev]);
    setSubTab('plantillas');
    openTemplateInWizard(res.template);
  };

  const updateWizardDraft = (patch: Partial<CampaignTemplateDTO>) => {
    setWizardTemplate((prev) => {
      if (!prev) return prev;
      const merged: CampaignTemplateDTO = { ...prev, ...patch };
      // Re-sync variables if header, body, or buttons URL changed
      if (
        patch.bodyText !== undefined ||
        patch.headerText !== undefined ||
        patch.headerType !== undefined ||
        patch.buttons !== undefined
      ) {
        merged.variables = syncVariablesWithText(
          merged.headerType === 'text' ? merged.headerText : '',
          merged.bodyText,
          merged.buttons,
          merged.variables
        );
      }
      if (patch.name !== undefined && !metaNameManuallyEdited) {
        merged.metaName = slugifyMetaTemplateName(patch.name);
      }
      return merged;
    });
  };

  const handleSaveTemplateDraft = async (silent = false): Promise<CampaignTemplateDTO | null> => {
    if (!wizardTemplate || !storeSlug) return null;
    setSavingDraft(true);
    const res = await updateCampaignTemplateApi(storeSlug, wizardTemplate.id, {
      name: wizardTemplate.name,
      metaName: slugifyMetaTemplateName(wizardTemplate.metaName || wizardTemplate.name),
      category: wizardTemplate.category,
      language: wizardTemplate.language,
      headerType: wizardTemplate.headerType,
      headerText: wizardTemplate.headerText,
      bodyText: wizardTemplate.bodyText,
      footerText: wizardTemplate.footerText,
      buttons: wizardTemplate.buttons,
      variables: wizardTemplate.variables,
    });
    setSavingDraft(false);
    if (!res.success || !res.template) {
      if (!silent) notifyAction(res.error || 'No se pudo guardar el borrador.', 'error');
      return null;
    }
    setTemplates((prev) => prev.map((t) => (t.id === res.template!.id ? res.template! : t)));
    setWizardTemplate(res.template);
    setLastSavedLabel('Borrador guardado · ahora');
    if (!silent) notifyAction('Borrador guardado', 'success');
    return res.template;
  };

  const handleSubmitWizardToMeta = async () => {
    if (!wizardTemplate || !storeSlug || submittingMeta) return;
    const saved = await handleSaveTemplateDraft(true);
    const target = saved || wizardTemplate;
    const report = validateTemplateWizard(target);
    if (!report.valid) {
      notifyAction(report.errors[0] || 'Revisa los errores antes de enviar.', 'error');
      return;
    }
    setSubmittingMeta(true);
    const res = await submitTemplateToMetaApi(storeSlug, target.id);
    setSubmittingMeta(false);
    if (!res.success) {
      notifyAction(res.error || 'No se pudo enviar la plantilla a Meta.', 'error');
      return;
    }
    if (res.template) {
      setTemplates((prev) => prev.map((t) => (t.id === res.template!.id ? res.template! : t)));
      setWizardTemplate(null);
      setSubTab('plantillas');
    }
    if (!res.hasMetaCredentials) {
      notifyAction(
        res.message || 'Guardada. Las credenciales de WhatsApp/Meta aún no están configuradas.',
        'info'
      );
    } else if (res.metaSubmitted) {
      notifyAction('Plantilla enviada a revisión de Meta.', 'success');
    } else {
      notifyAction(res.message || 'Meta reportó un detalle en la revisión.', 'error');
    }
  };

  const handleResubmitTemplate = async (tpl: CampaignTemplateDTO, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!storeSlug || resubmittingId) return;
    setResubmittingId(tpl.id);
    const res = await submitTemplateToMetaApi(storeSlug, tpl.id);
    setResubmittingId(null);
    if (!res.success) {
      notifyAction(res.error || 'No se pudo reenviar a Meta.', 'error');
      return;
    }
    if (res.template) {
      setTemplates((prev) => prev.map((t) => (t.id === res.template!.id ? res.template! : t)));
    }
    if (!res.hasMetaCredentials) {
      notifyAction(
        res.message || 'Las credenciales de WhatsApp/Meta aún no están configuradas.',
        'info'
      );
    } else if (res.metaSubmitted) {
      notifyAction('Plantilla reenviada a revisión de Meta.', 'success');
    } else {
      notifyAction(res.message || 'No se pudo enviar a Meta.', 'error');
    }
  };

  const insertIntoBody = (snippet: string, wrapPair?: { before: string; after: string }) => {
    if (!wizardTemplate) return;
    const el = bodyTextareaRef.current;
    const current = wizardTemplate.bodyText || '';
    if (!el) {
      updateWizardDraft({ bodyText: `${current}${snippet}` });
      return;
    }
    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    let nextText = '';
    let nextCaret = start;

    if (wrapPair) {
      const selected = current.slice(start, end);
      const inner = selected || 'texto';
      nextText = `${current.slice(0, start)}${wrapPair.before}${inner}${wrapPair.after}${current.slice(end)}`;
      nextCaret = start + wrapPair.before.length + inner.length + wrapPair.after.length;
    } else {
      nextText = `${current.slice(0, start)}${snippet}${current.slice(end)}`;
      nextCaret = start + snippet.length;
    }
    updateWizardDraft({ bodyText: nextText });
    window.requestAnimationFrame(() => {
      if (bodyTextareaRef.current) {
        bodyTextareaRef.current.focus();
        bodyTextareaRef.current.setSelectionRange(nextCaret, nextCaret);
      }
    });
  };

  // Shalom drawer open
  const openShalomDrawer = (c: CampaignDTO) => {
    const cfg = (c.configJson || {}) as Record<string, any>;
    setShalomDrawerCampaign(c);
    setShalomActive(c.status === 'activo');
    setShalomNotifyDispatch(cfg.notifyOnDispatch !== false);
    setShalomNotifyArrival(cfg.notifyOnArrival !== false);
    setShalomDispatchMsg(
      String(
        cfg.dispatchMessage ||
          'Hola {{name}}, tu pedido #{{order_number}} ya fue entregado a Shalom. Código de seguimiento: {{tracking_code}}.'
      )
    );
    setShalomArrivalMsg(
      String(
        cfg.arrivalMessage ||
          'Hola {{name}}, tu pedido #{{order_number}} ya llegó a la agencia Shalom de destino. Recuerda llevar tu DNI para recogerlo.'
      )
    );
  };

  const handleSaveShalomDrawer = async () => {
    if (!shalomDrawerCampaign || !storeSlug) return;
    setSavingShalom(true);
    const res = await updateCampaignApi(storeSlug, shalomDrawerCampaign.id, {
      status: shalomActive ? 'activo' : 'apagado',
      configJson: {
        notifyOnDispatch: shalomNotifyDispatch,
        notifyOnArrival: shalomNotifyArrival,
        dispatchMessage: shalomDispatchMsg,
        arrivalMessage: shalomArrivalMsg,
      },
    });
    setSavingShalom(false);
    if (!res.success || !res.campaign) {
      notifyAction(res.error || 'No se pudo guardar la automatización.', 'error');
      return;
    }
    setCampaigns((prev) => prev.map((c) => (c.id === res.campaign!.id ? res.campaign! : c)));
    setShalomDrawerCampaign(null);
    notifyAction('Automatización Shalom guardada', 'success');
  };

  // Campaign create / update / send
  const handleSaveCampaignModal = async (actionMode: 'draft' | 'activate' | 'send_now') => {
    if (!storeSlug) return;
    const cleanName = campName.trim();
    if (!cleanName) {
      notifyAction('Escribe un nombre para la campaña.', 'error');
      return;
    }
    if (campMessageMode === 'template' && !campTemplateId) {
      notifyAction('Selecciona una plantilla o elige mensaje personalizado.', 'error');
      return;
    }
    if (campMessageMode === 'custom' && !campCustomMessage.trim()) {
      notifyAction('Escribe el mensaje que se enviará a tus clientes.', 'error');
      return;
    }
    if (campType === 'envio' && campScheduleMode === 'later' && !campScheduledAt && actionMode !== 'draft') {
      notifyAction('Elige la fecha y hora programada.', 'error');
      return;
    }

    const computedStatus: CampaignDTO['status'] =
      actionMode === 'draft'
        ? 'borrador'
        : campType === 'automatizacion'
          ? 'activo'
          : campScheduleMode === 'later'
            ? 'programado'
            : 'borrador';

    const segObj = BUILTIN_AUDIENCE_OPTIONS.find((s) => s.key === campBuiltinSeg);
    const computedWhen =
      campType === 'automatizacion'
        ? campWhenLabel.trim() || 'Automática'
        : campScheduleMode === 'later' && campScheduledAt
          ? `Programado · ${new Date(campScheduledAt).toLocaleString('es-PE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}`
          : actionMode === 'send_now'
            ? 'Envío inmediato'
            : segObj?.label || 'Envío manual';

    const payload: Partial<CampaignDTO> = {
      name: cleanName,
      type: campType,
      status: computedStatus,
      whenLabel: computedWhen,
      builtinSegmentKey: campSegmentId ? null : campBuiltinSeg,
      segmentId: campSegmentId || null,
      templateId: campMessageMode === 'template' ? campTemplateId : null,
      customMessage: campMessageMode === 'custom' ? campCustomMessage.trim() : '',
      scheduledAt: campType === 'envio' && campScheduleMode === 'later' && campScheduledAt ? new Date(campScheduledAt).toISOString() : null,
    };

    setSavingCampaign(true);
    const res = editingCampaignId
      ? await updateCampaignApi(storeSlug, editingCampaignId, payload)
      : await createCampaignApi(storeSlug, payload);

    if (!res.success || !res.campaign) {
      setSavingCampaign(false);
      notifyAction(res.error || 'No se pudo guardar la campaña.', 'error');
      return;
    }

    let savedCampaign = res.campaign;
    setCampaigns((prev) => {
      const exists = prev.some((c) => c.id === savedCampaign.id);
      if (exists) return prev.map((c) => (c.id === savedCampaign.id ? savedCampaign : c));
      return [savedCampaign, ...prev];
    });

    if (actionMode === 'send_now') {
      const sendRes = await sendCampaignNowApi(storeSlug, savedCampaign.id);
      setSavingCampaign(false);
      if (!sendRes.success) {
        notifyAction(sendRes.error || 'Se guardó como borrador, pero no se pudo enviar ahora.', 'error');
        closeCampaignModal();
        return;
      }
      if (sendRes.campaign) {
        savedCampaign = sendRes.campaign;
        setCampaigns((prev) => prev.map((c) => (c.id === savedCampaign.id ? savedCampaign : c)));
      }
      closeCampaignModal();
      notifyAction(
        `Campaña enviada (${savedCampaign.sentCount}/${savedCampaign.recipientCount} mensajes).`,
        'success'
      );
      return;
    }

    setSavingCampaign(false);
    closeCampaignModal();
    notifyAction(
      editingCampaignId
        ? 'Campaña actualizada'
        : actionMode === 'activate'
          ? campType === 'automatizacion'
            ? 'Automatización activada'
            : 'Campaña programada'
          : 'Campaña guardada como borrador',
      'success'
    );
  };

  const handleQuickSendCampaign = async (c: CampaignDTO) => {
    if (!storeSlug || sendingCampaignId) return;
    setSendingCampaignId(c.id);
    const res = await sendCampaignNowApi(storeSlug, c.id);
    setSendingCampaignId(null);
    if (!res.success) {
      notifyAction(res.error || 'No se pudo enviar la campaña.', 'error');
      return;
    }
    if (res.campaign) {
      setCampaigns((prev) => prev.map((row) => (row.id === res.campaign!.id ? res.campaign! : row)));
      notifyAction(
        `Enviada a ${res.campaign.sentCount} de ${res.campaign.recipientCount} destinatarios.`,
        'success'
      );
    }
  };

  const handleToggleAutomationStatus = async (c: CampaignDTO) => {
    if (!storeSlug) return;
    const nextStatus = c.status === 'activo' ? 'apagado' : 'activo';
    const res = await updateCampaignApi(storeSlug, c.id, { status: nextStatus });
    if (!res.success || !res.campaign) {
      notifyAction(res.error || 'No se pudo cambiar el estado.', 'error');
      return;
    }
    setCampaigns((prev) => prev.map((row) => (row.id === res.campaign!.id ? res.campaign! : row)));
    notifyAction(nextStatus === 'activo' ? 'Automatización activada' : 'Automatización apagada', 'success');
  };

  const handleAddColumn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addColScope || !storeSlug || !newColLabel.trim()) return;
    setSavingCol(true);
    const res = await addCampaignCustomColumnApi(storeSlug, addColScope, newColLabel.trim());
    setSavingCol(false);
    if (!res.success || !res.column) {
      notifyAction(res.error || 'No se pudo crear la columna.', 'error');
      return;
    }
    setCustomColumns((prev) => {
      const exists = prev.some((c) => c.id === res.column!.id);
      return exists ? prev.map((c) => (c.id === res.column!.id ? res.column! : c)) : [...prev, res.column!];
    });
    setNewColLabel('');
    setAddColScope(null);
    notifyAction('Columna agregada', 'success');
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteTarget || !storeSlug) return;
    setDeletingTarget(true);
    if (confirmDeleteTarget.kind === 'campaign') {
      const res = await deleteCampaignApi(storeSlug, confirmDeleteTarget.id);
      setDeletingTarget(false);
      if (!res.success) {
        notifyAction(res.error || 'No se pudo eliminar la campaña.', 'error');
        return;
      }
      setCampaigns((prev) => prev.filter((c) => c.id !== confirmDeleteTarget.id));
      notifyAction('Campaña eliminada', 'success');
    } else if (confirmDeleteTarget.kind === 'template') {
      const res = await deleteCampaignTemplateApi(storeSlug, confirmDeleteTarget.id);
      setDeletingTarget(false);
      if (!res.success) {
        notifyAction(res.error || 'No se pudo eliminar la plantilla.', 'error');
        return;
      }
      setTemplates((prev) => prev.filter((t) => t.id !== confirmDeleteTarget.id));
      if (wizardTemplate?.id === confirmDeleteTarget.id) {
        setWizardTemplate(null);
      }
      notifyAction('Plantilla eliminada', 'success');
    } else if (confirmDeleteTarget.kind === 'column') {
      const res = await deleteCampaignCustomColumnApi(storeSlug, confirmDeleteTarget.id);
      setDeletingTarget(false);
      if (!res.success) {
        notifyAction(res.error || 'No se pudo eliminar la columna.', 'error');
        return;
      }
      setCustomColumns((prev) => prev.filter((c) => c.id !== confirmDeleteTarget.id));
      notifyAction('Columna eliminada', 'success');
    }
    setConfirmDeleteTarget(null);
  };

  const renderPreviewPanel = () => {
    if (!wizardTemplate) return null;
    const langLabel = LANGUAGE_LABELS[wizardTemplate.language] || wizardTemplate.language;
    const catLabel = wizardTemplate.category === 'utilidad' ? 'Utilidad' : 'Marketing';
    const hasHeader = wizardTemplate.headerType === 'text' && wizardTemplate.headerText.trim().length > 0;
    const hasFooter = wizardTemplate.footerText.trim().length > 0;
    const nowTime = new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });

    return (
      <div className="space-y-2.5">
        <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/70">
          <button
            type="button"
            onClick={() => setPreviewMode('examples')}
            className={`px-3 py-1 rounded-lg text-[12.5px] font-semibold transition-all cursor-pointer ${
              previewMode === 'examples'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Con ejemplos
          </button>
          <button
            type="button"
            onClick={() => setPreviewMode('variables')}
            className={`px-3 py-1 rounded-lg text-[12.5px] font-semibold transition-all cursor-pointer ${
              previewMode === 'variables'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Con variables
          </button>
        </div>

        <div className="rounded-2xl bg-[#e6e0d6] p-4 sm:p-5 border border-[#dcd4c8] min-h-[210px]">
          <div className="max-w-[310px] space-y-1.5">
            <div className="bg-white rounded-2xl rounded-tl-sm px-3.5 py-2.5 shadow-2xs border border-black/5">
              {hasHeader && (
                <div className="text-[13.5px] font-bold text-slate-900 mb-1 leading-snug break-words">
                  {renderFormattedWhatsAppText(wizardTemplate.headerText, wizardTemplate.variables, previewMode)}
                </div>
              )}
              <div className="text-[13.5px] text-slate-900 leading-[1.42] whitespace-pre-wrap break-words">
                {wizardTemplate.bodyText.trim()
                  ? renderFormattedWhatsAppText(wizardTemplate.bodyText, wizardTemplate.variables, previewMode)
                  : <span className="text-slate-400 italic">Escribe tu mensaje para ver la vista previa...</span>}
              </div>
              {hasFooter && (
                <div className="text-[11.5px] text-slate-500 mt-1.5 leading-snug break-words">
                  {wizardTemplate.footerText}
                </div>
              )}
              <div className="text-[10.5px] text-slate-400 text-right mt-1 tabular-nums">
                {nowTime}
              </div>
            </div>

            {(wizardTemplate.buttons || []).map((btn, idx) => (
              <div
                key={idx}
                className="bg-white rounded-xl py-2 px-3 shadow-2xs border border-black/5 text-center text-[#0284c7] font-semibold text-[13px] flex items-center justify-center gap-1.5"
              >
                {btn.buttonType === 'url' && <IoOpenOutline className="w-3.5 h-3.5 shrink-0" />}
                {btn.buttonType === 'phone' && <IoCallOutline className="w-3.5 h-3.5 shrink-0" />}
                {btn.buttonType === 'copy_code' && <IoCopyOutline className="w-3.5 h-3.5 shrink-0" />}
                <span className="truncate">{btn.text.trim() || 'Botón'}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between text-[11.5px] text-slate-500 px-0.5">
          <span>
            {previewMode === 'examples' ? 'Vista previa con datos de ejemplo' : 'Vista previa con variables'}
          </span>
          <span>
            {langLabel} · {catLabel}
          </span>
        </div>
      </div>
    );
  };

  /* ============================================================================
     3-STEP TEMPLATE WIZARD VIEW
     ============================================================================ */
  if (wizardTemplate) {
    const statusInfo = getTemplateStatusBadge(wizardTemplate.status);
    const validation = validateTemplateWizard(wizardTemplate);
    const bodyLen = (wizardTemplate.bodyText || '').length;
    const headerLen = (wizardTemplate.headerText || '').length;
    const footerLen = (wizardTemplate.footerText || '').length;
    const hasExternalApiVar = (wizardTemplate.variables || []).some((v) => v.source === 'external_api');

    return (
      <div className="w-full min-h-full bg-white text-slate-900">
        {/* Sticky Top Bar */}
        <div className="sticky top-12 z-20 bg-white/95 backdrop-blur-xs border-b border-slate-200/80 px-4 sm:px-6 lg:px-8 py-3">
          {/* Desktop Top Row */}
          <div className="hidden md:flex items-center justify-between gap-4 max-w-[1180px] mx-auto">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setWizardTemplate(null)}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-slate-500 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
              >
                <IoChevronBackOutline className="w-4 h-4" />
                <span>Plantillas</span>
              </button>
              <h2 className="text-[16px] font-bold text-slate-900 truncate max-w-[260px]">
                {wizardTemplate.name || 'Sin nombre'}
              </h2>
              <span className={`px-2.5 py-0.5 rounded-lg text-[11.5px] font-semibold shrink-0 ${statusInfo.className}`}>
                {wizardTemplate.status === 'borrador' ? 'Borrador' : statusInfo.label}
              </span>
              <span className="text-[12px] text-slate-400 truncate">
                {savingDraft ? 'Guardando...' : lastSavedLabel}
              </span>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => void handleSaveTemplateDraft(false)}
                disabled={savingDraft}
                className="px-3 py-1.5 rounded-xl text-[13px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
              >
                Guardar borrador
              </button>
              {wizardStep > 1 && (
                <button
                  type="button"
                  onClick={() => setWizardStep((s) => (s === 3 ? 2 : 1))}
                  className="px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-semibold text-slate-700 transition-colors cursor-pointer"
                >
                  Atrás
                </button>
              )}
              {wizardStep < 3 ? (
                <button
                  type="button"
                  onClick={() => setWizardStep((s) => (s === 1 ? 2 : 3))}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold shadow-2xs transition-colors cursor-pointer"
                >
                  <span>Siguiente</span>
                  <IoChevronForwardOutline className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSubmitWizardToMeta()}
                  disabled={!validation.valid || submittingMeta}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:bg-[#164e43]/40 text-white text-[13px] font-semibold shadow-2xs transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <span>{submittingMeta ? 'Enviando...' : 'Enviar a revisión de Meta'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Mobile Top Stack (matches mobile screenshots image__25__, image__26__, image__31__, image__32__) */}
          <div className="md:hidden space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setWizardTemplate(null)}
                  className="inline-flex items-center gap-0.5 text-[13px] font-medium text-slate-500 hover:text-slate-900 cursor-pointer shrink-0"
                >
                  <IoChevronBackOutline className="w-4 h-4" />
                  <span>Plantillas</span>
                </button>
                <span className="text-[15px] font-bold text-slate-900 truncate">
                  {wizardTemplate.name || 'Sin nombre'}
                </span>
              </div>
              <span className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold shrink-0 ${statusInfo.className}`}>
                {statusInfo.label}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleSaveTemplateDraft(false)}
                disabled={savingDraft}
                className="px-2.5 py-1.5 rounded-lg text-[12.5px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Guardar borrador
              </button>
              {wizardStep > 1 && (
                <button
                  type="button"
                  onClick={() => setWizardStep((s) => (s === 3 ? 2 : 1))}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-[12.5px] font-semibold text-slate-700 cursor-pointer"
                >
                  Atrás
                </button>
              )}
              {wizardStep < 3 ? (
                <button
                  type="button"
                  onClick={() => setWizardStep((s) => (s === 1 ? 2 : 3))}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  <span>Siguiente</span>
                  <IoChevronForwardOutline className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSubmitWizardToMeta()}
                  disabled={!validation.valid || submittingMeta}
                  className="px-3.5 py-1.5 rounded-xl bg-[#164e43] disabled:bg-[#164e43]/40 text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  {submittingMeta ? 'Enviando...' : 'Enviar a revisión de Meta'}
                </button>
              )}
            </div>

            {/* Mobile Step Progress Bar */}
            <div className="pt-1 space-y-1.5">
              <div className="text-[12.5px] font-bold text-slate-800">
                Paso {wizardStep} de 3 ·{' '}
                {wizardStep === 1 ? 'Mensaje' : wizardStep === 2 ? 'Variables' : 'Revisar y enviar'}
              </div>
              <div className="h-1.5 w-full rounded-full bg-emerald-100 overflow-hidden">
                <div
                  className="h-full bg-[#164e43] rounded-full transition-all duration-300"
                  style={{ width: wizardStep === 1 ? '33.33%' : wizardStep === 2 ? '66.66%' : '100%' }}
                />
              </div>
            </div>
          </div>

          {/* Desktop 3-Step Stepper */}
          <div className="hidden md:flex items-center gap-3 max-w-[1180px] mx-auto pt-3 mt-3 border-t border-slate-100">
            {[
              { step: 1 as WizardStep, label: 'Mensaje' },
              { step: 2 as WizardStep, label: 'Variables' },
              { step: 3 as WizardStep, label: 'Revisar y enviar' },
            ].map((item, idx) => {
              const isCompleted = wizardStep > item.step;
              const isCurrent = wizardStep === item.step;
              return (
                <React.Fragment key={item.step}>
                  <button
                    type="button"
                    onClick={() => setWizardStep(item.step)}
                    className="flex items-center gap-2 cursor-pointer group shrink-0"
                  >
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[12px] font-bold transition-colors ${
                        isCurrent
                          ? 'bg-[#164e43] text-white'
                          : isCompleted
                            ? 'bg-[#164e43] text-white'
                            : 'bg-white border border-slate-300 text-slate-400 group-hover:border-slate-400'
                      }`}
                    >
                      {isCompleted ? <IoCheckmarkOutline className="w-3.5 h-3.5" /> : item.step}
                    </span>
                    <span
                      className={`text-[13px] ${
                        isCurrent
                          ? 'font-bold text-slate-900'
                          : isCompleted
                            ? 'font-semibold text-[#164e43]'
                            : 'font-medium text-slate-400 group-hover:text-slate-700'
                      }`}
                    >
                      {item.label}
                    </span>
                  </button>
                  {idx < 2 && (
                    <div
                      className={`flex-1 h-[1.5px] rounded-full ${
                        wizardStep > item.step ? 'bg-[#164e43]' : 'bg-slate-200'
                      }`}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Wizard Body */}
        <div className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_350px] gap-6 lg:gap-8 items-start">
            {/* Left Main Form Column */}
            <div className="min-w-0 space-y-5">
              {/* STEP 1: MENSAJE */}
              {wizardStep === 1 && (
                <>
                  {/* Optional Sections Bar */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {/* + Encabezado dropdown */}
                      <div className="relative" ref={headerDropdownRef}>
                        <button
                          type="button"
                          onClick={() => setHeaderDropdownOpen((v) => !v)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-medium border transition-colors cursor-pointer ${
                            wizardTemplate.headerType === 'text'
                              ? 'border-[#164e43]/30 bg-[#f0fdf4] text-[#164e43] font-semibold'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {wizardTemplate.headerType === 'text' ? (
                            <>
                              <IoCheckmarkOutline className="w-3.5 h-3.5" />
                              <span>Encabezado: Texto</span>
                            </>
                          ) : (
                            <>
                              <IoAddOutline className="w-3.5 h-3.5" />
                              <span>Encabezado</span>
                            </>
                          )}
                        </button>

                        {headerDropdownOpen && (
                          <div className="absolute left-0 mt-1.5 w-60 rounded-xl bg-white border border-slate-200 shadow-lg py-1.5 z-30">
                            <button
                              type="button"
                              onClick={() => {
                                updateWizardDraft({ headerType: 'text' });
                                setHeaderDropdownOpen(false);
                              }}
                              className="w-full px-3.5 py-2 text-left text-[13px] text-slate-800 hover:bg-[#f0fdf4] flex items-center justify-between cursor-pointer"
                            >
                              <span className="font-medium">Texto</span>
                              {wizardTemplate.headerType === 'text' && (
                                <IoCheckmarkOutline className="w-4 h-4 text-[#164e43]" />
                              )}
                            </button>
                            {['Imagen', 'Video', 'Documento'].map((mediaKind) => (
                              <div
                                key={mediaKind}
                                className="w-full px-3.5 py-2 text-left text-[13px] text-slate-400 flex items-center justify-between cursor-not-allowed"
                              >
                                <span>{mediaKind}</span>
                                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[10.5px] font-medium">
                                  Próximamente
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* + Botones toggle */}
                      <button
                        type="button"
                        onClick={() => {
                          if (!buttonsSectionOpen) {
                            setButtonsSectionOpen(true);
                            if ((wizardTemplate.buttons || []).length === 0) {
                              updateWizardDraft({
                                buttons: [{ buttonType: 'quick_reply', text: '' }],
                              });
                            }
                          } else {
                            setButtonsSectionOpen(false);
                            updateWizardDraft({ buttons: [] });
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-medium border transition-colors cursor-pointer ${
                          buttonsSectionOpen || (wizardTemplate.buttons || []).length > 0
                            ? 'border-[#164e43]/30 bg-[#f0fdf4] text-[#164e43] font-semibold'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {buttonsSectionOpen || (wizardTemplate.buttons || []).length > 0 ? (
                          <>
                            <IoCheckmarkOutline className="w-3.5 h-3.5" />
                            <span>Botones ({(wizardTemplate.buttons || []).length})</span>
                          </>
                        ) : (
                          <>
                            <IoAddOutline className="w-3.5 h-3.5" />
                            <span>Botones</span>
                          </>
                        )}
                      </button>

                      {/* + Pie toggle */}
                      <button
                        type="button"
                        onClick={() => {
                          if (!footerSectionOpen) {
                            setFooterSectionOpen(true);
                          } else {
                            setFooterSectionOpen(false);
                            updateWizardDraft({ footerText: '' });
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-medium border transition-colors cursor-pointer ${
                          footerSectionOpen || wizardTemplate.footerText.trim().length > 0
                            ? 'border-[#164e43]/30 bg-[#f0fdf4] text-[#164e43] font-semibold'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {footerSectionOpen || wizardTemplate.footerText.trim().length > 0 ? (
                          <>
                            <IoCheckmarkOutline className="w-3.5 h-3.5" />
                            <span>Pie</span>
                          </>
                        ) : (
                          <>
                            <IoAddOutline className="w-3.5 h-3.5" />
                            <span>Pie</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-3 text-[12px] text-slate-500">
                      <span>Solo se abre lo que añades</span>
                      <button
                        type="button"
                        onClick={() => setIsStartModalOpen(true)}
                        className="underline hover:text-slate-800 cursor-pointer"
                      >
                        Empezar de otro modelo
                      </button>
                    </div>
                  </div>

                  {/* Optional Encabezado Card */}
                  {wizardTemplate.headerType === 'text' && (
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[13.5px] font-semibold text-slate-900">Encabezado</span>
                          <button
                            type="button"
                            onClick={() => setActiveHelpHint((h) => (h === 'header' ? null : 'header'))}
                            className="text-slate-400 hover:text-slate-600 cursor-pointer"
                            aria-label="Ayuda encabezado"
                          >
                            <IoHelpCircleOutline className="w-4 h-4" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => updateWizardDraft({ headerType: 'none', headerText: '' })}
                          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                          aria-label="Quitar encabezado"
                        >
                          <IoCloseOutline className="w-4 h-4" />
                        </button>
                      </div>
                      {activeHelpHint === 'header' && (
                        <p className="text-[12px] text-slate-500 bg-slate-50 px-3 py-2 rounded-lg">
                          Título breve en negrita arriba del mensaje (máximo 60 caracteres).
                        </p>
                      )}
                      <div className="relative">
                        <input
                          type="text"
                          value={wizardTemplate.headerText}
                          maxLength={60}
                          onChange={(e) => updateWizardDraft({ headerText: e.target.value })}
                          placeholder="Ej: ¡Hola! Tenemos novedades"
                          className="w-full h-10 pl-3.5 pr-14 rounded-xl border border-slate-200 bg-white text-[13.5px] text-slate-900 outline-none focus:border-[#164e43]"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11.5px] text-slate-400 tabular-nums">
                          {headerLen}/60
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Mensaje (Body) Editor */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[13.5px] font-semibold text-slate-900">Mensaje</span>
                      <button
                        type="button"
                        onClick={() => setActiveHelpHint((h) => (h === 'body' ? null : 'body'))}
                        className="text-slate-400 hover:text-slate-600 cursor-pointer"
                        aria-label="Ayuda mensaje"
                      >
                        <IoHelpCircleOutline className="w-4 h-4" />
                      </button>
                    </div>
                    {activeHelpHint === 'body' && (
                      <p className="text-[12px] text-slate-500 bg-slate-50 px-3 py-2 rounded-lg">
                        Usa *negrita*, _cursiva_, ~tachado~ y variables como {'{{name}}'}. Meta no permite empezar ni terminar el mensaje directamente con una variable.
                      </p>
                    )}

                    <div className="rounded-2xl border border-slate-200 bg-white focus-within:border-[#164e43] transition-colors">
                      {/* Toolbar */}
                      <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1 flex-wrap">
                          <button
                            type="button"
                            title="Negrita (*texto*)"
                            onClick={() => insertIntoBody('', { before: '*', after: '*' })}
                            className="w-7 h-7 rounded-lg hover:bg-slate-100 text-[13px] font-bold text-slate-700 cursor-pointer"
                          >
                            B
                          </button>
                          <button
                            type="button"
                            title="Cursiva (_texto_)"
                            onClick={() => insertIntoBody('', { before: '_', after: '_' })}
                            className="w-7 h-7 rounded-lg hover:bg-slate-100 text-[13px] italic font-serif text-slate-700 cursor-pointer"
                          >
                            I
                          </button>
                          <button
                            type="button"
                            title="Tachado (~texto~)"
                            onClick={() => insertIntoBody('', { before: '~', after: '~' })}
                            className="w-7 h-7 rounded-lg hover:bg-slate-100 text-[13px] line-through text-slate-700 cursor-pointer"
                          >
                            S
                          </button>
                          <button
                            type="button"
                            title="Monoespaciado (`texto`)"
                            onClick={() => insertIntoBody('', { before: '`', after: '`' })}
                            className="w-7 h-7 rounded-lg hover:bg-slate-100 text-[12px] font-mono text-slate-700 cursor-pointer"
                          >
                            {'{}'}
                          </button>

                          <span className="w-px h-4 bg-slate-200 mx-1" />

                          {/* + Variable Popover */}
                          <div className="relative" ref={varPopoverRef}>
                            <button
                              type="button"
                              onClick={() => {
                                setVarPopoverOpen((v) => !v);
                                setEmojiPickerOpen(false);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg hover:bg-slate-100 text-[12.5px] font-semibold text-slate-800 cursor-pointer"
                            >
                              <IoAddOutline className="w-3.5 h-3.5" />
                              <span>Variable</span>
                            </button>

                            {varPopoverOpen && (
                              <div className="absolute left-0 mt-1.5 w-72 rounded-xl bg-white border border-slate-200 shadow-xl p-2 z-40">
                                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-2 py-1">
                                  Variables rápidas
                                </div>
                                <div className="max-h-48 overflow-y-auto divide-y divide-slate-50">
                                  {QUICK_VARIABLE_SUGGESTIONS.map((item) => (
                                    <button
                                      key={item.varKey}
                                      type="button"
                                      onClick={() => {
                                        insertIntoBody(`{{${item.varKey}}}`);
                                        setVarPopoverOpen(false);
                                      }}
                                      className="w-full px-2.5 py-1.5 text-left hover:bg-[#f0fdf4] rounded-lg flex items-center justify-between gap-2 cursor-pointer"
                                    >
                                      <span className="text-[12.5px] font-medium text-slate-800">
                                        {item.label}
                                      </span>
                                      <code className="text-[11px] text-[#164e43] bg-[#ecfdf5] px-1.5 py-0.5 rounded">
                                        {`{{${item.varKey}}}`}
                                      </code>
                                    </button>
                                  ))}
                                </div>
                                <div className="pt-2 mt-1.5 border-t border-slate-100 flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={customVarKeyInput}
                                    onChange={(e) => setCustomVarKeyInput(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
                                    placeholder="otra_variable"
                                    className="flex-1 h-8 px-2.5 rounded-lg border border-slate-200 text-[12px] outline-none focus:border-[#164e43]"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const k = customVarKeyInput.trim();
                                      if (!k) return;
                                      insertIntoBody(`{{${k}}}`);
                                      setCustomVarKeyInput('');
                                      setVarPopoverOpen(false);
                                    }}
                                    className="px-2.5 h-8 rounded-lg bg-[#164e43] text-white text-[12px] font-semibold cursor-pointer"
                                  >
                                    Insertar
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Emoji Button */}
                          <div className="relative" ref={emojiPopoverRef}>
                            <button
                              type="button"
                              title="Insertar emoji"
                              onClick={() => {
                                setEmojiPickerOpen((v) => !v);
                                setVarPopoverOpen(false);
                              }}
                              className="w-7 h-7 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
                            >
                              <IoHappyOutline className="w-4 h-4" />
                            </button>
                            {emojiPickerOpen && (
                              <div className="absolute left-0 mt-1.5 z-40">
                                <EmojiPickerPopover
                                  onSelectEmoji={(em) => {
                                    insertIntoBody(em);
                                    setEmojiPickerOpen(false);
                                  }}
                                  onClose={() => setEmojiPickerOpen(false)}
                                />
                              </div>
                            )}
                          </div>
                        </div>

                        <span
                          className={`text-[11.5px] font-medium tabular-nums ${
                            bodyLen > 1024 ? 'text-rose-600 font-bold' : 'text-slate-400'
                          }`}
                        >
                          <strong className="text-slate-700">{bodyLen}</strong> / 1024
                        </span>
                      </div>

                      <textarea
                        ref={bodyTextareaRef}
                        value={wizardTemplate.bodyText}
                        onChange={(e) => updateWizardDraft({ bodyText: e.target.value })}
                        rows={6}
                        placeholder="Escribe el cuerpo del mensaje para WhatsApp..."
                        className="w-full px-3.5 py-3 bg-transparent text-[14px] text-slate-900 placeholder-slate-400 outline-none resize-y leading-relaxed"
                      />
                    </div>

                    <p className="text-[11.5px] text-slate-500 leading-snug pt-0.5">
                      Meta exige una salida clara en Marketing. Un pie como "Responde SALIR para no recibir más" la cumple.
                    </p>
                  </div>

                  {/* Optional Botones Card */}
                  {(buttonsSectionOpen || (wizardTemplate.buttons || []).length > 0) && (
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[13.5px] font-semibold text-slate-900">Botones</span>
                          <button
                            type="button"
                            onClick={() => setActiveHelpHint((h) => (h === 'buttons' ? null : 'buttons'))}
                            className="text-slate-400 hover:text-slate-600 cursor-pointer"
                            aria-label="Ayuda botones"
                          >
                            <IoHelpCircleOutline className="w-4 h-4" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setButtonsSectionOpen(false);
                            updateWizardDraft({ buttons: [] });
                          }}
                          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                          aria-label="Quitar botones"
                        >
                          <IoCloseOutline className="w-4 h-4" />
                        </button>
                      </div>
                      {activeHelpHint === 'buttons' && (
                        <p className="text-[12px] text-slate-500 bg-slate-50 px-3 py-2 rounded-lg">
                          Añade hasta 3 botones interactivos: Respuesta rápida, Ir a URL, Llamar o Copiar código.
                        </p>
                      )}

                      <div className="space-y-3">
                        {(wizardTemplate.buttons || []).map((btn, idx) => {
                          const btnErr = getButtonValidationError(btn);
                          const typeInfo = BUTTON_TYPE_OPTIONS.find((t) => t.value === btn.buttonType);
                          const textError = (btn.text || '').trim().length < 1 || (btn.text || '').trim().length > 25;

                          const updateBtn = (patch: Partial<TemplateButtonDTO>) => {
                            const next = (wizardTemplate.buttons || []).map((b, bIdx) =>
                              bIdx === idx ? { ...b, ...patch } : b
                            );
                            updateWizardDraft({ buttons: next });
                          };

                          return (
                            <div key={idx} className="space-y-2 pb-3 border-b border-slate-100 last:border-b-0 last:pb-0">
                              <div className="flex items-center justify-between gap-2">
                                <div className="relative flex-1 max-w-[230px]">
                                  <select
                                    value={btn.buttonType}
                                    onChange={(e) =>
                                      updateBtn({ buttonType: e.target.value as TemplateButtonType })
                                    }
                                    className="w-full h-9 pl-3 pr-8 rounded-xl border border-slate-200 bg-white text-[13px] font-medium text-slate-800 outline-none focus:border-[#164e43] appearance-none cursor-pointer"
                                  >
                                    {BUTTON_TYPE_OPTIONS.map((opt) => (
                                      <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>
                                  <IoChevronDownOutline className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = (wizardTemplate.buttons || []).filter((_, bIdx) => bIdx !== idx);
                                    updateWizardDraft({ buttons: next });
                                    if (next.length === 0) setButtonsSectionOpen(false);
                                  }}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  aria-label="Eliminar botón"
                                >
                                  <IoCloseOutline className="w-4 h-4" />
                                </button>
                              </div>

                              <input
                                type="text"
                                value={btn.text}
                                maxLength={30}
                                onChange={(e) => updateBtn({ text: e.target.value })}
                                placeholder="Sí, resérvalo"
                                className={`w-full h-10 px-3.5 rounded-xl border text-[13.5px] text-slate-900 outline-none ${
                                  textError
                                    ? 'border-rose-300 bg-rose-50/20 focus:border-rose-500'
                                    : 'border-slate-200 bg-white focus:border-[#164e43]'
                                }`}
                              />

                              {btn.buttonType === 'url' && (
                                <input
                                  type="url"
                                  value={btn.url || ''}
                                  onChange={(e) => updateBtn({ url: e.target.value })}
                                  placeholder="https://tutienda.com/producto/{{slug}}"
                                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-[12.5px] text-slate-800 outline-none focus:border-[#164e43]"
                                />
                              )}

                              {btn.buttonType === 'phone' && (
                                <input
                                  type="text"
                                  value={btn.phoneNumber || ''}
                                  onChange={(e) => updateBtn({ phoneNumber: e.target.value })}
                                  placeholder="+51987654321"
                                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-[12.5px] text-slate-800 outline-none focus:border-[#164e43]"
                                />
                              )}

                              {btn.buttonType === 'copy_code' && (
                                <input
                                  type="text"
                                  value={btn.exampleValue || ''}
                                  maxLength={15}
                                  onChange={(e) => updateBtn({ exampleValue: e.target.value })}
                                  placeholder="Código de ejemplo (ej: PROMO10)"
                                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-[12.5px] text-slate-800 outline-none focus:border-[#164e43]"
                                />
                              )}

                              <p className="text-[11.5px] text-slate-500">
                                {typeInfo?.hint}
                              </p>

                              {btnErr && (
                                <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200/80 px-3 py-2 text-[12px] text-amber-900">
                                  <IoWarningOutline className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                  <span>{btnErr}</span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {(wizardTemplate.buttons || []).length < 3 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateWizardDraft({
                              buttons: [
                                ...(wizardTemplate.buttons || []),
                                { buttonType: 'quick_reply', text: '' },
                              ],
                            })
                          }
                          className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[12.5px] font-semibold text-[#164e43] transition-colors cursor-pointer"
                        >
                          Añadir botón
                        </button>
                      )}
                    </div>
                  )}

                  {/* Optional Pie Card */}
                  {(footerSectionOpen || wizardTemplate.footerText.trim().length > 0) && (
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[13.5px] font-semibold text-slate-900">Pie</span>
                          <button
                            type="button"
                            onClick={() => setActiveHelpHint((h) => (h === 'footer' ? null : 'footer'))}
                            className="text-slate-400 hover:text-slate-600 cursor-pointer"
                            aria-label="Ayuda pie"
                          >
                            <IoHelpCircleOutline className="w-4 h-4" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setFooterSectionOpen(false);
                            updateWizardDraft({ footerText: '' });
                          }}
                          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                          aria-label="Quitar pie"
                        >
                          <IoCloseOutline className="w-4 h-4" />
                        </button>
                      </div>
                      {activeHelpHint === 'footer' && (
                        <p className="text-[12px] text-slate-500 bg-slate-50 px-3 py-2 rounded-lg">
                          Texto gris pequeño al final del mensaje. Ideal para dar una salida rápida en campañas de Marketing.
                        </p>
                      )}
                      <div className="relative">
                        <input
                          type="text"
                          value={wizardTemplate.footerText}
                          maxLength={60}
                          onChange={(e) => updateWizardDraft({ footerText: e.target.value })}
                          placeholder="Responde SALIR para no recibir más ofertas"
                          className="w-full h-10 pl-3.5 pr-14 rounded-xl border border-slate-200 bg-white text-[13.5px] text-slate-900 outline-none focus:border-[#164e43]"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11.5px] text-slate-400 tabular-nums">
                          {footerLen}/60
                        </span>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* STEP 2: VARIABLES */}
              {wizardStep === 2 && (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-[19px] font-bold text-slate-900 tracking-tight">Variables</h2>
                    <p className="text-[13px] text-slate-500 mt-1">
                      Solo las que usas en el mensaje. Dinos de dónde sale cada una y un ejemplo real: es lo que Meta lee al aprobar.
                    </p>
                  </div>

                  {(wizardTemplate.variables || []).length === 0 ? (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-6 text-center space-y-2">
                      <p className="text-[13.5px] font-semibold text-slate-800">
                        Este mensaje no usa variables dinámicas.
                      </p>
                      <p className="text-[12.5px] text-slate-500">
                        Si quieres personalizar el saludo con el nombre del cliente, vuelve al paso 1 y añade {'{{name}}'}.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
                      <table className="w-full min-w-[680px] text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50/40 text-[12px] font-semibold text-slate-500">
                            <th className="py-3 px-4">Variable</th>
                            <th className="py-3 px-3">Fuente</th>
                            <th className="py-3 px-3">Si falta este dato</th>
                            <th className="py-3 px-3">Respaldo</th>
                            <th className="py-3 px-4">
                              <div>Ejemplo</div>
                              <div className="text-[11px] font-normal text-slate-400">
                                Lo que ve el revisor de Meta
                              </div>
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-[13px]">
                          {(wizardTemplate.variables || []).map((v, idx) => {
                            const isExternal = v.source === 'external_api';
                            const sampleMissing = !String(v.sampleValue || '').trim();
                            const updateVar = (patch: Partial<TemplateVariableDTO>) => {
                              const next = (wizardTemplate.variables || []).map((row, rIdx) =>
                                rIdx === idx ? { ...row, ...patch } : row
                              );
                              updateWizardDraft({ variables: next });
                            };

                            return (
                              <tr key={v.varKey} className="align-top">
                                <td className="py-3.5 px-4 whitespace-nowrap">
                                  <code className="text-[12.5px] font-mono text-slate-800 bg-slate-100 px-2 py-1 rounded-lg">
                                    {`{{${v.varKey}}}`}
                                  </code>
                                </td>
                                <td className="py-3 px-3 min-w-[215px]">
                                  <div className="relative">
                                    <select
                                      value={v.source}
                                      onChange={(e) => updateVar({ source: e.target.value })}
                                      className="w-full h-9 pl-3 pr-7 rounded-xl border border-slate-200 bg-white text-[12.5px] font-medium text-slate-800 outline-none focus:border-[#164e43] appearance-none cursor-pointer"
                                    >
                                      {TEMPLATE_VARIABLE_SOURCE_OPTIONS.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                          {opt.label}
                                        </option>
                                      ))}
                                    </select>
                                    <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                  </div>
                                  {isExternal && (
                                    <span className="inline-block mt-1.5 px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-medium">
                                      lo envía tu sistema
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 px-3 min-w-[165px]">
                                  <div className="relative">
                                    <select
                                      value={v.fallbackAction}
                                      disabled={isExternal}
                                      onChange={(e) =>
                                        updateVar({
                                          fallbackAction: e.target.value as TemplateVariableFallbackAction,
                                        })
                                      }
                                      className="w-full h-9 pl-3 pr-7 rounded-xl border border-slate-200 bg-white disabled:bg-slate-50 disabled:text-slate-400 text-[12.5px] font-medium text-slate-800 outline-none focus:border-[#164e43] appearance-none cursor-pointer"
                                    >
                                      <option value="use_fallback">Usar respaldo</option>
                                      <option value="exclude_warn">Excluir y alertar</option>
                                      <option value="block">Bloquear envío</option>
                                    </select>
                                    <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                  </div>
                                </td>
                                <td className="py-3 px-3 min-w-[140px]">
                                  {!isExternal && v.fallbackAction === 'use_fallback' ? (
                                    <input
                                      type="text"
                                      value={v.fallbackValue}
                                      onChange={(e) => updateVar({ fallbackValue: e.target.value })}
                                      placeholder="Ej: cliente"
                                      className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-[12.5px] text-slate-800 outline-none focus:border-[#164e43]"
                                    />
                                  ) : (
                                    <span className="inline-block py-2 text-[12px] text-slate-400">—</span>
                                  )}
                                </td>
                                <td className="py-3 px-4 min-w-[160px]">
                                  <input
                                    type="text"
                                    value={v.sampleValue}
                                    onChange={(e) => updateVar({ sampleValue: e.target.value })}
                                    placeholder={isExternal ? 'Ej: #1042' : 'Ej: Ana'}
                                    className={`w-full h-9 px-3 rounded-xl border text-[12.5px] text-slate-900 outline-none ${
                                      sampleMissing
                                        ? 'border-amber-300 bg-amber-50/40 focus:border-amber-500'
                                        : 'border-slate-200 bg-white focus:border-[#164e43]'
                                    }`}
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {hasExternalApiVar && (
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
                      <div className="flex items-start gap-2.5">
                        <IoAlertCircleOutline className="w-4 h-4 text-[#164e43] shrink-0 mt-0.5" />
                        <div className="text-[12.5px] text-slate-600 leading-relaxed">
                          <span className="font-semibold text-slate-900">Dato externo: </span>
                          tu sistema o integración (ej. Shopify, pedidos o carrito) envía este valor cuando dispara el mensaje.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setExternalDetailsOpen((v) => !v)}
                        className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#164e43] hover:underline cursor-pointer"
                      >
                        <IoChevronForwardOutline
                          className={`w-3.5 h-3.5 transition-transform ${externalDetailsOpen ? 'rotate-90' : ''}`}
                        />
                        <span>Detalles para la integración</span>
                      </button>
                      {externalDetailsOpen && (
                        <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 text-[12px] text-slate-600 font-mono space-y-1">
                          <div>POST /api/campaigns/:id/send · variables por contacto o payload webhook:</div>
                          <div className="text-slate-800">
                            {`{ ${wizardTemplate.variables
                              .filter((v) => v.source === 'external_api')
                              .map((v) => `"${v.varKey}": "${v.sampleValue || 'valor'}"`)
                              .join(', ')} }`}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* STEP 3: REVISAR Y ENVIAR */}
              {wizardStep === 3 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5 shadow-2xs">
                  <h2 className="text-[19px] font-bold text-slate-900 tracking-tight">
                    Revisión antes de enviar
                  </h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[13px] font-semibold text-slate-800 block">
                        Nombre en el panel
                      </label>
                      <input
                        type="text"
                        value={wizardTemplate.name}
                        onChange={(e) => updateWizardDraft({ name: e.target.value })}
                        placeholder="Ej: Bienvenida"
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-white text-[13.5px] text-slate-900 outline-none focus:border-[#164e43]"
                      />
                      <p className="text-[11.5px] text-slate-500">
                        Cómo la ves en LIDINI. Puedes cambiarlo después.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <label className="text-[13px] font-semibold text-slate-800">
                          Nombre técnico en Meta
                        </label>
                        <button
                          type="button"
                          onClick={() => setActiveHelpHint((h) => (h === 'metaName' ? null : 'metaName'))}
                          className="text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          <IoHelpCircleOutline className="w-4 h-4" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={wizardTemplate.metaName}
                        onChange={(e) => {
                          setMetaNameManuallyEdited(true);
                          updateWizardDraft({ metaName: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') });
                        }}
                        placeholder="bienvenida"
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 font-mono text-[13px] text-slate-900 outline-none focus:border-[#164e43]"
                      />
                      <p className="text-[11.5px] text-slate-500">
                        Se genera solo. Minúsculas, números y guion bajo. No cambia después de enviar.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[13px] font-semibold text-slate-800 block">
                        Idioma
                      </label>
                      <div className="relative">
                        <select
                          value={wizardTemplate.language}
                          onChange={(e) => updateWizardDraft({ language: e.target.value })}
                          className="w-full h-10 pl-3.5 pr-8 rounded-xl border border-slate-200 bg-white text-[13.5px] text-slate-900 outline-none focus:border-[#164e43] appearance-none cursor-pointer"
                        >
                          {LANGUAGE_SELECT_LABELS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <IoChevronDownOutline className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                      <p className="text-[11.5px] text-slate-500">
                        Cada idioma necesita su propia plantilla aprobada por Meta.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <label className="text-[13px] font-semibold text-slate-800">
                          Categoría
                        </label>
                        <button
                          type="button"
                          onClick={() => setActiveHelpHint((h) => (h === 'category' ? null : 'category'))}
                          className="text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          <IoHelpCircleOutline className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="inline-flex p-1 rounded-xl border border-slate-200 bg-white">
                        {(['marketing', 'utilidad'] as CampaignTemplateCategory[]).map((cat) => {
                          const active = wizardTemplate.category === cat;
                          return (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => updateWizardDraft({ category: cat })}
                              className={`px-3.5 py-1.5 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#ecfdf5] text-[#164e43]'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {cat === 'marketing' ? 'Marketing' : 'Utilidad'}
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[11.5px] text-slate-500">
                        Marketing se cobra más y pasa por más filtros. Utilidad es para pedidos, entregas y cuentas.
                      </p>
                    </div>
                  </div>

                  {/* Checklist */}
                  <div className="space-y-2 pt-1">
                    {validation.checks.map((chk) => (
                      <div
                        key={chk.id}
                        className={`flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl text-[13px] ${
                          chk.ok
                            ? 'bg-[#f0fdf4] text-[#164e43]'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {chk.ok ? (
                          <IoCheckmarkCircleOutline className="w-4 h-4 shrink-0 mt-0.5 text-[#164e43]" />
                        ) : (
                          <IoCloseCircleOutline className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                        )}
                        <span className="font-medium leading-snug">{chk.label}</span>
                      </div>
                    ))}
                  </div>

                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => void handleSaveTemplateDraft(false)}
                        disabled={savingDraft}
                        className="px-4 py-2 rounded-xl text-[13px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        Guardar borrador
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSubmitWizardToMeta()}
                        disabled={!validation.valid || submittingMeta}
                        className="px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:bg-[#164e43]/40 text-white text-[13px] font-semibold shadow-2xs transition-colors cursor-pointer disabled:cursor-not-allowed"
                      >
                        {submittingMeta ? 'Enviando a Meta...' : 'Enviar a revisión de Meta'}
                      </button>
                    </div>
                    <p className="text-[12px] text-slate-500">
                      Queda "Pendiente" hasta que Meta responda (minutos a 24 h).
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Right Live Preview Column (on mobile visible on steps 1 & 2, below on step 3 or compact) */}
            <div className={`${wizardStep === 3 ? 'hidden lg:block' : ''} lg:sticky lg:top-28`}>
              {renderPreviewPanel()}
            </div>
          </div>
        </div>

        {/* Start Modal when clicking "Empezar de otro modelo" inside Wizard */}
        <TemplateStartModal
          open={isStartModalOpen}
          onClose={() => setIsStartModalOpen(false)}
          onSelectPreset={(p) => void handleSelectPresetAndCreate(p)}
        />
      </div>
    );
  }

  /* ============================================================================
     MAIN LIST VIEW (CAMPAÑAS & PLANTILLAS)
     ============================================================================ */
  const isWhatsAppConnected = whatsappStatus.connectionStatus === 'connected';

  return (
    <div className="w-full min-h-full bg-white text-slate-900">
      <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-5">
        {/* Top Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h1 className="text-[22px] sm:text-[26px] font-bold text-slate-900 tracking-tight">
            {subTab === 'campanas' ? 'Campañas' : 'Plantillas'}
          </h1>

          {subTab === 'campanas' ? (
            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => setIsGuideOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-semibold text-slate-700 transition-colors cursor-pointer"
              >
                <IoBookOutline className="w-4 h-4 text-slate-500" />
                <span>Ver guía</span>
              </button>
              <button
                type="button"
                onClick={() => openNewCampaignModal('envio')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold shadow-2xs transition-colors cursor-pointer"
              >
                <IoAddOutline className="w-4 h-4" />
                <span>Nueva campaña</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => void handleSyncWithMeta()}
                disabled={isSyncingMeta}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-semibold text-slate-800 transition-colors cursor-pointer disabled:opacity-60"
              >
                <IoRefreshOutline className={`w-4 h-4 ${isSyncingMeta ? 'animate-spin' : ''}`} />
                <span>{isSyncingMeta ? 'Sincronizando...' : 'Sincronizar con Meta'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsStartModalOpen(true);
                  onRouteActionChange?.('new-template');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold shadow-2xs transition-colors cursor-pointer"
              >
                <span>Nueva plantilla</span>
              </button>
            </div>
          )}
        </div>

        {/* Segmented Sub-tabs Row + Desktop "+ Columna" */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/60">
            <a
              href={pathFromState({ tab: 'campanas', campaignsTab: 'campanas' })}
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                setSubTab('campanas');
              }}
              className={`px-3.5 py-1.5 rounded-lg text-[13px] font-semibold transition-all cursor-pointer ${
                subTab === 'campanas'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Campañas
            </a>
            <a
              href={pathFromState({ tab: 'campanas', campaignsTab: 'plantillas' })}
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                setSubTab('plantillas');
              }}
              className={`px-3.5 py-1.5 rounded-lg text-[13px] font-semibold transition-all cursor-pointer ${
                subTab === 'plantillas'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Plantillas
            </a>
          </div>

          <button
            type="button"
            onClick={() => setAddColScope(subTab === 'campanas' ? 'campaigns' : 'templates')}
            className="hidden md:inline-flex items-center gap-1 text-[13px] font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <IoAddOutline className="w-4 h-4" />
            <span>Columna</span>
          </button>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 space-y-3 animate-pulse">
            <div className="h-5 w-48 bg-slate-100 rounded" />
            <div className="h-12 w-full bg-slate-100 rounded-xl" />
            <div className="h-12 w-full bg-slate-100 rounded-xl" />
          </div>
        ) : subTab === 'campanas' ? (
          /* ================================================================
             CAMPAÑAS TAB
             ================================================================ */
          <div className="space-y-4">
            {/* Filter Pills */}
            <div className="flex items-center gap-2 flex-wrap">
              {[
                { key: 'todas' as CampaignTypeFilter, label: 'Todas' },
                { key: 'envio' as CampaignTypeFilter, label: 'Envíos' },
                { key: 'automatizacion' as CampaignTypeFilter, label: 'Automatizaciones' },
              ].map((pill) => {
                const active = typeFilter === pill.key;
                return (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => setTypeFilter(pill.key)}
                    className={`px-3.5 py-1.5 rounded-full text-[13px] transition-colors cursor-pointer border ${
                      active
                        ? 'border-[#164e43] bg-[#f0fdf4] text-[#164e43] font-semibold'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-medium'
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block rounded-2xl border border-slate-200 bg-white overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[12px] font-semibold text-slate-500">
                    <th className="py-3 px-4">Campaña</th>
                    <th className="py-3 px-4">Tipo</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4">Cuándo</th>
                    <th className="py-3 px-4">Creada</th>
                    {campaignCustomCols.map((col) => (
                      <th key={col.id} className="py-3 px-4 group">
                        <div className="inline-flex items-center gap-1">
                          <span>{col.label}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteTarget({ kind: 'column', id: col.id, label: col.label })
                            }
                            className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Quitar columna"
                          >
                            <IoCloseOutline className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </th>
                    ))}
                    <th className="py-3 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[13.5px]">
                  {filteredCampaigns.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6 + campaignCustomCols.length}
                        className="py-10 text-center text-slate-500 text-[13.5px]"
                      >
                        No hay campañas en esta categoría.{' '}
                        <button
                          type="button"
                          onClick={() => openNewCampaignModal('envio')}
                          className="text-[#164e43] font-semibold hover:underline cursor-pointer"
                        >
                          Crear una nueva campaña
                        </button>
                      </td>
                    </tr>
                  ) : (
                    filteredCampaigns.map((c) => {
                      const isShalom = c.triggerKey === 'shalom_tracking';
                      const statusBadge = getCampaignStatusBadge(c.status);
                      return (
                        <tr key={c.id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-3.5 px-4 font-semibold text-slate-900">
                            <div className="flex items-center gap-2.5">
                              <span className="w-7 h-7 rounded-lg bg-[#f0fdf4] text-[#164e43] flex items-center justify-center shrink-0">
                                {c.type === 'automatizacion' ? (
                                  <IoFlashOutline className="w-4 h-4" />
                                ) : (
                                  <IoMegaphoneOutline className="w-4 h-4" />
                                )}
                              </span>
                              <div>
                                <div>{c.name}</div>
                                {c.status === 'enviado' && c.recipientCount > 0 && (
                                  <div className="text-[11.5px] font-normal text-slate-500">
                                    {c.sentCount}/{c.recipientCount} enviados
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {c.type === 'automatizacion' ? (
                              <span className="inline-flex px-2.5 py-0.5 rounded-lg bg-[#f0fdf4] text-[#164e43] border border-[#164e43]/20 text-[12px] font-semibold">
                                Automatización
                              </span>
                            ) : (
                              <span className="inline-flex px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[12px] font-semibold">
                                Envío
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-lg text-[12px] font-semibold ${statusBadge.className}`}
                            >
                              {statusBadge.label}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-slate-600 text-[13px] max-w-[300px]">
                            {c.whenLabel || '—'}
                          </td>
                          <td className="py-3.5 px-4 text-slate-500 whitespace-nowrap text-[13px]">
                            {isShalom ? '—' : formatShortDate(c.createdAt)}
                          </td>
                          {campaignCustomCols.map((col) => (
                            <td key={col.id} className="py-3.5 px-4 text-slate-500 text-[13px]">
                              {(c.configJson?.customValues && c.configJson.customValues[col.key]) || '—'}
                            </td>
                          ))}
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            {isShalom ? (
                              <button
                                type="button"
                                onClick={() => openShalomDrawer(c)}
                                className="px-4 py-1.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[12.5px] font-semibold transition-colors cursor-pointer"
                              >
                                Abrir
                              </button>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                {c.type === 'automatizacion' && (
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleAutomationStatus(c)}
                                    className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-semibold text-slate-700 cursor-pointer"
                                  >
                                    {c.status === 'activo' ? 'Apagar' : 'Activar'}
                                  </button>
                                )}
                                {c.type === 'envio' && c.status !== 'enviado' && (
                                  <button
                                    type="button"
                                    onClick={() => void handleQuickSendCampaign(c)}
                                    disabled={sendingCampaignId === c.id}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                                  >
                                    <IoSendOutline className="w-3.5 h-3.5" />
                                    <span>{sendingCampaignId === c.id ? 'Enviando...' : 'Enviar'}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openNewCampaignModal(c.type, c)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                                  title="Editar"
                                >
                                  <IoPencilOutline className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmDeleteTarget({ kind: 'campaign', id: c.id, label: c.name })
                                  }
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  title="Eliminar"
                                >
                                  <IoTrashOutline className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
              {filteredCampaigns.length === 0 ? (
                <div className="p-6 text-center text-[13px] text-slate-500">
                  No hay campañas en esta categoría.
                </div>
              ) : (
                filteredCampaigns.map((c) => {
                  const isShalom = c.triggerKey === 'shalom_tracking';
                  const statusBadge = getCampaignStatusBadge(c.status);
                  return (
                    <div key={c.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-[14.5px] text-slate-900 truncate">{c.name}</div>
                          <div className="text-[12px] text-slate-500 mt-0.5">{c.whenLabel || '—'}</div>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-lg text-[11.5px] font-semibold shrink-0 ${statusBadge.className}`}
                        >
                          {statusBadge.label}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[12px] font-medium text-[#164e43]">
                          {c.type === 'automatizacion' ? 'Automatización' : 'Envío'}
                        </span>
                        {isShalom ? (
                          <button
                            type="button"
                            onClick={() => openShalomDrawer(c)}
                            className="px-4 py-1.5 rounded-xl bg-[#164e43] text-white text-[12.5px] font-semibold cursor-pointer"
                          >
                            Abrir
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            {c.type === 'envio' && c.status !== 'enviado' && (
                              <button
                                type="button"
                                onClick={() => void handleQuickSendCampaign(c)}
                                disabled={sendingCampaignId === c.id}
                                className="px-3 py-1.5 rounded-xl bg-[#164e43] text-white text-[12px] font-semibold cursor-pointer"
                              >
                                {sendingCampaignId === c.id ? 'Enviando...' : 'Enviar'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openNewCampaignModal(c.type, c)}
                              className="px-3 py-1.5 rounded-xl border border-slate-200 text-[12px] font-semibold text-slate-700 cursor-pointer"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDeleteTarget({ kind: 'campaign', id: c.id, label: c.name })
                              }
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <IoTrashOutline className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Disconnected WhatsApp Banner */}
            {!isWhatsAppConnected && (
              <div className="pt-8 pb-4 text-center max-w-md mx-auto space-y-3">
                <WhatsAppDisconnectedIllustration />
                <div className="space-y-1.5">
                  <h2 className="text-[18px] font-bold text-slate-900">
                    Tu número de WhatsApp se desconectó
                  </h2>
                  <p className="text-[13.5px] text-slate-500 leading-relaxed">
                    Mientras esté desconectado no se envían campañas ni se aprueban plantillas nuevas. Vuelve a conectarlo para retomar.
                  </p>
                </div>
                {onNavigateToWhatsAppChannel && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={onNavigateToWhatsAppChannel}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#164e43]/30 bg-[#f0fdf4] hover:bg-[#ecfdf5] text-[#164e43] text-[13px] font-semibold transition-colors cursor-pointer"
                    >
                      <IoLogoWhatsapp className="w-4 h-4" />
                      <span>Conectar canal de WhatsApp</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          /* ================================================================
             PLANTILLAS TAB
             ================================================================ */
          <div className="space-y-6">
            {/* Desktop Templates Table */}
            <div className="hidden md:block rounded-2xl border border-slate-200 bg-white overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[12px] font-semibold text-slate-500">
                    <th className="py-3 px-4">Nombre</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4">Categoría</th>
                    <th className="py-3 px-4">Idioma</th>
                    <th className="py-3 px-4">Calidad</th>
                    {templateCustomCols.map((col) => (
                      <th key={col.id} className="py-3 px-4 group">
                        <div className="inline-flex items-center gap-1">
                          <span>{col.label}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteTarget({ kind: 'column', id: col.id, label: col.label })
                            }
                            className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <IoCloseOutline className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </th>
                    ))}
                    <th className="py-3 px-4 text-right" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[13.5px]">
                  {templates.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6 + templateCustomCols.length}
                        className="py-10 text-center text-slate-500"
                      >
                        Aún no tienes plantillas. Crea una desde cero o usa un ejemplo debajo.
                      </td>
                    </tr>
                  ) : (
                    templates.map((tpl) => {
                      const badge = getTemplateStatusBadge(tpl.status);
                      const showResend = tpl.status === 'no_enviada' || tpl.status === 'rechazada';
                      return (
                        <tr
                          key={tpl.id}
                          onClick={() => openTemplateInWizard(tpl)}
                          className="hover:bg-slate-50/70 transition-colors cursor-pointer"
                        >
                          <td className="py-4 px-4 font-bold text-slate-900 whitespace-nowrap">
                            {tpl.name}
                          </td>
                          <td className="py-4 px-4">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold ${badge.className}`}
                              >
                                {tpl.status === 'borrador' ? 'Borrador' : badge.label}
                              </span>
                              {showResend && (
                                <button
                                  type="button"
                                  onClick={(e) => void handleResubmitTemplate(tpl, e)}
                                  disabled={resubmittingId === tpl.id}
                                  className="px-3 py-1 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-semibold text-slate-800 transition-colors cursor-pointer"
                                >
                                  {resubmittingId === tpl.id ? 'Enviando...' : 'Reenviar a Meta'}
                                </button>
                              )}
                            </div>
                            {tpl.statusReason && (
                              <div className="text-[12px] text-slate-500 mt-1">{tpl.statusReason}</div>
                            )}
                          </td>
                          <td className="py-4 px-4 text-slate-700 capitalize whitespace-nowrap">
                            {tpl.category === 'utilidad' ? 'Utilidad' : 'Marketing'}
                          </td>
                          <td className="py-4 px-4 text-slate-700 whitespace-nowrap">
                            {LANGUAGE_LABELS[tpl.language] || tpl.language}
                          </td>
                          <td className="py-4 px-4 text-slate-500 whitespace-nowrap">
                            {tpl.quality || '—'}
                          </td>
                          {templateCustomCols.map((col) => (
                            <td key={col.id} className="py-4 px-4 text-slate-500 text-[13px]">
                              —
                            </td>
                          ))}
                          <td
                            className="py-4 px-4 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openTemplateInWizard(tpl)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-[#164e43] hover:bg-[#f0fdf4] cursor-pointer"
                                title="Editar plantilla"
                              >
                                <IoPencilOutline className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDeleteTarget({ kind: 'template', id: tpl.id, label: tpl.name })
                                }
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Eliminar plantilla"
                              >
                                <IoTrashOutline className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Templates Card List (matches image__29__) */}
            <div className="md:hidden rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
              {templates.length === 0 ? (
                <div className="p-6 text-center text-[13px] text-slate-500">
                  Aún no tienes plantillas.
                </div>
              ) : (
                templates.map((tpl) => {
                  const badge = getTemplateStatusBadge(tpl.status);
                  const showResend = tpl.status === 'no_enviada' || tpl.status === 'rechazada';
                  return (
                    <div
                      key={tpl.id}
                      onClick={() => openTemplateInWizard(tpl)}
                      className="p-4 space-y-2 cursor-pointer active:bg-slate-50"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-[14.5px] text-slate-900">{tpl.name}</div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteTarget({ kind: 'template', id: tpl.id, label: tpl.name });
                          }}
                          className="p-1 text-slate-400 hover:text-rose-600"
                        >
                          <IoTrashOutline className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold ${badge.className}`}
                        >
                          {tpl.status === 'borrador' ? 'Borrador' : badge.label}
                        </span>
                        {showResend && (
                          <button
                            type="button"
                            onClick={(e) => void handleResubmitTemplate(tpl, e)}
                            className="px-2.5 py-0.5 rounded-lg border border-slate-200 bg-white text-[11.5px] font-semibold text-slate-700"
                          >
                            Reenviar a Meta
                          </button>
                        )}
                      </div>
                      <div className="text-[12.5px] text-slate-500">
                        {tpl.category === 'utilidad' ? 'Utilidad' : 'Marketing'} ·{' '}
                        {LANGUAGE_LABELS[tpl.language] || tpl.language}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Ejemplos de mensajes */}
            <div className="space-y-3 pt-2">
              <div>
                <h2 className="text-[16px] font-bold text-slate-900">Ejemplos de mensajes</h2>
                <p className="text-[13px] text-slate-500 mt-0.5">
                  Elige un ejemplo y adáptalo a tu negocio antes de enviarlo a revisión de Meta.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
                {TEMPLATE_PRESETS.map((preset) => (
                  <div
                    key={preset.presetKey}
                    className="p-4 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="text-[14px] font-bold text-slate-900">{preset.title}</div>
                      <p className="text-[13px] text-slate-500 leading-relaxed line-clamp-2">
                        {preset.bodyText}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleSelectPresetAndCreate(preset)}
                      className="self-start sm:self-center shrink-0 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-semibold text-slate-800 transition-colors cursor-pointer"
                    >
                      Usar este ejemplo
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ====================================================================
         MODALS & DRAWERS
         ==================================================================== */}

      {/* Template Starter Modal */}
      <TemplateStartModal
        open={isStartModalOpen}
        onClose={closeStartModal}
        onSelectPreset={(p) => void handleSelectPresetAndCreate(p)}
      />

      {/* New / Edit Campaign Modal */}
      {campaignModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] bg-slate-950/45 backdrop-blur-[1px] flex items-end sm:items-center justify-center sm:p-4 animate-fade-in"
            onClick={closeCampaignModal}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-[580px] max-h-[92dvh] bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden animate-scale-in"
            >
              <div className="px-5 sm:px-6 pt-5 pb-3.5 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h2 className="text-[18px] font-bold text-slate-900">
                    {editingCampaignId
                      ? 'Editar campaña'
                      : campType === 'automatizacion'
                        ? 'Nueva automatización'
                        : 'Nueva campaña'}
                  </h2>
                  <p className="text-[12.5px] text-slate-500 mt-0.5">
                    {reachableContactsCount} contacto{reachableContactsCount === 1 ? '' : 's'} disponible{reachableContactsCount === 1 ? '' : 's'} para recibir mensajes.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeCampaignModal}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[13px] font-semibold text-slate-800 block">
                    Nombre de la campaña
                  </label>
                  <input
                    type="text"
                    value={campName}
                    onChange={(e) => setCampName(e.target.value)}
                    placeholder={
                      campType === 'automatizacion'
                        ? 'Ej: Recordatorio post-compra'
                        : 'Ej: Promo fin de semana'
                    }
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-white text-[13.5px] outline-none focus:border-[#164e43]"
                  />
                </div>

                {/* Tipo */}
                <div className="space-y-1.5">
                  <label className="text-[13px] font-semibold text-slate-800 block">Tipo</label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCampType('envio');
                        if (campScheduleMode === 'auto') setCampScheduleMode('now');
                      }}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        campType === 'envio'
                          ? 'border-[#164e43] bg-[#f0fdf4]/70'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-[13px] font-bold text-slate-900 flex items-center gap-1.5">
                        <IoPaperPlaneOutline className="w-4 h-4 text-[#164e43]" />
                        <span>Envío masivo</span>
                      </div>
                      <p className="text-[11.5px] text-slate-500 mt-0.5">
                        Envía ahora o programa una fecha.
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCampType('automatizacion');
                        setCampScheduleMode('auto');
                      }}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        campType === 'automatizacion'
                          ? 'border-[#164e43] bg-[#f0fdf4]/70'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-[13px] font-bold text-slate-900 flex items-center gap-1.5">
                        <IoFlashOutline className="w-4 h-4 text-[#164e43]" />
                        <span>Automatización</span>
                      </div>
                      <p className="text-[11.5px] text-slate-500 mt-0.5">
                        Se dispara con un evento de tienda.
                      </p>
                    </button>
                  </div>
                </div>

                {/* Audiencia */}
                <div className="space-y-1.5">
                  <label className="text-[13px] font-semibold text-slate-800 block">
                    Audiencia
                  </label>
                  <select
                    value={campSegmentId ? `seg:${campSegmentId}` : `builtin:${campBuiltinSeg}`}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val.startsWith('seg:')) {
                        setCampSegmentId(val.slice(4));
                      } else {
                        setCampSegmentId('');
                        setCampBuiltinSeg(val.replace('builtin:', ''));
                      }
                    }}
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-white text-[13px] text-slate-800 outline-none focus:border-[#164e43]"
                  >
                    {BUILTIN_AUDIENCE_OPTIONS.map((opt) => (
                      <option key={opt.key} value={`builtin:${opt.key}`}>
                        {opt.label}
                      </option>
                    ))}
                    {segments.map((seg) => (
                      <option key={seg.id} value={`seg:${seg.id}`}>
                        Segmento: {seg.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Cuándo */}
                {campType === 'envio' ? (
                  <div className="space-y-2">
                    <label className="text-[13px] font-semibold text-slate-800 block">Cuándo</label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCampScheduleMode('now')}
                        className={`px-3 py-1.5 rounded-xl border text-[12.5px] font-semibold cursor-pointer ${
                          campScheduleMode === 'now'
                            ? 'border-[#164e43] bg-[#f0fdf4] text-[#164e43]'
                            : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        Enviar ahora
                      </button>
                      <button
                        type="button"
                        onClick={() => setCampScheduleMode('later')}
                        className={`px-3 py-1.5 rounded-xl border text-[12.5px] font-semibold cursor-pointer ${
                          campScheduleMode === 'later'
                            ? 'border-[#164e43] bg-[#f0fdf4] text-[#164e43]'
                            : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        Programar fecha
                      </button>
                    </div>
                    {campScheduleMode === 'later' && (
                      <input
                        type="datetime-local"
                        value={campScheduledAt}
                        onChange={(e) => setCampScheduledAt(e.target.value)}
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
                      />
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label className="text-[13px] font-semibold text-slate-800 block">
                      Cuándo se dispara
                    </label>
                    <input
                      type="text"
                      value={campWhenLabel}
                      onChange={(e) => setCampWhenLabel(e.target.value)}
                      placeholder="Ej: Al confirmar pedido o 7 días después de comprar"
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
                    />
                  </div>
                )}

                {/* Mensaje / Plantilla */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[13px] font-semibold text-slate-800">Mensaje</label>
                    <div className="inline-flex p-0.5 rounded-lg bg-slate-100 text-[12px]">
                      <button
                        type="button"
                        onClick={() => setCampMessageMode('custom')}
                        className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                          campMessageMode === 'custom' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                        }`}
                      >
                        Personalizado
                      </button>
                      <button
                        type="button"
                        onClick={() => setCampMessageMode('template')}
                        className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                          campMessageMode === 'template' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                        }`}
                      >
                        Usar plantilla
                      </button>
                    </div>
                  </div>

                  {campMessageMode === 'template' ? (
                    <div className="space-y-2">
                      <select
                        value={campTemplateId}
                        onChange={(e) => setCampTemplateId(e.target.value)}
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-white text-[13px] outline-none focus:border-[#164e43]"
                      >
                        {templates.length === 0 ? (
                          <option value="">No hay plantillas creadas</option>
                        ) : (
                          templates.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({getTemplateStatusBadge(t.status).label})
                            </option>
                          ))
                        )}
                      </select>
                      {campTemplateId && (
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-[12.5px] text-slate-700 whitespace-pre-wrap">
                          {templates.find((t) => t.id === campTemplateId)?.bodyText}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <textarea
                        value={campCustomMessage}
                        onChange={(e) => setCampCustomMessage(e.target.value)}
                        rows={4}
                        placeholder="Hola {{name}}, ..."
                        className="w-full p-3 rounded-xl border border-slate-200 bg-white text-[13.5px] text-slate-900 outline-none focus:border-[#164e43]"
                      />
                      <p className="text-[11.5px] text-slate-500">
                        Puedes usar <code className="bg-slate-100 px-1 rounded">{'{{name}}'}</code> para personalizar con el nombre del cliente.
                      </p>
                    </div>
                  )}
                </div>

                {!isWhatsAppConnected && campScheduleMode === 'now' && campType === 'envio' && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-[12px] text-amber-900 flex items-start gap-2">
                    <IoWarningOutline className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Tu WhatsApp está desconectado: guarda la campaña como borrador y envíala apenas conectes tu número.
                    </span>
                  </div>
                )}
              </div>

              <div className="px-5 sm:px-6 py-3.5 border-t border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={closeCampaignModal}
                  className="px-4 py-2 rounded-xl text-[13px] font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={savingCampaign}
                  onClick={() => void handleSaveCampaignModal('draft')}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-semibold text-slate-800 cursor-pointer disabled:opacity-50"
                >
                  Guardar borrador
                </button>
                {campType === 'automatizacion' || campScheduleMode === 'later' ? (
                  <button
                    type="button"
                    disabled={savingCampaign}
                    onClick={() => void handleSaveCampaignModal('activate')}
                    className="px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {savingCampaign
                      ? 'Guardando...'
                      : campType === 'automatizacion'
                        ? 'Guardar y activar'
                        : 'Programar campaña'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={savingCampaign || !isWhatsAppConnected}
                    onClick={() => void handleSaveCampaignModal('send_now')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:bg-[#164e43]/40 text-white text-[13px] font-semibold cursor-pointer disabled:cursor-not-allowed"
                  >
                    <IoSendOutline className="w-3.5 h-3.5" />
                    <span>{savingCampaign ? 'Enviando...' : 'Enviar ahora'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Shalom Automation Drawer */}
      {shalomDrawerCampaign &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] bg-slate-950/40 backdrop-blur-[1px] flex justify-end animate-fade-in"
            onClick={() => setShalomDrawerCampaign(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[460px] h-full bg-white shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h2 className="text-[17px] font-bold text-slate-900">
                    {shalomDrawerCampaign.name}
                  </h2>
                  <p className="text-[12px] text-slate-500 mt-0.5">
                    Notificaciones automáticas por WhatsApp para envíos Shalom
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShalomDrawerCampaign(null)}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {!shalomConnected && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 space-y-2">
                    <div className="flex items-start gap-2 text-[12.5px] text-amber-900">
                      <IoWarningOutline className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        Aún no conectas tu cuenta Shalom en Configuración. Conéctala para que los estados se sincronicen automáticamente.
                      </span>
                    </div>
                    {onNavigateToShippingSettings && (
                      <button
                        type="button"
                        onClick={() => {
                          setShalomDrawerCampaign(null);
                          onNavigateToShippingSettings();
                        }}
                        className="text-[12px] font-bold text-[#164e43] hover:underline cursor-pointer"
                      >
                        Ir a Configurar Shalom →
                      </button>
                    )}
                  </div>
                )}

                {shalomConnected && shalomAccountUser && (
                  <div className="rounded-xl border border-emerald-200 bg-[#f0fdf4] px-3.5 py-2.5 flex items-center gap-2 text-[12.5px] text-[#164e43]">
                    <IoCheckmarkCircle className="w-4 h-4 shrink-0" />
                    <span>Conectado con Shalom ({shalomAccountUser})</span>
                  </div>
                )}

                {/* Master Toggle */}
                <div className="flex items-center justify-between p-4 rounded-xl border border-slate-200 bg-slate-50/50">
                  <div>
                    <div className="text-[14px] font-bold text-slate-900">Estado de automatización</div>
                    <div className="text-[12px] text-slate-500">
                      {shalomActive ? 'Activa: enviando avisos de envío' : 'Apagada'}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={shalomActive}
                    onClick={() => setShalomActive((v) => !v)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                      shalomActive ? 'bg-[#164e43]' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        shalomActive ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Dispatch Notification */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[13px] font-semibold text-slate-800">
                      1. Al entregar el paquete a Shalom
                    </label>
                    <input
                      type="checkbox"
                      checked={shalomNotifyDispatch}
                      onChange={(e) => setShalomNotifyDispatch(e.target.checked)}
                      className="w-4 h-4 accent-[#164e43] cursor-pointer"
                    />
                  </div>
                  <textarea
                    value={shalomDispatchMsg}
                    onChange={(e) => setShalomDispatchMsg(e.target.value)}
                    disabled={!shalomNotifyDispatch}
                    rows={3}
                    className="w-full p-3 rounded-xl border border-slate-200 bg-white disabled:bg-slate-50 disabled:text-slate-400 text-[13px] outline-none focus:border-[#164e43]"
                  />
                </div>

                {/* Arrival Notification */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[13px] font-semibold text-slate-800">
                      2. Al llegar a la agencia Shalom de destino
                    </label>
                    <input
                      type="checkbox"
                      checked={shalomNotifyArrival}
                      onChange={(e) => setShalomNotifyArrival(e.target.checked)}
                      className="w-4 h-4 accent-[#164e43] cursor-pointer"
                    />
                  </div>
                  <textarea
                    value={shalomArrivalMsg}
                    onChange={(e) => setShalomArrivalMsg(e.target.value)}
                    disabled={!shalomNotifyArrival}
                    rows={3}
                    className="w-full p-3 rounded-xl border border-slate-200 bg-white disabled:bg-slate-50 disabled:text-slate-400 text-[13px] outline-none focus:border-[#164e43]"
                  />
                </div>

                <p className="text-[11.5px] text-slate-500">
                  Variables disponibles: <code className="bg-slate-100 px-1 rounded">{'{{name}}'}</code>,{' '}
                  <code className="bg-slate-100 px-1 rounded">{'{{order_number}}'}</code>,{' '}
                  <code className="bg-slate-100 px-1 rounded">{'{{tracking_code}}'}</code>.
                </p>
              </div>

              <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-end gap-2.5 bg-slate-50/50">
                <button
                  type="button"
                  onClick={() => setShalomDrawerCampaign(null)}
                  className="px-4 py-2 rounded-xl text-[13px] font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={savingShalom}
                  onClick={() => void handleSaveShalomDrawer()}
                  className="px-5 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingShalom ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Ver Guía Modal */}
      {isGuideOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] bg-slate-950/45 backdrop-blur-[1px] flex items-center justify-center p-4 animate-fade-in"
            onClick={() => setIsGuideOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4 animate-scale-in"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-[18px] font-bold text-slate-900">Guía rápida de Campañas</h2>
                <button
                  type="button"
                  onClick={() => setIsGuideOpen(false)}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-3 text-[13px] text-slate-600 leading-relaxed">
                <div className="p-3.5 rounded-xl bg-[#f0fdf4] border border-[#164e43]/15">
                  <div className="font-bold text-[#164e43]">1. Prepara tus plantillas de Meta</div>
                  <p className="mt-0.5">
                    En la pestaña <strong>Plantillas</strong> puedes crear mensajes aprobables por WhatsApp/Meta usando variables como {'{{name}}'} y botones de acción.
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div className="font-bold text-slate-900">2. Conecta tu WhatsApp</div>
                  <p className="mt-0.5">
                    Para enviar campañas masivas o automatizaciones (como el seguimiento Shalom), tu canal de WhatsApp debe estar conectado.
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div className="font-bold text-slate-900">3. Respeta las bajas (opt-out)</div>
                  <p className="mt-0.5">
                    LIDINI excluye automáticamente a los contactos marcados como <em>De baja</em> para proteger la reputación de tu número.
                  </p>
                </div>
              </div>
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setIsGuideOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[#164e43] text-white text-[13px] font-semibold cursor-pointer"
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* + Columna Modal */}
      {addColScope &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[125] bg-slate-950/45 flex items-center justify-center p-4 animate-fade-in"
            onClick={() => setAddColScope(null)}
          >
            <form
              onSubmit={(e) => void handleAddColumn(e)}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 shadow-2xl p-5 space-y-4 animate-scale-in"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-bold text-slate-900">Agregar columna</h3>
                <button
                  type="button"
                  onClick={() => setAddColScope(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-1.5">
                <label className="text-[12.5px] font-semibold text-slate-700 block">
                  Nombre de la columna
                </label>
                <input
                  type="text"
                  autoFocus
                  value={newColLabel}
                  onChange={(e) => setNewColLabel(e.target.value)}
                  placeholder="Ej: Responsable, Canal..."
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-[13.5px] outline-none focus:border-[#164e43]"
                  required
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddColScope(null)}
                  className="px-4 py-2 rounded-xl text-[13px] font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingCol || !newColLabel.trim()}
                  className="px-4 py-2 rounded-xl bg-[#164e43] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingCol ? 'Agregando...' : 'Agregar'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Delete Confirm Modal */}
      {confirmDeleteTarget &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[130] bg-slate-950/45 flex items-center justify-center p-4 animate-fade-in"
            onClick={() => setConfirmDeleteTarget(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 shadow-2xl p-5 space-y-4 animate-scale-in"
            >
              <h3 className="text-[16px] font-bold text-slate-900">Confirmar eliminación</h3>
              <p className="text-[13px] text-slate-600">
                ¿Seguro que deseas eliminar{' '}
                <strong className="text-slate-900">{confirmDeleteTarget.label}</strong>? Esta acción no se puede deshacer.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteTarget(null)}
                  className="px-4 py-2 rounded-xl text-[13px] font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deletingTarget}
                  onClick={() => void handleConfirmDelete()}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {deletingTarget ? 'Eliminando...' : 'Eliminar'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

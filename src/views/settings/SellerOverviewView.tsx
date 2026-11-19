import React, { useEffect, useState } from 'react';
import { ConfiguracionSubTab, StoreSettings } from '../../types';
import {
  IoCarOutline,
  IoCardOutline,
  IoCheckmarkOutline,
  IoChevronForwardOutline,
  IoCloudUploadOutline,
  IoGridOutline,
  IoLockClosedOutline,
  IoLogoWhatsapp,
  IoStorefrontOutline,
  MenuPreguntasIcon,
  MenuRecordatoriosIcon,
  MenuVendedorIcon,
} from '../../components/Icons';
import { notifyAction } from '../../components/ActionToast';
import {
  getStoredAgentDbSummary,
  loadWorkspaceConfig,
  publishAgentSnapshot,
  saveWorkspaceConfigSection,
  SellerChecklistSteps,
  WorkspaceConfigBundle,
} from '../../services/workspaceConfigService';
import { formatPublishedTimestamp } from './SellerPageHeader';

interface SellerOverviewViewProps {
  settings: StoreSettings;
  productsCount: number;
  onNavigateSubTab: (tab: ConfiguracionSubTab) => void;
  onOpenWhatsAppChannel?: () => void;
  onPublishAll?: () => Promise<void> | void;
}

export const SellerOverviewView: React.FC<SellerOverviewViewProps> = ({
  settings,
  productsCount,
  onNavigateSubTab,
  onOpenWhatsAppChannel,
  onPublishAll,
}) => {
  const slug = settings.username;
  const [bundle, setBundle] = useState<WorkspaceConfigBundle>(() =>
    loadWorkspaceConfig(slug, {
      storeName: settings.businessName,
      email: settings.email,
      phone: settings.personalPhone,
      country: settings.country,
    })
  );

  const [dbSummary, setDbSummary] = useState(() => getStoredAgentDbSummary(slug));

  useEffect(() => {
    const sync = () => {
      setBundle(
        loadWorkspaceConfig(slug, {
          storeName: settings.businessName,
          email: settings.email,
          phone: settings.personalPhone,
          country: settings.country,
        })
      );
      setDbSummary(getStoredAgentDbSummary(slug));
    };
    sync();
    window.addEventListener('lidini:workspace-cfg-changed', sync);
    return () => window.removeEventListener('lidini:workspace-cfg-changed', sync);
  }, [slug, settings.businessName, settings.email, settings.personalPhone, settings.country]);

  const checklist = bundle.sellerOverview.checklist;
  const channelConnected = Boolean(settings.isWhatsappVerified || checklist.canalConectado);
  const productsDone = checklist.productosSubidos || productsCount > 0;

  const steps: Array<{
    key: keyof SellerChecklistSteps;
    number: number;
    label: string;
    subtitle?: string;
    checked: boolean;
    locked?: boolean;
    onAction?: () => void;
  }> = [
    {
      key: 'vendedorCreado',
      number: 1,
      label: 'Crea tu primer vendedor',
      checked: checklist.vendedorCreado,
    },
    {
      key: 'productosSubidos',
      number: 2,
      label: 'Termina de subir tus productos',
      checked: productsDone,
    },
    {
      key: 'configRevisada',
      number: 3,
      label: 'Revisa tu configuración y califica tu vendedor',
      checked: checklist.configRevisada,
    },
    {
      key: 'comunidadWa',
      number: 4,
      label: 'Únete a la comunidad de WhatsApp',
      subtitle: 'Tips y ayuda de otros negocios que ya venden con IA.',
      checked: checklist.comunidadWa,
    },
    {
      key: 'canalConectado',
      number: 5,
      label: 'Conecta tu canal',
      checked: channelConnected,
      locked: !channelConnected,
      onAction: onOpenWhatsAppChannel,
    },
  ];

  const completedCount = steps.filter((s) => s.checked).length;

  const toggleStep = (key: keyof SellerChecklistSteps, locked?: boolean) => {
    if (locked) {
      onOpenWhatsAppChannel?.();
      return;
    }
    const nextChecklist: SellerChecklistSteps = {
      ...checklist,
      [key]: !checklist[key],
    };
    const nextOverview = {
      ...bundle.sellerOverview,
      checklist: nextChecklist,
    };
    saveWorkspaceConfigSection(slug, 'sellerOverview', nextOverview);
    setBundle((prev) => ({ ...prev, sellerOverview: nextOverview }));
  };

  const handlePublishSeller = async () => {
    const ts = formatPublishedTimestamp(new Date());
    await publishAgentSnapshot(slug, ts, settings.id);
    setBundle(
      loadWorkspaceConfig(slug, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.personalPhone,
        country: settings.country,
      })
    );
    await Promise.resolve(onPublishAll?.());
    notifyAction('Vendedor publicado correctamente', 'success');
  };

  const sellerDisplayName = bundle.personality.sellerName || 'Maya';
  const toneLabel =
    bundle.personality.tone.charAt(0).toUpperCase() + bundle.personality.tone.slice(1);
  const shippingSummary =
    (settings.shippingZones || []).length > 0
      ? (settings.shippingZones || [])
          .filter((z) => z.isActive)
          .map((z) => z.name)
          .slice(0, 3)
          .join(', ') || 'Sin zonas activas'
      : 'Lima y Provincias';
  const paymentsSummary = [
    ...(settings.paymentConfig?.manualMethods || [])
      .filter((m) => m.isActive)
      .map((m) => m.name),
    ...(settings.paymentConfig?.onlinePaymentEnabled ? ['Pago en línea'] : []),
  ]
    .slice(0, 3)
    .join(', ') || 'Por configurar';

  const hasDraft = bundle.sellerOverview.hasUnpublishedDraft;
  const lastPublished = bundle.sellerOverview.lastPublishedAt || settings.lastPublishedAt || '18 nov, 16:22';

  const activeTemp = bundle.reminders.activeTemp;
  const activeStep = bundle.reminders.steps[activeTemp];
  const remindersSummary = `${
    activeStep.first.enabled ? 1 : 0
  }${activeStep.second.enabled ? ' + 1' : ''} recordatorios activos (${activeTemp})`;

  return (
    <div className="w-full max-w-[920px] mx-auto px-3.5 sm:px-6 pt-3 sm:pt-5 pb-20 space-y-6">
      <h1 className="text-[24px] sm:text-[26px] font-bold tracking-tight text-slate-900">
        Vendedor
      </h1>

      {/* Top Seller Status Card */}
      <div className="bg-white rounded-2xl border border-slate-200/85 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
        <div className="space-y-1.5">
          <div className="text-[16px] font-bold text-slate-900">{sellerDisplayName}</div>
          <div>
            {hasDraft ? (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[12px] font-semibold">
                Cambios sin publicar
              </span>
            ) : (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#ecfdf5] border border-emerald-200 text-[#164e43] text-[12px] font-semibold">
                Publicado
              </span>
            )}
          </div>
          <p className="text-[12.5px] text-slate-400">
            Última publicación: {lastPublished}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handlePublishSeller()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold shadow-2xs transition-colors cursor-pointer self-start sm:self-center shrink-0"
        >
          <IoCloudUploadOutline className="w-4 h-4" />
          <span>Publicar</span>
        </button>
      </div>

      {/* Onboarding Checklist Card */}
      <div className="bg-white rounded-2xl border border-slate-200/85 p-5 sm:p-6 space-y-4 shadow-2xs">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[11.5px] font-bold uppercase tracking-wider text-slate-600">
            PARA DEJAR TU VENDEDOR LISTO
          </span>
          <span className="text-[12px] font-bold text-[#164e43] tabular-nums">
            {completedCount}/5
          </span>
        </div>

        {/* 5-segment progress bar */}
        <div className="grid grid-cols-5 gap-2">
          {[0, 1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className={`h-1.5 rounded-full transition-colors ${
                idx < completedCount ? 'bg-[#164e43]' : 'bg-slate-200/80'
              }`}
            />
          ))}
        </div>

        {/* Steps */}
        <div className="space-y-3 pt-1">
          {steps.map((step) => (
            <button
              key={step.key}
              type="button"
              onClick={() => toggleStep(step.key, step.locked)}
              className="w-full flex items-start gap-3 text-left group cursor-pointer"
            >
              <span
                className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                  step.checked
                    ? 'bg-[#164e43] text-white'
                    : step.locked
                      ? 'bg-slate-100 border border-slate-200 text-slate-400'
                      : 'bg-white border border-slate-300 group-hover:border-[#164e43]'
                }`}
              >
                {step.checked ? (
                  <IoCheckmarkOutline className="w-3.5 h-3.5" />
                ) : step.locked ? (
                  <IoLockClosedOutline className="w-3 h-3" />
                ) : null}
              </span>

              <div className="min-w-0 flex-1">
                <div
                  className={`text-[14px] font-medium leading-snug ${
                    step.checked
                      ? 'line-through text-slate-400'
                      : 'text-slate-900 group-hover:text-[#164e43]'
                  }`}
                >
                  <span className="font-bold mr-1.5">{step.number}</span>
                  <span>{step.label}</span>
                </div>
                {step.subtitle && (
                  <p className="text-[12.5px] text-slate-500 mt-0.5">{step.subtitle}</p>
                )}
              </div>
            </button>
          ))}
        </div>

        <p className="text-[12px] text-slate-400 pt-1">
          Marca cada casilla cuando la termines. La del canal se marca sola al conectarlo.
        </p>
      </div>

      {/* Shortcuts Grid: TU NEGOCIO + AGENTE AI + LO QUE SABE */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* TU NEGOCIO */}
        <div className="space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 px-1">
            TU NEGOCIO
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/85 divide-y divide-slate-100 overflow-hidden shadow-2xs">
            <button
              type="button"
              onClick={() => onNavigateSubTab('informacion-general')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/75 transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                  <IoStorefrontOutline className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[14px] font-bold text-slate-900">Tu negocio</div>
                  <div className="text-[12.5px] text-slate-500 truncate">
                    {settings.businessName || slug || 'Sin nombre'}
                    {dbSummary ? ` · ${dbSummary.productsCount} productos · ${dbSummary.activePromotionsCount} promos` : ''}
                  </div>
                </div>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onNavigateSubTab('envios-plazos')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/75 transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                  <IoCarOutline className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[14px] font-bold text-slate-900">Envíos y plazos</div>
                  <div className="text-[12.5px] text-slate-500 truncate">{shippingSummary}</div>
                </div>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onNavigateSubTab('metodos-pago')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/75 transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                  <IoCardOutline className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[14px] font-bold text-slate-900">Métodos de pago</div>
                  <div className="text-[12.5px] text-slate-500 truncate">{paymentsSummary}</div>
                </div>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          </div>
        </div>

        {/* AGENTE AI */}
        <div className="space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 px-1">
            AGENTE AI
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/85 divide-y divide-slate-100 overflow-hidden shadow-2xs">
            <button
              type="button"
              onClick={() => onNavigateSubTab('agente-personalidad')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/75 transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                  <MenuVendedorIcon className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[14px] font-bold text-slate-900">Personalidad</div>
                  <div className="text-[12.5px] text-slate-500 truncate">
                    {sellerDisplayName} · {toneLabel}
                  </div>
                </div>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onNavigateSubTab('agente-mensajes')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/75 transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                  <IoLogoWhatsapp className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[14px] font-bold text-slate-900">Mensajes</div>
                  <div className="text-[12.5px] text-slate-500 truncate">
                    {bundle.messages.handoffSituations.length} derivaciones ·{' '}
                    {bundle.messages.antiSpamEnabled ? 'Anti-spam activo' : 'Respuesta inmediata'}
                  </div>
                </div>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onNavigateSubTab('agente-flujos')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/75 transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                  <IoGridOutline className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[14px] font-bold text-slate-900">Flujos y Reglas</div>
                  <div className="text-[12.5px] text-slate-500 truncate">
                    {bundle.flows.nodes.filter((n) => n.active).length} pasos activos en conversación
                  </div>
                </div>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          </div>
        </div>
      </div>

      {/* LO QUE SABE */}
      <div className="space-y-2.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 px-1">
          LO QUE SABE
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/85 divide-y divide-slate-100 overflow-hidden shadow-2xs">
          <button
            type="button"
            onClick={() => onNavigateSubTab('vendedor-recordatorios')}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/75 transition-colors cursor-pointer text-left"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                <MenuRecordatoriosIcon className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="text-[14px] font-bold text-slate-900">Recordatorios</div>
                <div className="text-[12.5px] text-slate-500 truncate">{remindersSummary}</div>
              </div>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateSubTab('vendedor-faq')}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/75 transition-colors cursor-pointer text-left"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                <MenuPreguntasIcon className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="text-[14px] font-bold text-slate-900">Preguntas frecuentes</div>
                <div className="text-[12.5px] text-slate-500 truncate">
                  {bundle.faqs.length}{' '}
                  {bundle.faqs.length === 1 ? 'pregunta configurada' : 'preguntas configuradas'}
                </div>
              </div>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateSubTab('vendedor-plantillas')}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/75 transition-colors cursor-pointer text-left"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                <IoGridOutline className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="text-[14px] font-bold text-slate-900">Plantillas</div>
                <div className="text-[12.5px] text-slate-500 truncate">
                  {bundle.templates.length}{' '}
                  {bundle.templates.length === 1 ? 'plantilla rápida' : 'plantillas rápidas'}
                </div>
              </div>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>
      </div>
    </div>
  );
};

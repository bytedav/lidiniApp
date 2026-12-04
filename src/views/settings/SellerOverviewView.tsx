import React, { useEffect, useState } from 'react';
import { ConfiguracionSubTab, StoreSettings } from '../../types';
import {
  IoCarOutline,
  IoCardOutline,
  IoChevronForwardOutline,
  IoCloudUploadOutline,
  IoGridOutline,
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
  WorkspaceConfigBundle,
} from '../../services/workspaceConfigService';
import { formatPublishedLabel } from './SellerPageHeader';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { resolveStorePermissions } from '../../utils/rolePermissions';

interface SellerOverviewViewProps {
  settings: StoreSettings;
  sellerActive?: boolean;
  onToggleSellerActive?: (next: boolean) => void;
  onNavigateSubTab: (tab: ConfiguracionSubTab) => void;
  onOpenWhatsAppChannel?: () => void;
  onPublishAll?: () => Promise<void> | void;
}

export const SellerOverviewView: React.FC<SellerOverviewViewProps> = ({
  settings,
  sellerActive = true,
  onToggleSellerActive,
  onNavigateSubTab,
  onPublishAll,
}) => {
  const perms = resolveStorePermissions(settings);
  const canConfigure = perms.canConfigureSellerAgent;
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

  const handlePublishSeller = async () => {
    if (!canConfigure) return;
    const ts = new Date().toISOString();
    const ok = await publishAgentSnapshot(slug, ts, settings.id);
    if (!ok) {
      notifyAction('No se pudo publicar el vendedor en el servidor. Inténtalo de nuevo.', 'error');
      return;
    }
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
      : 'Por configurar';
  const paymentsSummary = [
    ...(settings.paymentConfig?.manualMethods || [])
      .filter((m) => m.isActive)
      .map((m) => m.name),
    ...(settings.paymentConfig?.onlinePaymentEnabled ? ['Pago en línea'] : []),
  ]
    .slice(0, 3)
    .join(', ') || 'Por configurar';

  const hasDraft = bundle.sellerOverview.hasUnpublishedDraft;
  const rawLastPublished = bundle.sellerOverview.lastPublishedAt || settings.lastPublishedAt;
  const hasPublishedOnce = Boolean(rawLastPublished);
  const lastPublished = formatPublishedLabel(rawLastPublished, 'Sin publicar aún');

  const activeTemp = bundle.reminders.activeTemp;
  const activeStep = bundle.reminders.steps[activeTemp];
  const remindersSummary = `${
    activeStep.first.enabled ? 1 : 0
  }${activeStep.second.enabled ? ' + 1' : ''} recordatorios activos (${activeTemp})`;

  return (
    <div className="w-full space-y-5 md:space-y-6 pb-16 md:pb-20">
      <h1 className="text-[1.375rem] md:text-2xl font-bold tracking-tight text-slate-900">
        Vendedor
      </h1>

      {/* Top Seller Status Card */}
      <Card className="bg-white rounded-2xl border-slate-200/85 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-none">
        <div className="space-y-1.5">
          <div className="text-base md:text-[0.9375rem] font-bold text-slate-900">{sellerDisplayName}</div>
          <div className="flex flex-wrap items-center gap-1.5">
            {hasDraft ? (
              <Badge variant="outline" className="px-2 py-0.5 rounded-full bg-amber-50 border-amber-200 text-amber-800 text-xs md:text-[0.71875rem] font-semibold">
                Cambios sin publicar
              </Badge>
            ) : hasPublishedOnce ? (
              <Badge variant="outline" className="px-2 py-0.5 rounded-full bg-[#ecfdf5] border-emerald-200 text-[#164e43] text-xs md:text-[0.71875rem] font-semibold">
                Publicado
              </Badge>
            ) : (
              <Badge variant="outline" className="px-2 py-0.5 rounded-full bg-slate-100 border-slate-200 text-slate-600 text-xs md:text-[0.71875rem] font-semibold">
                Sin publicar
              </Badge>
            )}
            {!sellerActive && (
              <Badge variant="outline" className="px-2 py-0.5 rounded-full bg-amber-100/90 border-amber-200 text-amber-900 text-xs md:text-[0.71875rem] font-semibold">
                Vendedor pausado
              </Badge>
            )}
            {!canConfigure && (
              <Badge variant="outline" className="px-2 py-0.5 rounded-full bg-slate-100 border-slate-200 text-slate-600 text-xs md:text-[0.71875rem] font-semibold">
                Solo lectura · Rol Usuario
              </Badge>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Última publicación: {lastPublished}
          </p>
          {!sellerActive && (
            <p className="text-xs md:text-[0.71875rem] text-amber-800 font-medium">
              El vendedor IA está pausado globalmente y no responde mensajes automáticamente.
            </p>
          )}
        </div>

        {canConfigure && (
          <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-center shrink-0">
            {onToggleSellerActive && (
              <Button
                type="button"
                variant="outline"
                onClick={() => onToggleSellerActive(!sellerActive)}
                className={`min-h-11 md:min-h-0 h-auto md:h-auto px-3.5 py-2.5 md:py-2 rounded-xl text-sm md:text-[0.78125rem] font-semibold shrink-0 ${
                  sellerActive
                    ? 'border-slate-200 bg-white hover:bg-amber-50 hover:border-amber-200 text-slate-700 hover:text-amber-800'
                    : 'border-emerald-200 bg-[#ecfdf5] hover:bg-[#d1fae5] text-[#164e43]'
                }`}
              >
                {sellerActive ? 'Pausar vendedor' : 'Activar vendedor'}
              </Button>
            )}
            <Button
              type="button"
              onClick={() => void handlePublishSeller()}
              className="min-h-11 md:min-h-0 h-auto md:h-auto gap-1.5 px-4 py-2.5 md:py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem] font-semibold shadow-2xs shrink-0"
            >
              <IoCloudUploadOutline className="w-3.5 h-3.5" />
              <span>Publicar</span>
            </Button>
          </div>
        )}
      </Card>

      {/* Shortcuts Grid: TU NEGOCIO + AGENTE AI + LO QUE SABE */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-6">
        {/* TU NEGOCIO */}
        <div className="space-y-2.5">
          <div className="text-xs md:text-[0.6875rem] font-bold uppercase tracking-wider text-slate-500 px-1">
            TU NEGOCIO
          </div>
          <Card className="bg-white rounded-2xl border-slate-200/85 divide-y divide-slate-100 overflow-hidden shadow-2xs py-0 gap-0">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onNavigateSubTab('informacion-general')}
              className="w-full min-h-14 md:min-h-0 h-auto md:h-auto rounded-none px-4 sm:px-5 py-3.5 md:py-4 flex items-center justify-between gap-3.5 hover:bg-slate-50/75 text-left"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                  <IoStorefrontOutline className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm md:text-[0.875rem] font-bold text-slate-900 leading-snug">Tu negocio</div>
                  <div className="text-xs font-normal text-slate-500 truncate mt-0.5">
                    {settings.businessName || slug || 'Sin nombre'}
                    {dbSummary ? ` · ${dbSummary.productsCount} productos · ${dbSummary.activePromotionsCount} promos` : ''}
                  </div>
                </div>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </Button>

            <Button
              type="button"
              variant="ghost"
              onClick={() => onNavigateSubTab('envios-plazos')}
              className="w-full min-h-14 md:min-h-0 h-auto md:h-auto rounded-none px-4 sm:px-5 py-3.5 md:py-4 flex items-center justify-between gap-3.5 hover:bg-slate-50/75 text-left"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                  <IoCarOutline className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm md:text-[0.875rem] font-bold text-slate-900 leading-snug">Envíos y plazos</div>
                  <div className="text-xs font-normal text-slate-500 truncate mt-0.5">{shippingSummary}</div>
                </div>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </Button>

            <Button
              type="button"
              variant="ghost"
              onClick={() => onNavigateSubTab('metodos-pago')}
              className="w-full min-h-14 md:min-h-0 h-auto md:h-auto rounded-none px-4 sm:px-5 py-3.5 md:py-4 flex items-center justify-between gap-3.5 hover:bg-slate-50/75 text-left"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                  <IoCardOutline className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm md:text-[0.875rem] font-bold text-slate-900 leading-snug">Métodos de pago</div>
                  <div className="text-xs font-normal text-slate-500 truncate mt-0.5">{paymentsSummary}</div>
                </div>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </Button>
          </Card>
        </div>

        {/* AGENTE AI */}
        <div className="space-y-2.5">
          <div className="text-xs md:text-[0.6875rem] font-bold uppercase tracking-wider text-slate-500 px-1">
            AGENTE AI
          </div>
          <Card className="bg-white rounded-2xl border-slate-200/85 divide-y divide-slate-100 overflow-hidden shadow-2xs py-0 gap-0">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onNavigateSubTab('agente-personalidad')}
              className="w-full min-h-14 md:min-h-0 h-auto md:h-auto rounded-none px-4 sm:px-5 py-3.5 md:py-4 flex items-center justify-between gap-3.5 hover:bg-slate-50/75 text-left"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                  <MenuVendedorIcon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm md:text-[0.875rem] font-bold text-slate-900 leading-snug">Personalidad</div>
                  <div className="text-xs font-normal text-slate-500 truncate mt-0.5">
                    {sellerDisplayName} · {toneLabel}
                  </div>
                </div>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </Button>

            <Button
              type="button"
              variant="ghost"
              onClick={() => onNavigateSubTab('agente-mensajes')}
              className="w-full min-h-14 md:min-h-0 h-auto md:h-auto rounded-none px-4 sm:px-5 py-3.5 md:py-4 flex items-center justify-between gap-3.5 hover:bg-slate-50/75 text-left"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                  <IoLogoWhatsapp className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm md:text-[0.875rem] font-bold text-slate-900 leading-snug">Mensajes</div>
                  <div className="text-xs font-normal text-slate-500 truncate mt-0.5">
                    {bundle.messages.handoffSituations.length} derivaciones ·{' '}
                    {bundle.messages.antiSpamEnabled ? 'Anti-spam activo' : 'Respuesta inmediata'}
                  </div>
                </div>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </Button>

            <Button
              type="button"
              variant="ghost"
              onClick={() => onNavigateSubTab('agente-flujos')}
              className="w-full min-h-14 md:min-h-0 h-auto md:h-auto rounded-none px-4 sm:px-5 py-3.5 md:py-4 flex items-center justify-between gap-3.5 hover:bg-slate-50/75 text-left"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                  <IoGridOutline className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm md:text-[0.875rem] font-bold text-slate-900 leading-snug">Flujos y Reglas</div>
                  <div className="text-xs font-normal text-slate-500 truncate mt-0.5">
                    {bundle.flows.nodes.filter((n) => n.active).length} pasos activos en conversación
                  </div>
                </div>
              </div>
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
            </Button>
          </Card>
        </div>
      </div>

      {/* LO QUE SABE */}
      <div className="space-y-2.5">
        <div className="text-xs md:text-[0.6875rem] font-bold uppercase tracking-wider text-slate-500 px-1">
          LO QUE SABE
        </div>
        <Card className="bg-white rounded-2xl border-slate-200/85 divide-y divide-slate-100 overflow-hidden shadow-2xs py-0 gap-0">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onNavigateSubTab('vendedor-recordatorios')}
            className="w-full min-h-14 md:min-h-0 h-auto md:h-auto rounded-none px-4 sm:px-5 py-3.5 md:py-4 flex items-center justify-between gap-3.5 hover:bg-slate-50/75 text-left"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                <MenuRecordatoriosIcon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm md:text-[0.875rem] font-bold text-slate-900 leading-snug">Recordatorios</div>
                <div className="text-xs font-normal text-slate-500 truncate mt-0.5">{remindersSummary}</div>
              </div>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            onClick={() => onNavigateSubTab('vendedor-faq')}
            className="w-full min-h-14 md:min-h-0 h-auto md:h-auto rounded-none px-4 sm:px-5 py-3.5 md:py-4 flex items-center justify-between gap-3.5 hover:bg-slate-50/75 text-left"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                <MenuPreguntasIcon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm md:text-[0.875rem] font-bold text-slate-900 leading-snug">Preguntas frecuentes</div>
                <div className="text-xs font-normal text-slate-500 truncate mt-0.5">
                  {bundle.faqs.length}{' '}
                  {bundle.faqs.length === 1 ? 'pregunta configurada' : 'preguntas configuradas'}
                </div>
              </div>
            </div>
            <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
          </Button>
        </Card>
      </div>
    </div>
  );
};

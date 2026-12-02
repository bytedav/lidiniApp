import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  LIDINI_ROOT_DOMAIN,
  resolvePrimaryStoreLink,
  validarDominioPersonalizado,
  validarNombre,
} from '@/lib/reserved';
import { notifyAction } from '../../components/ActionToast';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../components/ui/alert-dialog';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '../../components/ui/input-group';
import { Spinner } from '../../components/ui/spinner';
import {
  checkSubdomainAvailability,
  connectCustomDomainInApi,
  deleteCustomDomainInApi,
  fetchStoreDomainsFromApi,
  getCustomDomainPlanAllowance,
  verifyCustomDomainInApi,
  type SubdomainAvailabilityResult,
} from '../../services/domainService';
import {
  loadWorkspaceConfig,
  setStoreDomainsLocally,
} from '../../services/workspaceConfigService';
import type {
  CustomDomainRecord,
  StoreDomainStatus,
  StoreDomainsWorkspaceConfig,
  StoreSettings,
} from '../../types';

interface StoreLinkPanelProps {
  settings: StoreSettings;
  canEditStoreIdentity: boolean;
  draftSlug: string;
  planKey?: string;
  onApplyDraftSlug: (nextSlug: string) => void;
  onSaveStoreSlug?: (nextSlug: string) => Promise<{
    success: boolean;
    error?: string;
    newUsername?: string;
  }>;
  onNavigateToPlans?: () => void;
}

function getStatusBadgeMeta(estado: StoreDomainStatus): {
  label: string;
  variant: 'warning' | 'success' | 'destructive';
  Icon: React.ComponentType<{ className?: string }>;
} {
  if (estado === 'activo') {
    return { label: 'Activo', variant: 'success', Icon: CheckCircle2 };
  }
  if (estado === 'error') {
    return { label: 'Error', variant: 'destructive', Icon: AlertCircle };
  }
  return { label: 'Pendiente', variant: 'warning', Icon: Clock };
}

export const StoreLinkPanel: React.FC<StoreLinkPanelProps> = ({
  settings,
  canEditStoreIdentity,
  draftSlug,
  planKey,
  onApplyDraftSlug,
  onSaveStoreSlug,
  onNavigateToPlans,
}) => {
  const savedStoreSlug = String(settings.username || '').trim().toLowerCase();

  const [domainsConfig, setDomainsConfig] = useState<StoreDomainsWorkspaceConfig>(
    () => loadWorkspaceConfig(settings.username).business.domains
  );
  const [connectingCustomDomain, setConnectingCustomDomain] = useState<boolean>(false);
  const [deletingDomainId, setDeletingDomainId] = useState<string | null>(null);
  const [savingSlug, setSavingSlug] = useState<boolean>(false);

  const persistDomains = (nextDomains: StoreDomainsWorkspaceConfig) => {
    setDomainsConfig(nextDomains);
    setStoreDomainsLocally(settings.username, nextDomains);
  };

  useEffect(() => {
    const syncFromWorkspace = () => {
      setDomainsConfig(loadWorkspaceConfig(settings.username).business.domains);
    };
    syncFromWorkspace();
    const onChanged = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (
        !detail?.section ||
        detail.section === 'domains' ||
        detail.section === 'business' ||
        detail.section === 'workspaceHydration' ||
        detail.section === 'serverHydration'
      ) {
        syncFromWorkspace();
      }
    };
    window.addEventListener('lidini:workspace-cfg-changed', onChanged);
    return () => window.removeEventListener('lidini:workspace-cfg-changed', onChanged);
  }, [settings.username]);

  useEffect(() => {
    if (!savedStoreSlug) return;
    let active = true;
    void fetchStoreDomainsFromApi(savedStoreSlug).then((res) => {
      if (!active || !res.success) return;
      const current = loadWorkspaceConfig(savedStoreSlug).business.domains;
      const hydrated: StoreDomainsWorkspaceConfig = {
        ...current,
        subdomainEnabled: true,
        subdomain: res.subdomain || current.subdomain || savedStoreSlug,
        canonicalRedirect: Boolean(res.canonicalRedirect),
        customDomains: Array.isArray(res.customDomains) ? res.customDomains : current.customDomains,
      };
      setDomainsConfig(hydrated);
      setStoreDomainsLocally(savedStoreSlug, hydrated);
    });
    return () => {
      active = false;
    };
  }, [savedStoreSlug, planKey]);

  // 1. Enlace con nombre (lidini.com/store)
  const [slugInput, setSlugInput] = useState<string>(draftSlug || savedStoreSlug);
  const [slugAvailability, setSlugAvailability] = useState<SubdomainAvailabilityResult | null>(null);
  const [checkingSlug, setCheckingSlug] = useState<boolean>(false);
  const slugReqIdRef = useRef(0);

  useEffect(() => {
    setSlugInput(draftSlug || savedStoreSlug);
  }, [draftSlug, savedStoreSlug]);

  const slugValidation = validarNombre(slugInput);
  const currentDraftSlug = (draftSlug || savedStoreSlug).trim().toLowerCase();
  const isSlugDirty = slugValidation.normalized !== currentDraftSlug;

  useEffect(() => {
    const raw = slugInput.trim().toLowerCase();
    if (!raw || raw === currentDraftSlug) {
      setSlugAvailability(null);
      setCheckingSlug(false);
      return;
    }

    const localCheck = validarNombre(raw);
    if (!localCheck.valid) {
      setSlugAvailability({
        name: localCheck.normalized,
        valid: false,
        available: false,
        status: localCheck.reason === 'reserved' ? 'reserved' : 'invalid',
        message: localCheck.error || 'Nombre inválido.',
      });
      setCheckingSlug(false);
      return;
    }

    const reqId = ++slugReqIdRef.current;
    setCheckingSlug(true);
    const timer = window.setTimeout(async () => {
      const result = await checkSubdomainAvailability(raw, {
        currentStoreSlug: savedStoreSlug,
        currentSubdomain: domainsConfig.subdomain,
        storeId: settings.id,
      });
      if (slugReqIdRef.current === reqId) {
        setSlugAvailability(result);
        setCheckingSlug(false);
      }
    }, 260);

    return () => window.clearTimeout(timer);
  }, [slugInput, currentDraftSlug, savedStoreSlug, domainsConfig.subdomain, settings.id]);

  const handleApplySlug = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditStoreIdentity || !isSlugDirty || savingSlug) return;
    const check = validarNombre(slugInput);
    if (!check.valid) {
      notifyAction(check.error || 'Nombre inválido.', 'error');
      return;
    }
    if (slugAvailability && !slugAvailability.available) {
      notifyAction(slugAvailability.message || 'No disponible.', 'error');
      return;
    }

    if (onSaveStoreSlug) {
      setSavingSlug(true);
      try {
        const res = await onSaveStoreSlug(check.normalized);
        if (!res.success) {
          notifyAction(res.error || 'No se pudo actualizar el enlace.', 'error');
          return;
        }
        const finalSlug = String(res.newUsername || check.normalized).trim().toLowerCase();
        onApplyDraftSlug(finalSlug);
        setSlugInput(finalSlug);
        setSlugAvailability(null);
        const nextLocalDomains: StoreDomainsWorkspaceConfig = {
          ...domainsConfig,
          subdomainEnabled: true,
          subdomain: finalSlug,
          subdomainUpdatedAt: new Date().toISOString(),
        };
        setDomainsConfig(nextLocalDomains);
        setStoreDomainsLocally(finalSlug, nextLocalDomains);
        void fetchStoreDomainsFromApi(finalSlug).then((domRes) => {
          if (!domRes.success) return;
          const synced: StoreDomainsWorkspaceConfig = {
            ...nextLocalDomains,
            subdomainEnabled: true,
            subdomain: domRes.subdomain || finalSlug,
            canonicalRedirect: Boolean(domRes.canonicalRedirect),
            customDomains: Array.isArray(domRes.customDomains)
              ? domRes.customDomains
              : nextLocalDomains.customDomains,
          };
          setDomainsConfig(synced);
          setStoreDomainsLocally(finalSlug, synced);
        });
        notifyAction('Enlace y subdominio actualizados.', 'success');
      } finally {
        setSavingSlug(false);
      }
      return;
    }

    onApplyDraftSlug(check.normalized);
    persistDomains({
      ...domainsConfig,
      subdomain: check.normalized,
      subdomainUpdatedAt: new Date().toISOString(),
    });
    notifyAction('Enlace actualizado. Pulsa Publicar para aplicarlo.');
  };

  // Subdominio (store.lidini.com) — siempre activo y disponible para todos
  const planAllowance = getCustomDomainPlanAllowance(planKey);
  const hasCustomDomainPlan = planAllowance.limit > 0;
  const activeSubdomainName = currentDraftSlug || savedStoreSlug;

  // 3. Dominio propio — Plan Premium
  const customDomains = Array.isArray(domainsConfig.customDomains)
    ? domainsConfig.customDomains
    : [];
  const [customDomainInput, setCustomDomainInput] = useState<string>('');
  const [customDomainError, setCustomDomainError] = useState<string | null>(null);
  const [verifyingDomainId, setVerifyingDomainId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CustomDomainRecord | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [expandedDomainIds, setExpandedDomainIds] = useState<Record<string, boolean>>({});

  const isDomainExpanded = (domain: CustomDomainRecord): boolean => {
    if (domain.id in expandedDomainIds) {
      return expandedDomainIds[domain.id];
    }
    return domain.estado !== 'activo';
  };

  const toggleDomainExpanded = (domain: CustomDomainRecord) => {
    const currentlyExpanded = isDomainExpanded(domain);
    setExpandedDomainIds((prev) => ({
      ...prev,
      [domain.id]: !currentlyExpanded,
    }));
  };

  const activePrimaryLink = resolvePrimaryStoreLink({
    slug: activeSubdomainName || savedStoreSlug,
    subdomainEnabled: true,
    subdomain: domainsConfig.subdomain || activeSubdomainName,
    customDomains: hasCustomDomainPlan ? customDomains : [],
  });

  const liveCustomCheck = customDomainInput.trim()
    ? validarDominioPersonalizado(customDomainInput)
    : null;
  const showPlanBlockedError =
    !hasCustomDomainPlan &&
    Boolean(liveCustomCheck?.valid || customDomainError === 'plan');

  const handleCopy = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      notifyAction('Copiado', 'success');
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1500);
    } catch {
      notifyAction(`Copia: ${value}`);
    }
  };

  const handleConnectCustomDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditStoreIdentity || connectingCustomDomain) return;

    if (!hasCustomDomainPlan) {
      setCustomDomainError('plan');
      return;
    }

    const check = validarDominioPersonalizado(customDomainInput);
    if (!check.valid) {
      setCustomDomainError(check.error || 'Dominio inválido.');
      return;
    }

    if (customDomains.some((d) => d.hostname === check.normalized)) {
      setCustomDomainError('Este dominio ya está agregado.');
      return;
    }

    if (customDomains.length >= planAllowance.limit) {
      setCustomDomainError(`Límite de ${planAllowance.limit} dominio alcanzado.`);
      return;
    }

    setConnectingCustomDomain(true);
    setCustomDomainError(null);
    try {
      const res = await connectCustomDomainInApi(savedStoreSlug, check.normalized);
      if (!res.success || !res.domain) {
        setCustomDomainError(res.error || 'No se pudo conectar el dominio.');
        return;
      }
      persistDomains({
        ...domainsConfig,
        customDomains: [res.domain, ...customDomains.filter((d) => d.id !== res.domain!.id)],
      });
      setCustomDomainInput('');
      setCustomDomainError(null);
      notifyAction(`${res.domain.hostname} conectado`, 'success');
    } finally {
      setConnectingCustomDomain(false);
    }
  };

  const handleVerifyDomain = async (domain: CustomDomainRecord) => {
    if (!canEditStoreIdentity || verifyingDomainId) return;
    setVerifyingDomainId(domain.id);
    try {
      const res = await verifyCustomDomainInApi(savedStoreSlug, domain.id);
      if (!res.success || !res.domain) {
        notifyAction(res.error || 'No se pudo verificar el dominio.', 'error');
        return;
      }
      const updated = res.domain;
      persistDomains({
        ...domainsConfig,
        customDomains: customDomains.map((d) => (d.id === domain.id ? updated : d)),
      });
      if (updated.estado === 'activo') {
        setExpandedDomainIds((prev) => ({ ...prev, [domain.id]: false }));
        notifyAction(`${updated.hostname} conectado y activo`, 'success');
      } else if (updated.estado === 'error') {
        notifyAction(updated.errorMensaje || 'Error en la validación DNS.', 'error');
      } else {
        notifyAction('DNS aún pendiente de propagación.', 'info');
      }
    } finally {
      setVerifyingDomainId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canEditStoreIdentity || deletingDomainId) return;
    const target = deleteTarget;
    setDeletingDomainId(target.id);
    try {
      const res = await deleteCustomDomainInApi(savedStoreSlug, target.id);
      if (!res.success) {
        notifyAction(res.error || 'No se pudo eliminar el dominio.', 'error');
        return;
      }
      const remaining = customDomains.filter((d) => d.id !== target.id);
      persistDomains({
        ...domainsConfig,
        customDomains: remaining,
        canonicalRedirect: remaining.some((d) => d.estado === 'activo')
          ? domainsConfig.canonicalRedirect
          : false,
      });
      notifyAction('Dominio eliminado', 'success');
      setDeleteTarget(null);
    } finally {
      setDeletingDomainId(null);
    }
  };

  return (
    <div className="divide-y divide-slate-100">
      {/* 1. Enlace con nombre y subdominio (fusionado) */}
      <form onSubmit={handleApplySlug} className="px-3.5 sm:px-4 py-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-900">Enlace y subdominio</span>
            {activePrimaryLink.kind === 'slug' && (
              <Badge variant="success" appearance="light" size="sm">
                Principal
              </Badge>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <InputGroup className="flex-1 h-11 md:h-10 rounded-xl overflow-hidden border-slate-200 bg-white has-[[data-slot=input-group-control]:focus-visible]:border-slate-900 has-[[data-slot=input-group-control]:focus-visible]:ring-0 shadow-none">
            <InputGroupAddon
              align="inline-start"
              className="self-stretch bg-slate-50 px-2.5 border-r border-slate-200"
            >
              <InputGroupText className="text-slate-500 text-xs select-none">
                {LIDINI_ROOT_DOMAIN}/
              </InputGroupText>
            </InputGroupAddon>
            <InputGroupInput
              type="text"
              value={slugInput}
              maxLength={30}
              disabled={!canEditStoreIdentity || savingSlug}
              onChange={(e) =>
                setSlugInput(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))
              }
              placeholder="mitienda"
              className="h-full px-2.5 text-base md:text-[0.8125rem] font-medium text-slate-900"
            />
          </InputGroup>

          <Button
            type="submit"
            disabled={
              !canEditStoreIdentity ||
              !isSlugDirty ||
              savingSlug ||
              !slugValidation.valid ||
              Boolean(slugAvailability && !slugAvailability.available)
            }
            className="w-full sm:w-auto h-11 md:h-10 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm md:text-[0.8125rem] font-semibold shrink-0 disabled:opacity-35 select-none active:scale-[0.98]"
          >
            {savingSlug ? (
              <span className="inline-flex items-center gap-1.5">
                <Spinner className="size-3.5" />
                Guardando...
              </span>
            ) : (
              'Guardar'
            )}
          </Button>
        </div>

        {(checkingSlug || slugAvailability) && (
          <div className="flex items-center gap-1.5 text-xs">
            {checkingSlug ? (
              <>
                <Spinner className="size-3 text-slate-400 shrink-0" />
                <span className="text-slate-500">Verificando...</span>
              </>
            ) : slugAvailability?.available ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="text-emerald-700">{slugAvailability.message}</span>
              </>
            ) : (
              <span className="text-rose-600">{slugAvailability?.message}</span>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
          <span className="text-slate-500 truncate">
            Subdominio:{' '}
            <span className="font-mono font-medium text-slate-700">
              {activeSubdomainName || 'store'}.{LIDINI_ROOT_DOMAIN}
            </span>
          </span>
          {activePrimaryLink.kind === 'store_subdomain' && (
            <Badge variant="success" appearance="light" size="sm" className="shrink-0">
              Principal
            </Badge>
          )}
        </div>
      </form>

      {/* 3. Dominio propio */}
      <div className="px-3.5 sm:px-4 py-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-900">Dominio propio</span>
            {activePrimaryLink.kind === 'custom_domain' && (
              <Badge variant="success" appearance="light" size="sm">
                Principal
              </Badge>
            )}
          </div>
          {!hasCustomDomainPlan && (
            <span className="text-xs md:text-[0.6875rem] font-medium text-slate-500">Plan Premium</span>
          )}
        </div>

        {(!hasCustomDomainPlan || customDomains.length < Math.max(1, planAllowance.limit)) && (
          <form onSubmit={(e) => void handleConnectCustomDomain(e)} className="space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <Input
                type="text"
                value={customDomainInput}
                disabled={!canEditStoreIdentity || connectingCustomDomain}
                onChange={(e) => {
                  setCustomDomainInput(e.target.value.toLowerCase());
                  if (customDomainError) setCustomDomainError(null);
                }}
                placeholder="mitienda.com"
                className={`flex-1 h-11 md:h-10 rounded-xl bg-white text-base md:text-[0.84375rem] text-slate-900 focus-visible:ring-0 ${
                  showPlanBlockedError || (customDomainError && customDomainError !== 'plan')
                    ? 'border-rose-300 focus-visible:border-rose-400'
                    : 'border-slate-300 focus-visible:border-slate-900'
                }`}
              />
              <Button
                type="submit"
                disabled={!canEditStoreIdentity || connectingCustomDomain || !customDomainInput.trim()}
                className="w-full sm:w-auto h-11 md:h-10 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm md:text-[0.8125rem] font-semibold shrink-0 disabled:opacity-40 select-none active:scale-[0.98]"
              >
                {connectingCustomDomain ? 'Conectando...' : 'Conectar'}
              </Button>
            </div>

            {showPlanBlockedError ? (
              <p className="text-xs text-slate-500 leading-snug">
                Tu plan no incluye dominio propio.{' '}
                {onNavigateToPlans && (
                  <button
                    type="button"
                    onClick={onNavigateToPlans}
                    className="relative before:absolute before:-inset-y-2.5 before:-inset-x-1 md:before:hidden text-slate-900 font-medium underline underline-offset-2 hover:text-[#164e43] cursor-pointer"
                  >
                    Ver planes
                  </button>
                )}
              </p>
            ) : (
              customDomainError &&
              customDomainError !== 'plan' && (
                <p className="text-xs text-rose-600 leading-snug">{customDomainError}</p>
              )
            )}
          </form>
        )}

        {hasCustomDomainPlan && customDomains.length > 0 && (
          <div className="space-y-3 pt-1">
            {customDomains.map((domain) => {
              const statusMeta = getStatusBadgeMeta(domain.estado);
              const StatusIcon = statusMeta.Icon;
              const isVerifying = verifyingDomainId === domain.id;
              const expanded = isDomainExpanded(domain);

              return (
                <div
                  key={domain.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-2.5"
                >
                  <button
                    type="button"
                    onClick={() => toggleDomainExpanded(domain)}
                    aria-expanded={expanded}
                    className="w-full min-h-11 md:min-h-0 flex items-center justify-between gap-2 text-left cursor-pointer select-none"
                  >
                    <span className="text-sm md:text-[0.8125rem] font-semibold font-mono text-slate-900 truncate">
                      {domain.hostname}
                    </span>
                    <span className="inline-flex items-center gap-1.5 shrink-0">
                      <Badge variant={statusMeta.variant} appearance="light" size="sm" className="shrink-0">
                        <StatusIcon className="w-3 h-3" />
                        <span>{statusMeta.label}</span>
                      </Badge>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 transition-transform duration-150 ${
                          expanded ? 'rotate-180' : ''
                        }`}
                      />
                    </span>
                  </button>

                  {expanded && (
                    <div className="space-y-2.5">
                      {domain.estado === 'error' && domain.errorMensaje && (
                        <p className="text-xs md:text-[0.71875rem] text-rose-600 leading-snug">
                          {domain.errorMensaje}
                        </p>
                      )}

                      <div className="space-y-1.5">
                        {domain.verificacionDetalle.map((rec) => {
                          const hostKey = `${domain.id}-${rec.id}-host`;
                          const valKey = `${domain.id}-${rec.id}-val`;
                          return (
                            <div
                              key={rec.id}
                              className="rounded-lg border border-slate-200/80 bg-white px-2.5 py-2 space-y-1 text-xs md:text-[0.71875rem]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono font-semibold text-slate-800">{rec.type}</span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopy(rec.host, hostKey)}
                                  className="relative before:absolute before:-inset-2 md:before:hidden inline-flex items-center gap-1 text-xs md:text-[0.6875rem] font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                                >
                                  <code className="font-mono truncate max-w-[10rem]">{rec.host}</code>
                                  {copiedKey === hostKey ? (
                                    <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                                  ) : (
                                    <Copy className="w-3 h-3 shrink-0" />
                                  )}
                                </button>
                              </div>

                              <div className="flex items-center justify-between gap-2 pt-0.5 border-t border-slate-100">
                                <code className="font-mono text-slate-700 break-all">{rec.value}</code>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => void handleCopy(rec.value, valKey)}
                                  className="h-11 md:h-6 px-3 md:px-2 text-xs md:text-[0.6875rem] font-semibold text-slate-700 hover:text-slate-900 shrink-0 gap-1 select-none"
                                >
                                  {copiedKey === valKey ? (
                                    <Check className="w-3 h-3 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                  <span>{copiedKey === valKey ? 'Copiado' : 'Copiar'}</span>
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!canEditStoreIdentity || isVerifying}
                          onClick={() => void handleVerifyDomain(domain)}
                          className="flex-1 h-11 md:h-8 rounded-lg bg-white text-xs font-semibold gap-1.5 select-none active:scale-[0.98]"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isVerifying ? 'animate-spin' : ''}`} />
                          <span>{isVerifying ? 'Verificando' : 'Verificar'}</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!canEditStoreIdentity}
                          onClick={() => setDeleteTarget(domain)}
                          className="h-11 md:h-8 px-3 rounded-lg bg-white text-rose-700 border-rose-200 hover:bg-rose-50 text-xs font-semibold gap-1.5 shrink-0 select-none active:scale-[0.98]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Eliminar</span>
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar dominio?</AlertDialogTitle>
            <AlertDialogDescription>
              Se desvinculará <strong className="font-mono text-slate-900">{deleteTarget?.hostname}</strong> de tu tienda.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(deletingDomainId)}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={Boolean(deletingDomainId)}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmDelete();
              }}
              className="bg-rose-700 hover:bg-rose-800 text-white"
            >
              {deletingDomainId ? 'Eliminando...' : 'Eliminar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

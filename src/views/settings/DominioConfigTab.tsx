import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  LIDINI_ROOT_DOMAIN,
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
import { Label } from '../../components/ui/label';
import { Spinner } from '../../components/ui/spinner';
import { Switch } from '../../components/ui/switch';
import {
  checkSubdomainAvailability,
  createPendingCustomDomainRecord,
  DEFAULT_FALLBACK_ORIGIN,
  getCustomDomainPlanAllowance,
  type SubdomainAvailabilityResult,
} from '../../services/domainService';
import type {
  CustomDomainRecord,
  StoreDomainStatus,
  StoreDomainsWorkspaceConfig,
  StoreSettings,
} from '../../types';
import { resolveStorePermissions } from '../../utils/rolePermissions';

interface DominioConfigTabProps {
  settings: StoreSettings;
  domainsConfig: StoreDomainsWorkspaceConfig;
  onUpdateDomains: (next: StoreDomainsWorkspaceConfig) => void;
  onNavigateToPlans?: () => void;
  planKey?: string;
}

function getDomainStatusMeta(estado: StoreDomainStatus): {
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

export const DominioConfigTab: React.FC<DominioConfigTabProps> = ({
  settings,
  domainsConfig,
  onUpdateDomains,
  onNavigateToPlans,
  planKey,
}) => {
  const perms = resolveStorePermissions(settings);
  const canManageDomains = perms.canEditStoreIdentity;

  const baseSlug = String(settings.username || '').trim().toLowerCase();

  // Subdomain state
  const [subdomainInput, setSubdomainInput] = useState<string>(
    domainsConfig.subdomain || baseSlug || ''
  );
  const [availability, setAvailability] = useState<SubdomainAvailabilityResult | null>(null);
  const [checkingAvailability, setCheckingAvailability] = useState<boolean>(false);
  const [savingSubdomain, setSavingSubdomain] = useState<boolean>(false);
  const availabilityReqIdRef = useRef(0);

  useEffect(() => {
    setSubdomainInput(domainsConfig.subdomain || baseSlug || '');
  }, [domainsConfig.subdomain, baseSlug]);

  const subdomainValidation = validarNombre(subdomainInput);
  const normalizedSubdomainInput = subdomainValidation.normalized;
  const savedSubdomain = String(domainsConfig.subdomain || '').trim().toLowerCase();
  const isSubdomainDirty = normalizedSubdomainInput !== savedSubdomain;

  useEffect(() => {
    const raw = subdomainInput.trim().toLowerCase();
    if (!raw || raw === savedSubdomain) {
      setAvailability(null);
      setCheckingAvailability(false);
      return;
    }

    const localCheck = validarNombre(raw);
    if (!localCheck.valid) {
      setAvailability({
        name: localCheck.normalized,
        valid: false,
        available: false,
        status: localCheck.reason === 'reserved' ? 'reserved' : 'invalid',
        message: localCheck.error || 'Nombre inválido.',
      });
      setCheckingAvailability(false);
      return;
    }

    const reqId = ++availabilityReqIdRef.current;
    setCheckingAvailability(true);
    const timer = window.setTimeout(async () => {
      const result = await checkSubdomainAvailability(raw, {
        currentStoreSlug: baseSlug,
        currentSubdomain: savedSubdomain,
        storeId: settings.id,
      });
      if (availabilityReqIdRef.current === reqId) {
        setAvailability(result);
        setCheckingAvailability(false);
      }
    }, 260);

    return () => {
      window.clearTimeout(timer);
    };
  }, [subdomainInput, baseSlug, savedSubdomain, settings.id]);

  // Plan entitlements: Subdominio -> Plan Comercial+, Dominio propio -> Plan Premium
  const activePlanKey =
    planKey ||
    (settings as any)?.subscription?.planKey ||
    (settings as any)?.subscription?.planConfigId ||
    'gratuito';
  const planAllowance = getCustomDomainPlanAllowance(activePlanKey);
  const hasSubdomainPlan = planAllowance.subdomainIncluded;
  const hasCustomDomainPlan = planAllowance.limit > 0;
  const customDomains = Array.isArray(domainsConfig.customDomains)
    ? domainsConfig.customDomains
    : [];

  const [subdomainPlanBlocked, setSubdomainPlanBlocked] = useState<boolean>(false);
  const [customDomainInput, setCustomDomainInput] = useState<string>('');
  const [customDomainError, setCustomDomainError] = useState<string | null>(null);
  const [verifyingDomainId, setVerifyingDomainId] = useState<string | null>(null);
  const [deleteTargetDomain, setDeleteTargetDomain] = useState<CustomDomainRecord | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const liveCustomDomainCheck = customDomainInput.trim()
    ? validarDominioPersonalizado(customDomainInput)
    : null;
  const showPlanBlockedError =
    !hasCustomDomainPlan &&
    Boolean(liveCustomDomainCheck?.valid || customDomainError === 'plan');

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

  const handleToggleSubdomain = (enabled: boolean) => {
    if (!canManageDomains) return;
    if (enabled && !hasSubdomainPlan) {
      setSubdomainPlanBlocked(true);
      return;
    }
    setSubdomainPlanBlocked(false);
    const nextName = savedSubdomain || normalizedSubdomainInput;
    if (enabled && !validarNombre(nextName).valid) {
      notifyAction('Ingresa un nombre válido primero.', 'error');
      return;
    }
    onUpdateDomains({
      ...domainsConfig,
      subdomainEnabled: enabled,
      subdomain: nextName,
      subdomainUpdatedAt: new Date().toISOString(),
    });
    notifyAction(
      enabled ? `${nextName}.${LIDINI_ROOT_DOMAIN} activado` : 'Subdominio desactivado',
      'success'
    );
  };

  const handleSaveSubdomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageDomains || savingSubdomain || !isSubdomainDirty) return;
    if (!hasSubdomainPlan) {
      setSubdomainPlanBlocked(true);
      return;
    }

    const check = validarNombre(subdomainInput);
    if (!check.valid) {
      notifyAction(check.error || 'Nombre inválido.', 'error');
      return;
    }

    setSavingSubdomain(true);
    try {
      const liveCheck = await checkSubdomainAvailability(check.normalized, {
        currentStoreSlug: baseSlug,
        currentSubdomain: savedSubdomain,
        storeId: settings.id,
      });
      setAvailability(liveCheck);
      if (!liveCheck.available) {
        notifyAction(liveCheck.message || 'No disponible.', 'error');
        return;
      }

      onUpdateDomains({
        ...domainsConfig,
        subdomain: check.normalized,
        subdomainUpdatedAt: new Date().toISOString(),
      });
      notifyAction(`${check.normalized}.${LIDINI_ROOT_DOMAIN} guardado`, 'success');
    } finally {
      setSavingSubdomain(false);
    }
  };

  const handleConnectCustomDomain = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageDomains) return;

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

    const created = createPendingCustomDomainRecord(check.normalized, DEFAULT_FALLBACK_ORIGIN);
    onUpdateDomains({
      ...domainsConfig,
      customDomains: [created, ...customDomains],
    });
    setCustomDomainInput('');
    setCustomDomainError(null);
    notifyAction(`${created.hostname} agregado`, 'success');
  };

  const handleVerifyCustomDomain = async (domain: CustomDomainRecord) => {
    if (!canManageDomains || verifyingDomainId) return;
    setVerifyingDomainId(domain.id);
    try {
      await new Promise((resolve) => window.setTimeout(resolve, 400));
      const nowIso = new Date().toISOString();
      onUpdateDomains({
        ...domainsConfig,
        customDomains: customDomains.map((d) =>
          d.id === domain.id ? { ...d, lastCheckedAt: nowIso, errorMensaje: null } : d
        ),
      });
      notifyAction('Verificación pendiente de conexión con Cloudflare.', 'info');
    } finally {
      setVerifyingDomainId(null);
    }
  };

  const handleConfirmDeleteDomain = () => {
    if (!deleteTargetDomain || !canManageDomains) return;
    const remaining = customDomains.filter((d) => d.id !== deleteTargetDomain.id);
    onUpdateDomains({
      ...domainsConfig,
      customDomains: remaining,
      canonicalRedirect: remaining.some((d) => d.estado === 'activo')
        ? domainsConfig.canonicalRedirect
        : false,
    });
    notifyAction('Dominio eliminado', 'success');
    setDeleteTargetDomain(null);
  };

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Subdominio */}
      <div className="bg-white rounded-2xl border border-slate-200/85 p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-[15.5px] font-bold text-slate-900">Subdominio</h2>
              {!hasSubdomainPlan && (
                <span className="text-[11.5px] font-medium text-slate-500">Solo Plan Comercial</span>
              )}
            </div>
            <p className="text-[12.5px] text-slate-500 font-mono mt-0.5">
              {(savedSubdomain || normalizedSubdomainInput || 'tienda')}.{LIDINI_ROOT_DOMAIN}
            </p>
          </div>
          <Switch
            checked={hasSubdomainPlan && domainsConfig.subdomainEnabled}
            disabled={!canManageDomains}
            aria-label="Activar subdominio"
            onCheckedChange={handleToggleSubdomain}
          />
        </div>

        <form onSubmit={handleSaveSubdomain} className="space-y-2">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <InputGroup className="flex-1 h-10 rounded-xl overflow-hidden border-slate-200 bg-white has-[[data-slot=input-group-control]:focus-visible]:border-slate-900 has-[[data-slot=input-group-control]:focus-visible]:ring-0 shadow-none">
              <InputGroupInput
                type="text"
                data-dirty-ignore
                disabled={!canManageDomains}
                value={subdomainInput}
                maxLength={30}
                onChange={(e) => {
                  setSubdomainInput(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                  if (subdomainPlanBlocked) setSubdomainPlanBlocked(false);
                }}
                placeholder="mi-tienda"
                className="h-full px-3 text-[13.5px] font-medium text-slate-900"
              />
              <InputGroupAddon align="inline-end" className="self-stretch bg-slate-50 px-3 border-l border-slate-200">
                <InputGroupText className="text-slate-500 text-xs font-medium select-none">
                  .{LIDINI_ROOT_DOMAIN}
                </InputGroupText>
              </InputGroupAddon>
            </InputGroup>

            <Button
              type="submit"
              disabled={
                !canManageDomains ||
                savingSubdomain ||
                !subdomainValidation.valid ||
                Boolean(availability && !availability.available) ||
                !isSubdomainDirty
              }
              className="h-10 px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[13px] font-semibold disabled:opacity-40 shrink-0"
            >
              {savingSubdomain ? 'Guardando...' : 'Guardar'}
            </Button>
          </div>

          {subdomainPlanBlocked && !hasSubdomainPlan ? (
            <p className="text-[12.5px] text-slate-500">
              Tu plan no incluye subdominio.{' '}
              {onNavigateToPlans && (
                <button
                  type="button"
                  onClick={onNavigateToPlans}
                  className="text-slate-900 font-medium underline underline-offset-2 hover:text-[#164e43] cursor-pointer"
                >
                  Ver planes
                </button>
              )}
            </p>
          ) : (
            (checkingAvailability || availability) && (
              <div className="flex items-center gap-1.5 text-[12px]">
                {checkingAvailability ? (
                  <>
                    <Spinner className="size-3.5 text-slate-400" />
                    <span className="text-slate-500">Verificando...</span>
                  </>
                ) : availability?.available ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="text-emerald-700">{availability.message}</span>
                  </>
                ) : (
                  <span className="text-rose-600">{availability?.message}</span>
                )}
              </div>
            )
          )}
        </form>
      </div>

      {/* Dominio propio */}
      <div className="bg-white rounded-2xl border border-slate-200/85 p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[15.5px] font-bold text-slate-900">Dominio propio</h2>
          <span className="text-[12px] font-medium text-slate-500">
            {hasCustomDomainPlan ? planAllowance.planLabel : 'Solo Plan Premium'}
          </span>
        </div>

        <form onSubmit={handleConnectCustomDomain} className="space-y-2">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <Input
              type="text"
              data-dirty-ignore
              disabled={!canManageDomains}
              value={customDomainInput}
              onChange={(e) => {
                setCustomDomainInput(e.target.value.toLowerCase());
                if (customDomainError) setCustomDomainError(null);
              }}
              placeholder="mitienda.com"
              className={`flex-1 h-10 rounded-xl bg-white text-[13.5px] text-slate-900 focus-visible:ring-0 ${
                showPlanBlockedError || (customDomainError && customDomainError !== 'plan')
                  ? 'border-rose-300 focus-visible:border-rose-400'
                  : 'border-slate-300 focus-visible:border-slate-900'
              }`}
            />
            <Button
              type="submit"
              disabled={!canManageDomains || !customDomainInput.trim()}
              className="h-10 px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[13px] font-semibold disabled:opacity-40 shrink-0"
            >
              Conectar
            </Button>
          </div>

          {showPlanBlockedError ? (
            <p className="text-[12.5px] text-slate-500">
              Tu plan no incluye dominio propio.{' '}
              {onNavigateToPlans && (
                <button
                  type="button"
                  onClick={onNavigateToPlans}
                  className="text-slate-900 font-medium underline underline-offset-2 hover:text-[#164e43] cursor-pointer"
                >
                  Ver planes
                </button>
              )}
            </p>
          ) : (
            customDomainError &&
            customDomainError !== 'plan' && (
              <p className="text-[12.5px] text-rose-600">{customDomainError}</p>
            )
          )}
        </form>

        {hasCustomDomainPlan && customDomains.length > 0 && (
          <div className="space-y-4 pt-1">
            {customDomains.map((domain) => {
              const statusMeta = getDomainStatusMeta(domain.estado);
              const StatusIcon = statusMeta.Icon;
              const isVerifying = verifyingDomainId === domain.id;

              return (
                <div
                  key={domain.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 space-y-3.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="text-[14.5px] font-bold text-slate-900 font-mono truncate">
                        {domain.hostname}
                      </span>
                      <Badge variant={statusMeta.variant} appearance="light" size="sm">
                        <StatusIcon className="w-3 h-3" />
                        <span>{statusMeta.label}</span>
                      </Badge>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!canManageDomains || isVerifying}
                        onClick={() => void handleVerifyCustomDomain(domain)}
                        className="h-8 px-3 rounded-lg bg-white text-[12px] font-semibold gap-1.5"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isVerifying ? 'animate-spin' : ''}`} />
                        <span>{isVerifying ? 'Verificando' : 'Verificar'}</span>
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!canManageDomains}
                        onClick={() => setDeleteTargetDomain(domain)}
                        className="h-8 px-3 rounded-lg bg-white text-rose-700 border-rose-200 hover:bg-rose-50 text-[12px] font-semibold gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Eliminar</span>
                      </Button>
                    </div>
                  </div>

                  {domain.estado === 'error' && domain.errorMensaje && (
                    <p className="text-[12px] text-rose-600">{domain.errorMensaje}</p>
                  )}

                  <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                    <table className="w-full text-left border-collapse text-[12px]">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600">
                          <th className="py-2 px-3 font-semibold w-[80px]">Tipo</th>
                          <th className="py-2 px-3 font-semibold">Nombre</th>
                          <th className="py-2 px-3 font-semibold">Valor</th>
                          <th className="py-2 px-3 font-semibold text-right w-[84px]" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {domain.verificacionDetalle.map((rec) => {
                          const copyValId = `${domain.id}-${rec.id}-val`;
                          const copyHostId = `${domain.id}-${rec.id}-host`;
                          return (
                            <tr key={rec.id}>
                              <td className="py-2 px-3 font-mono font-semibold text-slate-800">
                                {rec.type}
                              </td>
                              <td className="py-2 px-3">
                                <div className="flex items-center gap-1.5">
                                  <code className="font-mono text-slate-900 break-all">
                                    {rec.host}
                                  </code>
                                  <button
                                    type="button"
                                    aria-label={`Copiar ${rec.host}`}
                                    onClick={() => void handleCopy(rec.host, copyHostId)}
                                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
                                  >
                                    {copiedKey === copyHostId ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                              </td>
                              <td className="py-2 px-3">
                                <code className="font-mono text-slate-800 break-all">
                                  {rec.value}
                                </code>
                              </td>
                              <td className="py-2 px-3 text-right">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => void handleCopy(rec.value, copyValId)}
                                  className="h-7 px-2.5 rounded-md text-[11.5px] font-semibold text-slate-700 hover:text-slate-900 gap-1"
                                >
                                  {copiedKey === copyValId ? (
                                    <Check className="w-3 h-3 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                  <span>{copiedKey === copyValId ? 'Copiado' : 'Copiar'}</span>
                                </Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-4">
              <Label
                htmlFor="canonical-redirect-switch"
                className="text-[13px] font-medium text-slate-800 cursor-pointer"
              >
                Redirigir al dominio propio cuando esté activo
              </Label>
              <Switch
                id="canonical-redirect-switch"
                checked={domainsConfig.canonicalRedirect}
                disabled={!canManageDomains}
                onCheckedChange={(checked) => {
                  if (!canManageDomains) return;
                  onUpdateDomains({
                    ...domainsConfig,
                    canonicalRedirect: checked,
                  });
                }}
              />
            </div>
          </div>
        )}
      </div>

      <AlertDialog
        open={Boolean(deleteTargetDomain)}
        onOpenChange={(open) => {
          if (!open) setDeleteTargetDomain(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar dominio?</AlertDialogTitle>
            <AlertDialogDescription>
              Se desvinculará <strong className="font-mono text-slate-900">{deleteTargetDomain?.hostname}</strong> de tu tienda.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDeleteDomain}
              className="bg-rose-700 hover:bg-rose-800 text-white"
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

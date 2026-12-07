import type { PrismaClient } from '@prisma/client';
import { createDistributedCache, withDistributedLock } from '../../core';
import {
  classifyHost,
  LIDINI_ROOT_DOMAIN,
  normalizeHost,
  resolvePrimaryStoreLinkFromDomainRows,
  validarDominioPersonalizado,
  validarNombre,
} from '../../../lib/reserved';
import { publishStoreInvalidate, type StoreInvalidateScope } from '../../chatbot/chatbotRealtime';
import { invalidateStoreContextCache } from '../../chatbot/storeContext';
import {
  createCustomHostnameInCloudflare,
  deleteCustomHostnameFromCloudflare,
  findCustomHostnameByName,
  getCloudflareConfig,
  getCustomHostnameFromCloudflare,
  isCloudflareConfigured,
} from './cloudflareClient';
import {
  countCustomDomainsForStoreInRepo,
  createCustomDomainInRepo,
  deleteStoreDomainByIdInRepo,
  findActiveStoreByHostInRepo,
  findAnyStoreByUsernameInRepo,
  findStoreDomainByHostnameInRepo,
  findStoreDomainByIdInRepo,
  getStoreWithPlanForDomains,
  listPendingCustomDomainsInRepo,
  listStoreDomainsInRepo,
  listStoreIdsWithCustomDomainsInRepo,
  updateCanonicalRedirectInRepo,
  updateCustomDomainInRepo,
  upsertStoreSubdomainInRepo,
} from './domainsRepo';

export interface DomainDto {
  id: string;
  hostname: string;
  tipo: 'subdominio' | 'personalizado';
  cfCustomHostnameId: string | null;
  estado: 'pendiente' | 'activo' | 'error';
  sslEstado: 'pendiente' | 'activo' | 'error';
  verificacionDetalle: Array<{
    id: string;
    type: 'CNAME' | 'TXT';
    host: string;
    value: string;
    purpose: string;
  }>;
  errorMensaje: string | null;
  canonicalRedirect: boolean;
  creadoEn: string;
  verificadoEn: string | null;
  lastCheckedAt: string | null;
}

export interface StoreDomainsOverviewDto {
  subdomainEnabled: boolean;
  subdomain: string;
  canonicalRedirect: boolean;
  cnameTarget: string;
  fallbackOrigin: string;
  cloudflareConfigured: boolean;
  primaryUrl: string;
  primaryHost: string;
  primaryKind: 'custom_domain' | 'store_subdomain' | 'slug';
  customDomains: DomainDto[];
}

type HostLookupCacheValue =
  | { found: false }
  | {
      found: true;
      storeId: string;
      storeSlug: string;
      isAccountDisabled: boolean;
      tipo: 'subdominio' | 'personalizado';
      canonicalRedirect: boolean;
    };

const hostResolutionCache = createDistributedCache<HostLookupCacheValue>({
  namespace: 'domain_host_resolution',
  max: 2000,
  ttlMs: 30_000,
});

export function invalidateDomainHostCache(hostname?: string): void {
  if (!hostname) {
    hostResolutionCache.clear();
    return;
  }
  const clean = normalizeHost(hostname);
  if (clean) hostResolutionCache.invalidateAcrossInstances([clean]);
}

function formatDomainDto(row: any): DomainDto {
  return {
    id: String(row.id),
    hostname: String(row.hostname),
    tipo: row.tipo === 'subdominio' ? 'subdominio' : 'personalizado',
    cfCustomHostnameId: row.cfCustomHostnameId ? String(row.cfCustomHostnameId) : null,
    estado: row.estado === 'activo' || row.estado === 'error' ? row.estado : 'pendiente',
    sslEstado:
      row.sslEstado === 'activo' || row.sslEstado === 'error' ? row.sslEstado : 'pendiente',
    verificacionDetalle: Array.isArray(row.verificacionDetalle) ? row.verificacionDetalle : [],
    errorMensaje: row.errorMensaje ? String(row.errorMensaje) : null,
    canonicalRedirect: Boolean(row.canonicalRedirect),
    creadoEn: row.creadoEn instanceof Date ? row.creadoEn.toISOString() : String(row.creadoEn),
    verificadoEn:
      row.verificadoEn instanceof Date
        ? row.verificadoEn.toISOString()
        : row.verificadoEn
          ? String(row.verificadoEn)
          : null,
    lastCheckedAt:
      row.updatedAt instanceof Date ? row.updatedAt.toISOString() : row.updatedAt ? String(row.updatedAt) : null,
  };
}

function resolveStoreEntitlements(storeWithPlan: Awaited<ReturnType<typeof getStoreWithPlanForDomains>>) {
  const sub = storeWithPlan?.subscription;
  const isExpired =
    sub?.planExpiryDate != null && new Date(sub.planExpiryDate).getTime() < Date.now();
  const isCancelled = Boolean(sub?.isCancelled);
  const isActive = Boolean(sub && sub.planIsActive !== false && !isCancelled && !isExpired);
  const rawPlanKey = isActive
    ? String(sub?.planConfig?.planKey || sub?.planConfigId || 'gratuito')
        .trim()
        .toLowerCase()
    : 'gratuito';

  const dbCustomLimit = sub?.planConfig?.customDomainLimit;
  const hasDbCustomLimit = dbCustomLimit !== undefined && dbCustomLimit !== null;
  const isPremium =
    rawPlanKey.includes('premium') || rawPlanKey.includes('empresarial') || rawPlanKey.includes('enterprise');

  const resolvedLimit = hasDbCustomLimit ? Math.max(0, Number(dbCustomLimit) || 0) : isPremium ? 1 : 0;
  const customDomainLimit = isActive ? resolvedLimit : 0;
  const subdomainIncluded = true;

  return {
    planKey: rawPlanKey,
    subdomainIncluded,
    customDomainLimit,
  };
}

export async function enforceCustomDomainPlanEntitlementForStore(
  prisma: PrismaClient,
  storeId: string
): Promise<{ removedCount: number; removedHostnames: string[] }> {
  const [store, allDomains] = await Promise.all([
    getStoreWithPlanForDomains(prisma, storeId),
    listStoreDomainsInRepo(prisma, storeId),
  ]);
  const customRows = allDomains.filter((r) => r.tipo === 'personalizado');
  if (customRows.length === 0) {
    return { removedCount: 0, removedHostnames: [] };
  }

  const entitlements = resolveStoreEntitlements(store);
  const allowedLimit = Math.max(0, entitlements.customDomainLimit);
  if (customRows.length <= allowedLimit) {
    return { removedCount: 0, removedHostnames: [] };
  }

  const rowsToRemove = allowedLimit === 0 ? customRows : customRows.slice(allowedLimit);
  const removedHostnames: string[] = [];

  for (const row of rowsToRemove) {
    if (isCloudflareConfigured()) {
      let cfId = row.cfCustomHostnameId ? String(row.cfCustomHostnameId).trim() : '';
      if (!cfId && row.hostname) {
        const found = await findCustomHostnameByName(row.hostname).catch(() => null);
        if (found?.cfCustomHostnameId) {
          cfId = found.cfCustomHostnameId;
        }
      }
      if (cfId) {
        const cfDel = await deleteCustomHostnameFromCloudflare(cfId).catch((err) => ({
          ok: false,
          error: err?.message || 'Error eliminando hostname en Cloudflare',
        }));
        if (!cfDel.ok) {
          console.warn(
            `[Domains] No se pudo eliminar ${row.hostname} (${cfId}) de Cloudflare al bajar de plan:`,
            cfDel.error
          );
        }
      }
    }

    await deleteStoreDomainByIdInRepo(prisma, row.id).catch((err) => {
      console.warn(`[Domains] Error eliminando dominio ${row.hostname} de BD:`, err?.message || err);
    });
    invalidateDomainHostCache(row.hostname);
    removedHostnames.push(row.hostname);
  }

  if (removedHostnames.length > 0) {
    invalidateStoreContextCache(storeId);
    publishStoreInvalidate(storeId, ['core', 'settings']);
  }

  return {
    removedCount: removedHostnames.length,
    removedHostnames,
  };
}

export async function getStoreDomainsOverview(
  prisma: PrismaClient,
  storeId: string,
  storeUsername: string
): Promise<StoreDomainsOverviewDto> {
  let rows = await listStoreDomainsInRepo(prisma, storeId);
  if (rows.some((r) => r.tipo === 'personalizado')) {
    const enforced = await enforceCustomDomainPlanEntitlementForStore(prisma, storeId).catch(() => ({
      removedCount: 0,
      removedHostnames: [],
    }));
    if (enforced.removedCount > 0) {
      rows = await listStoreDomainsInRepo(prisma, storeId);
    }
  }
  const subRow = rows.find((r) => r.tipo === 'subdominio');
  const customRows = rows.filter((r) => r.tipo === 'personalizado');
  const cfConfig = getCloudflareConfig();
  const primary = resolvePrimaryStoreLinkFromDomainRows(storeUsername, rows, LIDINI_ROOT_DOMAIN);

  const subSlug = subRow?.hostname
    ? subRow.hostname.replace(new RegExp(`\\.${LIDINI_ROOT_DOMAIN}$`, 'i'), '')
    : storeUsername;

  return {
    subdomainEnabled: true,
    subdomain: String(subSlug || storeUsername || '').toLowerCase(),
    canonicalRedirect: customRows.some((r) => r.canonicalRedirect),
    cnameTarget: cfConfig.cnameTarget,
    fallbackOrigin: cfConfig.fallbackOrigin,
    cloudflareConfigured: cfConfig.configured,
    primaryUrl: primary.url,
    primaryHost: primary.displayHost,
    primaryKind: primary.kind,
    customDomains: customRows.map(formatDomainDto),
  };
}

export async function getPrimaryStoreUrlForStore(
  prisma: PrismaClient,
  storeId: string,
  storeUsername: string
) {
  const rows = await listStoreDomainsInRepo(prisma, storeId);
  return resolvePrimaryStoreLinkFromDomainRows(storeUsername, rows, LIDINI_ROOT_DOMAIN);
}

export async function setStoreSubdomain(
  prisma: PrismaClient,
  params: {
    storeId: string;
    enabled: boolean;
    requestedName?: string;
    isOwnerOrPlatformAdmin?: boolean;
    originClientId?: string | null;
    invalidateStoreLookupCache?: (
      keyOrId?: string,
      scopes?: StoreInvalidateScope[],
      extraAliases?: string[]
    ) => void;
  }
): Promise<
  | { ok: true; subdomainEnabled: boolean; subdomain: string; newUsername: string }
  | { ok: false; status: number; error: string }
> {
  const store = await getStoreWithPlanForDomains(prisma, params.storeId);
  if (!store || store.deletedAt) {
    return { ok: false, status: 404, error: 'Tienda no encontrada.' };
  }

  const candidateRaw = params.requestedName?.trim() ? params.requestedName : store.username;
  const nameCheck = validarNombre(candidateRaw);
  if (!nameCheck.valid) {
    return {
      ok: false,
      status: 400,
      error: nameCheck.error || 'Nombre de subdominio inválido.',
    };
  }

  const normalizedName = nameCheck.normalized;
  const isRenamingUsername = normalizedName !== store.username;
  if (isRenamingUsername && params.isOwnerOrPlatformAdmin === false) {
    return {
      ok: false,
      status: 403,
      error: 'Solo el propietario puede modificar el enlace o subdominio de la tienda.',
    };
  }

  const fullHostname = `${normalizedName}.${LIDINI_ROOT_DOMAIN}`;

  const [conflictingStore, existingDomain, existingRows] = await Promise.all([
    findAnyStoreByUsernameInRepo(prisma, normalizedName, store.id),
    findStoreDomainByHostnameInRepo(prisma, fullHostname),
    listStoreDomainsInRepo(prisma, store.id),
  ]);

  if (conflictingStore) {
    return {
      ok: false,
      status: 409,
      error: `El nombre "${normalizedName}" ya está en uso por otro negocio.`,
    };
  }

  if (existingDomain && existingDomain.storeId !== store.id) {
    return {
      ok: false,
      status: 409,
      error: `El subdominio ${fullHostname} ya está en uso por otro negocio.`,
    };
  }

  const prevSubHosts = existingRows
    .filter((r) => r.tipo === 'subdominio')
    .map((r) => r.hostname);

  try {
    await prisma.$transaction(async (tx) => {
      if (isRenamingUsername) {
        await tx.store.update({
          where: { id: store.id },
          data: { username: normalizedName },
        });
      }
      await upsertStoreSubdomainInRepo(tx, {
        storeId: store.id,
        hostname: fullHostname,
        enabled: params.enabled,
      });
    });
  } catch (e: any) {
    if (e?.code === 'P2002') {
      return {
        ok: false,
        status: 409,
        error: `El enlace o subdominio "${normalizedName}" ya está en uso por otro negocio.`,
      };
    }
    throw e;
  }

  for (const prevHost of prevSubHosts) {
    invalidateDomainHostCache(prevHost);
  }
  invalidateDomainHostCache(`${store.username}.${LIDINI_ROOT_DOMAIN}`);
  invalidateDomainHostCache(fullHostname);
  invalidateStoreContextCache(store.id);
  params.invalidateStoreLookupCache?.(store.id, ['core', 'settings'], [
    store.username,
    normalizedName,
  ]);
  publishStoreInvalidate(store.id, ['core', 'settings'], null, params.originClientId || null);

  return {
    ok: true,
    subdomainEnabled: params.enabled,
    subdomain: normalizedName,
    newUsername: normalizedName,
  };
}

export async function connectCustomDomain(
  prisma: PrismaClient,
  params: {
    storeId: string;
    rawHostname: string;
  }
): Promise<
  | { ok: true; domain: DomainDto }
  | { ok: false; status: number; error: string }
> {
  const store = await getStoreWithPlanForDomains(prisma, params.storeId);
  if (!store || store.deletedAt) {
    return { ok: false, status: 404, error: 'Tienda no encontrada.' };
  }

  const entitlements = resolveStoreEntitlements(store);
  if (entitlements.customDomainLimit <= 0) {
    return {
      ok: false,
      status: 403,
      error: 'Tu plan actual no incluye dominio propio. Disponible en Plan Premium.',
    };
  }

  const validation = validarDominioPersonalizado(params.rawHostname);
  if (!validation.valid) {
    return {
      ok: false,
      status: 400,
      error: validation.error || 'Dominio inválido.',
    };
  }

  const cleanHostname = validation.normalized;
  const [existingDomain, currentCount] = await Promise.all([
    findStoreDomainByHostnameInRepo(prisma, cleanHostname),
    countCustomDomainsForStoreInRepo(prisma, store.id),
  ]);

  if (existingDomain) {
    return {
      ok: false,
      status: 409,
      error:
        existingDomain.storeId === store.id
          ? 'Este dominio ya está agregado en tu tienda.'
          : 'Este dominio ya está conectado a otro negocio en Lidini.',
    };
  }

  if (currentCount >= entitlements.customDomainLimit) {
    return {
      ok: false,
      status: 403,
      error: 'Cada negocio solo puede conectar 1 dominio propio.',
    };
  }

  if (!isCloudflareConfigured()) {
    return {
      ok: false,
      status: 503,
      error:
        'Cloudflare for SaaS aún no está configurado en el servidor (falta CLOUDFLARE_API_TOKEN).',
    };
  }

  const cfRes = await createCustomHostnameInCloudflare(cleanHostname);
  if (!cfRes.ok) {
    return {
      ok: false,
      status: cfRes.status,
      error: cfRes.error,
    };
  }

  const created = await createCustomDomainInRepo(prisma, {
    storeId: store.id,
    hostname: cleanHostname,
    cfCustomHostnameId: cfRes.snapshot.cfCustomHostnameId,
    estado: cfRes.snapshot.estado,
    sslEstado: cfRes.snapshot.sslEstado,
    verificacionDetalle: cfRes.snapshot.verificacionDetalle,
    errorMensaje: cfRes.snapshot.errorMensaje,
    verificadoEn: cfRes.snapshot.verificadoEn,
  });

  invalidateDomainHostCache(cleanHostname);
  invalidateStoreContextCache(store.id);
  return { ok: true, domain: formatDomainDto(created) };
}

export async function verifyCustomDomain(
  prisma: PrismaClient,
  params: {
    storeId: string;
    domainId: string;
  }
): Promise<
  | { ok: true; domain: DomainDto }
  | { ok: false; status: number; error: string }
> {
  const existing = await findStoreDomainByIdInRepo(prisma, params.domainId, params.storeId);
  if (!existing || existing.tipo !== 'personalizado') {
    return { ok: false, status: 404, error: 'Dominio no encontrado.' };
  }

  if (!isCloudflareConfigured()) {
    return {
      ok: false,
      status: 503,
      error:
        'Cloudflare for SaaS aún no está configurado en el servidor (falta CLOUDFLARE_API_TOKEN).',
    };
  }

  let cfSnapshotRes = existing.cfCustomHostnameId
    ? await getCustomHostnameFromCloudflare(existing.cfCustomHostnameId)
    : null;

  if (!cfSnapshotRes || !cfSnapshotRes.ok) {
    const byName = await findCustomHostnameByName(existing.hostname);
    if (byName) {
      cfSnapshotRes = { ok: true, snapshot: byName };
    } else if (!existing.cfCustomHostnameId) {
      cfSnapshotRes = await createCustomHostnameInCloudflare(existing.hostname);
    }
  }

  if (!cfSnapshotRes || !cfSnapshotRes.ok) {
    return {
      ok: false,
      status: cfSnapshotRes?.status || 502,
      error: cfSnapshotRes?.error || 'No se pudo verificar el dominio en Cloudflare.',
    };
  }

  const snap = cfSnapshotRes.snapshot;
  const updated = await updateCustomDomainInRepo(prisma, existing.id, {
    cfCustomHostnameId: snap.cfCustomHostnameId,
    estado: snap.estado,
    sslEstado: snap.sslEstado,
    verificacionDetalle: snap.verificacionDetalle,
    errorMensaje: snap.errorMensaje,
    verificadoEn: snap.verificadoEn ?? existing.verificadoEn,
  });

  invalidateDomainHostCache(existing.hostname);
  invalidateStoreContextCache(params.storeId);
  return { ok: true, domain: formatDomainDto(updated) };
}

export async function removeCustomDomain(
  prisma: PrismaClient,
  params: {
    storeId: string;
    domainId: string;
  }
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const existing = await findStoreDomainByIdInRepo(prisma, params.domainId, params.storeId);
  if (!existing || existing.tipo !== 'personalizado') {
    return { ok: false, status: 404, error: 'Dominio no encontrado.' };
  }

  if (existing.cfCustomHostnameId && isCloudflareConfigured()) {
    const cfDel = await deleteCustomHostnameFromCloudflare(existing.cfCustomHostnameId);
    if (!cfDel.ok) {
      return {
        ok: false,
        status: 502,
        error: cfDel.error || 'No se pudo eliminar el dominio de Cloudflare.',
      };
    }
  }

  await deleteStoreDomainByIdInRepo(prisma, existing.id);
  invalidateDomainHostCache(existing.hostname);
  invalidateStoreContextCache(params.storeId);
  return { ok: true };
}

export async function setCanonicalRedirectForStore(
  prisma: PrismaClient,
  params: { storeId: string; canonicalRedirect: boolean }
): Promise<{ ok: true; canonicalRedirect: boolean }> {
  await updateCanonicalRedirectInRepo(prisma, params.storeId, params.canonicalRedirect);
  const rows = await listStoreDomainsInRepo(prisma, params.storeId);
  for (const r of rows) invalidateDomainHostCache(r.hostname);
  return { ok: true, canonicalRedirect: params.canonicalRedirect };
}

export async function resolveHostToStore(
  prisma: PrismaClient,
  rawHost: string
): Promise<
  | {
      kind: 'root' | 'reserved_subdomain' | 'invalid_subdomain';
      host: string;
      subdomain?: string;
    }
  | {
      kind: 'store_subdomain' | 'custom_domain';
      host: string;
      found: boolean;
      storeId?: string;
      storeSlug?: string;
      isAccountDisabled?: boolean;
      canonicalRedirect?: boolean;
    }
> {
  const normalized = normalizeHost(rawHost);
  const classified = classifyHost(normalized, LIDINI_ROOT_DOMAIN);

  if (
    classified.kind === 'root' ||
    classified.kind === 'reserved_subdomain' ||
    classified.kind === 'invalid_subdomain'
  ) {
    return classified;
  }

  const cached = await hostResolutionCache.get(normalized);
  if (cached) {
    if (!cached.found) {
      return { kind: classified.kind, host: normalized, found: false };
    }
    return {
      kind: classified.kind,
      host: normalized,
      found: true,
      storeId: cached.storeId,
      storeSlug: cached.storeSlug,
      isAccountDisabled: cached.isAccountDisabled,
      canonicalRedirect: cached.canonicalRedirect,
    };
  }

  const hit = await findActiveStoreByHostInRepo(prisma, normalized).catch(() => null);
  if (!hit) {
    await hostResolutionCache.set(normalized, { found: false }, 10_000);
    return { kind: classified.kind, host: normalized, found: false };
  }

  await hostResolutionCache.set(normalized, {
    found: true,
    storeId: hit.storeId,
    storeSlug: hit.storeSlug,
    isAccountDisabled: hit.isAccountDisabled,
    tipo: hit.tipo === 'subdominio' ? 'subdominio' : 'personalizado',
    canonicalRedirect: hit.canonicalRedirect,
  });

  return {
    kind: classified.kind,
    host: normalized,
    found: true,
    storeId: hit.storeId,
    storeSlug: hit.storeSlug,
    isAccountDisabled: hit.isAccountDisabled,
    canonicalRedirect: hit.canonicalRedirect,
  };
}

export async function ensureAllStoreSubdomainsActive(prisma: PrismaClient): Promise<{
  totalStores: number;
  createdOrUpdated: number;
}> {
  const stores = await prisma.store.findMany({
    where: { deletedAt: null },
    select: {
      id: true,
      username: true,
      domains: {
        where: { tipo: 'subdominio' },
        select: { id: true, hostname: true, estado: true, sslEstado: true },
      },
    },
  });

  let createdOrUpdated = 0;
  for (const store of stores) {
    const check = validarNombre(store.username);
    if (!check.valid) continue;
    const expectedHostname = `${check.normalized}.${LIDINI_ROOT_DOMAIN}`;
    const existingSub = store.domains[0];

    if (
      existingSub &&
      existingSub.hostname === expectedHostname &&
      existingSub.estado === 'activo' &&
      existingSub.sslEstado === 'activo'
    ) {
      continue;
    }

    const hostnameOwner = await findStoreDomainByHostnameInRepo(prisma, expectedHostname);
    if (hostnameOwner && hostnameOwner.storeId !== store.id) {
      continue;
    }

    await upsertStoreSubdomainInRepo(prisma, {
      storeId: store.id,
      hostname: expectedHostname,
      enabled: true,
    });
    if (existingSub?.hostname) invalidateDomainHostCache(existingSub.hostname);
    invalidateDomainHostCache(expectedHostname);
    invalidateStoreContextCache(store.id);
    createdOrUpdated += 1;
  }

  return {
    totalStores: stores.length,
    createdOrUpdated,
  };
}

export function startCustomDomainVerificationMonitor(prisma: PrismaClient): () => void {
  let running = false;
  const intervalMs = 120_000;

  void withDistributedLock('cron:domains_subdomains_boot', 60_000, () =>
    ensureAllStoreSubdomainsActive(prisma)
  ).catch((err) => {
    console.warn('[Domains] ensureAllStoreSubdomainsActive failed:', err?.message || err);
  });

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await withDistributedLock('cron:domains_verify', 110_000, async () => {
        const storeIdsWithCustom = await listStoreIdsWithCustomDomainsInRepo(prisma);
        for (const sid of storeIdsWithCustom) {
          await enforceCustomDomainPlanEntitlementForStore(prisma, sid).catch(() => {});
        }
        if (isCloudflareConfigured()) {
          const pending = await listPendingCustomDomainsInRepo(prisma, 15);
          for (const dom of pending) {
            await verifyCustomDomain(prisma, {
              storeId: dom.storeId,
              domainId: dom.id,
            }).catch(() => {});
          }
        }
      });
    } catch {
      // ignore transient monitor errors
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => void tick(), intervalMs);
  if (typeof timer.unref === 'function') timer.unref();

  return () => clearInterval(timer);
}

import type { PrismaClient, StoreDomainSslStatus, StoreDomainStatus } from '@prisma/client';
import { classifyHost, LIDINI_ROOT_DOMAIN } from '../../../lib/reserved';

export async function getStoreWithPlanForDomains(prisma: PrismaClient, storeId: string) {
  return prisma.store.findUnique({
    where: { id: storeId },
    select: {
      id: true,
      username: true,
      deletedAt: true,
      subscription: {
        select: {
          planConfigId: true,
          planIsActive: true,
          planExpiryDate: true,
          planConfig: {
            select: {
              planKey: true,
              name: true,
              customDomainLimit: true,
            },
          },
        },
      },
    },
  });
}

export async function listStoreDomainsInRepo(prisma: PrismaClient, storeId: string) {
  return prisma.storeDomain.findMany({
    where: { storeId },
    orderBy: { creadoEn: 'desc' },
  });
}

export async function findStoreSubdomainInRepo(prisma: PrismaClient, storeId: string) {
  return prisma.storeDomain.findFirst({
    where: { storeId, tipo: 'subdominio' },
    orderBy: { creadoEn: 'desc' },
  });
}

export async function findStoreDomainByHostnameInRepo(prisma: PrismaClient, hostname: string) {
  return prisma.storeDomain.findUnique({
    where: { hostname: hostname.trim().toLowerCase() },
  });
}

export async function findStoreDomainByIdInRepo(
  prisma: PrismaClient,
  domainId: string,
  storeId: string
) {
  return prisma.storeDomain.findFirst({
    where: { id: domainId, storeId },
  });
}

export async function findConflictingStoreByUsernameInRepo(
  prisma: PrismaClient,
  username: string,
  excludeStoreId: string
) {
  return prisma.store.findFirst({
    where: {
      username: username.trim().toLowerCase(),
      id: { not: excludeStoreId },
      deletedAt: null,
    },
    select: { id: true },
  });
}

export async function upsertStoreSubdomainInRepo(
  prisma: PrismaClient,
  params: {
    storeId: string;
    hostname: string;
    enabled: boolean;
  }
) {
  const existing = await prisma.storeDomain.findFirst({
    where: { storeId: params.storeId, tipo: 'subdominio' },
    select: { id: true },
  });

  if (existing) {
    return prisma.storeDomain.update({
      where: { id: existing.id },
      data: {
        hostname: params.hostname,
        estado: params.enabled ? 'activo' : 'pendiente',
        sslEstado: params.enabled ? 'activo' : 'pendiente',
        verificadoEn: params.enabled ? new Date() : null,
      },
    });
  }

  return prisma.storeDomain.create({
    data: {
      storeId: params.storeId,
      tipo: 'subdominio',
      hostname: params.hostname,
      estado: params.enabled ? 'activo' : 'pendiente',
      sslEstado: params.enabled ? 'activo' : 'pendiente',
      verificadoEn: params.enabled ? new Date() : null,
    },
  });
}

export async function countCustomDomainsForStoreInRepo(prisma: PrismaClient, storeId: string) {
  return prisma.storeDomain.count({
    where: { storeId, tipo: 'personalizado' },
  });
}

export async function createCustomDomainInRepo(
  prisma: PrismaClient,
  data: {
    storeId: string;
    hostname: string;
    cfCustomHostnameId: string;
    estado: StoreDomainStatus;
    sslEstado: StoreDomainSslStatus;
    verificacionDetalle: any;
    errorMensaje: string | null;
    verificadoEn: Date | null;
  }
) {
  return prisma.storeDomain.create({
    data: {
      storeId: data.storeId,
      tipo: 'personalizado',
      hostname: data.hostname,
      cfCustomHostnameId: data.cfCustomHostnameId,
      estado: data.estado,
      sslEstado: data.sslEstado,
      verificacionDetalle: data.verificacionDetalle,
      errorMensaje: data.errorMensaje,
      verificadoEn: data.verificadoEn,
    },
  });
}

export async function updateCustomDomainInRepo(
  prisma: PrismaClient,
  domainId: string,
  data: {
    cfCustomHostnameId?: string;
    estado: StoreDomainStatus;
    sslEstado: StoreDomainSslStatus;
    verificacionDetalle: any;
    errorMensaje: string | null;
    verificadoEn: Date | null;
  }
) {
  return prisma.storeDomain.update({
    where: { id: domainId },
    data: {
      ...(data.cfCustomHostnameId ? { cfCustomHostnameId: data.cfCustomHostnameId } : {}),
      estado: data.estado,
      sslEstado: data.sslEstado,
      verificacionDetalle: data.verificacionDetalle,
      errorMensaje: data.errorMensaje,
      verificadoEn: data.verificadoEn,
    },
  });
}

export async function deleteStoreDomainByIdInRepo(prisma: PrismaClient, domainId: string) {
  return prisma.storeDomain.delete({
    where: { id: domainId },
  });
}

export async function updateCanonicalRedirectInRepo(
  prisma: PrismaClient,
  storeId: string,
  canonicalRedirect: boolean
) {
  return prisma.storeDomain.updateMany({
    where: { storeId, tipo: 'personalizado' },
    data: { canonicalRedirect },
  });
}

export async function listPendingCustomDomainsInRepo(prisma: PrismaClient, limit = 15) {
  return prisma.storeDomain.findMany({
    where: {
      tipo: 'personalizado',
      estado: 'pendiente',
    },
    orderBy: { updatedAt: 'asc' },
    take: limit,
  });
}

export async function findActiveStoreByHostInRepo(prisma: PrismaClient, normalizedHost: string) {
  const domainRow = await prisma.storeDomain.findFirst({
    where: {
      hostname: normalizedHost,
      estado: 'activo',
      store: { deletedAt: null },
    },
    select: {
      tipo: true,
      canonicalRedirect: true,
      store: {
        select: {
          id: true,
          username: true,
          isDisabled: true,
        },
      },
    },
  });

  if (domainRow?.store) {
    return {
      storeId: domainRow.store.id,
      storeSlug: domainRow.store.username,
      isAccountDisabled: Boolean(domainRow.store.isDisabled),
      tipo: domainRow.tipo,
      canonicalRedirect: Boolean(domainRow.canonicalRedirect),
    };
  }

  const classified = classifyHost(normalizedHost, LIDINI_ROOT_DOMAIN);
  if (classified.kind === 'store_subdomain' && classified.subdomain) {
    const store = await prisma.store.findFirst({
      where: {
        username: classified.subdomain,
        deletedAt: null,
        domains: {
          none: {
            tipo: 'subdominio',
          },
        },
      },
      select: {
        id: true,
        username: true,
        isDisabled: true,
      },
    });
    if (store) {
      return {
        storeId: store.id,
        storeSlug: store.username,
        isAccountDisabled: Boolean(store.isDisabled),
        tipo: 'subdominio' as const,
        canonicalRedirect: false,
      };
    }
  }

  return null;
}

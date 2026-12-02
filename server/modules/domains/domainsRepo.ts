import type { Prisma, PrismaClient, StoreDomainSslStatus, StoreDomainStatus } from '@prisma/client';
import { classifyHost, LIDINI_ROOT_DOMAIN } from '../../../lib/reserved';

type DbClient = PrismaClient | Prisma.TransactionClient;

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
          isCancelled: true,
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

export async function findStoreDomainByHostnameInRepo(prisma: DbClient, hostname: string) {
  return prisma.storeDomain.findUnique({
    where: { hostname: hostname.trim().toLowerCase() },
  });
}

export async function findStoreDomainByIdInRepo(
  prisma: DbClient,
  domainId: string,
  storeId: string
) {
  return prisma.storeDomain.findFirst({
    where: { id: domainId, storeId },
  });
}

export async function findAnyStoreByUsernameInRepo(
  prisma: DbClient,
  username: string,
  excludeStoreId: string
) {
  return prisma.store.findFirst({
    where: {
      username: username.trim().toLowerCase(),
      id: { not: excludeStoreId },
    },
    select: { id: true, deletedAt: true },
  });
}

export async function findConflictingStoreByUsernameInRepo(
  prisma: DbClient,
  username: string,
  excludeStoreId: string
) {
  return findAnyStoreByUsernameInRepo(prisma, username, excludeStoreId);
}

export async function upsertStoreSubdomainInRepo(
  prisma: DbClient,
  params: {
    storeId: string;
    hostname: string;
    enabled: boolean;
  }
) {
  const cleanHost = params.hostname.trim().toLowerCase();
  const existingRows = await prisma.storeDomain.findMany({
    where: { storeId: params.storeId, tipo: 'subdominio' },
    orderBy: { creadoEn: 'desc' },
    select: { id: true, hostname: true },
  });

  const targetRow = existingRows.find((r) => r.hostname === cleanHost) || existingRows[0];
  const staleDuplicateIds = existingRows
    .filter((r) => !targetRow || r.id !== targetRow.id)
    .map((r) => r.id);

  if (staleDuplicateIds.length > 0) {
    await prisma.storeDomain.deleteMany({
      where: { id: { in: staleDuplicateIds } },
    });
  }

  if (targetRow) {
    return prisma.storeDomain.update({
      where: { id: targetRow.id },
      data: {
        hostname: cleanHost,
        estado: params.enabled ? 'activo' : 'pendiente',
        sslEstado: params.enabled ? 'activo' : 'pendiente',
        errorMensaje: null,
        verificadoEn: params.enabled ? new Date() : null,
      },
    });
  }

  return prisma.storeDomain.create({
    data: {
      storeId: params.storeId,
      tipo: 'subdominio',
      hostname: cleanHost,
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

export async function listStoreIdsWithCustomDomainsInRepo(prisma: PrismaClient): Promise<string[]> {
  const rows = await prisma.storeDomain.findMany({
    where: { tipo: 'personalizado' },
    select: { storeId: true },
    distinct: ['storeId'],
  });
  return rows.map((r) => r.storeId);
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
    const isStaleSubdomainRow =
      domainRow.tipo === 'subdominio' &&
      `${String(domainRow.store.username || '').trim().toLowerCase()}.${LIDINI_ROOT_DOMAIN}` !==
        normalizedHost;

    if (!isStaleSubdomainRow) {
      return {
        storeId: domainRow.store.id,
        storeSlug: domainRow.store.username,
        isAccountDisabled: Boolean(domainRow.store.isDisabled),
        tipo: domainRow.tipo,
        canonicalRedirect: Boolean(domainRow.canonicalRedirect),
      };
    }
  }

  const classified = classifyHost(normalizedHost, LIDINI_ROOT_DOMAIN);
  if (classified.kind === 'store_subdomain' && classified.subdomain) {
    const store = await prisma.store.findFirst({
      where: {
        username: classified.subdomain,
        deletedAt: null,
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

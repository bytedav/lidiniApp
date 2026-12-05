import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { measureDb } from '../../core';

export async function findSecretApiKeyInRepo(prisma: PrismaClient, keyHash: string) {
  return measureDb('mcpRepo.findSecretApiKey', () =>
    prisma.storeApiKey.findFirst({
      where: {
        keyType: 'secret',
        active: true,
        keyHash,
      },
      select: {
        id: true,
        storeId: true,
        name: true,
        prefix: true,
        lastUsedAt: true,
        store: {
          select: {
            id: true,
            username: true,
            userId: true,
            businessName: true,
            currency: true,
            country: true,
            isDisabled: true,
            deletedAt: true,
            suspensionReason: true,
            moduleMayoristas: true,
          },
        },
      },
    })
  );
}

export async function touchSecretApiKeyLastUsedInRepo(prisma: PrismaClient, keyId: string) {
  await prisma.storeApiKey
    .update({
      where: { id: keyId },
      data: { lastUsedAt: new Date() },
    })
    .catch(() => {});
}

export async function getStoreOverviewForMcpInRepo(prisma: PrismaClient, storeId: string) {
  return measureDb('mcpRepo.getStoreOverview', () =>
    prisma.store.findUnique({
      where: { id: storeId },
      select: {
        id: true,
        username: true,
        businessName: true,
        description: true,
        category: true,
        country: true,
        currency: true,
        hideDecimals: true,
        whatsappNumber: true,
        address: true,
        primaryColor: true,
        isDarkMode: true,
        hasBusinessHours: true,
        businessHoursTimezone: true,
        minOrderGeneral: true,
        minOrderPickup: true,
        minOrderDelivery: true,
        moduleMayoristas: true,
        shippingZones: {
          where: { isActive: true },
          orderBy: { sortOrder: 'asc' },
          select: {
            id: true,
            name: true,
            regions: true,
            deliveryTypes: {
              where: { isReady: true },
              orderBy: { sortOrder: 'asc' },
              select: {
                id: true,
                template: true,
                customName: true,
                costMode: true,
                fixedCost: true,
                minCost: true,
                maxCost: true,
                freeShippingFrom: true,
                carrierReference: true,
                pickupPointName: true,
                pickupAddress: true,
              },
            },
          },
        },
        paymentConfig: {
          select: {
            onlinePaymentEnabled: true,
            mercadoPagoConnected: true,
            paymentTiming: true,
            qrAttachmentEnabled: true,
            manualMethods: {
              where: { isActive: true },
              orderBy: { sortOrder: 'asc' },
              select: {
                id: true,
                name: true,
                category: true,
                instructions: true,
                qrAttachmentEnabled: true,
              },
            },
          },
        },
        domains: {
          orderBy: { creadoEn: 'asc' },
          select: {
            id: true,
            tipo: true,
            hostname: true,
            estado: true,
            sslEstado: true,
            canonicalRedirect: true,
          },
        },
      },
    })
  );
}

export async function listProductsAndCategoriesForMcpInRepo(
  prisma: PrismaClient,
  storeId: string,
  opts: {
    search?: string;
    category?: string;
    brand?: string;
    includeUnavailable?: boolean;
    limit?: number;
  }
) {
  return measureDb('mcpRepo.listProductsAndCategories', async () => {
    const cleanSearch = (opts.search || '').trim();
    const cleanCategory = (opts.category || '').trim();
    const cleanBrand = (opts.brand || '').trim();
    const limit = Math.min(200, Math.max(1, opts.limit || 100));

    const whereClauses: Record<string, any>[] = [
      { storeId },
      { isArchived: false },
      { productType: { not: 'Oculto:' } },
    ];
    if (!opts.includeUnavailable) {
      whereClauses.push({ isAvailable: true });
    }
    if (cleanCategory) {
      whereClauses.push({
        OR: [
          { categoryId: cleanCategory },
          { category: { name: { equals: cleanCategory, mode: 'insensitive' } } },
          {
            productCategories: {
              some: {
                OR: [
                  { categoryId: cleanCategory },
                  { category: { name: { equals: cleanCategory, mode: 'insensitive' } } },
                ],
              },
            },
          },
        ],
      });
    }
    if (cleanBrand) {
      whereClauses.push({
        OR: [
          { brandId: cleanBrand },
          { brand: { name: { equals: cleanBrand, mode: 'insensitive' } } },
        ],
      });
    }
    if (cleanSearch) {
      whereClauses.push({
        OR: [
          { name: { contains: cleanSearch, mode: 'insensitive' } },
          { description: { contains: cleanSearch, mode: 'insensitive' } },
          { sku: { contains: cleanSearch, mode: 'insensitive' } },
          { brand: { name: { contains: cleanSearch, mode: 'insensitive' } } },
        ],
      });
    }

    const [categories, brands, products] = await Promise.all([
      prisma.category.findMany({
        where: { storeId },
        orderBy: { sortOrder: 'asc' },
        select: {
          id: true,
          name: true,
          sortOrder: true,
          isVisible: true,
        },
      }),
      prisma.brand.findMany({
        where: { storeId },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          name: true,
          sortOrder: true,
          isVisible: true,
          imageUrl: true,
        },
      }),
      prisma.product.findMany({
        where: { AND: whereClauses },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        take: limit,
        select: {
          id: true,
          name: true,
          description: true,
          price: true,
          previousPrice: true,
          sku: true,
          productType: true,
          isAvailable: true,
          isFeatured: true,
          manageStock: true,
          stockQuantity: true,
          hasStock: true,
          images: true,
          wholesaleMinQuantity: true,
          wholesaleStepQuantity: true,
          wholesaleSumVariants: true,
          category: { select: { id: true, name: true } },
          brandId: true,
          brand: { select: { id: true, name: true, imageUrl: true } },
          variants: {
            orderBy: { sortOrder: 'asc' },
            select: {
              id: true,
              title: true,
              isRequired: true,
              selectionType: true,
              minSelections: true,
              maxSelections: true,
              options: {
                where: { visible: true },
                orderBy: { sortOrder: 'asc' },
                select: {
                  id: true,
                  name: true,
                  price: true,
                  hasStock: true,
                  stockQuantity: true,
                  manageStock: true,
                  imageUrl: true,
                  images: true,
                },
              },
            },
          },
          skus: {
            where: { visible: true },
            orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            select: {
              id: true,
              combinationKey: true,
              optionIds: true,
              label: true,
              price: true,
              hasStock: true,
              manageStock: true,
              stockQuantity: true,
              sku: true,
              visible: true,
              imageUrl: true,
              images: true,
              wholesaleTiers: {
                orderBy: [{ minQuantity: 'asc' }, { sortOrder: 'asc' }],
                select: {
                  id: true,
                  minQuantity: true,
                  discountType: true,
                  unitPrice: true,
                  discountPercent: true,
                },
              },
            },
          },
          wholesaleTiers: {
            orderBy: [{ minQuantity: 'asc' }, { sortOrder: 'asc' }],
            select: {
              id: true,
              minQuantity: true,
              discountType: true,
              unitPrice: true,
              discountPercent: true,
            },
          },
        },
      }),
    ]);

    return { categories, brands, products };
  });
}

export async function getOrCreatePublishableKeyInRepo(
  prisma: PrismaClient,
  storeId: string,
  params: {
    name?: string;
    normalizedOrigins: string[];
  }
) {
  return measureDb('mcpRepo.getOrCreatePublishableKey', () =>
    prisma.$transaction(async (tx) => {
      const existing = await tx.storeApiKey.findFirst({
        where: {
          storeId,
          keyType: 'publishable',
          active: true,
        },
        orderBy: { createdAt: 'asc' },
      });

      if (existing) {
        const mergedOrigins = Array.from(
          new Set([...(existing.allowedOrigins || []), ...params.normalizedOrigins])
        ).slice(0, 30);

        let updated = existing;
        let rawKey = existing.publicKey || '';
        const needsNewRaw = !rawKey.startsWith('pk_live_');
        const originsChanged =
          mergedOrigins.length !== (existing.allowedOrigins || []).length ||
          mergedOrigins.some((o, idx) => o !== (existing.allowedOrigins || [])[idx]);

        if (needsNewRaw || originsChanged) {
          if (needsNewRaw) {
            rawKey = `pk_live_${crypto.randomBytes(18).toString('hex')}`;
          }
          const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
          updated = await tx.storeApiKey.update({
            where: { id: existing.id },
            data: {
              ...(needsNewRaw
                ? {
                    publicKey: rawKey,
                    keyHash,
                    secretPreview: `${rawKey.slice(0, 12)}...${rawKey.slice(-4)}`,
                    prefix: 'pk_live_',
                  }
                : {}),
              allowedOrigins: mergedOrigins,
            },
          });
        }

        return {
          created: false,
          mutated: needsNewRaw || originsChanged,
          key: {
            id: updated.id,
            name: updated.name,
            publishableKey: updated.publicKey || rawKey,
            allowedOrigins: updated.allowedOrigins || [],
            scope: updated.scope,
            createdAt: updated.createdAt,
          },
        };
      }

      const rawKey = `pk_live_${crypto.randomBytes(18).toString('hex')}`;
      const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
      const created = await tx.storeApiKey.create({
        data: {
          storeId,
          keyType: 'publishable',
          name: params.name?.trim() || 'Storefront Web (MCP)',
          prefix: 'pk_live_',
          secretPreview: `${rawKey.slice(0, 12)}...${rawKey.slice(-4)}`,
          publicKey: rawKey,
          keyHash,
          allowedOrigins: params.normalizedOrigins.slice(0, 30),
          scope: 'Storefront público',
          active: true,
        },
      });

      return {
        created: true,
        mutated: true,
        key: {
          id: created.id,
          name: created.name,
          publishableKey: created.publicKey || rawKey,
          allowedOrigins: created.allowedOrigins || [],
          scope: created.scope,
          createdAt: created.createdAt,
        },
      };
    })
  );
}

export interface McpManageableStoreSummary {
  id: string;
  username: string;
  businessName: string;
  category: string;
  logoUrl: string | null;
  currency: string;
  accessRole: 'Propietario' | 'Admin' | 'Superadmin';
}

export async function listManageableStoresForUserInRepo(
  prisma: PrismaClient,
  params: {
    userId: string;
    dbUserId?: string | null;
    cleanEmail: string;
    isAdmin: boolean;
  }
): Promise<McpManageableStoreSummary[]> {
  return measureDb('mcpRepo.listManageableStoresForUser', async () => {
    const userIds = Array.from(
      new Set([params.userId, params.dbUserId || ''].map((v) => v.trim()).filter(Boolean))
    );
    const cleanEmail = params.cleanEmail.trim().toLowerCase();

    const ownerOr: any[] = userIds.map((id) => ({ userId: id }));
    if (cleanEmail) {
      ownerOr.push({ emailNormalized: cleanEmail });
      ownerOr.push({ email: { equals: cleanEmail, mode: 'insensitive' } });
    }

    const memberOr: any[] = userIds.map((id) => ({ userId: id }));
    if (cleanEmail) {
      memberOr.push({ email: { equals: cleanEmail, mode: 'insensitive' } });
    }

    const [ownedStores, memberRows] = await Promise.all([
      ownerOr.length > 0
        ? prisma.store.findMany({
            where: {
              deletedAt: null,
              isDisabled: false,
              OR: ownerOr,
            },
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              username: true,
              businessName: true,
              category: true,
              logoUrl: true,
              currency: true,
            },
          })
        : Promise.resolve([]),
      memberOr.length > 0
        ? prisma.storeMember.findMany({
            where: {
              status: { equals: 'active', mode: 'insensitive' },
              role: { equals: 'Admin', mode: 'insensitive' },
              store: { deletedAt: null, isDisabled: false },
              OR: memberOr,
            },
            orderBy: { createdAt: 'asc' },
            select: {
              store: {
                select: {
                  id: true,
                  username: true,
                  businessName: true,
                  category: true,
                  logoUrl: true,
                  currency: true,
                },
              },
            },
          })
        : Promise.resolve([]),
    ]);

    const byId = new Map<string, McpManageableStoreSummary>();
    for (const s of ownedStores) {
      byId.set(s.id, {
        id: s.id,
        username: s.username,
        businessName: s.businessName,
        category: s.category,
        logoUrl: s.logoUrl,
        currency: s.currency,
        accessRole: 'Propietario',
      });
    }
    for (const row of memberRows) {
      const s = row.store;
      if (s && !byId.has(s.id)) {
        byId.set(s.id, {
          id: s.id,
          username: s.username,
          businessName: s.businessName,
          category: s.category,
          logoUrl: s.logoUrl,
          currency: s.currency,
          accessRole: 'Admin',
        });
      }
    }

    if (byId.size === 0 && params.isAdmin) {
      const adminFallback = await prisma.store.findMany({
        where: { deletedAt: null, isDisabled: false },
        orderBy: { createdAt: 'asc' },
        take: 25,
        select: {
          id: true,
          username: true,
          businessName: true,
          category: true,
          logoUrl: true,
          currency: true,
        },
      });
      for (const s of adminFallback) {
        byId.set(s.id, {
          id: s.id,
          username: s.username,
          businessName: s.businessName,
          category: s.category,
          logoUrl: s.logoUrl,
          currency: s.currency,
          accessRole: 'Superadmin',
        });
      }
    }

    return Array.from(byId.values());
  });
}

export async function verifyUserStoreAccessForMcpTokenInRepo(
  prisma: PrismaClient,
  params: { userId: string; storeId: string }
) {
  return measureDb('mcpRepo.verifyUserStoreAccessForMcpToken', async () => {
    const [user, store] = await Promise.all([
      prisma.user.findUnique({
        where: { id: params.userId },
        select: { id: true, email: true, role: true, isActive: true },
      }),
      prisma.store.findUnique({
        where: { id: params.storeId },
        select: {
          id: true,
          username: true,
          userId: true,
          email: true,
          emailNormalized: true,
          businessName: true,
          currency: true,
          country: true,
          isDisabled: true,
          deletedAt: true,
          moduleMayoristas: true,
        },
      }),
    ]);

    if (!user || !user.isActive) {
      return { ok: false as const, status: 401, error: 'La cuenta de usuario ya no está activa.' };
    }
    if (!store || store.deletedAt) {
      return { ok: false as const, status: 404, error: 'Tienda no encontrada o eliminada.' };
    }
    if (store.isDisabled) {
      return { ok: false as const, status: 403, error: 'La tienda se encuentra suspendida.' };
    }

    const isPlatformAdmin = user.role === 'admin' || user.role === 'superadmin';
    const cleanEmail = String(user.email || '').trim().toLowerCase();
    const isOwner =
      store.userId === user.id ||
      (cleanEmail &&
        (String(store.emailNormalized || '').toLowerCase() === cleanEmail ||
          String(store.email || '').toLowerCase() === cleanEmail));

    let isAdminMember = false;
    if (!isPlatformAdmin && !isOwner) {
      const memberOr: any[] = [{ userId: user.id }];
      if (cleanEmail) {
        memberOr.push({ email: { equals: cleanEmail, mode: 'insensitive' } });
      }
      const member = await prisma.storeMember.findFirst({
        where: {
          storeId: store.id,
          status: { equals: 'active', mode: 'insensitive' },
          role: { equals: 'Admin', mode: 'insensitive' },
          OR: memberOr,
        },
        select: { id: true },
      });
      isAdminMember = Boolean(member);
    }

    if (!isPlatformAdmin && !isOwner && !isAdminMember) {
      return {
        ok: false as const,
        status: 403,
        error: 'El usuario ya no tiene permisos de administración sobre esta tienda.',
      };
    }

    return {
      ok: true as const,
      store: {
        id: store.id,
        username: store.username,
        businessName: store.businessName,
        currency: store.currency,
        country: store.country,
        moduleMayoristas: Boolean(store.moduleMayoristas),
      },
    };
  });
}


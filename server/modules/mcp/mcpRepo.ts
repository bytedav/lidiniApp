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
    includeUnavailable?: boolean;
    limit?: number;
  }
) {
  return measureDb('mcpRepo.listProductsAndCategories', async () => {
    const cleanSearch = (opts.search || '').trim();
    const cleanCategory = (opts.category || '').trim();
    const limit = Math.min(200, Math.max(1, opts.limit || 100));

    const [categories, products] = await Promise.all([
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
      prisma.product.findMany({
        where: {
          storeId,
          isArchived: false,
          productType: { not: 'Oculto:' },
          ...(opts.includeUnavailable ? {} : { isAvailable: true }),
          ...(cleanCategory
            ? { category: { name: { equals: cleanCategory, mode: 'insensitive' } } }
            : {}),
          ...(cleanSearch
            ? {
                OR: [
                  { name: { contains: cleanSearch, mode: 'insensitive' } },
                  { description: { contains: cleanSearch, mode: 'insensitive' } },
                  { sku: { contains: cleanSearch, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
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
          wholesaleSumVariants: true,
          category: { select: { id: true, name: true } },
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
                },
              },
            },
          },
          wholesaleTiers: {
            orderBy: [{ minQuantity: 'asc' }, { sortOrder: 'asc' }],
            select: {
              id: true,
              minQuantity: true,
              unitPrice: true,
            },
          },
        },
      }),
    ]);

    return { categories, products };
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

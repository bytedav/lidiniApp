import type { PrismaClient } from '@prisma/client';
import { measureDb } from '../../core';

export async function findPublishableApiKeyInRepo(
  prisma: PrismaClient,
  rawKey: string,
  keyHash: string
) {
  return measureDb('storefrontApiRepo.findPublishableApiKey', () =>
    prisma.storeApiKey.findFirst({
      where: {
        keyType: 'publishable',
        active: true,
        OR: [{ publicKey: rawKey }, { keyHash }],
      },
      select: {
        id: true,
        storeId: true,
        name: true,
        prefix: true,
        publicKey: true,
        allowedOrigins: true,
        lastUsedAt: true,
        store: {
          select: {
            id: true,
            username: true,
            userId: true,
            businessName: true,
            logoUrl: true,
            currency: true,
            country: true,
            isDisabled: true,
            deletedAt: true,
            moduleMayoristas: true,
          },
        },
      },
    })
  );
}

export async function touchApiKeyLastUsedInRepo(prisma: PrismaClient, keyId: string) {
  await prisma.storeApiKey
    .update({
      where: { id: keyId },
      data: { lastUsedAt: new Date() },
    })
    .catch(() => {});
}

export async function findStoreChatbotInstanceInRepo(prisma: PrismaClient, storeId: string) {
  return measureDb('storefrontApiRepo.findStoreChatbotInstance', () =>
    prisma.chatbotConfig.findUnique({
      where: { storeId },
      select: {
        evolutionInstanceName: true,
        connectionStatus: true,
      },
    })
  );
}

export async function listStorefrontProductsInRepo(
  prisma: PrismaClient,
  storeId: string,
  opts: { category?: string; brand?: string; search?: string; featuredOnly?: boolean }
) {
  return measureDb('storefrontApiRepo.listProducts', async () => {
    const cleanSearch = (opts.search || '').trim();
    const cleanCategory = (opts.category || '').trim();
    const cleanBrand = (opts.brand || '').trim();

    const [categories, brands] = await Promise.all([
      prisma.category.findMany({
        where: { storeId },
        orderBy: { sortOrder: 'asc' },
        select: {
          id: true,
          parentId: true,
          name: true,
          sortOrder: true,
          isVisible: true,
          imageUrl: true,
        },
      }),
      prisma.brand.findMany({
        where: { storeId, isVisible: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          name: true,
          sortOrder: true,
          isVisible: true,
          imageUrl: true,
        },
      }),
    ]);

    let categoryFilterWhere: Record<string, any> = {};
    if (cleanCategory) {
      const targetLower = cleanCategory.toLowerCase();
      const matchedRoot = categories.find(
        (c) => c.id === cleanCategory || c.name.trim().toLowerCase() === targetLower
      );
      if (matchedRoot) {
        const subtreeIds = new Set<string>([matchedRoot.id]);
        let expanded = true;
        while (expanded) {
          expanded = false;
          for (const c of categories) {
            if (c.parentId && subtreeIds.has(c.parentId) && !subtreeIds.has(c.id)) {
              subtreeIds.add(c.id);
              expanded = true;
            }
          }
        }
        const idList = Array.from(subtreeIds);
        categoryFilterWhere = {
          OR: [
            { categoryId: { in: idList } },
            { productCategories: { some: { categoryId: { in: idList } } } },
          ],
        };
      } else {
        categoryFilterWhere = {
          OR: [
            { category: { name: { equals: cleanCategory, mode: 'insensitive' } } },
            {
              productCategories: {
                some: { category: { name: { equals: cleanCategory, mode: 'insensitive' } } },
              },
            },
          ],
        };
      }
    }

    const brandFilterWhere: Record<string, any> = cleanBrand
      ? {
          OR: [
            { brandId: cleanBrand },
            { brand: { name: { equals: cleanBrand, mode: 'insensitive' } } },
          ],
        }
      : {};

    const whereClauses: Record<string, any>[] = [
      { storeId },
      { isArchived: false },
      { productType: { not: 'Oculto:' } },
    ];
    if (opts.featuredOnly) whereClauses.push({ isFeatured: true });
    if (Object.keys(categoryFilterWhere).length > 0) whereClauses.push(categoryFilterWhere);
    if (Object.keys(brandFilterWhere).length > 0) whereClauses.push(brandFilterWhere);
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

    const products = await prisma.product.findMany({
      where: {
        AND: whereClauses,
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        storeId: true,
        categoryId: true,
        brandId: true,
        name: true,
        price: true,
        previousPrice: true,
        description: true,
        images: true,
        productType: true,
        isAvailable: true,
        hasStock: true,
        stockQuantity: true,
        manageStock: true,
        isFeatured: true,
        badges: true,
        sku: true,
        weight: true,
        width: true,
        height: true,
        depth: true,
        wholesaleMinQuantity: true,
        wholesaleStepQuantity: true,
        wholesaleMinMessage: true,
        wholesaleSumVariants: true,
        sortOrder: true,
        createdAt: true,
        category: { select: { id: true, name: true, parentId: true, sortOrder: true } },
        brand: { select: { id: true, name: true, imageUrl: true } },
        productCategories: {
          orderBy: { sortOrder: 'asc' },
          select: {
            categoryId: true,
            category: { select: { id: true, name: true, parentId: true } },
          },
        },
        variants: {
          orderBy: { sortOrder: 'asc' },
          select: {
            id: true,
            title: true,
            isRequired: true,
            isCombinable: true,
            selectionType: true,
            minSelections: true,
            maxSelections: true,
            sortOrder: true,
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
                sortOrder: true,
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
            stockQuantity: true,
            manageStock: true,
            sku: true,
            barcode: true,
            imageUrl: true,
            images: true,
            sortOrder: true,
            wholesaleTiers: {
              orderBy: [{ minQuantity: 'asc' }, { sortOrder: 'asc' }],
              select: {
                id: true,
                minQuantity: true,
                discountType: true,
                unitPrice: true,
                discountPercent: true,
                sortOrder: true,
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
            sortOrder: true,
          },
        },
      },
    });

    return { products, categories, brands };
  });
}

export async function findStorefrontProductByIdInRepo(
  prisma: PrismaClient,
  storeId: string,
  productId: string
) {
  return measureDb('storefrontApiRepo.findProductById', () =>
    prisma.product.findFirst({
      where: {
        id: productId,
        storeId,
        isArchived: false,
        productType: { not: 'Oculto:' },
      },
      select: {
        id: true,
        storeId: true,
        categoryId: true,
        brandId: true,
        name: true,
        price: true,
        previousPrice: true,
        description: true,
        images: true,
        productType: true,
        isAvailable: true,
        hasStock: true,
        stockQuantity: true,
        manageStock: true,
        isFeatured: true,
        badges: true,
        sku: true,
        weight: true,
        width: true,
        height: true,
        depth: true,
        wholesaleMinQuantity: true,
        wholesaleStepQuantity: true,
        wholesaleMinMessage: true,
        wholesaleSumVariants: true,
        sortOrder: true,
        createdAt: true,
        category: { select: { id: true, name: true, parentId: true, sortOrder: true } },
        brand: { select: { id: true, name: true, imageUrl: true } },
        productCategories: {
          orderBy: { sortOrder: 'asc' },
          select: {
            categoryId: true,
            category: { select: { id: true, name: true, parentId: true } },
          },
        },
        variants: {
          orderBy: { sortOrder: 'asc' },
          select: {
            id: true,
            title: true,
            isRequired: true,
            isCombinable: true,
            selectionType: true,
            minSelections: true,
            maxSelections: true,
            sortOrder: true,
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
                sortOrder: true,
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
            stockQuantity: true,
            manageStock: true,
            sku: true,
            barcode: true,
            imageUrl: true,
            images: true,
            sortOrder: true,
            wholesaleTiers: {
              orderBy: [{ minQuantity: 'asc' }, { sortOrder: 'asc' }],
              select: {
                id: true,
                minQuantity: true,
                discountType: true,
                unitPrice: true,
                discountPercent: true,
                sortOrder: true,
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
            sortOrder: true,
          },
        },
      },
    })
  );
}

export async function findCustomerAccountByPhoneInRepo(prisma: PrismaClient, phone: string) {
  return measureDb('storefrontApiRepo.findCustomerAccountByPhone', () =>
    prisma.customerAccount.findUnique({
      where: { phone },
    })
  );
}

export async function createOtpChallengeInRepo(
  prisma: PrismaClient,
  data: {
    storeId: string;
    purpose: 'register' | 'password_reset';
    destination: string;
    codeHash: string;
    pendingFullName?: string | null;
    pendingPasswordHash?: string | null;
    expiresAt: Date;
    maxAttempts?: number;
    ipHash?: string | null;
  }
) {
  return measureDb('storefrontApiRepo.createOtpChallenge', async () => {
    // Invalida challenges previos pendientes del mismo destino, propósito y tienda
    await prisma.customerOtpChallenge.updateMany({
      where: {
        storeId: data.storeId,
        channel: 'whatsapp',
        purpose: data.purpose,
        destination: data.destination,
        consumedAt: null,
      },
      data: { consumedAt: new Date() },
    });

    return prisma.customerOtpChallenge.create({
      data: {
        storeId: data.storeId,
        channel: 'whatsapp',
        purpose: data.purpose,
        destination: data.destination,
        codeHash: data.codeHash,
        pendingFullName: data.pendingFullName ?? null,
        pendingPasswordHash: data.pendingPasswordHash ?? null,
        maxAttempts: data.maxAttempts ?? 5,
        expiresAt: data.expiresAt,
        ipHash: data.ipHash ?? null,
      },
      select: { id: true, expiresAt: true },
    });
  });
}

export async function invalidateOtpChallengeInRepo(prisma: PrismaClient, challengeId: string) {
  await prisma.customerOtpChallenge
    .update({
      where: { id: challengeId },
      data: { consumedAt: new Date() },
    })
    .catch(() => {});
}

export async function verifyAndConsumeOtpChallengeAtomicInRepo(
  prisma: PrismaClient,
  params: {
    storeId: string;
    purpose: 'register' | 'password_reset';
    destination: string;
    codeHash: string;
  }
): Promise<
  | { status: 'verified'; pendingFullName: string | null; pendingPasswordHash: string | null }
  | { status: 'invalid' | 'expired' | 'exhausted' }
> {
  return measureDb('storefrontApiRepo.verifyAndConsumeOtpChallenge', () =>
    prisma.$transaction(async (tx) => {
      const now = new Date();
      const latest = await tx.customerOtpChallenge.findFirst({
        where: {
          storeId: params.storeId,
          channel: 'whatsapp',
          purpose: params.purpose,
          destination: params.destination,
          consumedAt: null,
        },
        orderBy: { createdAt: 'desc' },
      });

      if (!latest) return { status: 'invalid' as const };
      if (latest.expiresAt <= now) return { status: 'expired' as const };
      if (latest.attempts >= latest.maxAttempts) return { status: 'exhausted' as const };

      if (latest.codeHash === params.codeHash) {
        const consumed = await tx.customerOtpChallenge.updateMany({
          where: {
            id: latest.id,
            consumedAt: null,
            expiresAt: { gt: now },
            attempts: { lt: latest.maxAttempts },
          },
          data: { consumedAt: now },
        });
        if (consumed.count !== 1) return { status: 'invalid' as const };
        return {
          status: 'verified' as const,
          pendingFullName: latest.pendingFullName ?? null,
          pendingPasswordHash: latest.pendingPasswordHash ?? null,
        };
      }

      const bumped = await tx.customerOtpChallenge.updateMany({
        where: {
          id: latest.id,
          consumedAt: null,
          attempts: { lt: latest.maxAttempts },
        },
        data: { attempts: { increment: 1 } },
      });
      if (bumped.count === 0 || latest.attempts + 1 >= latest.maxAttempts) {
        await tx.customerOtpChallenge.updateMany({
          where: { id: latest.id, consumedAt: null },
          data: { consumedAt: now },
        });
        return { status: 'exhausted' as const };
      }
      return { status: 'invalid' as const };
    })
  );
}

export async function upsertCustomerAccountWithPasswordInRepo(
  prisma: PrismaClient,
  input: {
    phone: string;
    fullName?: string | null;
    passwordHash: string;
    markPhoneVerified?: boolean;
  }
) {
  return measureDb('storefrontApiRepo.upsertCustomerAccountWithPassword', () =>
    prisma.$transaction(async (tx) => {
      const now = new Date();
      const existing = await tx.customerAccount.findUnique({
        where: { phone: input.phone },
      });

      const cleanName = String(input.fullName || '').trim();
      if (existing) {
        return tx.customerAccount.update({
          where: { id: existing.id },
          data: {
            passwordHash: input.passwordHash,
            phoneVerifiedAt: input.markPhoneVerified ? existing.phoneVerifiedAt || now : existing.phoneVerifiedAt,
            ...(cleanName ? { fullName: cleanName } : {}),
          },
        });
      }

      return tx.customerAccount.create({
        data: {
          phone: input.phone,
          phoneVerifiedAt: input.markPhoneVerified ? now : null,
          passwordHash: input.passwordHash,
          fullName: cleanName,
        },
      });
    })
  );
}

export async function updateCustomerAccountPasswordInRepo(
  prisma: PrismaClient,
  params: {
    customerAccountId: string;
    passwordHash: string;
    revokeSessions?: boolean;
  }
) {
  return measureDb('storefrontApiRepo.updateCustomerAccountPassword', () =>
    prisma.$transaction(async (tx) => {
      const now = new Date();
      const existing = await tx.customerAccount.findUnique({
        where: { id: params.customerAccountId },
      });
      if (!existing) return null;

      const updated = await tx.customerAccount.update({
        where: { id: existing.id },
        data: {
          passwordHash: params.passwordHash,
          phoneVerifiedAt: existing.phoneVerifiedAt || now,
        },
      });

      if (params.revokeSessions) {
        await tx.customerSession.updateMany({
          where: {
            customerAccountId: existing.id,
            revokedAt: null,
          },
          data: { revokedAt: now },
        });
      }

      return updated;
    })
  );
}

export async function ensureStoreCustomerLinkedInRepo(
  prisma: PrismaClient,
  params: {
    storeId: string;
    customerAccountId: string;
    name?: string | null;
    phone?: string | null;
    email?: string | null;
  }
) {
  return measureDb('storefrontApiRepo.ensureStoreCustomerLinked', () =>
    prisma.$transaction(async (tx) => {
      const linked = await tx.storeCustomer.findUnique({
        where: {
          storeId_customerAccountId: {
            storeId: params.storeId,
            customerAccountId: params.customerAccountId,
          },
        },
      });
      if (linked) {
        const patch: Record<string, any> = { lastActivityAt: new Date() };
        const cleanExistingName = String(linked.name || '').trim();
        if (params.name && (!cleanExistingName || cleanExistingName === 'Cliente web')) {
          patch.name = params.name.trim();
        }
        if (params.phone && !String(linked.phone || '').trim()) patch.phone = params.phone;
        if (params.email && !String(linked.email || '').trim()) patch.email = params.email;
        return tx.storeCustomer.update({
          where: { id: linked.id },
          data: patch,
        });
      }

      const phoneDigits = String(params.phone || '').replace(/\D/g, '');
      const cleanEmail = String(params.email || '').trim().toLowerCase();
      let candidate = null as Awaited<ReturnType<typeof tx.storeCustomer.findFirst>> | null;

      if (phoneDigits.length >= 7) {
        candidate = await tx.storeCustomer.findFirst({
          where: {
            storeId: params.storeId,
            customerAccountId: null,
            OR: [
              { phone: phoneDigits },
              { phone: `+${phoneDigits}` },
              ...(phoneDigits.length > 8 ? [{ phone: { endsWith: phoneDigits.slice(-9) } }] : []),
            ],
          },
          orderBy: { createdAt: 'asc' },
        });
      }

      if (!candidate && cleanEmail) {
        candidate = await tx.storeCustomer.findFirst({
          where: {
            storeId: params.storeId,
            customerAccountId: null,
            email: { equals: cleanEmail, mode: 'insensitive' },
          },
          orderBy: { createdAt: 'asc' },
        });
      }

      if (candidate) {
        return tx.storeCustomer.update({
          where: { id: candidate.id },
          data: {
            customerAccountId: params.customerAccountId,
            lastActivityAt: new Date(),
            ...(params.name && !String(candidate.name || '').trim()
              ? { name: params.name.trim() }
              : {}),
            ...(phoneDigits && !String(candidate.phone || '').trim() ? { phone: phoneDigits } : {}),
            ...(cleanEmail && !String(candidate.email || '').trim() ? { email: cleanEmail } : {}),
          },
        });
      }

      return tx.storeCustomer.create({
        data: {
          storeId: params.storeId,
          customerAccountId: params.customerAccountId,
          name: String(params.name || '').trim() || 'Cliente web',
          phone: phoneDigits || null,
          email: cleanEmail || null,
          channel: 'whatsapp',
          optInStatus: 'sin_confirmar',
          optInSource: 'storefront_api',
          lastActivityAt: new Date(),
        },
      });
    })
  );
}

export async function createCustomerSessionInRepo(
  prisma: PrismaClient,
  data: {
    tokenHash: string;
    customerAccountId: string;
    storeId: string;
    expiresAt: Date;
    userAgent?: string | null;
    ipHash?: string | null;
  }
) {
  return measureDb('storefrontApiRepo.createSession', () =>
    prisma.customerSession.create({
      data: {
        tokenHash: data.tokenHash,
        customerAccountId: data.customerAccountId,
        storeId: data.storeId,
        expiresAt: data.expiresAt,
        userAgent: data.userAgent ?? null,
        ipHash: data.ipHash ?? null,
      },
      select: { id: true, expiresAt: true },
    })
  );
}

export async function rotateCustomerSessionAtomicInRepo(
  prisma: PrismaClient,
  params: {
    oldTokenHash: string;
    storeId: string;
    newTokenHash: string;
    newExpiresAt: Date;
    userAgent?: string | null;
    ipHash?: string | null;
  }
) {
  return measureDb('storefrontApiRepo.rotateSession', () =>
    prisma.$transaction(async (tx) => {
      const now = new Date();
      const existing = await tx.customerSession.findFirst({
        where: {
          tokenHash: params.oldTokenHash,
          storeId: params.storeId,
        },
        include: {
          customerAccount: true,
        },
      });

      if (!existing || existing.revokedAt || existing.expiresAt <= now) {
        return null;
      }

      const revoked = await tx.customerSession.updateMany({
        where: {
          id: existing.id,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });

      if (revoked.count !== 1) return null;

      await tx.customerSession.create({
        data: {
          tokenHash: params.newTokenHash,
          customerAccountId: existing.customerAccountId,
          storeId: params.storeId,
          expiresAt: params.newExpiresAt,
          userAgent: params.userAgent ?? null,
          ipHash: params.ipHash ?? null,
        },
      });

      return existing.customerAccount;
    })
  );
}

export async function revokeCustomerSessionByHashInRepo(
  prisma: PrismaClient,
  tokenHash: string,
  storeId: string
) {
  await prisma.customerSession
    .updateMany({
      where: {
        tokenHash,
        storeId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    })
    .catch(() => {});
}

export async function findCustomerProfileInRepo(
  prisma: PrismaClient,
  customerAccountId: string,
  storeId: string
) {
  return measureDb('storefrontApiRepo.findCustomerProfile', async () => {
    const [account, storeCustomer] = await Promise.all([
      prisma.customerAccount.findUnique({
        where: { id: customerAccountId },
        select: {
          id: true,
          phone: true,
          phoneVerifiedAt: true,
          emailNormalized: true,
          emailVerifiedAt: true,
          fullName: true,
          avatarUrl: true,
          createdAt: true,
        },
      }),
      prisma.storeCustomer.findUnique({
        where: {
          storeId_customerAccountId: { storeId, customerAccountId },
        },
        select: {
          id: true,
          name: true,
          phone: true,
          email: true,
          docType: true,
          docNumber: true,
          ordersCount: true,
          totalSpent: true,
          lastOrderAt: true,
        },
      }),
    ]);

    return { account, storeCustomer };
  });
}

export async function updateCustomerProfileInRepo(
  prisma: PrismaClient,
  params: {
    customerAccountId: string;
    storeId: string;
    storeCustomerId: string;
    fullName?: string;
    email?: string;
    phone?: string;
    docType?: string;
    docNumber?: string;
  }
) {
  return measureDb('storefrontApiRepo.updateCustomerProfile', () =>
    prisma.$transaction(async (tx) => {
      const accountPatch: Record<string, any> = {};
      if (params.fullName !== undefined) accountPatch.fullName = params.fullName;
      if (Object.keys(accountPatch).length > 0) {
        await tx.customerAccount.update({
          where: { id: params.customerAccountId },
          data: accountPatch,
        });
      }

      const scPatch: Record<string, any> = { lastActivityAt: new Date() };
      if (params.fullName !== undefined) scPatch.name = params.fullName;
      if (params.email !== undefined) scPatch.email = params.email.toLowerCase();
      if (params.phone !== undefined) scPatch.phone = params.phone;
      if (params.docType !== undefined) scPatch.docType = params.docType;
      if (params.docNumber !== undefined) scPatch.docNumber = params.docNumber;

      await tx.storeCustomer.updateMany({
        where: {
          id: params.storeCustomerId,
          storeId: params.storeId,
          customerAccountId: params.customerAccountId,
        },
        data: scPatch,
      });

      return findCustomerProfileInRepo(prisma, params.customerAccountId, params.storeId);
    })
  );
}

export async function listCustomerAddressesInRepo(prisma: PrismaClient, customerAccountId: string) {
  return measureDb('storefrontApiRepo.listAddresses', () =>
    prisma.customerAddress.findMany({
      where: { customerAccountId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    })
  );
}

export async function createCustomerAddressInRepo(
  prisma: PrismaClient,
  customerAccountId: string,
  data: {
    label: string;
    recipientName: string;
    phone: string;
    country: string;
    department: string;
    province: string;
    district: string;
    addressLine: string;
    reference: string;
    postalCode: string;
    isDefault: boolean;
  }
) {
  return measureDb('storefrontApiRepo.createAddress', () =>
    prisma.$transaction(async (tx) => {
      if (data.isDefault) {
        await tx.customerAddress.updateMany({
          where: { customerAccountId, isDefault: true },
          data: { isDefault: false },
        });
      }
      return tx.customerAddress.create({
        data: {
          customerAccountId,
          ...data,
        },
      });
    })
  );
}

export async function updateCustomerAddressInRepo(
  prisma: PrismaClient,
  customerAccountId: string,
  addressId: string,
  data: Record<string, any>
) {
  return measureDb('storefrontApiRepo.updateAddress', () =>
    prisma.$transaction(async (tx) => {
      const existing = await tx.customerAddress.findFirst({
        where: { id: addressId, customerAccountId },
      });
      if (!existing) return null;
      if (data.isDefault === true) {
        await tx.customerAddress.updateMany({
          where: { customerAccountId, isDefault: true, id: { not: addressId } },
          data: { isDefault: false },
        });
      }
      return tx.customerAddress.update({
        where: { id: addressId },
        data,
      });
    })
  );
}

export async function deleteCustomerAddressInRepo(
  prisma: PrismaClient,
  customerAccountId: string,
  addressId: string
) {
  return measureDb('storefrontApiRepo.deleteAddress', async () => {
    const res = await prisma.customerAddress.deleteMany({
      where: { id: addressId, customerAccountId },
    });
    return res.count > 0;
  });
}

export async function listCustomerOrdersForStoreInRepo(
  prisma: PrismaClient,
  storeId: string,
  customerId: string,
  limit = 20,
  offset = 0
) {
  return measureDb('storefrontApiRepo.listCustomerOrders', () =>
    prisma.order.findMany({
      where: {
        storeId,
        customerId,
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
      select: {
        id: true,
        storeId: true,
        orderNumber: true,
        amount: true,
        currency: true,
        status: true,
        workflowStage: true,
        paymentCondition: true,
        paidAmount: true,
        pendingPaymentAmount: true,
        paymentMethod: true,
        deliveryMethod: true,
        shippingCarrier: true,
        shippingCost: true,
        discountAmount: true,
        promotionName: true,
        trackingCode: true,
        trackingStatus: true,
        trackingUrl: true,
        shippingAddress: true,
        shippingDistrict: true,
        shippingCity: true,
        shippingRegion: true,
        createdAt: true,
        updatedAt: true,
        items: {
          select: {
            id: true,
            name: true,
            price: true,
            quantity: true,
            productId: true,
            skuId: true,
            imageUrl: true,
            variantOptionIds: true,
          },
        },
        onlinePayments: {
          orderBy: { createdAt: 'desc' },
          take: 3,
          select: {
            id: true,
            provider: true,
            checkoutUrl: true,
            status: true,
            amount: true,
            paidAt: true,
          },
        },
      },
    })
  );
}

export async function findCustomerOrderByIdForStoreInRepo(
  prisma: PrismaClient,
  storeId: string,
  customerId: string,
  orderId: string
) {
  return measureDb('storefrontApiRepo.findCustomerOrderById', () =>
    prisma.order.findFirst({
      where: {
        id: orderId,
        storeId,
        customerId,
      },
      select: {
        id: true,
        storeId: true,
        orderNumber: true,
        amount: true,
        currency: true,
        status: true,
        workflowStage: true,
        paymentCondition: true,
        paidAmount: true,
        pendingPaymentAmount: true,
        paymentMethod: true,
        deliveryMethod: true,
        shippingCarrier: true,
        shippingCost: true,
        discountAmount: true,
        promotionName: true,
        trackingCode: true,
        trackingStatus: true,
        trackingUrl: true,
        shippingAddress: true,
        shippingDistrict: true,
        shippingCity: true,
        shippingRegion: true,
        deliveryInstructions: true,
        notes: true,
        createdAt: true,
        updatedAt: true,
        items: {
          select: {
            id: true,
            name: true,
            price: true,
            quantity: true,
            productId: true,
            skuId: true,
            imageUrl: true,
            variantOptionIds: true,
          },
        },
        history: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            action: true,
            toStage: true,
            title: true,
            details: true,
            createdAt: true,
          },
        },
        onlinePayments: {
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: {
            id: true,
            provider: true,
            checkoutUrl: true,
            status: true,
            amount: true,
            paidAt: true,
          },
        },
      },
    })
  );
}

export async function createCustomerOAuthCodeInRepo(
  prisma: PrismaClient,
  data: {
    codeHash: string;
    storeId: string;
    customerAccountId: string;
    redirectUri: string;
    codeChallenge: string;
    codeChallengeMethod: string;
    scope: string;
    expiresAt: Date;
  }
) {
  return measureDb('storefrontApiRepo.createOAuthCode', () =>
    prisma.customerOAuthCode.create({
      data,
      select: { id: true, expiresAt: true },
    })
  );
}

export async function consumeCustomerOAuthCodeAtomicInRepo(
  prisma: PrismaClient,
  params: {
    codeHash: string;
    storeId: string;
    redirectUri: string;
  }
) {
  return measureDb('storefrontApiRepo.consumeOAuthCode', () =>
    prisma.$transaction(async (tx) => {
      const now = new Date();
      const row = await tx.customerOAuthCode.findUnique({
        where: { codeHash: params.codeHash },
        include: { customerAccount: true },
      });
      if (!row) return null;
      if (row.storeId !== params.storeId) return null;
      if (row.redirectUri !== params.redirectUri) return null;
      if (row.usedAt || row.expiresAt <= now) return null;

      const marked = await tx.customerOAuthCode.updateMany({
        where: {
          id: row.id,
          usedAt: null,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });
      if (marked.count !== 1) return null;
      return row;
    })
  );
}

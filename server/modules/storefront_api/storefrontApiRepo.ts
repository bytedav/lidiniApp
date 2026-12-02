import type { CustomerOtpChannel, PrismaClient } from '@prisma/client';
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
        channelStatus: true,
      },
    })
  );
}

export async function listStorefrontProductsInRepo(
  prisma: PrismaClient,
  storeId: string,
  opts: { category?: string; search?: string; featuredOnly?: boolean }
) {
  return measureDb('storefrontApiRepo.listProducts', async () => {
    const cleanSearch = (opts.search || '').trim();
    const cleanCategory = (opts.category || '').trim();

    const products = await prisma.product.findMany({
      where: {
        storeId,
        isArchived: false,
        productType: { not: 'Oculto:' },
        ...(opts.featuredOnly ? { isFeatured: true } : {}),
        ...(cleanCategory
          ? {
              category: {
                name: { equals: cleanCategory, mode: 'insensitive' },
              },
            }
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
      select: {
        id: true,
        storeId: true,
        categoryId: true,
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
        wholesaleMinMessage: true,
        wholesaleSumVariants: true,
        sortOrder: true,
        createdAt: true,
        category: { select: { id: true, name: true, sortOrder: true } },
        variants: {
          orderBy: { sortOrder: 'asc' },
          select: {
            id: true,
            title: true,
            isRequired: true,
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
            unitPrice: true,
            sortOrder: true,
          },
        },
      },
    });

    const categories = await prisma.category.findMany({
      where: { storeId },
      orderBy: { sortOrder: 'asc' },
      select: {
        id: true,
        name: true,
        sortOrder: true,
        isVisible: true,
        imageUrl: true,
      },
    });

    return { products, categories };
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
        wholesaleMinMessage: true,
        wholesaleSumVariants: true,
        sortOrder: true,
        createdAt: true,
        category: { select: { id: true, name: true, sortOrder: true } },
        variants: {
          orderBy: { sortOrder: 'asc' },
          select: {
            id: true,
            title: true,
            isRequired: true,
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
            unitPrice: true,
            sortOrder: true,
          },
        },
      },
    })
  );
}

export async function createOtpChallengeInRepo(
  prisma: PrismaClient,
  data: {
    storeId: string;
    channel: CustomerOtpChannel;
    destination: string;
    codeHash: string;
    expiresAt: Date;
    maxAttempts?: number;
    ipHash?: string | null;
  }
) {
  return measureDb('storefrontApiRepo.createOtpChallenge', async () => {
    // Invalida challenges previos pendientes del mismo destino en la tienda
    await prisma.customerOtpChallenge.updateMany({
      where: {
        storeId: data.storeId,
        channel: data.channel,
        destination: data.destination,
        consumedAt: null,
      },
      data: { consumedAt: new Date() },
    });

    return prisma.customerOtpChallenge.create({
      data: {
        storeId: data.storeId,
        channel: data.channel,
        destination: data.destination,
        codeHash: data.codeHash,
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
    channel: CustomerOtpChannel;
    destination: string;
    codeHash: string;
  }
): Promise<{ status: 'verified' | 'invalid' | 'expired' | 'exhausted' }> {
  return measureDb('storefrontApiRepo.verifyAndConsumeOtpChallenge', () =>
    prisma.$transaction(async (tx) => {
      const now = new Date();
      const latest = await tx.customerOtpChallenge.findFirst({
        where: {
          storeId: params.storeId,
          channel: params.channel,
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
        return consumed.count === 1 ? { status: 'verified' as const } : { status: 'invalid' as const };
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

export async function upsertCustomerAccountFromAuthInRepo(
  prisma: PrismaClient,
  input: {
    phone?: string | null;
    emailNormalized?: string | null;
    googleSub?: string | null;
    fullName?: string | null;
    avatarUrl?: string | null;
    markPhoneVerified?: boolean;
    markEmailVerified?: boolean;
  }
) {
  await ensureCustomerPasswordColumnsInRepo(prisma);
  const runUpsert = () =>
    prisma.$transaction(async (tx) => {
      const now = new Date();
      let existing = null as Awaited<ReturnType<typeof tx.customerAccount.findFirst>> | null;

      if (input.googleSub) {
        existing = await tx.customerAccount.findUnique({
          where: { googleSub: input.googleSub },
        });
      }
      if (!existing && input.emailNormalized) {
        existing = await tx.customerAccount.findUnique({
          where: { emailNormalized: input.emailNormalized },
        });
      }
      if (!existing && input.phone) {
        existing = await tx.customerAccount.findUnique({
          where: { phone: input.phone },
        });
      }

      if (existing) {
        const patch: Record<string, any> = {};
        if (input.phone && !existing.phone) {
          const phoneTaken = await tx.customerAccount.findUnique({
            where: { phone: input.phone },
            select: { id: true },
          });
          if (!phoneTaken || phoneTaken.id === existing.id) {
            patch.phone = input.phone;
          }
        }
        if (
          input.markPhoneVerified &&
          input.phone &&
          (!existing.phoneVerifiedAt || existing.phone === input.phone) &&
          (existing.phone === input.phone || patch.phone === input.phone)
        ) {
          patch.phoneVerifiedAt = existing.phoneVerifiedAt || now;
        }
        if (input.emailNormalized && !existing.emailNormalized) {
          const emailTaken = await tx.customerAccount.findUnique({
            where: { emailNormalized: input.emailNormalized },
            select: { id: true },
          });
          if (!emailTaken || emailTaken.id === existing.id) {
            patch.emailNormalized = input.emailNormalized;
          }
        }
        if (
          input.markEmailVerified &&
          input.emailNormalized &&
          (!existing.emailVerifiedAt || existing.emailNormalized === input.emailNormalized) &&
          (existing.emailNormalized === input.emailNormalized ||
            patch.emailNormalized === input.emailNormalized)
        ) {
          patch.emailVerifiedAt = existing.emailVerifiedAt || now;
        }
        if (input.googleSub && !existing.googleSub) {
          const subTaken = await tx.customerAccount.findUnique({
            where: { googleSub: input.googleSub },
            select: { id: true },
          });
          if (!subTaken || subTaken.id === existing.id) {
            patch.googleSub = input.googleSub;
          }
        }
        if (input.fullName && !String(existing.fullName || '').trim()) {
          patch.fullName = input.fullName.trim();
        }
        if (input.avatarUrl && !existing.avatarUrl) {
          patch.avatarUrl = input.avatarUrl;
        }

        if (Object.keys(patch).length > 0) {
          return tx.customerAccount.update({
            where: { id: existing.id },
            data: patch,
          });
        }
        return existing;
      }

      return tx.customerAccount.create({
        data: {
          phone: input.phone || null,
          phoneVerifiedAt: input.markPhoneVerified && input.phone ? now : null,
          emailNormalized: input.emailNormalized || null,
          emailVerifiedAt: input.markEmailVerified && input.emailNormalized ? now : null,
          googleSub: input.googleSub || null,
          fullName: String(input.fullName || '').trim(),
          avatarUrl: input.avatarUrl || null,
        },
      });
    });

  return measureDb('storefrontApiRepo.upsertCustomerAccount', async () => {
    try {
      return await runUpsert();
    } catch (err: any) {
      if (err?.code === 'P2002') {
        return runUpsert();
      }
      throw err;
    }
  });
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
  const runLink = () =>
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
        if (params.name && !String(linked.name || '').trim()) patch.name = params.name.trim();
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

      try {
        return await tx.storeCustomer.create({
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
      } catch (createErr: any) {
        if (createErr?.code === 'P2002' && phoneDigits) {
          return tx.storeCustomer.create({
            data: {
              storeId: params.storeId,
              customerAccountId: params.customerAccountId,
              name: String(params.name || '').trim() || 'Cliente web',
              phone: null,
              email: cleanEmail || null,
              channel: 'whatsapp',
              optInStatus: 'sin_confirmar',
              optInSource: 'storefront_api',
              lastActivityAt: new Date(),
            },
          });
        }
        throw createErr;
      }
    });

  return measureDb('storefrontApiRepo.ensureStoreCustomerLinked', async () => {
    try {
      return await runLink();
    } catch (err: any) {
      if (err?.code === 'P2002') {
        const existing = await prisma.storeCustomer.findUnique({
          where: {
            storeId_customerAccountId: {
              storeId: params.storeId,
              customerAccountId: params.customerAccountId,
            },
          },
        });
        if (existing) return existing;
      }
      throw err;
    }
  });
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
  await ensureCustomerPasswordColumnsInRepo(prisma);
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

export async function revokeAllCustomerSessionsInRepo(
  prisma: PrismaClient,
  customerAccountId: string,
  storeId: string
) {
  const res = await prisma.customerSession.updateMany({
    where: {
      customerAccountId,
      storeId,
      revokedAt: null,
    },
    data: { revokedAt: new Date() },
  });
  return res.count;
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
          optInStatus: true,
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
    marketingEmailOptIn?: boolean;
  }
) {
  return measureDb('storefrontApiRepo.updateCustomerProfile', () =>
    prisma.$transaction(async (tx) => {
      const accountPatch: Record<string, any> = {};
      if (params.fullName !== undefined) accountPatch.fullName = params.fullName;

      if (params.email !== undefined) {
        const cleanEmail = params.email.trim().toLowerCase();
        if (cleanEmail) {
          const emailTaken = await tx.customerAccount.findUnique({
            where: { emailNormalized: cleanEmail },
            select: { id: true },
          });
          if (emailTaken && emailTaken.id !== params.customerAccountId) {
            const conflictErr: any = new Error('Ese correo ya pertenece a otra cuenta.');
            conflictErr.code = 'EMAIL_IN_USE';
            throw conflictErr;
          }
          accountPatch.emailNormalized = cleanEmail;
        }
      }

      if (params.phone !== undefined) {
        const cleanPhone = params.phone.trim();
        if (cleanPhone) {
          const phoneTaken = await tx.customerAccount.findUnique({
            where: { phone: cleanPhone },
            select: { id: true },
          });
          if (phoneTaken && phoneTaken.id !== params.customerAccountId) {
            const conflictErr: any = new Error('Ese teléfono ya pertenece a otra cuenta.');
            conflictErr.code = 'PHONE_IN_USE';
            throw conflictErr;
          }
          accountPatch.phone = cleanPhone;
        } else {
          accountPatch.phone = null;
        }
      }

      if (Object.keys(accountPatch).length > 0) {
        await tx.customerAccount.update({
          where: { id: params.customerAccountId },
          data: accountPatch,
        });
      }

      const scPatch: Record<string, any> = { lastActivityAt: new Date() };
      if (params.fullName !== undefined) scPatch.name = params.fullName;
      if (params.email !== undefined) scPatch.email = params.email.trim().toLowerCase() || null;
      if (params.phone !== undefined) scPatch.phone = params.phone.trim() || null;
      if (params.docType !== undefined) scPatch.docType = params.docType;
      if (params.docNumber !== undefined) scPatch.docNumber = params.docNumber;
      if (params.marketingEmailOptIn !== undefined) {
        scPatch.optInStatus = params.marketingEmailOptIn ? 'confirmado' : 'de_baja';
        scPatch.optInSource = 'storefront_profile';
        scPatch.optInAt = new Date();
      }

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

let ensureCustomerPasswordColumnsPromise: Promise<void> | null = null;

async function ensureCustomerPasswordColumnsInRepo(prisma: PrismaClient): Promise<void> {
  if (!ensureCustomerPasswordColumnsPromise) {
    ensureCustomerPasswordColumnsPromise = prisma
      .$executeRawUnsafe(
        'ALTER TABLE "customer_accounts" ADD COLUMN IF NOT EXISTS "passwordHash" TEXT, ADD COLUMN IF NOT EXISTS "passwordUpdatedAt" TIMESTAMPTZ(6)'
      )
      .then(() => undefined)
      .catch((err) => {
        ensureCustomerPasswordColumnsPromise = null;
        throw err;
      });
  }
  return ensureCustomerPasswordColumnsPromise;
}

export async function findCustomerAccountByIdentifierInRepo(
  prisma: PrismaClient,
  params: { emailNormalized?: string | null; phone?: string | null }
) {
  await ensureCustomerPasswordColumnsInRepo(prisma);
  return measureDb('storefrontApiRepo.findCustomerByIdentifier', () => {
    if (params.emailNormalized) {
      return prisma.customerAccount.findUnique({
        where: { emailNormalized: params.emailNormalized },
      });
    }
    if (params.phone) {
      return prisma.customerAccount.findUnique({
        where: { phone: params.phone },
      });
    }
    return Promise.resolve(null);
  });
}

export async function findCustomerAccountByIdInRepo(
  prisma: PrismaClient,
  customerAccountId: string
) {
  await ensureCustomerPasswordColumnsInRepo(prisma);
  return measureDb('storefrontApiRepo.findCustomerById', () =>
    prisma.customerAccount.findUnique({
      where: { id: customerAccountId },
    })
  );
}

export async function createCustomerAccountWithPasswordInRepo(
  prisma: PrismaClient,
  input: {
    emailNormalized?: string | null;
    phone?: string | null;
    passwordHash: string;
    fullName?: string | null;
  }
) {
  await ensureCustomerPasswordColumnsInRepo(prisma);
  try {
    return await measureDb('storefrontApiRepo.createCustomerWithPassword', () =>
      prisma.$transaction(async (tx) => {
        if (input.emailNormalized) {
          const existingEmail = await tx.customerAccount.findUnique({
            where: { emailNormalized: input.emailNormalized },
          });
          if (existingEmail) {
            return { conflict: true as const, hasPassword: Boolean(existingEmail.passwordHash) };
          }
        }
        if (input.phone) {
          const existingPhone = await tx.customerAccount.findUnique({
            where: { phone: input.phone },
          });
          if (existingPhone) {
            return { conflict: true as const, hasPassword: Boolean(existingPhone.passwordHash) };
          }
        }

        const account = await tx.customerAccount.create({
          data: {
            emailNormalized: input.emailNormalized || null,
            phone: input.phone || null,
            passwordHash: input.passwordHash,
            passwordUpdatedAt: new Date(),
            fullName: String(input.fullName || '').trim(),
          },
        });
        return { conflict: false as const, account };
      })
    );
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return { conflict: true as const, hasPassword: true };
    }
    throw err;
  }
}

export async function updateCustomerAccountPasswordInRepo(
  prisma: PrismaClient,
  customerAccountId: string,
  passwordHash: string
) {
  await ensureCustomerPasswordColumnsInRepo(prisma);
  return measureDb('storefrontApiRepo.updateCustomerPassword', () =>
    prisma.customerAccount.update({
      where: { id: customerAccountId },
      data: {
        passwordHash,
        passwordUpdatedAt: new Date(),
      },
      select: { id: true, passwordUpdatedAt: true },
    })
  );
}

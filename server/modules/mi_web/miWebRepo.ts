import { PrismaClient } from '@prisma/client';

export async function updateStoreForMiWebPublish(
  prisma: PrismaClient,
  storeId: string,
  data: Record<string, any>
) {
  return prisma.store.update({
    where: { id: storeId },
    data,
  });
}

export async function updateCategoriesBatchForMiWeb(
  prisma: PrismaClient,
  storeId: string,
  updates: Array<{
    id: string;
    name?: string;
    sortOrder: number;
    isVisible: boolean;
    imageUrl: string | null;
  }>,
  ignoreErrors = false
) {
  await Promise.all(
    updates.map(async (u) => {
      const data = {
        sortOrder: u.sortOrder,
        isVisible: u.isVisible,
        imageUrl: u.imageUrl,
      };
      const run = async () => {
        const res = await prisma.category.updateMany({
          where: { id: u.id, storeId },
          data,
        });
        if (res.count === 0 && u.name && u.name.trim()) {
          await prisma.category.updateMany({
            where: {
              storeId,
              name: { equals: u.name.trim(), mode: 'insensitive' },
            },
            data,
          });
        }
      };
      return ignoreErrors ? run().catch(() => null) : run();
    })
  );
}

export async function findCategoriesOrderedByStoreId(prisma: PrismaClient, storeId: string) {
  return prisma.category.findMany({
    where: { storeId },
    orderBy: { sortOrder: 'asc' },
  });
}

export async function findStoreBasicForLiveContext(prisma: PrismaClient, storeId: string) {
  return prisma.store.findUnique({
    where: { id: storeId },
    select: {
      id: true,
      username: true,
      userId: true,
      hasBusinessHours: true,
      whatsappNumber: true,
      instagramUser: true,
      tiktokUser: true,
      facebookPage: true,
      twitterUser: true,
    },
  });
}

export async function fetchMiWebLiveContextSnapshot(prisma: PrismaClient, storeId: string) {
  return Promise.all([
    prisma.product.findMany({
      where: { storeId, isArchived: false },
      select: {
        id: true,
        isAvailable: true,
        isFeatured: true,
        price: true,
        previousPrice: true,
        productType: true,
      },
    }),
    prisma.category.findMany({
      where: { storeId },
      select: { id: true, isVisible: true },
    }),
    prisma.promotion.findMany({
      where: { storeId, isActive: true },
      select: { id: true, name: true, code: true, discountMode: true, discountValue: true },
    }),
    prisma.shippingZone.findMany({
      where: { storeId, isActive: true },
      include: { deliveryTypes: { where: { isReady: true }, select: { id: true } } },
    }),
    prisma.storeManualPaymentMethod.findMany({
      where: { storeId, isActive: true },
      select: { id: true, name: true },
    }),
    prisma.storePaymentConfig.findUnique({
      where: { storeId },
      select: { onlinePaymentEnabled: true, mercadoPagoConnected: true },
    }),
    prisma.daySchedule.findMany({
      where: { storeId },
      include: { ranges: true },
    }),
  ]);
}

export async function findStoreAndSampleProductsForAiFill(
  prisma: PrismaClient,
  storeId: string
) {
  return Promise.all([
    prisma.store.findUnique({
      where: { id: storeId },
      select: { businessName: true, category: true, description: true, targetAudience: true },
    }),
    prisma.product.findMany({
      where: { storeId, isArchived: false, isAvailable: true },
      take: 12,
      include: { category: { select: { name: true } } },
    }),
  ]);
}

export async function findStoreThemeSummaryById(prisma: PrismaClient, storeId: string) {
  return prisma.store.findUnique({
    where: { id: storeId },
    select: {
      id: true,
      username: true,
      businessName: true,
      websiteUrl: true,
      primaryColor: true,
      isDarkMode: true,
      hideDecimals: true,
      highlightMessage: true,
      groupingMode: true,
      layoutBlock: true,
      lastPublishedAt: true,
      isDisabled: true,
      disabledReason: true,
    },
  });
}

export async function findStoreUsernameById(prisma: PrismaClient, storeId: string) {
  return prisma.store.findUnique({
    where: { id: storeId },
    select: { id: true, username: true },
  });
}

export async function updateStoreAppearanceById(
  prisma: PrismaClient,
  storeId: string,
  data: Record<string, any>
) {
  return prisma.store.update({
    where: { id: storeId },
    data,
    select: {
      id: true,
      username: true,
      primaryColor: true,
      isDarkMode: true,
      hideDecimals: true,
      highlightMessage: true,
      isDisabled: true,
    },
  });
}

export async function findCategoryByIdentifierForMiWeb(
  prisma: PrismaClient,
  storeId: string,
  identifier: string
) {
  return (
    (await prisma.category.findFirst({
      where: { id: identifier, storeId },
    })) ||
    (await prisma.category.findFirst({
      where: {
        storeId,
        name: { equals: identifier, mode: 'insensitive' },
      },
    }))
  );
}

export async function updateCategoryVisibilityById(
  prisma: PrismaClient,
  categoryId: string,
  isVisible: boolean
) {
  return prisma.category.update({
    where: { id: categoryId },
    data: { isVisible },
  });
}

import type { PrismaClient } from '@prisma/client';

export async function findCajaStoreSettingsById(prisma: PrismaClient, storeId: string) {
  return prisma.store.findUnique({
    where: { id: storeId },
    select: { cajaAskName: true, cajaAskEmail: true, cajaAskNote: true },
  });
}

export async function updateCajaStoreSettingsById(
  prisma: PrismaClient,
  storeId: string,
  data: Record<string, any>
) {
  return prisma.store.update({
    where: { id: storeId },
    data,
    select: { id: true, cajaAskName: true, cajaAskEmail: true, cajaAskNote: true },
  });
}

export async function findCajaOrdersSince(
  prisma: PrismaClient,
  storeId: string,
  since: Date
) {
  return prisma.order.findMany({
    where: {
      storeId,
      orderOrigin: 'Caja',
      isTestOrder: false,
      createdAt: { gte: since },
      status: { notIn: ['Cancelado', 'Rechazado'] },
    },
    select: {
      id: true,
      orderNumber: true,
      amount: true,
      currency: true,
      paymentMethod: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });
}

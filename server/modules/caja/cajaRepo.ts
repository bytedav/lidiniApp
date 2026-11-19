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

export async function findCajaCustomersByStoreId(prisma: PrismaClient, storeId: string) {
  return prisma.storeCustomer.findMany({
    where: { storeId },
    orderBy: [{ ordersCount: 'desc' }, { updatedAt: 'desc' }],
    take: 500,
  });
}

export async function findCajaCustomerByPhone(
  prisma: PrismaClient,
  storeId: string,
  cleanPhone: string
) {
  return prisma.storeCustomer.findFirst({
    where: { storeId, phone: cleanPhone },
  });
}

export async function findCajaCustomerByNameWithoutPhone(
  prisma: PrismaClient,
  storeId: string,
  cleanName: string
) {
  return prisma.storeCustomer.findFirst({
    where: {
      storeId,
      phone: '',
      name: { equals: cleanName, mode: 'insensitive' },
    },
  });
}

export async function updateCajaCustomerById(
  prisma: PrismaClient,
  customerId: string,
  data: Record<string, any>
) {
  return prisma.storeCustomer.update({
    where: { id: customerId },
    data,
  });
}

export async function createCajaCustomer(
  prisma: PrismaClient,
  data: {
    storeId: string;
    name: string;
    phone: string;
    countryCode: string;
    email: string | null;
    docType: string | null;
    docNumber: string | null;
    notes: string | null;
  }
) {
  return prisma.storeCustomer.create({ data });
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

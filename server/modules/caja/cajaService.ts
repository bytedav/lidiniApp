import type { PrismaClient } from '@prisma/client';
import { domainEventBus } from '../../core';

export interface CajaSettingsResult {
  nombre: boolean;
  correo: boolean;
  observacion: boolean;
}

export async function getCajaSettings(
  prisma: PrismaClient,
  storeId: string
): Promise<CajaSettingsResult | null> {
  const store = await prisma.store.findUnique({
    where: { id: storeId },
    select: { cajaAskName: true, cajaAskEmail: true, cajaAskNote: true },
  });
  if (!store) return null;
  return {
    nombre: store.cajaAskName,
    correo: store.cajaAskEmail,
    observacion: store.cajaAskNote,
  };
}

export async function updateCajaSettings(
  prisma: PrismaClient,
  storeId: string,
  params: {
    nombre?: unknown;
    correo?: unknown;
    observacion?: unknown;
    cajaAskName?: unknown;
    cajaAskEmail?: unknown;
    cajaAskNote?: unknown;
  }
): Promise<CajaSettingsResult> {
  const updateData: any = {};
  const nextName = params.cajaAskName !== undefined ? params.cajaAskName : params.nombre;
  const nextEmail = params.cajaAskEmail !== undefined ? params.cajaAskEmail : params.correo;
  const nextNote = params.cajaAskNote !== undefined ? params.cajaAskNote : params.observacion;
  if (nextName !== undefined) updateData.cajaAskName = Boolean(nextName);
  if (nextEmail !== undefined) updateData.cajaAskEmail = Boolean(nextEmail);
  if (nextNote !== undefined) updateData.cajaAskNote = Boolean(nextNote);

  const updated = await prisma.store.update({
    where: { id: storeId },
    data: updateData,
    select: { id: true, cajaAskName: true, cajaAskEmail: true, cajaAskNote: true },
  });

  return {
    nombre: updated.cajaAskName,
    correo: updated.cajaAskEmail,
    observacion: updated.cajaAskNote,
  };
}

export async function listCajaCustomers(prisma: PrismaClient, storeId: string) {
  const customers = await prisma.storeCustomer.findMany({
    where: { storeId },
    orderBy: [{ ordersCount: 'desc' }, { updatedAt: 'desc' }],
    take: 500,
  });

  return customers.map((c: any) => ({
    ...c,
    totalSpent: Number(c.totalSpent || 0),
  }));
}

export async function upsertCajaCustomer(
  prisma: PrismaClient,
  storeId: string,
  params: {
    name?: unknown;
    phone?: unknown;
    countryCode?: unknown;
    email?: unknown;
    docType?: unknown;
    docNumber?: unknown;
    notes?: unknown;
    actorLabel?: string;
  }
) {
  const cleanName = String(params.name || '').trim();
  const cleanPhone = String(params.phone || '').replace(/\D/g, '');
  const cleanDial = String(params.countryCode || '+51').trim() || '+51';

  let existing: any = null;
  if (cleanPhone) {
    existing = await prisma.storeCustomer.findFirst({
      where: { storeId, phone: cleanPhone },
    });
  } else if (cleanName) {
    existing = await prisma.storeCustomer.findFirst({
      where: {
        storeId,
        phone: '',
        name: { equals: cleanName, mode: 'insensitive' },
      },
    });
  }

  const saved = existing
    ? await prisma.storeCustomer.update({
        where: { id: existing.id },
        data: {
          name: cleanName || existing.name,
          countryCode: cleanDial || existing.countryCode,
          ...(params.email !== undefined
            ? { email: params.email ? String(params.email).trim() : null }
            : {}),
          ...(params.docType !== undefined
            ? { docType: params.docType ? String(params.docType).trim() : null }
            : {}),
          ...(params.docNumber !== undefined
            ? { docNumber: params.docNumber ? String(params.docNumber).trim() : null }
            : {}),
          ...(params.notes !== undefined
            ? { notes: params.notes ? String(params.notes).trim() : null }
            : {}),
        },
      })
    : await prisma.storeCustomer.create({
        data: {
          storeId,
          name: cleanName || cleanPhone,
          phone: cleanPhone,
          countryCode: cleanDial,
          email: params.email ? String(params.email).trim() : null,
          docType: params.docType ? String(params.docType).trim() : null,
          docNumber: params.docNumber ? String(params.docNumber).trim() : null,
          notes: params.notes ? String(params.notes).trim() : null,
        },
      });

  const changedFields = ['name', 'countryCode']
    .concat(params.email !== undefined ? ['email'] : [])
    .concat(params.docType !== undefined ? ['docType'] : [])
    .concat(params.docNumber !== undefined ? ['docNumber'] : [])
    .concat(params.notes !== undefined ? ['notes'] : []);

  void domainEventBus.emit(
    'contact.updated',
    {
      storeId,
      customerId: saved.id,
      changedFields,
      source: 'caja',
      actor: params.actorLabel || 'Caja POS',
      updatedAt: new Date().toISOString(),
    },
    'caja'
  );

  return {
    isUpdate: Boolean(existing),
    customer: {
      ...saved,
      totalSpent: Number((saved as any).totalSpent || 0),
    },
  };
}

/**
 * Resumen de ventas registradas desde Caja / POS (por defecto del día de hoy).
 */
export async function getCajaSalesSummaryForAgent(
  prisma: PrismaClient,
  storeId: string,
  days = 1
) {
  const safeDays = Math.min(90, Math.max(1, Math.floor(Number(days) || 1)));
  const since = new Date();
  if (safeDays === 1) {
    since.setHours(0, 0, 0, 0);
  } else {
    since.setDate(since.getDate() - safeDays);
  }

  const orders = await prisma.order.findMany({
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

  const byMethod: Record<string, { count: number; total: number }> = {};
  let totalAmount = 0;
  let currency = 'PEN';

  for (const o of orders) {
    const amt = Number(o.amount || 0);
    totalAmount += amt;
    if (o.currency) currency = o.currency;
    const method = o.paymentMethod || 'Sin especificar';
    if (!byMethod[method]) byMethod[method] = { count: 0, total: 0 };
    byMethod[method].count += 1;
    byMethod[method].total = Number((byMethod[method].total + amt).toFixed(2));
  }

  return {
    periodDays: safeDays,
    sinceIso: since.toISOString(),
    ordersCount: orders.length,
    totalAmount: Number(totalAmount.toFixed(2)),
    currency,
    byPaymentMethod: byMethod,
    recentOrders: orders.slice(0, 10).map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber || o.id,
      amount: Number(o.amount || 0),
      paymentMethod: o.paymentMethod || null,
      createdAt: o.createdAt instanceof Date ? o.createdAt.toISOString() : String(o.createdAt),
    })),
  };
}

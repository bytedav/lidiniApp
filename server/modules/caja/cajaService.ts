import type { PrismaClient } from '@prisma/client';
import {
  findCajaOrdersSince,
  findCajaStoreSettingsById,
  updateCajaStoreSettingsById,
} from './cajaRepo';

export interface CajaSettingsResult {
  nombre: boolean;
  correo: boolean;
  observacion: boolean;
}

export async function getCajaSettings(
  prisma: PrismaClient,
  storeId: string
): Promise<CajaSettingsResult | null> {
  const store = await findCajaStoreSettingsById(prisma, storeId);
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

  const updated = await updateCajaStoreSettingsById(prisma, storeId, updateData);

  return {
    nombre: updated.cajaAskName,
    correo: updated.cajaAskEmail,
    observacion: updated.cajaAskNote,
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

  const orders = await findCajaOrdersSince(prisma, storeId, since);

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

import crypto from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import {
  connectShalomIntegrationRecord,
  disconnectShalomIntegrationRecord,
  fetchShippingAndPaymentsSummaryRecords,
  findManualPaymentMethodByIdentifier,
  findShippingZoneByIdentifier,
  findStorePaymentQrImages,
  replaceStoreShippingZonesInTx,
  updateManualPaymentMethodActive,
  updateShippingZoneActive,
  updateStoreMinOrderRecord,
  upsertBusinessHoursBatch,
  upsertStorePaymentConfigInTx,
  type NormalizedShippingZoneRecord,
} from './shippingPaymentsRepo';

export const ALL_DB_DAYS = [
  'Lunes',
  'Martes',
  'Miercoles',
  'Jueves',
  'Viernes',
  'Sabado',
  'Domingo',
] as const;

export interface ShippingPaymentsServiceDeps {
  prisma: PrismaClient;
  invalidateStoreLookupCache?: (keyOrId?: string) => void;
}

export function normalizeServerSchedules(rawSchedules: any[]) {
  const map = new Map<string, any>();
  for (const s of rawSchedules || []) {
    if (!s || !s.day) continue;
    const key =
      s.day === 'Miércoles' ? 'Miercoles' : s.day === 'Sábado' ? 'Sabado' : String(s.day);
    if (!map.has(key)) map.set(key, s);
  }
  return ALL_DB_DAYS.map((day) => {
    const existing = map.get(day);
    if (existing) return existing;
    return {
      day,
      mode: 'abierto_24h',
      ranges: [],
    };
  });
}

export async function saveStoreBusinessHoursSchedule(
  prisma: PrismaClient,
  storeId: string,
  businessHoursSchedule: any[]
) {
  const incomingByDay = new Map<string, any>();
  for (const s of businessHoursSchedule) {
    if (!s || !s.day) continue;
    const dayKey =
      s.day === 'Miércoles' ? 'Miercoles' : s.day === 'Sábado' ? 'Sabado' : String(s.day);
    if (!incomingByDay.has(dayKey)) incomingByDay.set(dayKey, s);
  }

  const schedIds: string[] = [];
  const schedDays: string[] = [];
  const schedModes: string[] = [];
  const trIds: string[] = [];
  const trDays: string[] = [];
  const trOpens: string[] = [];
  const trCloses: string[] = [];
  const nowStamp = Date.now();

  for (const dayKey of ALL_DB_DAYS) {
    const s = incomingByDay.get(dayKey);
    const modeDb = !s
      ? 'abierto_24h'
      : s.mode === 'cerrado'
        ? 'cerrado'
        : s.mode === 'con-horarios' || s.mode === 'con_horarios'
          ? 'con_horarios'
          : 'abierto_24h';
    schedIds.push(globalThis.crypto.randomUUID());
    schedDays.push(dayKey);
    schedModes.push(modeDb);
    if (modeDb === 'con_horarios' && Array.isArray(s?.ranges)) {
      s.ranges.forEach((r: any, idx: number) => {
        trIds.push(
          r.id || `tr_${nowStamp}_${dayKey}_${idx}_${Math.random().toString(36).slice(2, 6)}`
        );
        trDays.push(dayKey);
        trOpens.push(String(r.open || '09:00'));
        trCloses.push(String(r.close || '18:00'));
      });
    }
  }

  await upsertBusinessHoursBatch(prisma, {
    storeId,
    schedIds,
    schedDays,
    schedModes,
    trIds,
    trDays,
    trOpens,
    trCloses,
  });
}

export async function saveStoreShippingZones(
  prisma: PrismaClient,
  storeId: string,
  rawZones: any[]
) {
  const validTemplates = new Set([
    'motorizado',
    'shalom',
    'olva',
    'recojo_tienda',
    'personalizado',
  ]);
  const validCostModes = new Set(['gratis', 'fijo', 'rango', 'transportista']);

  const candidateZoneIds = rawZones.map((z) => String(z?.id || '').trim()).filter(Boolean);
  const candidateDtIds = rawZones
    .flatMap((z) => (Array.isArray(z?.deliveryTypes) ? z.deliveryTypes : []))
    .map((dt) => String(dt?.id || '').trim())
    .filter(Boolean);

  await replaceStoreShippingZonesInTx(
    prisma,
    storeId,
    candidateZoneIds,
    candidateDtIds,
    (badZoneIds, badDtIds) => {
      const normalizedZones: NormalizedShippingZoneRecord[] = [];
      for (let zIdx = 0; zIdx < rawZones.length; zIdx++) {
        const z = rawZones[zIdx];
        if (!z) continue;
        const rawZoneId = String(z.id || '').trim();
        const zoneId =
          rawZoneId && !badZoneIds.has(rawZoneId)
            ? rawZoneId
            : `${storeId}_${rawZoneId || globalThis.crypto.randomUUID()}`;

        const dts = Array.isArray(z.deliveryTypes) ? z.deliveryTypes : [];
        const normalizedDts: NormalizedShippingZoneRecord['deliveryTypes'] = [];

        for (let dtIdx = 0; dtIdx < dts.length; dtIdx++) {
          const dt = dts[dtIdx];
          if (!dt) continue;
          const rawDtId = String(dt.id || '').trim();
          const dtId =
            rawDtId && !badDtIds.has(rawDtId)
              ? rawDtId
              : `${zoneId}_${rawDtId || globalThis.crypto.randomUUID()}`;

          const template = validTemplates.has(String(dt.template || ''))
            ? String(dt.template)
            : 'personalizado';
          const costMode = validCostModes.has(String(dt.costMode || ''))
            ? String(dt.costMode)
            : 'fijo';

          const schedules = Array.isArray(dt.deliverySchedules) ? dt.deliverySchedules : [];
          const pickupHours = Array.isArray(dt.pickupHours) ? dt.pickupHours : [];

          normalizedDts.push({
            id: dtId,
            template,
            customName: dt.customName ? String(dt.customName) : null,
            isReady: Boolean(dt.isReady),
            costMode,
            fixedCost:
              dt.fixedCost != null && String(dt.fixedCost) !== '' ? String(dt.fixedCost) : null,
            minCost: dt.minCost != null && String(dt.minCost) !== '' ? String(dt.minCost) : null,
            maxCost: dt.maxCost != null && String(dt.maxCost) !== '' ? String(dt.maxCost) : null,
            freeShippingFrom:
              dt.freeShippingFrom != null && String(dt.freeShippingFrom) !== ''
                ? String(dt.freeShippingFrom)
                : null,
            carrierReference: dt.carrierReference ? String(dt.carrierReference) : null,
            deliveryDaysMode: String(dt.deliveryDaysMode || 'Todos los días'),
            otherSchedulesNote: dt.otherSchedulesNote ? String(dt.otherSchedulesNote) : null,
            pickupPointName: dt.pickupPointName ? String(dt.pickupPointName) : null,
            pickupAddress: dt.pickupAddress ? String(dt.pickupAddress) : null,
            pickupMapsUrl: dt.pickupMapsUrl ? String(dt.pickupMapsUrl) : null,
            pickupReadyValue:
              dt.pickupReadyValue != null && String(dt.pickupReadyValue) !== ''
                ? String(dt.pickupReadyValue)
                : null,
            pickupReadyUnit: dt.pickupReadyUnit ? String(dt.pickupReadyUnit) : null,
            pickupCutoffTime: dt.pickupCutoffTime ? String(dt.pickupCutoffTime) : null,
            pickupPromiseText: dt.pickupPromiseText ? String(dt.pickupPromiseText) : null,
            pickupPromiseAuto:
              typeof dt.pickupPromiseAuto === 'boolean' ? dt.pickupPromiseAuto : null,
            paymentAhead: Boolean(dt.paymentAhead),
            paymentOnDelivery:
              dt.paymentOnDelivery !== undefined ? Boolean(dt.paymentOnDelivery) : true,
            allowPartialPayments: Boolean(dt.allowPartialPayments),
            partialPaymentUnit: String(dt.partialPaymentUnit || '%'),
            partialPaymentMin:
              dt.partialPaymentMin != null && String(dt.partialPaymentMin) !== ''
                ? String(dt.partialPaymentMin)
                : null,
            requiredFields: Array.isArray(dt.requiredFields)
              ? dt.requiredFields.map((rf: any) => String(rf))
              : [],
            customGuideField: dt.customGuideField ? String(dt.customGuideField) : null,
            additionalRules: dt.additionalRules ? String(dt.additionalRules) : null,
            sortOrder: dtIdx,
            schedules: schedules.map((sp: any, spIdx: number) => ({
              id: `${dtId}_sp_${spIdx}_${globalThis.crypto.randomUUID().slice(0, 8)}`,
              from: String(sp?.from || '00:00'),
              to: String(sp?.to || '00:00'),
              promise: String(sp?.promise || ''),
              sortOrder: spIdx,
            })),
            pickupHours: pickupHours
              .filter((ph: any) => Boolean(ph?.day))
              .map((ph: any, phIdx: number) => ({
                day: String(ph.day),
                isOpen: ph.isOpen !== false,
                sortOrder: phIdx,
                slots: (Array.isArray(ph.slots) ? ph.slots : []).map((sl: any, sIdx: number) => ({
                  open: String(sl?.open || '09:00'),
                  close: String(sl?.close || '18:00'),
                  sortOrder: sIdx,
                })),
              })),
          });
        }

        normalizedZones.push({
          id: zoneId,
          name: String(z.name || 'Zona').trim() || 'Zona',
          isActive: z.isActive !== false,
          regions: Array.isArray(z.regions) ? z.regions.map((r: any) => String(r)) : [],
          sortOrder: zIdx,
          deliveryTypes: normalizedDts,
        });
      }
      return normalizedZones;
    }
  );
}

export async function saveStorePaymentConfig(
  prisma: PrismaClient,
  storeId: string,
  paymentConfig: Record<string, any>
): Promise<{ removedPaymentQrUrls: string[] }> {
  const pc = paymentConfig as any;
  const validTimings = new Set(['al_confirmar', 'antes_enviar', 'contraentrega']);
  const paymentTiming = validTimings.has(String(pc.paymentTiming || ''))
    ? String(pc.paymentTiming)
    : 'al_confirmar';
  const nextQrImages: string[] = Array.isArray(pc.qrImages)
    ? pc.qrImages
        .map((u: any) => String(u || '').trim())
        .filter((u: string) => Boolean(u) && !u.startsWith('blob:') && !u.startsWith('data:'))
    : [];

  let removedPaymentQrUrls: string[] = [];
  const prevConfig = await findStorePaymentQrImages(prisma, storeId);
  if (prevConfig?.qrImages?.length) {
    const nextQrSet = new Set(nextQrImages);
    removedPaymentQrUrls = prevConfig.qrImages.filter((u) => u && !nextQrSet.has(u.trim()));
  }

  const rawMethods = Array.isArray(pc.manualMethods) ? (pc.manualMethods as any[]) : undefined;

  await upsertStorePaymentConfigInTx(prisma, {
    storeId,
    configData: {
      onlinePaymentEnabled: Boolean(pc.onlinePaymentEnabled),
      mercadoPagoConnected: Boolean(pc.mercadoPagoConnected),
      mercadoPagoAccountLabel: String(pc.mercadoPagoAccountLabel || ''),
      mercadoPagoConnectedAt: pc.mercadoPagoConnectedAt
        ? String(pc.mercadoPagoConnectedAt)
        : null,
      paymentTiming,
      qrAttachmentEnabled: Boolean(pc.qrAttachmentEnabled),
      qrImages: nextQrImages,
      notifyNewReceipts: Boolean(pc.notifyNewReceipts),
      notifyBuyerRejection:
        pc.notifyBuyerRejection !== undefined ? Boolean(pc.notifyBuyerRejection) : true,
    },
    rawManualMethods: rawMethods,
    buildMethods: rawMethods
      ? (paymentConfigId, badMethodIds) =>
          rawMethods.map((m: any, mIdx: number) => {
            const rawId = String(m?.id || '').trim();
            const methodId =
              rawId && !badMethodIds.has(rawId)
                ? rawId
                : `${storeId}_${rawId || globalThis.crypto.randomUUID()}`;
            return {
              id: methodId,
              storeId,
              paymentConfigId,
              name: String(m?.name || 'Método de pago').trim() || 'Método de pago',
              instructions: String(m?.instructions || ''),
              category: String(m?.category || 'Otro').trim() || 'Otro',
              isActive: m?.isActive !== false,
              sortOrder: mIdx,
            };
          })
      : undefined,
  });

  return { removedPaymentQrUrls };
}

export async function connectOrDisconnectShalom(
  prisma: PrismaClient,
  storeId: string,
  params: {
    action?: string;
    accountUser?: string;
    password?: string;
    originAgency?: string;
  }
): Promise<
  | {
      ok: true;
      integration: {
        isConnected: boolean;
        accountUser: string;
        originAgency: string;
        connectedAt: string | null;
      };
    }
  | { ok: false; statusCode: number; error: string }
> {
  if (params.action === 'disconnect') {
    await disconnectShalomIntegrationRecord(prisma, storeId);
    return {
      ok: true,
      integration: { isConnected: false, accountUser: '', originAgency: '', connectedAt: null },
    };
  }

  const cleanUser = String(params.accountUser || '').trim();
  const cleanPass = String(params.password || '');
  if (!cleanUser) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Ingresa tu usuario o correo de Shalom Pro.',
    };
  }
  if (cleanPass.length < 4) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Ingresa tu contraseña de Shalom Pro.',
    };
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(cleanPass, salt, 32).toString('hex');
  const now = new Date();
  const originAgency = params.originAgency ? String(params.originAgency).trim() : null;

  await connectShalomIntegrationRecord(prisma, {
    storeId,
    accountUser: cleanUser,
    originAgency,
    connectedAt: now,
    passwordHash: `${salt}:${derived}`,
  });

  return {
    ok: true,
    integration: {
      isConnected: true,
      accountUser: cleanUser,
      originAgency: originAgency || '',
      connectedAt: now.toISOString(),
    },
  };
}

// ---------------------------------------------------------------------------
// Helpers orientados al agente IA (ModuleTools)
// ---------------------------------------------------------------------------

export async function getShippingAndPaymentsSummaryForAgent(
  prisma: PrismaClient,
  storeId: string
) {
  const [store, schedules, zones, paymentConfig, shalomRow] =
    await fetchShippingAndPaymentsSummaryRecords(prisma, storeId);

  if (!store) return null;

  return {
    currency: store.currency,
    minOrder: {
      general: Number(store.minOrderGeneral || 0),
      pickup: store.minOrderPickup != null ? Number(store.minOrderPickup) : null,
      delivery: store.minOrderDelivery != null ? Number(store.minOrderDelivery) : null,
    },
    businessHours: {
      hasBusinessHours: Boolean(store.hasBusinessHours),
      timezone: store.businessHoursTimezone,
      schedules: normalizeServerSchedules(schedules).map((d: any) => ({
        day: d.day,
        mode: d.mode,
        ranges: (d.ranges || []).map((r: any) => ({ open: r.open, close: r.close })),
      })),
    },
    shippingZones: zones.map((z) => ({
      id: z.id,
      name: z.name,
      isActive: z.isActive,
      regions: z.regions,
      deliveryTypes: z.deliveryTypes.map((dt) => ({
        id: dt.id,
        template: dt.template,
        name: dt.customName || dt.template,
        isReady: dt.isReady,
        costMode: dt.costMode,
        fixedCost: dt.fixedCost,
        minCost: dt.minCost,
        maxCost: dt.maxCost,
        freeShippingFrom: dt.freeShippingFrom,
        pickupPointName: dt.pickupPointName,
        pickupAddress: dt.pickupAddress,
      })),
    })),
    payments: {
      onlinePaymentEnabled: Boolean(paymentConfig?.onlinePaymentEnabled),
      mercadoPagoConnected: Boolean(paymentConfig?.mercadoPagoConnected),
      paymentTiming: paymentConfig?.paymentTiming || 'al_confirmar',
      qrAttachmentEnabled: Boolean(paymentConfig?.qrAttachmentEnabled),
      manualMethods: (paymentConfig?.manualMethods || []).map((m) => ({
        id: m.id,
        name: m.name,
        category: m.category,
        isActive: m.isActive,
      })),
    },
    shalom: {
      isConnected: Boolean(shalomRow?.isConnected),
      accountUser: shalomRow?.accountUser || null,
      originAgency: shalomRow?.originAgency || null,
    },
  };
}

export async function toggleManualPaymentMethodForAgent(
  deps: ShippingPaymentsServiceDeps,
  params: { storeId: string; methodIdentifier: string; isActive: boolean }
) {
  const { prisma, invalidateStoreLookupCache } = deps;
  const identifier = String(params.methodIdentifier || '').trim();
  if (!identifier) return null;

  const existing = await findManualPaymentMethodByIdentifier(prisma, params.storeId, identifier);
  if (!existing) return null;

  const updated = await updateManualPaymentMethodActive(prisma, existing.id, params.isActive);

  if (invalidateStoreLookupCache) {
    invalidateStoreLookupCache(params.storeId);
  }
  return updated;
}

export async function toggleShippingZoneStatusForAgent(
  deps: ShippingPaymentsServiceDeps,
  params: { storeId: string; zoneIdentifier: string; isActive: boolean }
) {
  const { prisma, invalidateStoreLookupCache } = deps;
  const identifier = String(params.zoneIdentifier || '').trim();
  if (!identifier) return null;

  const existing = await findShippingZoneByIdentifier(prisma, params.storeId, identifier);
  if (!existing) return null;

  const updated = await updateShippingZoneActive(prisma, existing.id, params.isActive);

  if (invalidateStoreLookupCache) {
    invalidateStoreLookupCache(params.storeId);
  }
  return updated;
}

export async function updateMinOrderSettingsForAgent(
  deps: ShippingPaymentsServiceDeps,
  params: {
    storeId: string;
    general?: number | null;
    pickup?: number | null;
    delivery?: number | null;
  }
) {
  const { prisma, invalidateStoreLookupCache } = deps;
  const data: Record<string, any> = {};

  if (params.general !== undefined && params.general !== null) {
    data.minOrderGeneral = Math.max(0, Number(params.general));
  }
  if (params.pickup !== undefined) {
    data.minOrderPickup = params.pickup === null ? null : Math.max(0, Number(params.pickup));
  }
  if (params.delivery !== undefined) {
    data.minOrderDelivery =
      params.delivery === null ? null : Math.max(0, Number(params.delivery));
  }

  if (Object.keys(data).length === 0) return null;

  const updated = await updateStoreMinOrderRecord(prisma, params.storeId, data);

  if (invalidateStoreLookupCache) {
    invalidateStoreLookupCache(updated.id);
    invalidateStoreLookupCache(updated.username);
  }
  return updated;
}

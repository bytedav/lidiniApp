import { PrismaClient } from '@prisma/client';
import {
  fetchShippingAndPaymentsSummaryRecords,
  findManualPaymentMethodByIdentifier,
  findShippingZoneByIdentifier,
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

const PICKUP_DAY_ORDER = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] as const;

const DEFAULT_COURIER_CUSTOM_NAMES: Record<string, string> = {
  olva: 'Olva Courier',
  shalom: 'Shalom',
};

function normalizePickupDayKey(rawDay: string): string {
  const low = rawDay.trim().toLowerCase();
  if (low.startsWith('lun')) return 'Lun';
  if (low.startsWith('mar')) return 'Mar';
  if (low.startsWith('mi')) return 'Mié';
  if (low.startsWith('jue')) return 'Jue';
  if (low.startsWith('vie')) return 'Vie';
  if (low.startsWith('s')) return 'Sáb';
  if (low.startsWith('dom')) return 'Dom';
  return rawDay.trim();
}

export function derivePickupDaysMode(
  pickupHours?: Array<{ day?: string; isOpen?: boolean }> | null
): string {
  if (!Array.isArray(pickupHours) || pickupHours.length === 0) return '';
  const openSet = new Set(
    pickupHours
      .filter((ph) => ph && ph.isOpen !== false && ph.day)
      .map((ph) => normalizePickupDayKey(String(ph.day)))
  );
  const openDays = PICKUP_DAY_ORDER.filter((d) => openSet.has(d));
  if (openDays.length === 0) return '';
  if (openDays.length === 7) return 'Todos los días';
  if (openDays.join(',') === 'Lun,Mar,Mié,Jue,Vie') return 'Lunes a Viernes';
  if (openDays.join(',') === 'Lun,Mar,Mié,Jue,Vie,Sáb') return 'Lunes a Sábado';
  const indices = openDays.map((d) => PICKUP_DAY_ORDER.indexOf(d));
  const isContiguous = indices.every((idx, i) => i === 0 || idx === indices[i - 1] + 1);
  if (isContiguous && openDays.length >= 3) {
    return `${openDays[0]} - ${openDays[openDays.length - 1]}`;
  }
  return openDays.join(', ');
}

export function normalizeShippingDeliveryTypeForRead<T extends Record<string, any>>(dt: T): T {
  if (!dt || typeof dt !== 'object') return dt;
  const template = String(dt.template || 'personalizado');
  const isPickup = template === 'recojo_tienda';
  const rawCustomName = dt.customName != null ? String(dt.customName).trim() : '';
  const defaultCourierName = DEFAULT_COURIER_CUSTOM_NAMES[template];
  const paymentAhead = Boolean(dt.paymentAhead);
  const paymentOnDelivery = paymentAhead ? false : Boolean(dt.paymentOnDelivery);
  const allowPartialPayments = paymentAhead ? Boolean(dt.allowPartialPayments) : false;

  return {
    ...dt,
    customName: rawCustomName || (defaultCourierName ?? (dt.customName || null)),
    deliveryDaysMode: isPickup
      ? derivePickupDaysMode(Array.isArray(dt.pickupHours) ? dt.pickupHours : [])
      : String(dt.deliveryDaysMode || 'Todos los días'),
    otherSchedulesNote: isPickup ? null : dt.otherSchedulesNote ?? null,
    deliverySchedules: isPickup
      ? []
      : Array.isArray(dt.deliverySchedules)
        ? dt.deliverySchedules
        : [],
    paymentAhead,
    paymentOnDelivery,
    allowPartialPayments,
    partialPaymentMin: allowPartialPayments ? dt.partialPaymentMin ?? null : null,
  };
}

export function normalizeShippingZonesForRead(zones: any[]): any[] {
  if (!Array.isArray(zones)) return [];
  return zones.map((z) => {
    if (!z || typeof z !== 'object') return z;
    return {
      ...z,
      deliveryTypes: Array.isArray(z.deliveryTypes)
        ? z.deliveryTypes.map((dt: any) => normalizeShippingDeliveryTypeForRead(dt))
        : [],
    };
  });
}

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
      s.ranges.forEach((r: any) => {
        trIds.push(globalThis.crypto.randomUUID());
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
    'olva',
    'shalom',
    'recojo_tienda',
    'personalizado',
  ]);
  const validCostModes = new Set(['gratis', 'fijo', 'rango', 'transportista']);

  const candidateZoneIds = rawZones.map((z) => String(z?.id || '').trim()).filter(Boolean);
  const candidateDtIds = rawZones
    .flatMap((z) => (Array.isArray(z?.deliveryTypes) ? z.deliveryTypes : []))
    .map((dt) => String(dt?.id || '').trim())
    .filter(Boolean);

  const savedZones = await replaceStoreShippingZonesInTx(
    prisma,
    storeId,
    candidateZoneIds,
    candidateDtIds,
    (badZoneIds, badDtIds) => {
      const normalizedZones: NormalizedShippingZoneRecord[] = [];
      const usedZoneIds = new Set<string>();
      const usedDtIds = new Set<string>();
      for (let zIdx = 0; zIdx < rawZones.length; zIdx++) {
        const z = rawZones[zIdx];
        if (!z) continue;
        const rawZoneId = String(z.id || '').trim();
        let zoneId =
          rawZoneId && !badZoneIds.has(rawZoneId) && !usedZoneIds.has(rawZoneId)
            ? rawZoneId
            : globalThis.crypto.randomUUID();
        while (badZoneIds.has(zoneId) || usedZoneIds.has(zoneId)) {
          zoneId = globalThis.crypto.randomUUID();
        }
        usedZoneIds.add(zoneId);

        const dts = Array.isArray(z.deliveryTypes) ? z.deliveryTypes : [];
        const normalizedDts: NormalizedShippingZoneRecord['deliveryTypes'] = [];

        for (let dtIdx = 0; dtIdx < dts.length; dtIdx++) {
          const dt = dts[dtIdx];
          if (!dt) continue;
          const rawDtId = String(dt.id || '').trim();
          let dtId =
            rawDtId && !badDtIds.has(rawDtId) && !usedDtIds.has(rawDtId)
              ? rawDtId
              : globalThis.crypto.randomUUID();
          while (badDtIds.has(dtId) || usedDtIds.has(dtId)) {
            dtId = globalThis.crypto.randomUUID();
          }
          usedDtIds.add(dtId);

          const template = validTemplates.has(String(dt.template || ''))
            ? String(dt.template)
            : 'personalizado';
          const isPickup = template === 'recojo_tienda';
          const costMode = validCostModes.has(String(dt.costMode || ''))
            ? String(dt.costMode)
            : 'fijo';

          const pickupHours = Array.isArray(dt.pickupHours) ? dt.pickupHours : [];
          const normalizedPickupHours = pickupHours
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
            }));

          const schedules = isPickup
            ? []
            : Array.isArray(dt.deliverySchedules)
              ? dt.deliverySchedules
              : [];

          const rawCustomName = dt.customName ? String(dt.customName).trim() : '';
          const defaultCourierName = DEFAULT_COURIER_CUSTOM_NAMES[template];
          const customName = rawCustomName || defaultCourierName || null;

          const paymentAhead = Boolean(dt.paymentAhead);
          const paymentOnDelivery = paymentAhead ? false : Boolean(dt.paymentOnDelivery);
          const allowPartialPayments = paymentAhead ? Boolean(dt.allowPartialPayments) : false;
          const partialPaymentMin =
            allowPartialPayments &&
            dt.partialPaymentMin != null &&
            String(dt.partialPaymentMin).trim() !== ''
              ? String(dt.partialPaymentMin).trim()
              : null;

          const deliveryDaysMode = isPickup
            ? derivePickupDaysMode(normalizedPickupHours)
            : String(dt.deliveryDaysMode || 'Todos los días');

          normalizedDts.push({
            id: dtId,
            template,
            customName,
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
            deliveryDaysMode,
            otherSchedulesNote:
              !isPickup && dt.otherSchedulesNote ? String(dt.otherSchedulesNote) : null,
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
            paymentAhead,
            paymentOnDelivery,
            allowPartialPayments,
            partialPaymentUnit: dt.partialPaymentUnit === 'S/' ? 'S/' : '%',
            partialPaymentMin,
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
            pickupHours: normalizedPickupHours,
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

  return normalizeShippingZonesForRead(
    savedZones.map((z) => ({
      id: z.id,
      name: z.name,
      isActive: z.isActive,
      regions: z.regions,
      deliveryTypes: z.deliveryTypes.map((dt) => ({
        ...dt,
        deliverySchedules: dt.schedules.map((sp) => ({
          id: sp.id,
          from: sp.from,
          to: sp.to,
          promise: sp.promise,
        })),
        pickupHours: dt.pickupHours.map((ph) => ({
          day: ph.day,
          isOpen: ph.isOpen,
          slots: ph.slots.map((sl) => ({ open: sl.open, close: sl.close })),
        })),
      })),
    }))
  );
}

export async function saveStorePaymentConfig(
  prisma: PrismaClient,
  storeId: string,
  paymentConfig: Record<string, any>
): Promise<{ removedPaymentQrUrls: string[]; paymentConfig: Record<string, any> }> {
  const pc = paymentConfig as any;
  const sanitizeQrList = (rawList: unknown): string[] =>
    Array.isArray(rawList)
      ? rawList
          .map((u: any) => String(u || '').trim())
          .filter((u: string) => Boolean(u) && !u.startsWith('blob:') && !u.startsWith('data:'))
          .slice(0, 5)
      : [];

  const nextGlobalQrImages = sanitizeQrList(pc.qrImages);
  const rawMethods = Array.isArray(pc.manualMethods) ? (pc.manualMethods as any[]) : undefined;
  const nextMethodQrUrls = rawMethods
    ? rawMethods.flatMap((m: any) => sanitizeQrList(m?.qrImages))
    : [];

  const txRes = await upsertStorePaymentConfigInTx(prisma, {
    storeId,
    configData: {
      requestedOnlinePaymentEnabled: Boolean(pc.onlinePaymentEnabled),
      qrAttachmentEnabled: Boolean(pc.qrAttachmentEnabled),
      qrImages: nextGlobalQrImages,
      notifyNewReceipts: Boolean(pc.notifyNewReceipts),
      notifyBuyerRejection:
        pc.notifyBuyerRejection !== undefined ? Boolean(pc.notifyBuyerRejection) : true,
    },
    rawManualMethods: rawMethods,
    buildMethods: rawMethods
      ? (paymentConfigId, badMethodIds) => {
          const usedMethodIds = new Set<string>();
          return rawMethods.map((m: any, mIdx: number) => {
            const rawId = String(m?.id || '').trim();
            let methodId =
              rawId && !badMethodIds.has(rawId) && !usedMethodIds.has(rawId)
                ? rawId
                : globalThis.crypto.randomUUID();
            while (badMethodIds.has(methodId) || usedMethodIds.has(methodId)) {
              methodId = globalThis.crypto.randomUUID();
            }
            usedMethodIds.add(methodId);
            return {
              id: methodId,
              storeId,
              paymentConfigId,
              name: String(m?.name || 'Método de pago').trim() || 'Método de pago',
              instructions: String(m?.instructions || ''),
              category: String(m?.category || 'Otro').trim() || 'Otro',
              isActive: m?.isActive !== false,
              qrAttachmentEnabled: Boolean(m?.qrAttachmentEnabled),
              qrImages: sanitizeQrList(m?.qrImages),
              sortOrder: mIdx,
            };
          });
        }
      : undefined,
  });

  let removedPaymentQrUrls: string[] = [];
  if (txRes.prevQrImages.length > 0) {
    const nextQrSet = new Set([...nextGlobalQrImages, ...nextMethodQrUrls]);
    removedPaymentQrUrls = txRes.prevQrImages.filter((u) => u && !nextQrSet.has(u.trim()));
  }

  return { removedPaymentQrUrls, paymentConfig: txRes.paymentConfig };
}

// ---------------------------------------------------------------------------
// Helpers orientados al agente IA (ModuleTools)
// ---------------------------------------------------------------------------

export async function getShippingAndPaymentsSummaryForAgent(
  prisma: PrismaClient,
  storeId: string
) {
  const [store, schedules, zones, paymentConfig, mpCredential] =
    await fetchShippingAndPaymentsSummaryRecords(prisma, storeId);

  if (!store) return null;
  const hasActiveMpCred = Boolean(
    mpCredential && mpCredential.status === 'active' && mpCredential.accessTokenEnc
  );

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
      deliveryTypes: z.deliveryTypes.map((dt) => {
        const cleanCustomName = (dt.customName || '').trim();
        const fallbackName =
          DEFAULT_COURIER_CUSTOM_NAMES[dt.template] ||
          (dt.template === 'motorizado'
            ? 'Motorizado'
            : dt.template === 'recojo_tienda'
              ? 'Recojo en tienda'
              : dt.template);
        return {
          id: dt.id,
          template: dt.template,
          name: cleanCustomName || fallbackName,
          isReady: dt.isReady,
          costMode: dt.costMode,
          fixedCost: dt.fixedCost,
          minCost: dt.minCost,
          maxCost: dt.maxCost,
          freeShippingFrom: dt.freeShippingFrom,
          pickupPointName: dt.pickupPointName,
          pickupAddress: dt.pickupAddress,
        };
      }),
    })),
    payments: {
      onlinePaymentEnabled: hasActiveMpCred && Boolean(paymentConfig?.onlinePaymentEnabled),
      mercadoPagoConnected: hasActiveMpCred,
      qrAttachmentEnabled: Boolean(paymentConfig?.qrAttachmentEnabled),
      manualMethods: (paymentConfig?.manualMethods || []).map((m) => ({
        id: m.id,
        name: m.name,
        category: m.category,
        isActive: m.isActive,
        qrAttachmentEnabled: Boolean((m as any).qrAttachmentEnabled),
        qrImagesCount: Array.isArray((m as any).qrImages) ? (m as any).qrImages.length : 0,
      })),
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

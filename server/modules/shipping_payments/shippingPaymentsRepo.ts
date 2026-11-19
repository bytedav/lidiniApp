import { PrismaClient } from '@prisma/client';

export interface BusinessHourUnnestBatch {
  storeId: string;
  schedIds: string[];
  schedDays: string[];
  schedModes: string[];
  trIds: string[];
  trDays: string[];
  trOpens: string[];
  trCloses: string[];
}

export async function upsertBusinessHoursBatch(
  prisma: PrismaClient,
  batch: BusinessHourUnnestBatch
) {
  await prisma.$executeRawUnsafe(
    `WITH ds AS (
       INSERT INTO "day_schedules" ("id", "storeId", "day", "mode")
       SELECT v.id, $1, v.day::"DayOfWeek", v.mode::"DayScheduleMode"
       FROM unnest($2::text[], $3::text[], $4::text[]) AS v(id, day, mode)
       ON CONFLICT ("storeId", "day") DO UPDATE SET "mode" = EXCLUDED."mode"
       RETURNING "id", "day"::text AS "day", "mode"::text AS "mode"
     ),
     del_tr AS (
       DELETE FROM "time_ranges" tr
       USING ds
       WHERE tr."scheduleId" = ds."id"
     )
     INSERT INTO "time_ranges" ("id", "scheduleId", "open", "close")
     SELECT r.id, ds."id", r.open, r.close
     FROM unnest($5::text[], $6::text[], $7::text[], $8::text[]) AS r(id, day, open, close)
     JOIN ds ON ds."day" = r.day AND ds."mode" = 'con_horarios'`,
    batch.storeId,
    batch.schedIds,
    batch.schedDays,
    batch.schedModes,
    batch.trIds,
    batch.trDays,
    batch.trOpens,
    batch.trCloses
  );
}

export interface NormalizedShippingZoneRecord {
  id: string;
  name: string;
  isActive: boolean;
  regions: string[];
  sortOrder: number;
  deliveryTypes: Array<{
    id: string;
    template: string;
    customName: string | null;
    isReady: boolean;
    costMode: string;
    fixedCost: string | null;
    minCost: string | null;
    maxCost: string | null;
    freeShippingFrom: string | null;
    carrierReference: string | null;
    deliveryDaysMode: string;
    otherSchedulesNote: string | null;
    pickupPointName: string | null;
    pickupAddress: string | null;
    pickupMapsUrl: string | null;
    pickupReadyValue: string | null;
    pickupReadyUnit: string | null;
    pickupCutoffTime: string | null;
    pickupPromiseText: string | null;
    pickupPromiseAuto: boolean | null;
    paymentAhead: boolean;
    paymentOnDelivery: boolean;
    allowPartialPayments: boolean;
    partialPaymentUnit: string;
    partialPaymentMin: string | null;
    requiredFields: string[];
    customGuideField: string | null;
    additionalRules: string | null;
    sortOrder: number;
    schedules: Array<{
      id: string;
      from: string;
      to: string;
      promise: string;
      sortOrder: number;
    }>;
    pickupHours: Array<{
      day: string;
      isOpen: boolean;
      sortOrder: number;
      slots: Array<{ open: string; close: string; sortOrder: number }>;
    }>;
  }>;
}

export async function replaceStoreShippingZonesInTx(
  prisma: PrismaClient,
  storeId: string,
  candidateZoneIds: string[],
  candidateDtIds: string[],
  buildZones: (badZoneIds: Set<string>, badDtIds: Set<string>) => NormalizedShippingZoneRecord[]
) {
  await prisma.$transaction(async (tx) => {
    const collidingZones = candidateZoneIds.length
      ? await tx.shippingZone.findMany({
          where: { id: { in: candidateZoneIds }, storeId: { not: storeId } },
          select: { id: true },
        })
      : [];
    const badZoneIds = new Set(collidingZones.map((z) => z.id));

    const collidingDts = candidateDtIds.length
      ? await tx.shippingDeliveryType.findMany({
          where: { id: { in: candidateDtIds }, zone: { storeId: { not: storeId } } },
          select: { id: true },
        })
      : [];
    const badDtIds = new Set(collidingDts.map((dt) => dt.id));

    await tx.shippingZone.deleteMany({ where: { storeId } });

    const zones = buildZones(badZoneIds, badDtIds);
    for (const z of zones) {
      await tx.shippingZone.create({
        data: {
          id: z.id,
          storeId,
          name: z.name,
          isActive: z.isActive,
          regions: z.regions,
          sortOrder: z.sortOrder,
        },
      });

      for (const dt of z.deliveryTypes) {
        await tx.shippingDeliveryType.create({
          data: {
            id: dt.id,
            zoneId: z.id,
            template: dt.template as any,
            customName: dt.customName,
            isReady: dt.isReady,
            costMode: dt.costMode as any,
            fixedCost: dt.fixedCost,
            minCost: dt.minCost,
            maxCost: dt.maxCost,
            freeShippingFrom: dt.freeShippingFrom,
            carrierReference: dt.carrierReference,
            deliveryDaysMode: dt.deliveryDaysMode,
            otherSchedulesNote: dt.otherSchedulesNote,
            pickupPointName: dt.pickupPointName,
            pickupAddress: dt.pickupAddress,
            pickupMapsUrl: dt.pickupMapsUrl,
            pickupReadyValue: dt.pickupReadyValue,
            pickupReadyUnit: dt.pickupReadyUnit,
            pickupCutoffTime: dt.pickupCutoffTime,
            pickupPromiseText: dt.pickupPromiseText,
            pickupPromiseAuto: dt.pickupPromiseAuto,
            paymentAhead: dt.paymentAhead,
            paymentOnDelivery: dt.paymentOnDelivery,
            allowPartialPayments: dt.allowPartialPayments,
            partialPaymentUnit: dt.partialPaymentUnit,
            partialPaymentMin: dt.partialPaymentMin,
            requiredFields: dt.requiredFields,
            customGuideField: dt.customGuideField,
            additionalRules: dt.additionalRules,
            sortOrder: dt.sortOrder,
          },
        });

        if (dt.schedules.length > 0) {
          await tx.shippingSchedulePromise.createMany({
            data: dt.schedules.map((sp) => ({
              id: sp.id,
              deliveryTypeId: dt.id,
              from: sp.from,
              to: sp.to,
              promise: sp.promise,
              sortOrder: sp.sortOrder,
            })),
          });
        }

        for (const ph of dt.pickupHours) {
          const phRow = await tx.shippingPickupDaySchedule.create({
            data: {
              deliveryTypeId: dt.id,
              day: ph.day,
              isOpen: ph.isOpen,
              sortOrder: ph.sortOrder,
            },
          });
          if (ph.slots.length > 0) {
            await tx.shippingPickupTimeSlot.createMany({
              data: ph.slots.map((sl) => ({
                pickupDayId: phRow.id,
                open: sl.open,
                close: sl.close,
                sortOrder: sl.sortOrder,
              })),
            });
          }
        }
      }
    }
  });
}

export async function findStorePaymentQrImages(prisma: PrismaClient, storeId: string) {
  return prisma.storePaymentConfig.findUnique({
    where: { storeId },
    select: { qrImages: true },
  });
}

export async function upsertStorePaymentConfigInTx(
  prisma: PrismaClient,
  params: {
    storeId: string;
    configData: {
      onlinePaymentEnabled: boolean;
      mercadoPagoConnected: boolean;
      mercadoPagoAccountLabel: string;
      mercadoPagoConnectedAt: string | null;
      paymentTiming: string;
      qrAttachmentEnabled: boolean;
      qrImages: string[];
      notifyNewReceipts: boolean;
      notifyBuyerRejection: boolean;
    };
    rawManualMethods?: any[];
    buildMethods?: (
      paymentConfigId: string,
      badMethodIds: Set<string>
    ) => Array<{
      id: string;
      storeId: string;
      paymentConfigId: string;
      name: string;
      instructions: string;
      category: string;
      isActive: boolean;
      sortOrder: number;
    }>;
  }
) {
  const { storeId, configData, rawManualMethods, buildMethods } = params;

  await prisma.$transaction(async (tx) => {
    const upsertedCfg = await tx.storePaymentConfig.upsert({
      where: { storeId },
      update: {
        onlinePaymentEnabled: configData.onlinePaymentEnabled,
        mercadoPagoConnected: configData.mercadoPagoConnected,
        mercadoPagoAccountLabel: configData.mercadoPagoAccountLabel,
        mercadoPagoConnectedAt: configData.mercadoPagoConnectedAt,
        paymentTiming: configData.paymentTiming as any,
        qrAttachmentEnabled: configData.qrAttachmentEnabled,
        qrImages: configData.qrImages,
        notifyNewReceipts: configData.notifyNewReceipts,
        notifyBuyerRejection: configData.notifyBuyerRejection,
      },
      create: {
        id: `paycfg_${storeId}`,
        storeId,
        onlinePaymentEnabled: configData.onlinePaymentEnabled,
        mercadoPagoConnected: configData.mercadoPagoConnected,
        mercadoPagoAccountLabel: configData.mercadoPagoAccountLabel,
        mercadoPagoConnectedAt: configData.mercadoPagoConnectedAt,
        paymentTiming: configData.paymentTiming as any,
        qrAttachmentEnabled: configData.qrAttachmentEnabled,
        qrImages: configData.qrImages,
        notifyNewReceipts: configData.notifyNewReceipts,
        notifyBuyerRejection: configData.notifyBuyerRejection,
      },
    });

    if (Array.isArray(rawManualMethods) && buildMethods) {
      const candidateMethodIds = rawManualMethods
        .map((m) => String(m?.id || '').trim())
        .filter(Boolean);
      const collidingMethods = candidateMethodIds.length
        ? await tx.storeManualPaymentMethod.findMany({
            where: { id: { in: candidateMethodIds }, storeId: { not: storeId } },
            select: { id: true },
          })
        : [];
      const badMethodIds = new Set(collidingMethods.map((m) => m.id));

      await tx.storeManualPaymentMethod.deleteMany({ where: { storeId } });
      const rows = buildMethods(upsertedCfg.id, badMethodIds);
      if (rows.length > 0) {
        await tx.storeManualPaymentMethod.createMany({ data: rows });
      }
    }
  });
}

export async function disconnectShalomIntegrationRecord(prisma: PrismaClient, storeId: string) {
  return prisma.storeShippingIntegration.upsert({
    where: { storeId_provider: { storeId, provider: 'shalom' } },
    update: {
      isConnected: false,
      accountUser: null,
      originAgency: null,
      connectedAt: null,
      config: {},
    },
    create: {
      storeId,
      provider: 'shalom',
      isConnected: false,
      config: {},
    },
  });
}

export async function connectShalomIntegrationRecord(
  prisma: PrismaClient,
  params: {
    storeId: string;
    accountUser: string;
    originAgency: string | null;
    connectedAt: Date;
    passwordHash: string;
  }
) {
  return prisma.storeShippingIntegration.upsert({
    where: { storeId_provider: { storeId: params.storeId, provider: 'shalom' } },
    update: {
      isConnected: true,
      accountUser: params.accountUser,
      originAgency: params.originAgency,
      connectedAt: params.connectedAt,
      config: { passwordHash: params.passwordHash },
    },
    create: {
      storeId: params.storeId,
      provider: 'shalom',
      isConnected: true,
      accountUser: params.accountUser,
      originAgency: params.originAgency,
      connectedAt: params.connectedAt,
      config: { passwordHash: params.passwordHash },
    },
  });
}

export async function fetchShippingAndPaymentsSummaryRecords(
  prisma: PrismaClient,
  storeId: string
) {
  return Promise.all([
    prisma.store.findUnique({
      where: { id: storeId },
      select: {
        id: true,
        username: true,
        currency: true,
        hasBusinessHours: true,
        businessHoursTimezone: true,
        minOrderGeneral: true,
        minOrderPickup: true,
        minOrderDelivery: true,
      },
    }),
    prisma.daySchedule.findMany({
      where: { storeId },
      include: { ranges: true },
    }),
    prisma.shippingZone.findMany({
      where: { storeId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: {
        deliveryTypes: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        },
      },
    }),
    prisma.storePaymentConfig.findUnique({
      where: { storeId },
      include: {
        manualMethods: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        },
      },
    }),
    prisma.storeShippingIntegration.findUnique({
      where: { storeId_provider: { storeId, provider: 'shalom' } },
      select: { isConnected: true, accountUser: true, originAgency: true },
    }),
  ]);
}

export async function findManualPaymentMethodByIdentifier(
  prisma: PrismaClient,
  storeId: string,
  identifier: string
) {
  return (
    (await prisma.storeManualPaymentMethod.findFirst({
      where: { id: identifier, storeId },
    })) ||
    (await prisma.storeManualPaymentMethod.findFirst({
      where: {
        storeId,
        name: { equals: identifier, mode: 'insensitive' },
      },
    }))
  );
}

export async function updateManualPaymentMethodActive(
  prisma: PrismaClient,
  methodId: string,
  isActive: boolean
) {
  return prisma.storeManualPaymentMethod.update({
    where: { id: methodId },
    data: { isActive },
  });
}

export async function findShippingZoneByIdentifier(
  prisma: PrismaClient,
  storeId: string,
  identifier: string
) {
  return (
    (await prisma.shippingZone.findFirst({
      where: { id: identifier, storeId },
    })) ||
    (await prisma.shippingZone.findFirst({
      where: {
        storeId,
        name: { equals: identifier, mode: 'insensitive' },
      },
    }))
  );
}

export async function updateShippingZoneActive(
  prisma: PrismaClient,
  zoneId: string,
  isActive: boolean
) {
  return prisma.shippingZone.update({
    where: { id: zoneId },
    data: { isActive },
  });
}

export async function updateStoreMinOrderRecord(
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
      minOrderGeneral: true,
      minOrderPickup: true,
      minOrderDelivery: true,
    },
  });
}

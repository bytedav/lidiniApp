import { PrismaClient } from '@prisma/client';

const shippingPaymentWriteQueueByStoreId = new Map<string, Promise<unknown>>();

function enqueueShippingPaymentWrite<T>(storeId: string, task: () => Promise<T>): Promise<T> {
  const previous = shippingPaymentWriteQueueByStoreId.get(storeId) || Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  const cleanup = next.finally(() => {
    if (shippingPaymentWriteQueueByStoreId.get(storeId) === cleanup) {
      shippingPaymentWriteQueueByStoreId.delete(storeId);
    }
  });
  shippingPaymentWriteQueueByStoreId.set(storeId, cleanup);
  return next;
}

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
  return enqueueShippingPaymentWrite(batch.storeId, async () => {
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
  });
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
): Promise<NormalizedShippingZoneRecord[]> {
  return enqueueShippingPaymentWrite(storeId, async () => {
    const [collidingZones, collidingDts] = await Promise.all([
      candidateZoneIds.length
        ? prisma.shippingZone.findMany({
            where: { id: { in: candidateZoneIds }, storeId: { not: storeId } },
            select: { id: true },
          })
        : Promise.resolve([]),
      candidateDtIds.length
        ? prisma.shippingDeliveryType.findMany({
            where: { id: { in: candidateDtIds }, zone: { storeId: { not: storeId } } },
            select: { id: true },
          })
        : Promise.resolve([]),
    ]);
    const badZoneIds = new Set(collidingZones.map((z) => z.id));
    const badDtIds = new Set(collidingDts.map((dt) => dt.id));

    return prisma.$transaction(async (tx) => {
      await tx.shippingZone.deleteMany({ where: { storeId } });

      const zones = buildZones(badZoneIds, badDtIds);
      if (zones.length === 0) return zones;

    const zoneRows = zones.map((z) => ({
      id: z.id,
      storeId,
      name: z.name,
      isActive: z.isActive,
      regions: z.regions,
      sortOrder: z.sortOrder,
    }));

    const dtRows: any[] = [];
    const spRows: any[] = [];
    const phRows: Array<{
      id: string;
      deliveryTypeId: string;
      day: string;
      isOpen: boolean;
      sortOrder: number;
    }> = [];
    const slotRows: Array<{
      pickupDayId: string;
      open: string;
      close: string;
      sortOrder: number;
    }> = [];

    for (const z of zones) {
      for (const dt of z.deliveryTypes) {
        dtRows.push({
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
        });

        for (const sp of dt.schedules) {
          spRows.push({
            id: sp.id,
            deliveryTypeId: dt.id,
            from: sp.from,
            to: sp.to,
            promise: sp.promise,
            sortOrder: sp.sortOrder,
          });
        }

        for (const ph of dt.pickupHours) {
          const phId = globalThis.crypto.randomUUID();
          phRows.push({
            id: phId,
            deliveryTypeId: dt.id,
            day: ph.day,
            isOpen: ph.isOpen,
            sortOrder: ph.sortOrder,
          });
          for (const sl of ph.slots) {
            slotRows.push({
              pickupDayId: phId,
              open: sl.open,
              close: sl.close,
              sortOrder: sl.sortOrder,
            });
          }
        }
      }
    }

    await tx.shippingZone.createMany({ data: zoneRows });
    if (dtRows.length > 0) {
      await tx.shippingDeliveryType.createMany({ data: dtRows });
    }
    if (spRows.length > 0) {
      await tx.shippingSchedulePromise.createMany({ data: spRows });
    }
    if (phRows.length > 0) {
      await tx.shippingPickupDaySchedule.createMany({ data: phRows });
    }
    if (slotRows.length > 0) {
      await tx.shippingPickupTimeSlot.createMany({ data: slotRows });
    }

    return zones;
    });
  });
}

export async function findStorePaymentQrImages(prisma: PrismaClient, storeId: string) {
  const [payCfg, methodRows] = await Promise.all([
    prisma.storePaymentConfig.findUnique({
      where: { storeId },
      select: { qrImages: true },
    }),
    prisma.storeManualPaymentMethod.findMany({
      where: { storeId },
      select: { qrImages: true },
    }),
  ]);
  const merged = [
    ...(payCfg?.qrImages || []),
    ...methodRows.flatMap((m) => m.qrImages || []),
  ];
  return { qrImages: merged };
}

export async function upsertStorePaymentConfigInTx(
  prisma: PrismaClient,
  params: {
    storeId: string;
    configData: {
      requestedOnlinePaymentEnabled: boolean;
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
      qrAttachmentEnabled: boolean;
      qrImages: string[];
      sortOrder: number;
    }>;
  }
) {
  const { storeId, configData, rawManualMethods, buildMethods } = params;

  return enqueueShippingPaymentWrite(storeId, () =>
    prisma.$transaction(async (tx) => {
    const [cred, prevCfg, relatedMethods] = await Promise.all([
      tx.storeMercadoPagoCredential.findUnique({
        where: { storeId },
        select: {
          status: true,
          accountLabel: true,
          connectedAt: true,
          accessTokenEnc: true,
        },
      }),
      tx.storePaymentConfig.findUnique({
        where: { storeId },
        select: { qrImages: true },
      }),
      tx.storeManualPaymentMethod.findMany({
        where:
          Array.isArray(rawManualMethods) && rawManualMethods.length > 0
            ? {
                OR: [
                  { storeId },
                  {
                    id: {
                      in: rawManualMethods
                        .map((m) => String(m?.id || '').trim())
                        .filter(Boolean),
                    },
                  },
                ],
              }
            : { storeId },
        select: { id: true, storeId: true, qrImages: true },
      }),
    ]);

    const hasActiveCred = Boolean(cred && cred.status === 'active' && cred.accessTokenEnc);
    const mercadoPagoConnected = hasActiveCred;
    const mercadoPagoAccountLabel = hasActiveCred ? cred!.accountLabel : '';
    const mercadoPagoConnectedAt = hasActiveCred ? cred!.connectedAt : null;
    const onlinePaymentEnabled = hasActiveCred ? configData.requestedOnlinePaymentEnabled : false;

    await tx.$executeRawUnsafe(`SELECT set_config('app.allow_mp_payment_sync', 'true', true)`);

    const upsertedCfg = await tx.storePaymentConfig.upsert({
      where: { storeId },
      update: {
        onlinePaymentEnabled,
        mercadoPagoConnected,
        mercadoPagoAccountLabel,
        mercadoPagoConnectedAt,
        qrAttachmentEnabled: configData.qrAttachmentEnabled,
        qrImages: configData.qrImages,
        notifyNewReceipts: configData.notifyNewReceipts,
        notifyBuyerRejection: configData.notifyBuyerRejection,
      },
      create: {
        id: `paycfg_${storeId}`,
        storeId,
        onlinePaymentEnabled,
        mercadoPagoConnected,
        mercadoPagoAccountLabel,
        mercadoPagoConnectedAt,
        qrAttachmentEnabled: configData.qrAttachmentEnabled,
        qrImages: configData.qrImages,
        notifyNewReceipts: configData.notifyNewReceipts,
        notifyBuyerRejection: configData.notifyBuyerRejection,
      },
    });

    const badMethodIds = new Set(
      relatedMethods.filter((m) => m.storeId !== storeId).map((m) => m.id)
    );
    const prevQrImages = [
      ...(prevCfg?.qrImages || []),
      ...relatedMethods
        .filter((m) => m.storeId === storeId)
        .flatMap((m) => m.qrImages || []),
    ];

    let savedMethods: Array<{
      id: string;
      name: string;
      instructions: string;
      category: string;
      isActive: boolean;
      qrAttachmentEnabled: boolean;
      qrImages: string[];
    }> = [];

    if (Array.isArray(rawManualMethods) && buildMethods) {
      await tx.storeManualPaymentMethod.deleteMany({ where: { storeId } });
      const rows = buildMethods(upsertedCfg.id, badMethodIds);
      if (rows.length > 0) {
        await tx.storeManualPaymentMethod.createMany({ data: rows });
      }
      savedMethods = rows.map((r) => ({
        id: r.id,
        name: r.name,
        instructions: r.instructions,
        category: r.category,
        isActive: r.isActive,
        qrAttachmentEnabled: r.qrAttachmentEnabled,
        qrImages: r.qrImages,
      }));
    }

    return {
      prevQrImages,
      paymentConfig: {
        id: upsertedCfg.id,
        onlinePaymentEnabled,
        mercadoPagoConnected,
        mercadoPagoAccountLabel,
        mercadoPagoConnectedAt: mercadoPagoConnectedAt ? mercadoPagoConnectedAt.toISOString() : null,
        qrAttachmentEnabled: configData.qrAttachmentEnabled,
        qrImages: configData.qrImages,
        notifyNewReceipts: configData.notifyNewReceipts,
        notifyBuyerRejection: configData.notifyBuyerRejection,
        ...(Array.isArray(rawManualMethods) ? { manualMethods: savedMethods } : {}),
      },
    };
    })
  );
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
    prisma.storeMercadoPagoCredential.findUnique({
      where: { storeId },
      select: { status: true, accessTokenEnc: true },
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

export async function findOrderForOnlinePaymentLink(prisma: PrismaClient, orderId: string) {
  return prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      storeId: true,
      orderNumber: true,
      amount: true,
      currency: true,
      status: true,
      workflowStage: true,
      paymentMethod: true,
      paymentCondition: true,
      pendingPaymentAmount: true,
      shippingCost: true,
      customerName: true,
      customerEmail: true,
      customerPhone: true,
      customerDocType: true,
      customerDocNumber: true,
      items: {
        select: {
          id: true,
          productId: true,
          name: true,
          price: true,
          quantity: true,
        },
      },
      store: {
        select: {
          id: true,
          userId: true,
          username: true,
          businessName: true,
          currency: true,
          deletedAt: true,
          isDisabled: true,
          disabledReason: true,
          suspensionReason: true,
        },
      },
    },
  });
}

export async function findOrderForAgentPaymentLink(
  prisma: PrismaClient,
  storeId: string,
  orderIdentifier: string
) {
  const cleanId = String(orderIdentifier || '').trim().replace(/^#/, '');
  if (!cleanId) return null;

  return prisma.order.findFirst({
    where: {
      storeId,
      OR: [{ id: cleanId }, { orderNumber: cleanId }],
    },
    select: {
      id: true,
      storeId: true,
      orderNumber: true,
      amount: true,
      currency: true,
      status: true,
      workflowStage: true,
      paymentMethod: true,
      paymentCondition: true,
      pendingPaymentAmount: true,
      shippingCost: true,
      customerName: true,
      customerEmail: true,
      customerPhone: true,
      customerDocType: true,
      customerDocNumber: true,
      chatbotConversationId: true,
      items: {
        select: {
          id: true,
          productId: true,
          name: true,
          price: true,
          quantity: true,
        },
      },
      store: {
        select: {
          id: true,
          userId: true,
          username: true,
          businessName: true,
          currency: true,
          deletedAt: true,
          isDisabled: true,
          disabledReason: true,
          suspensionReason: true,
        },
      },
    },
  });
}

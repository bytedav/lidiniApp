import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { derivePickupDaysMode } from '../server/modules/shipping_payments/shippingPaymentsService';

async function main() {
  const prisma = new PrismaClient();
  try {
    const result = await prisma.$transaction(async (tx) => {
      // 1. Eliminar promesas de horario de entrega asociadas a recojo_tienda
      const pickupDts = await tx.shippingDeliveryType.findMany({
        where: { template: 'recojo_tienda' },
        include: {
          pickupHours: {
            orderBy: { sortOrder: 'asc' },
            select: { day: true, isOpen: true },
          },
          _count: { select: { deliverySchedules: true } },
        },
      });

      const pickupDtIds = pickupDts.map((dt) => dt.id);
      const deletedSchedules =
        pickupDtIds.length > 0
          ? await tx.shippingSchedulePromise.deleteMany({
              where: { deliveryTypeId: { in: pickupDtIds } },
            })
          : { count: 0 };

      let updatedPickupCount = 0;
      for (const dt of pickupDts) {
        const nextDaysMode = derivePickupDaysMode(dt.pickupHours);
        if (dt.deliveryDaysMode !== nextDaysMode || dt.otherSchedulesNote !== null) {
          await tx.shippingDeliveryType.update({
            where: { id: dt.id },
            data: {
              deliveryDaysMode: nextDaysMode,
              otherSchedulesNote: null,
            },
          });
          updatedPickupCount += 1;
        }
      }

      // 2. Completar nombres cortos visibles en olva / shalom si customName está vacío o null
      const couriers = await tx.shippingDeliveryType.findMany({
        where: {
          template: { in: ['olva', 'shalom'] },
        },
        select: { id: true, template: true, customName: true },
      });

      let updatedCourierNames = 0;
      for (const dt of couriers) {
        if (!dt.customName || dt.customName.trim() === '') {
          const fallbackName = dt.template === 'olva' ? 'Olva Courier' : 'Shalom';
          await tx.shippingDeliveryType.update({
            where: { id: dt.id },
            data: { customName: fallbackName },
          });
          updatedCourierNames += 1;
        }
      }

      return {
        pickupTotal: pickupDts.length,
        deletedSchedulePromises: deletedSchedules.count,
        updatedPickupDaysMode: updatedPickupCount,
        updatedCourierNames,
      };
    });

    console.log('Cleanup result:', JSON.stringify(result, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Cleanup failed:', err);
  process.exit(1);
});

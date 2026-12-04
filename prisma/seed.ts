import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const PLANS = [
  {
    id: 'plan_gratuito',
    planKey: 'gratuito',
    name: 'PLAN GRATUITO',
    productLimit: 10,
    storeLimit: 1,
    customDomainLimit: 0,
    badgeBg: 'bg-emerald-100',
    badgeText: 'text-emerald-800',
    monthlyRatePEN: 0,
    trimestralTotalPricePEN: 0,
    trimestralOriginalPricePEN: 0,
    trimestralDiscountPercent: 0,
    anualTotalPricePEN: 0,
    anualOriginalPricePEN: 0,
    anualDiscountPercent: 0,
    features: [],
    isActive: true,
    sortOrder: 0,
  },
  {
    id: 'plan_inicial',
    planKey: 'inicial',
    name: 'PLAN INICIAL',
    productLimit: 50,
    storeLimit: 1,
    customDomainLimit: 0,
    badgeBg: 'bg-[#86efac]',
    badgeText: 'text-slate-800',
    monthlyRatePEN: 15,
    trimestralTotalPricePEN: 45,
    trimestralOriginalPricePEN: 57,
    trimestralDiscountPercent: 21,
    anualTotalPricePEN: 168,
    anualOriginalPricePEN: 228,
    anualDiscountPercent: 26,
    features: [],
    isActive: true,
    sortOrder: 1,
  },
  {
    id: 'plan_comercial',
    planKey: 'comercial',
    name: 'PLAN COMERCIAL',
    productLimit: 100,
    storeLimit: 3,
    customDomainLimit: 1,
    badgeBg: 'bg-[#ff7b72]',
    badgeText: 'text-white',
    monthlyRatePEN: 29,
    trimestralTotalPricePEN: 76.5,
    trimestralOriginalPricePEN: 87,
    trimestralDiscountPercent: 12,
    anualTotalPricePEN: 270,
    anualOriginalPricePEN: 348,
    anualDiscountPercent: 22,
    features: [],
    isActive: true,
    sortOrder: 2,
  },
  {
    id: 'plan_premium',
    planKey: 'premium',
    name: 'PLAN PREMIUM',
    productLimit: null,
    storeLimit: null,
    customDomainLimit: 3,
    badgeBg: 'bg-[#a855f7]',
    badgeText: 'text-white',
    monthlyRatePEN: 49,
    trimestralTotalPricePEN: 126,
    trimestralOriginalPricePEN: 147,
    trimestralDiscountPercent: 14,
    anualTotalPricePEN: 456,
    anualOriginalPricePEN: 588,
    anualDiscountPercent: 22,
    features: [],
    isActive: true,
    sortOrder: 3,
  },
];

async function main() {
  console.log('🌱 Sincronizando planes en la base de datos...');

  for (const plan of PLANS) {
    await prisma.planConfig.upsert({
      where: { id: plan.id },
      update: {
        planKey: plan.planKey,
        name: plan.name,
        productLimit: plan.productLimit,
        storeLimit: plan.storeLimit,
        customDomainLimit: plan.customDomainLimit,
        badgeBg: plan.badgeBg,
        badgeText: plan.badgeText,
        monthlyRatePEN: plan.monthlyRatePEN,
        trimestralTotalPricePEN: plan.trimestralTotalPricePEN,
        trimestralOriginalPricePEN: plan.trimestralOriginalPricePEN,
        trimestralDiscountPercent: plan.trimestralDiscountPercent,
        anualTotalPricePEN: plan.anualTotalPricePEN,
        anualOriginalPricePEN: plan.anualOriginalPricePEN,
        anualDiscountPercent: plan.anualDiscountPercent,
        features: plan.features,
        isActive: plan.isActive,
        sortOrder: plan.sortOrder,
      },
      create: plan,
    });
  }

  console.log('✅ Seed completado: 4 planes activos y sin datos de prueba.');
}

main()
  .catch((e) => {
    console.error('Error en seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

import { PrismaClient, NewsBadge } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Iniciando seed con Prisma Client...');

  // 0. Planes base (requeridos por Subscription y BalanceTransaction)
  const basePlans = [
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
      monthlyRatePEN: 15.0,
      trimestralTotalPricePEN: 45.0,
      trimestralOriginalPricePEN: 57.0,
      trimestralDiscountPercent: 21,
      anualTotalPricePEN: 168.0,
      anualOriginalPricePEN: 228.0,
      anualDiscountPercent: 26,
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
      monthlyRatePEN: 29.0,
      trimestralTotalPricePEN: 76.5,
      trimestralOriginalPricePEN: 87.0,
      trimestralDiscountPercent: 12,
      anualTotalPricePEN: 270.0,
      anualOriginalPricePEN: 348.0,
      anualDiscountPercent: 22,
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
      monthlyRatePEN: 49.0,
      trimestralTotalPricePEN: 126.0,
      trimestralOriginalPricePEN: 147.0,
      trimestralDiscountPercent: 14,
      anualTotalPricePEN: 456.0,
      anualOriginalPricePEN: 588.0,
      anualDiscountPercent: 22,
      isActive: true,
      sortOrder: 3,
    },
  ];

  for (const plan of basePlans) {
    await prisma.planConfig.upsert({
      where: { id: plan.id },
      update: plan,
      create: plan,
    });
  }

  // 1. Novedades (News)
  const newsItems = [
    {
      id: 'news_1',
      badge: NewsBadge.NUEVO,
      title: 'Ordená las variantes de tus productos',
      description: 'Ahora podés elegir en qué orden se muestran las variantes de cada producto en tu tienda. Abrí el producto, arrastrá cada variante desde el ícono hasta el lugar que quieras y guardá los cambios. Tus clientes las van a ver en ese mismo orden, tanto en la tienda como al pedir por WhatsApp.',
      targetAudience: 'todos' as const,
    },
    {
      id: 'news_2',
      badge: NewsBadge.MEJORA,
      title: 'Borrá tu búsqueda con un solo toque',
      description: 'Ahora el buscador de productos de tu tienda tiene una X a la derecha. Tus clientes pueden tocarla para borrar todo lo que escribieron y empezar una búsqueda nueva, sin tener que borrar letra por letra. Además, el buscador ahora ocupa todo el ancho de la barra en cualquier pantalla.',
      targetAudience: 'todos' as const,
    },
    {
      id: 'news_3',
      badge: NewsBadge.NUEVO,
      title: 'Nuevas banderitas para tus productos',
      description: 'Marcá tus productos como Nuevo, Vegano, Sin TACC y más. Elegí hasta 3 por producto y se van a ver arriba del nombre en tu tienda.',
      targetAudience: 'todos' as const,
    },
  ];

  for (const n of newsItems) {
    await prisma.newsItem.upsert({
      where: { id: n.id },
      update: n,
      create: n,
    });
  }

  console.log('✅ Seed completado con éxito.');
}

main()
  .catch((e) => {
    console.error('Error en seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

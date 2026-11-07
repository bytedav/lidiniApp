import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Iniciando seed con Prisma Client...');

  // 1. Usuarios
  const userDemon1 = await prisma.user.upsert({
    where: { email: 'demon1@lidini.com' },
    update: {},
    create: {
      id: 'usr_demon1',
      email: 'demon1@lidini.com',
      passwordHash: 'password123',
    },
  });

  const userPepe = await prisma.user.upsert({
    where: { email: 'pepe@tiendapepe.com' },
    update: {},
    create: {
      id: 'usr_pepe',
      email: 'pepe@tiendapepe.com',
      passwordHash: 'password123',
    },
  });

  const userBelisario = await prisma.user.upsert({
    where: { email: 'belisario@tienda.com' },
    update: {},
    create: {
      id: 'usr_belisario',
      email: 'belisario@tienda.com',
      passwordHash: 'password123',
    },
  });

  // 2. Tienda DEMON1
  const storeDemon1 = await prisma.store.upsert({
    where: { username: 'demon1' },
    update: {},
    create: {
      id: 'store_demon1',
      userId: userDemon1.id,
      username: 'demon1',
      businessName: 'DEMON1 STORE',
      description: 'Tu tienda en línea favorita con los mejores productos de moda y calzado.',
      category: 'Moda y Calzado',
      whatsappNumber: '+51 987 654 321',
      personalPhone: '+51 987 654 321',
      country: 'Perú',
      email: 'demon1@lidini.com',
      address: 'Av. Larco 456, Miraflores, Lima',
      highlightMessage: '¡Envíos gratis por compras mayores a S/ 150!',
      keywords: 'ropa, zapatillas, moda, ofertas, calzado',
      hasBusinessHours: true,
      businessHoursTimezone: 'America/Lima',
      primaryColor: '#1e5144',
      isDarkMode: false,
      hideDecimals: false,
      groupingMode: 'colapsada',
      layoutBlock: 'horizontal',
      deliveryCost: 15.00,
      balance: 29.60,
      minOrderGeneral: 20.00,
      minOrderPickup: 10.00,
      minOrderDelivery: 25.00,
      subscription: {
        create: {
          planName: 'PLAN_COMERCIAL',
          billingCycle: 'trimestral',
          planExpiryDate: '31/12/2026',
          planIsActive: true,
        },
      },
    },
  });

  // Tienda PEPE
  await prisma.store.upsert({
    where: { username: 'tiendapepe' },
    update: {},
    create: {
      id: 'store_pepe',
      userId: userPepe.id,
      username: 'tiendapepe',
      businessName: 'Pepe Store',
      description: 'Calidad y buenos precios en ropa y accesorios.',
      category: 'Ropa y Accesorios',
      whatsappNumber: '+51 912 345 678',
      personalPhone: '+51 912 345 678',
      country: 'Perú',
      email: 'pepe@tiendapepe.com',
      address: 'Av. Arequipa 1234, Lima',
      highlightMessage: '¡Descuentos todos los viernes!',
      keywords: 'ropa, accesorios, descuentos',
      primaryColor: '#2a9d8f',
      deliveryCost: 10.00,
      balance: 50.00,
      subscription: {
        create: {
          planName: 'PLAN_INICIAL',
          billingCycle: 'mensual',
          planExpiryDate: '30/11/2026',
          planIsActive: true,
        },
      },
    },
  });

  // Tienda BELISARIO
  await prisma.store.upsert({
    where: { username: 'belisario' },
    update: {},
    create: {
      id: 'store_belisario',
      userId: userBelisario.id,
      username: 'belisario',
      businessName: 'Bodega Belisario',
      description: 'Abarrotes y víveres frescos todos los días.',
      category: 'Bodega y Abarrotes',
      whatsappNumber: '+51 998 877 665',
      personalPhone: '+51 998 877 665',
      country: 'Perú',
      email: 'belisario@tienda.com',
      address: 'Jr. Junín 567, Trujillo',
      primaryColor: '#e76f51',
      deliveryCost: 5.00,
      balance: 15.00,
      subscription: {
        create: {
          planName: 'PRUEBA_GRATUITA',
          billingCycle: 'mensual',
          planExpiryDate: '15/12/2026',
          planIsActive: true,
        },
      },
    },
  });

  // 3. Categorías
  const catCalzado = await prisma.category.upsert({
    where: { storeId_name: { storeId: storeDemon1.id, name: 'Calzado' } },
    update: {},
    create: {
      id: 'cat_calzado_demon1',
      storeId: storeDemon1.id,
      name: 'Calzado',
    },
  });

  const catRopa = await prisma.category.upsert({
    where: { storeId_name: { storeId: storeDemon1.id, name: 'Ropa' } },
    update: {},
    create: {
      id: 'cat_ropa_demon1',
      storeId: storeDemon1.id,
      name: 'Ropa',
    },
  });

  // 4. Productos y Variantes
  await prisma.product.upsert({
    where: { storeId_name: { storeId: storeDemon1.id, name: 'demon dsjasjjdj djajdjdjjajjd kdak' } },
    update: {},
    create: {
      id: 'prod_demon_1',
      storeId: storeDemon1.id,
      categoryId: catCalzado.id,
      name: 'demon dsjasjjdj djajdjdjjajjd kdak',
      price: 444.00,
      categoryName: 'Calzado',
      description: 'Zapatilla urbana exclusiva modelo Demon 2026 con suela de alto impacto y acabados reforzados.',
      imageUrl: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=600&auto=format&fit=crop&q=80',
      images: ['https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=600&auto=format&fit=crop&q=80'],
      productType: 'Disponible:',
      isAvailable: true,
      hasStock: true,
      stockQuantity: 10,
      manageStock: true,
      previousPrice: 500.00,
      isFeatured: true,
      badges: ['NUEVO', 'DESTACADO'],
      weight: '0.8kg',
      depth: '30cm',
      height: '12cm',
      width: '20cm',
      variants: {
        create: [
          {
            title: 'Talla',
            isRequired: true,
            selectionType: 'una',
            options: {
              create: [
                { name: '39', price: 0.00, hasStock: true, stockQuantity: 5 },
                { name: '40', price: 0.00, hasStock: true, stockQuantity: 3 },
                { name: '41', price: 0.00, hasStock: true, stockQuantity: 2 },
              ],
            },
          },
        ],
      },
    },
  });

  await prisma.product.upsert({
    where: { storeId_name: { storeId: storeDemon1.id, name: 'demon' } },
    update: {},
    create: {
      id: 'prod_demon_2',
      storeId: storeDemon1.id,
      categoryId: catRopa.id,
      name: 'demon',
      price: 444.00,
      categoryName: 'Ropa',
      description: 'Camiseta deportiva corte premium confeccionada en algodón pima peruano.',
      imageUrl: 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=600&auto=format&fit=crop&q=80',
      images: ['https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=600&auto=format&fit=crop&q=80'],
      productType: 'Disponible:',
      isAvailable: true,
      hasStock: true,
      stockQuantity: 25,
      manageStock: false,
      isFeatured: false,
      badges: [],
      weight: '0.2kg',
      depth: '25cm',
      height: '2cm',
      width: '20cm',
    },
  });

  // 5. Pedidos de prueba
  await prisma.order.upsert({
    where: { id: 'DEM-3Z8ZF' },
    update: {},
    create: {
      id: 'DEM-3Z8ZF',
      storeId: storeDemon1.id,
      dateStr: '06 Nov - 08:23hs',
      amount: 444.00,
      currency: 'PEN',
      status: 'Confirmado',
      customerName: 'hols',
      customerPhone: '+51 987 654 321',
      paymentMethod: 'Efectivo',
      deliveryMethod: 'Retiro en el comercio',
      additionalFieldValues: {
        'Nombre completo': 'hols',
        'Forma de pago': 'Efectivo',
        'Método de entrega': 'Retiro en el comercio',
      },
      items: {
        create: [
          {
            name: 'demon dsjasjjdj djajdjdjjajjd kdak',
            price: 444.00,
            quantity: 1,
          },
        ],
      },
    },
  });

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

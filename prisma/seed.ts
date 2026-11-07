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
    update: {
      businessName: 'DEMON1 STORE',
      description: 'Tu tienda en línea favorita con los mejores productos de moda y calzado.',
      category: 'Moda y accesorios',
      whatsappNumber: '+51 987 654 321',
      isWhatsappVerified: true,
      personalPhone: '+51 987 654 321',
      isPersonalPhoneVerified: true,
      country: 'Perú',
      email: 'demon1@lidini.com',
      address: 'Av. Larco 456, Miraflores, Lima',
      highlightMessage: '¡Envíos gratis por compras mayores a S/ 150!',
      keywords: 'ropa, zapatillas, moda, ofertas, calzado',
      isDisabled: false,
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
    },
    create: {
      id: 'store_demon1',
      userId: userDemon1.id,
      username: 'demon1',
      businessName: 'DEMON1 STORE',
      description: 'Tu tienda en línea favorita con los mejores productos de moda y calzado.',
      category: 'Moda y accesorios',
      whatsappNumber: '+51 987 654 321',
      isWhatsappVerified: true,
      personalPhone: '+51 987 654 321',
      isPersonalPhoneVerified: true,
      country: 'Perú',
      email: 'demon1@lidini.com',
      address: 'Av. Larco 456, Miraflores, Lima',
      highlightMessage: '¡Envíos gratis por compras mayores a S/ 150!',
      keywords: 'ropa, zapatillas, moda, ofertas, calzado',
      isDisabled: false,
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
    },
  });

  // Suscripción de DEMON1
  await prisma.subscription.upsert({
    where: { storeId: storeDemon1.id },
    update: {
      planName: 'PRUEBA_GRATUITA',
      billingCycle: 'trimestral',
      planExpiryDate: new Date('2026-11-12T00:00:00.000Z'),
      planIsActive: true,
      isCancelled: true,
      productLimit: null,
    },
    create: {
      storeId: storeDemon1.id,
      planName: 'PRUEBA_GRATUITA',
      billingCycle: 'trimestral',
      planExpiryDate: new Date('2026-11-12T00:00:00.000Z'),
      planIsActive: true,
      isCancelled: true,
      productLimit: null,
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
      category: 'Moda y accesorios',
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
      category: 'Gastronomía y Bebidas',
      whatsappNumber: '+51 998 877 665',
      personalPhone: '+51 998 877 665',
      country: 'Perú',
      email: 'belisario@tienda.com',
      address: 'Jr. Junín 567, Trujillo',
      primaryColor: '#e76f51',
      deliveryCost: 5.00,
      balance: 15.00,
    },
  });

  // 3. Categorías de Demon1
  const catCalzado = await prisma.category.upsert({
    where: { storeId_name: { storeId: storeDemon1.id, name: 'Calzado' } },
    update: {},
    create: {
      id: 'cat_calzado_demon1',
      storeId: storeDemon1.id,
      name: 'Calzado',
      sortOrder: 1,
    },
  });

  const catRopa = await prisma.category.upsert({
    where: { storeId_name: { storeId: storeDemon1.id, name: 'Ropa' } },
    update: {},
    create: {
      id: 'cat_ropa_demon1',
      storeId: storeDemon1.id,
      name: 'Ropa',
      sortOrder: 2,
    },
  });

  const catPolos = await prisma.category.upsert({
    where: { storeId_name: { storeId: storeDemon1.id, name: 'Polos' } },
    update: {},
    create: {
      id: 'cat_polos_demon1',
      storeId: storeDemon1.id,
      name: 'Polos',
      sortOrder: 3,
    },
  });

  const catZapatillas = await prisma.category.upsert({
    where: { storeId_name: { storeId: storeDemon1.id, name: 'Zapatillas Urbanas' } },
    update: {},
    create: {
      id: 'cat_zapatillas_demon1',
      storeId: storeDemon1.id,
      name: 'Zapatillas Urbanas',
      sortOrder: 4,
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
      previousPrice: 500.00,
      categoryName: 'Calzado',
      description: 'Zapatilla urbana exclusiva modelo Demon 2026 con suela de alto impacto y acabados reforzados.',
      imageUrl: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=600&auto=format&fit=crop&q=80',
      images: ['https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=600&auto=format&fit=crop&q=80'],
      productType: 'Disponible:',
      isAvailable: true,
      hasStock: true,
      stockQuantity: 10,
      manageStock: true,
      isFeatured: true,
      badges: ['Nuevo', 'Más vendido'],
      weight: '0.8',
      depth: '30',
      height: '12',
      width: '20',
      variants: {
        create: [
          {
            title: 'Talle',
            isRequired: true,
            selectionType: 'una',
            options: {
              create: [
                { name: 'M', price: 0.00, hasStock: true, stockQuantity: 5, visible: true },
                { name: 'L', price: 10.00, hasStock: true, stockQuantity: 3, visible: true },
                { name: 'XL', price: 20.00, hasStock: true, stockQuantity: 2, visible: true },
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
      weight: '0.2',
      depth: '25',
      height: '2',
      width: '20',
    },
  });

  await prisma.product.upsert({
    where: { storeId_name: { storeId: storeDemon1.id, name: 'demo' } },
    update: {},
    create: {
      id: 'prod_demo_3',
      storeId: storeDemon1.id,
      categoryId: catPolos.id,
      name: 'demo',
      price: 55.00,
      categoryName: 'Polos',
      description: 'Polo urbano clásico 100% algodón.',
      productType: 'Disponible:',
      isAvailable: true,
      hasStock: true,
      stockQuantity: 15,
      manageStock: false,
      isFeatured: false,
      badges: ['Nuevo'],
    },
  });

  await prisma.product.upsert({
    where: { storeId_name: { storeId: storeDemon1.id, name: 'Producto Test Categoria Nueva' } },
    update: {},
    create: {
      id: 'prod_test_4',
      storeId: storeDemon1.id,
      categoryId: catZapatillas.id,
      name: 'Producto Test Categoria Nueva',
      price: 99.00,
      categoryName: 'Zapatillas Urbanas',
      description: 'Zapatillas casuales de edición especial.',
      productType: 'Disponible:',
      isAvailable: true,
      hasStock: true,
      stockQuantity: 8,
      manageStock: false,
      isFeatured: false,
      badges: [],
    },
  });

  // 5. Horarios de atención de Demon1
  const days = ['Lunes', 'Martes', 'Miercoles', 'Jueves', 'Viernes', 'Sabado', 'Domingo'] as const;
  for (const day of days) {
    const isLunes = day === 'Lunes';
    const schedule = await prisma.daySchedule.upsert({
      where: { storeId_day: { storeId: storeDemon1.id, day } },
      update: {},
      create: {
        storeId: storeDemon1.id,
        day,
        mode: isLunes ? 'con_horarios' : 'abierto_24h',
      },
    });

    if (isLunes) {
      await prisma.timeRange.createMany({
        data: [
          { scheduleId: schedule.id, open: '09:00', close: '18:00' },
          { scheduleId: schedule.id, open: '09:00', close: '18:00' },
        ],
        skipDuplicates: false,
      });
    }
  }

  // 6. Métodos de Pago
  const paymentMethodsData = [
    {
      storeId: storeDemon1.id,
      methodKey: 'cash',
      name: 'Efectivo',
      isActive: true,
      adjustmentOption: 'descuento' as const,
      adjustmentUnit: 'dolar' as const,
      adjustmentAmount: null,
      clientNote: 'Abonar exacto si es posible',
    },
    {
      storeId: storeDemon1.id,
      methodKey: 'transfer',
      name: 'Transferencia',
      isActive: true,
      bankName: 'BCP',
      accountHolder: 'jhon Doen james (BCP)',
      accountNumber: '193-94827102-0-44',
      cciOrAlias: '0021930094827102044',
      adjustmentOption: 'ninguna_opcion' as const,
      adjustmentUnit: 'dolar' as const,
      adjustmentAmount: null,
      clientNote: '',
    },
    {
      storeId: storeDemon1.id,
      methodKey: 'coordinate',
      name: 'A coordinar',
      isActive: true,
      adjustmentOption: 'ninguna_opcion' as const,
      adjustmentUnit: 'dolar' as const,
      adjustmentAmount: null,
      clientNote: '',
    },
    {
      storeId: storeDemon1.id,
      methodKey: 'yapePlin',
      name: 'Yape / Plin',
      isActive: true,
      phone: '+51 987 654 321',
      holderName: 'Lidini Pagos S.A.C.',
      adjustmentOption: 'ninguna_opcion' as const,
      adjustmentUnit: 'dolar' as const,
      adjustmentAmount: null,
      clientNote: '',
    },
  ];

  for (const pm of paymentMethodsData) {
    await prisma.storePaymentMethod.upsert({
      where: { storeId_methodKey: { storeId: pm.storeId, methodKey: pm.methodKey } },
      update: pm,
      create: pm,
    });
  }

  // 7. Campos Adicionales
  const orderFieldsData = [
    {
      storeId: storeDemon1.id,
      name: 'Nombre completo',
      isActive: true,
      isRequired: true,
      type: 'text' as const,
    },
    {
      storeId: storeDemon1.id,
      name: 'Forma de pago',
      isActive: true,
      isRequired: true,
      type: 'radio' as const,
      description: 'Esta opción podrás modificarla desde - métodos de pago -.',
    },
    {
      storeId: storeDemon1.id,
      name: 'Método de entrega',
      isActive: true,
      isRequired: false,
      type: 'radio' as const,
      options: ['Retiro en el comercio', 'Envío a domicilio'],
    },
    {
      storeId: storeDemon1.id,
      name: 'Dirección de envío',
      isActive: false,
      isRequired: false,
      type: 'text' as const,
    },
    {
      storeId: storeDemon1.id,
      name: 'Aclaraciones del pedido',
      isActive: false,
      isRequired: false,
      type: 'textarea' as const,
    },
  ];

  for (const of of orderFieldsData) {
    await prisma.orderField.upsert({
      where: { storeId_name: { storeId: of.storeId, name: of.name } },
      update: of,
      create: of,
    });
  }

  // 8. Cupones
  await prisma.coupon.upsert({
    where: { storeId_code: { storeId: storeDemon1.id, code: 'DEEDE' } },
    update: {},
    create: {
      storeId: storeDemon1.id,
      code: 'DEEDE',
      title: 'de',
      description: 'dsds',
      type: 'percentage',
      value: 50.00,
      minPurchase: 0.00,
      isActive: true,
    },
  });

  // 9. Transacciones de Saldo
  const tx1 = await prisma.balanceTransaction.upsert({
    where: { id: 'tx_recarga_1' },
    update: {},
    create: {
      id: 'tx_recarga_1',
      storeId: storeDemon1.id,
      type: 'recarga_transferencia',
      title: 'Recarga por Transferencia Bancaria',
      amount: 50.00,
      bonusAmount: 3.00,
      totalCredit: 53.00,
      date: new Date('2026-11-07T03:36:00.000Z'),
      status: 'pendiente_verificacion',
      operationCode: 'o',
    },
  });

  const tx2 = await prisma.balanceTransaction.upsert({
    where: { id: 'tx_recarga_2' },
    update: {},
    create: {
      id: 'tx_recarga_2',
      storeId: storeDemon1.id,
      type: 'recarga_yape',
      title: 'Recarga por Yape / Plin',
      amount: 50.00,
      bonusAmount: 3.00,
      totalCredit: 53.00,
      date: new Date('2026-11-04T14:32:00.000Z'),
      status: 'completado',
      operationCode: '849201',
      approvedAt: new Date('2026-11-04T14:35:00.000Z'),
    },
  });

  const tx3 = await prisma.balanceTransaction.upsert({
    where: { id: 'tx_plan_3' },
    update: {},
    create: {
      id: 'tx_plan_3',
      storeId: storeDemon1.id,
      type: 'pago_plan',
      title: 'Pago Plan Comercial (Trimestral)',
      amount: 20.40,
      totalCredit: 20.40,
      date: new Date('2026-11-04T14:40:00.000Z'),
      status: 'completado',
      planName: 'PLAN_COMERCIAL',
    },
  });

  // 10. Pedidos de prueba
  await prisma.order.upsert({
    where: { id: 'DEM-3Z8ZF' },
    update: {},
    create: {
      id: 'DEM-3Z8ZF',
      storeId: storeDemon1.id,
      dateStr: new Date('2026-11-06T08:23:00.000Z'),
      amount: 444.00,
      currency: 'PEN',
      status: 'Confirmado',
      customerName: 'hols',
      customerPhone: '+51 987 654 321',
      paymentMethod: 'Efectivo',
      deliveryMethod: 'Retiro en el comercio',
      shippingAddress: 'Av. Larco 456, Miraflores',
      notes: 'Entregar en portería',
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

  // 11. Novedades (News)
  const newsItems = [
    {
      id: 'news_1',
      badge: 'NUEVO',
      dateStr: new Date('2026-11-04T00:00:00.000Z'),
      title: 'Ordená las variantes de tus productos',
      description: 'Ahora podés elegir en qué orden se muestran las variantes de cada producto en tu tienda. Abrí el producto, arrastrá cada variante desde el ícono hasta el lugar que quieras y guardá los cambios. Tus clientes las van a ver en ese mismo orden, tanto en la tienda como al pedir por WhatsApp.',
      targetAudience: 'todos' as const,
    },
    {
      id: 'news_2',
      badge: 'MEJORA',
      dateStr: new Date('2026-11-04T00:00:00.000Z'),
      title: 'Borrá tu búsqueda con un solo toque',
      description: 'Ahora el buscador de productos de tu tienda tiene una X a la derecha. Tus clientes pueden tocarla para borrar todo lo que escribieron y empezar una búsqueda nueva, sin tener que borrar letra por letra. Además, el buscador ahora ocupa todo el ancho de la barra en cualquier pantalla.',
      targetAudience: 'todos' as const,
    },
    {
      id: 'news_3',
      badge: 'NUEVO',
      dateStr: new Date('2026-10-28T00:00:00.000Z'),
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

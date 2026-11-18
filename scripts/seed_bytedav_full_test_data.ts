import {
  BalanceTransactionStatus,
  BalanceTransactionType,
  BillingCycle,
  CampaignRecipientStatus,
  CampaignStatus,
  CampaignTemplateCategory,
  CampaignTemplateStatus,
  CampaignType,
  ChatbotChannel,
  ChatbotConnectionStatus,
  ChatbotConversationMode,
  ChatbotDeliveryStatus,
  ChatbotLeadTemperature,
  ChatbotMessageSender,
  ChatbotPauseRuleKey,
  ChatbotPlanStatus,
  ContactOptInStatus,
  CouponType,
  DayOfWeek,
  DayScheduleMode,
  NewsBadge,
  NewsTargetAudience,
  OnlinePaymentTiming,
  OrderFieldType,
  OrderPaymentCondition,
  OrderStatus,
  OrderWorkflowStage,
  PaymentAdjustmentOption,
  PaymentAdjustmentUnit,
  PlanName,
  PrismaClient,
  ShippingCostMode,
  ShippingDeliveryTemplate,
  VariantSelectionType,
} from '@prisma/client';

const prisma = new PrismaClient();

const USER_ID = '27013c1c-5044-4fec-8209-ee44bb2bbbe3';
const USER_EMAIL = 'bytedav@gmail.com';
const STORE_ID = 'd0637eb8-5109-41fa-a4b4-664d95edc4bf';
const STORE_SLUG = 'lidini';

function daysAgo(days: number, hourOffset = 0): Date {
  return new Date(Date.now() - days * 86_400_000 - hourOffset * 3_600_000);
}

function daysAhead(days: number): Date {
  return new Date(Date.now() + days * 86_400_000);
}

async function main() {
  console.log(`🚀 Iniciando seed completo para ${USER_EMAIL} (${STORE_SLUG})...`);

  const user = await prisma.user.findUnique({ where: { id: USER_ID } });
  if (!user) throw new Error(`No existe el usuario ${USER_ID}`);
  const store = await prisma.store.findUnique({ where: { id: STORE_ID } });
  if (!store) throw new Error(`No existe la tienda ${STORE_ID}`);

  // 1. Perfil y ajustes de la tienda + saldo demo (con guard SQL para el trigger de saldo)
  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SELECT set_config('app.allow_balance_update', 'true', true)`);
    await tx.store.update({
      where: { id: STORE_ID },
      data: {
        email: USER_EMAIL,
        description:
          'Tienda oficial de demostración LIDINI: tecnología, accesorios smart y pedidos automatizados por WhatsApp e IA.',
        category: 'Tecnología',
        whatsappNumber: '51963793190',
        personalPhone: '51963793190',
        isWhatsappVerified: true,
        isPersonalPhoneVerified: true,
        country: 'Perú',
        address: 'Av. Javier Prado Este 2450, San Borja, Lima',
        highlightMessage: 'Envío gratis en compras desde S/ 180 · Atención inmediata por WhatsApp',
        keywords: 'tecnología, audífonos, smartwatch, cargadores, lidini',
        hasBusinessHours: true,
        businessHoursTimezone: 'America/Lima',
        instagramUser: 'lidini.pe',
        tiktokUser: 'lidini.oficial',
        facebookPage: 'https://facebook.com/lidini.pe',
        primaryColor: '#164e43',
        minOrderGeneral: 15,
        minOrderPickup: 10,
        minOrderDelivery: 25,
        cajaAskName: true,
        cajaAskEmail: true,
        cajaAskNote: true,
        targetAudience: 'Emprendedores y compradores digitales en todo el Perú',
        balance: 185.5,
      },
    });
  });

  // 2. Suscripción activa (PLAN_COMERCIAL) y movimientos de saldo en todos los estados
  await prisma.subscription.upsert({
    where: { storeId: STORE_ID },
    update: {
      planName: PlanName.PLAN_COMERCIAL,
      billingCycle: BillingCycle.mensual,
      planConfigId: 'plan_comercial',
      planIsActive: true,
      isCancelled: false,
      planExpiryDate: daysAhead(25).toISOString(),
    },
    create: {
      id: `sub_${STORE_ID}`,
      storeId: STORE_ID,
      planName: PlanName.PLAN_COMERCIAL,
      billingCycle: BillingCycle.mensual,
      planConfigId: 'plan_comercial',
      planIsActive: true,
      isCancelled: false,
      planExpiryDate: daysAhead(25).toISOString(),
    },
  });

  const balanceTxs: Array<{
    id: string;
    type: BalanceTransactionType;
    title: string;
    amount: number;
    bonusAmount?: number | null;
    status: BalanceTransactionStatus;
    operationCode?: string | null;
    planName?: string | null;
    approvedAt?: string | null;
    adminNotes?: string | null;
    adminUserId?: string | null;
    createdAt: Date;
  }> = [
    {
      id: 'seed_tx_yape_ok',
      type: BalanceTransactionType.recarga_yape,
      title: 'Recarga Yape verificada',
      amount: 100,
      bonusAmount: 10,
      status: BalanceTransactionStatus.completado,
      operationCode: 'YAPE-901245',
      approvedAt: daysAgo(6).toISOString(),
      adminUserId: USER_ID,
      createdAt: daysAgo(6),
    },
    {
      id: 'seed_tx_plan_comercial',
      type: BalanceTransactionType.pago_plan,
      title: 'Pago PLAN COMERCIAL (Saldo)',
      amount: -49,
      status: BalanceTransactionStatus.completado,
      planName: 'PLAN_COMERCIAL',
      createdAt: daysAgo(5),
    },
    {
      id: 'seed_tx_transf_pendiente',
      type: BalanceTransactionType.recarga_transferencia,
      title: 'Recarga Transferencia BCP (en validación)',
      amount: 50,
      bonusAmount: 3,
      status: BalanceTransactionStatus.pendiente_verificacion,
      operationCode: 'BCP-778812',
      createdAt: daysAgo(1),
    },
    {
      id: 'seed_tx_yape_rechazada',
      type: BalanceTransactionType.recarga_yape,
      title: 'Recarga Yape rechazada',
      amount: 20,
      status: BalanceTransactionStatus.rechazado,
      operationCode: 'YAPE-000111',
      adminNotes: 'Código de operación no coincide con extracto',
      adminUserId: USER_ID,
      createdAt: daysAgo(8),
    },
  ];
  for (const tx of balanceTxs) {
    await prisma.balanceTransaction.upsert({
      where: { id: tx.id },
      update: { ...tx, storeId: STORE_ID },
      create: { ...tx, storeId: STORE_ID },
    });
  }

  // 3. Horarios de atención (con_horarios, abierto_24h, cerrado)
  const scheduleDefs: Array<{
    day: DayOfWeek;
    mode: DayScheduleMode;
    ranges: Array<{ open: string; close: string }>;
  }> = [
    { day: DayOfWeek.Lunes, mode: DayScheduleMode.con_horarios, ranges: [{ open: '09:00', close: '13:00' }, { open: '14:30', close: '20:00' }] },
    { day: DayOfWeek.Martes, mode: DayScheduleMode.con_horarios, ranges: [{ open: '09:00', close: '20:00' }] },
    { day: DayOfWeek.Miercoles, mode: DayScheduleMode.con_horarios, ranges: [{ open: '09:00', close: '20:00' }] },
    { day: DayOfWeek.Jueves, mode: DayScheduleMode.con_horarios, ranges: [{ open: '09:00', close: '20:00' }] },
    { day: DayOfWeek.Viernes, mode: DayScheduleMode.con_horarios, ranges: [{ open: '09:00', close: '21:00' }] },
    { day: DayOfWeek.Sabado, mode: DayScheduleMode.abierto_24h, ranges: [] },
    { day: DayOfWeek.Domingo, mode: DayScheduleMode.cerrado, ranges: [] },
  ];
  for (const s of scheduleDefs) {
    const ds = await prisma.daySchedule.upsert({
      where: { storeId_day: { storeId: STORE_ID, day: s.day } },
      update: { mode: s.mode },
      create: { storeId: STORE_ID, day: s.day, mode: s.mode },
    });
    await prisma.timeRange.deleteMany({ where: { scheduleId: ds.id } });
    if (s.ranges.length > 0) {
      await prisma.timeRange.createMany({
        data: s.ranges.map((r) => ({ scheduleId: ds.id, open: r.open, close: r.close })),
      });
    }
  }

  // 4. Categorías y Productos en todos los estados (con descuento, variantes, stock bajo, agotado, consultar, oculto, archivado)
  const catDefs = [
    { id: 'seed_cat_tech', name: 'Tecnología', sortOrder: 10, isVisible: true },
    { id: 'seed_cat_acc', name: 'Accesorios', sortOrder: 11, isVisible: true },
    { id: 'seed_cat_home', name: 'Hogar Smart', sortOrder: 12, isVisible: true },
    { id: 'seed_cat_hidden', name: 'Outlet Privado', sortOrder: 13, isVisible: false },
  ];
  for (const c of catDefs) {
    const existingByName = await prisma.category.findFirst({
      where: { storeId: STORE_ID, name: c.name },
    });
    if (!existingByName) {
      await prisma.category.upsert({
        where: { id: c.id },
        update: { sortOrder: c.sortOrder, isVisible: c.isVisible },
        create: { ...c, storeId: STORE_ID },
      });
    }
  }
  const allCats = await prisma.category.findMany({ where: { storeId: STORE_ID } });
  const catIdByName = new Map(allCats.map((c) => [c.name, c.id]));

  const prodDefs = [
    {
      id: 'seed_prod_audifonos',
      categoryId: catIdByName.get('Tecnología')!,
      name: 'Audífonos ANC Pro X2',
      price: 129.9,
      previousPrice: 179.9,
      description: 'Cancelación activa de ruido híbrida, 40h de batería y carga rápida USB-C.',
      productType: 'Disponible:',
      isAvailable: true,
      hasStock: true,
      stockQuantity: 18,
      manageStock: true,
      isFeatured: true,
      badges: ['Más vendido', '-28%'],
      isArchived: false,
      sku: 'LID-AUD-01',
      barcode: '775000100101',
      weight: '0.35',
      sortOrder: 1,
    },
    {
      id: 'seed_prod_smartwatch',
      categoryId: catIdByName.get('Tecnología')!,
      name: 'Smartwatch Fit Pulse AMOLED',
      price: 199.0,
      previousPrice: 249.0,
      description: 'Pantalla AMOLED 1.43", llamadas Bluetooth, GPS y resistencia al agua IP68.',
      productType: 'Disponible:',
      isAvailable: true,
      hasStock: true,
      stockQuantity: 7,
      manageStock: true,
      isFeatured: true,
      badges: ['Nuevo'],
      isArchived: false,
      sku: 'LID-SW-02',
      barcode: '775000100102',
      weight: '0.25',
      sortOrder: 2,
    },
    {
      id: 'seed_prod_cargador_bajo',
      categoryId: catIdByName.get('Accesorios')!,
      name: 'Cargador GaN 65W Dual USB-C',
      price: 75.0,
      previousPrice: null,
      description: 'Carga rápida para laptops, tablets y smartphones. Últimas unidades.',
      productType: 'Disponible:',
      isAvailable: true,
      hasStock: true,
      stockQuantity: 2,
      manageStock: true,
      isFeatured: false,
      badges: ['Últimos 2'],
      isArchived: false,
      sku: 'LID-CRG-65W',
      barcode: '775000100103',
      weight: '0.18',
      sortOrder: 3,
    },
    {
      id: 'seed_prod_lampara_agotado',
      categoryId: catIdByName.get('Hogar Smart')!,
      name: 'Lámpara LED RGB Wi-Fi Alexa',
      price: 89.0,
      previousPrice: null,
      description: 'Control por voz y app móvil con 16 millones de colores.',
      productType: 'Sin stock:',
      isAvailable: false,
      hasStock: false,
      stockQuantity: 0,
      manageStock: true,
      isFeatured: false,
      badges: ['Agotado'],
      isArchived: false,
      sku: 'LID-LMP-04',
      barcode: '775000100104',
      sortOrder: 4,
    },
    {
      id: 'seed_prod_soporte_consultar',
      categoryId: catIdByName.get('Accesorios')!,
      name: 'Servicio Instalación Setup Oficina',
      price: 0,
      previousPrice: null,
      description: 'Cotización a medida para cableado estructurado e iluminación inteligente.',
      productType: 'A consultar:',
      isAvailable: true,
      hasStock: true,
      stockQuantity: null,
      manageStock: false,
      isFeatured: false,
      badges: ['Cotizar'],
      isArchived: false,
      sku: 'LID-SRV-05',
      sortOrder: 5,
    },
    {
      id: 'seed_prod_oculto',
      categoryId: catIdByName.get('Outlet Privado')!,
      name: 'Teclado Mecánico 65% (Borrador Oculto)',
      price: 145.0,
      previousPrice: null,
      description: 'Visible solo internamente en panel mientras llega lote nuevo.',
      productType: 'Oculto:',
      isAvailable: false,
      hasStock: true,
      stockQuantity: 4,
      manageStock: true,
      isFeatured: false,
      badges: [],
      isArchived: false,
      sku: 'LID-KEY-06',
      sortOrder: 6,
    },
    {
      id: 'seed_prod_archivado',
      categoryId: catIdByName.get('Tecnología')!,
      name: 'Parlante Mini Bass v1 (Archivado)',
      price: 59.0,
      previousPrice: null,
      description: 'Modelo descontinuado archivado para conservar historial de pedidos.',
      productType: 'Disponible:',
      isAvailable: false,
      hasStock: false,
      stockQuantity: 0,
      manageStock: true,
      isFeatured: false,
      badges: [],
      isArchived: true,
      sku: 'LID-SPK-OLD',
      sortOrder: 7,
    },
  ];

  for (const p of prodDefs) {
    await prisma.product.upsert({
      where: { id: p.id },
      update: { ...p, storeId: STORE_ID },
      create: { ...p, storeId: STORE_ID },
    });
  }

  // Variantes y opciones para seed_prod_smartwatch
  const varColor = await prisma.productVariant.upsert({
    where: { productId_title: { productId: 'seed_prod_smartwatch', title: 'Color de caja' } },
    update: { isRequired: true, selectionType: VariantSelectionType.una, sortOrder: 0 },
    create: {
      id: 'seed_var_sw_color',
      productId: 'seed_prod_smartwatch',
      title: 'Color de caja',
      isRequired: true,
      selectionType: VariantSelectionType.una,
      sortOrder: 0,
    },
  });
  for (const opt of [
    { id: 'seed_opt_sw_negro', name: 'Negro Titanio', price: 0, hasStock: true, stockQuantity: 5, visible: true, sortOrder: 0, sku: 'SW-BLK' },
    { id: 'seed_opt_sw_plata', name: 'Plata Glaciar', price: 10, hasStock: true, stockQuantity: 2, visible: true, sortOrder: 1, sku: 'SW-SLV' },
    { id: 'seed_opt_sw_rosa', name: 'Rosa Cuero (Agotado)', price: 15, hasStock: false, stockQuantity: 0, visible: true, sortOrder: 2, sku: 'SW-PNK' },
  ]) {
    await prisma.productVariantOption.upsert({
      where: { variantId_name: { variantId: varColor.id, name: opt.name } },
      update: opt,
      create: { ...opt, variantId: varColor.id },
    });
  }

  const varExtras = await prisma.productVariant.upsert({
    where: { productId_title: { productId: 'seed_prod_smartwatch', title: 'Extras opcionales' } },
    update: { isRequired: false, selectionType: VariantSelectionType.definir, minSelections: 0, maxSelections: 2, sortOrder: 1 },
    create: {
      id: 'seed_var_sw_extras',
      productId: 'seed_prod_smartwatch',
      title: 'Extras opcionales',
      isRequired: false,
      selectionType: VariantSelectionType.definir,
      minSelections: 0,
      maxSelections: 2,
      sortOrder: 1,
    },
  });
  for (const opt of [
    { id: 'seed_opt_sw_correa', name: 'Correa deportiva adicional', price: 19, hasStock: true, stockQuantity: 12, visible: true, sortOrder: 0, sku: 'SW-STR' },
    { id: 'seed_opt_sw_mica', name: 'Mica hidrogel instalada', price: 12, hasStock: true, stockQuantity: 20, visible: true, sortOrder: 1, sku: 'SW-MICA' },
  ]) {
    await prisma.productVariantOption.upsert({
      where: { variantId_name: { variantId: varExtras.id, name: opt.name } },
      update: opt,
      create: { ...opt, variantId: varExtras.id },
    });
  }

  // 5. Cupones + Promociones normalizadas (PromotionProduct / PromotionCategory / PromotionHistory)
  const coupons = [
    { id: 'seed_cp_lidini10', code: 'LIDINI10', title: '10% en toda la tienda', description: 'Válido sin monto mínimo', type: CouponType.percentage, value: 10, minPurchase: 0, expirationDate: '2027-12-31', isActive: true },
    { id: 'seed_cp_bienvenida', code: 'BIENVENIDA20', title: 'S/ 20 en tu compra', description: 'Desde S/ 120 de compra', type: CouponType.fixed, value: 20, minPurchase: 120, expirationDate: '2027-06-30', isActive: true },
    { id: 'seed_cp_expirado', code: 'VERANO25', title: 'Promo Verano (Vencido)', description: 'Campaña anterior', type: CouponType.percentage, value: 25, minPurchase: 80, expirationDate: '2026-01-31', isActive: false },
  ];
  for (const c of coupons) {
    await prisma.coupon.upsert({
      where: { storeId_code: { storeId: STORE_ID, code: c.code } },
      update: { title: c.title, description: c.description, type: c.type, value: c.value, minPurchase: c.minPurchase, expirationDate: c.expirationDate, isActive: c.isActive },
      create: { ...c, storeId: STORE_ID },
    });
  }

  const promos = [
    {
      id: 'seed_promo_cat_tech',
      name: '15% Off Semana Tech',
      type: 'descuento',
      discountMode: 'porcentaje',
      discountValue: 15,
      minPurchase: 100,
      maxDiscountCap: 50,
      scope: 'categorias',
      productIds: [],
      categoryNames: ['Tecnología'],
      excludedProductIds: [],
      firstPurchaseOnly: false,
      code: 'TECH15',
      startDate: '2026-11-01',
      endDate: '2027-03-31',
      maxTotalUses: 200,
      maxUsesPerCustomer: 2,
      isActive: true,
      catLinks: [catIdByName.get('Tecnología')!],
      prodLinks: [] as Array<{ productId: string; isExcluded: boolean }>,
    },
    {
      id: 'seed_promo_pack_prod',
      name: 'Lleva 2 y paga 1 en Audio y Carga',
      type: 'nxm',
      discountMode: 'porcentaje',
      discountValue: 0,
      buyQuantity: 2,
      payQuantity: 1,
      scope: 'productos',
      productIds: ['seed_prod_audifonos', 'seed_prod_cargador_bajo'],
      categoryNames: [],
      excludedProductIds: ['seed_prod_lampara_agotado'],
      firstPurchaseOnly: false,
      code: null,
      isActive: true,
      catLinks: [],
      prodLinks: [
        { productId: 'seed_prod_audifonos', isExcluded: false },
        { productId: 'seed_prod_cargador_bajo', isExcluded: false },
        { productId: 'seed_prod_lampara_agotado', isExcluded: true },
      ],
    },
    {
      id: 'seed_promo_regalo',
      name: 'Cable trenzado de regalo > S/ 180',
      type: 'regalo',
      discountMode: 'monto_fijo',
      discountValue: 0,
      minPurchase: 180,
      giftDescription: 'Cable USB-C 100W trenzado gratis',
      scope: 'todo_catalogo',
      productIds: [],
      categoryNames: [],
      excludedProductIds: [],
      firstPurchaseOnly: true,
      code: null,
      isActive: true,
      catLinks: [],
      prodLinks: [],
    },
    {
      id: 'seed_promo_envio_pausada',
      name: 'Envío Gratis Flash (Pausada)',
      type: 'envio_gratis',
      discountMode: 'porcentaje',
      discountValue: 100,
      minPurchase: 80,
      scope: 'todo_catalogo',
      productIds: [],
      categoryNames: [],
      excludedProductIds: [],
      firstPurchaseOnly: false,
      code: 'ENVIOFREE',
      isActive: false,
      catLinks: [],
      prodLinks: [],
    },
  ];
  for (const pr of promos) {
    const { catLinks, prodLinks, ...data } = pr;
    await prisma.promotion.upsert({
      where: { id: pr.id },
      update: { ...data, storeId: STORE_ID },
      create: { ...data, storeId: STORE_ID },
    });
    await prisma.promotionCategory.deleteMany({ where: { promotionId: pr.id } });
    await prisma.promotionProduct.deleteMany({ where: { promotionId: pr.id } });
    if (catLinks.length > 0) {
      await prisma.promotionCategory.createMany({
        data: catLinks.map((categoryId) => ({ promotionId: pr.id, categoryId })),
        skipDuplicates: true,
      });
    }
    if (prodLinks.length > 0) {
      await prisma.promotionProduct.createMany({
        data: prodLinks.map((pl) => ({ promotionId: pr.id, ...pl })),
        skipDuplicates: true,
      });
    }
  }

  for (const ph of [
    { id: 'seed_ph_1', action: 'create', summary: 'Creó "15% Off Semana Tech"', targetPromotionId: 'seed_promo_cat_tech' },
    { id: 'seed_ph_2', action: 'create', summary: 'Creó "Lleva 2 y paga 1 en Audio y Carga"', targetPromotionId: 'seed_promo_pack_prod' },
    { id: 'seed_ph_3', action: 'toggle', summary: 'Pausó "Envío Gratis Flash"', targetPromotionId: 'seed_promo_envio_pausada' },
  ]) {
    await prisma.promotionHistory.upsert({
      where: { id: ph.id },
      update: { ...ph, storeId: STORE_ID },
      create: { ...ph, storeId: STORE_ID },
    });
  }

  // 6. Pagos normalizados + legacy sincronizados + OrderFields + ShippingZones + Shalom
  const payCfg = await prisma.storePaymentConfig.upsert({
    where: { storeId: STORE_ID },
    update: {
      onlinePaymentEnabled: true,
      mercadoPagoConnected: true,
      mercadoPagoAccountLabel: 'LIDINI PERU S.A.C. (Demo)',
      mercadoPagoConnectedAt: daysAgo(10).toISOString(),
      paymentTiming: OnlinePaymentTiming.al_confirmar,
      qrAttachmentEnabled: true,
      notifyNewReceipts: true,
      notifyBuyerRejection: true,
    },
    create: {
      id: `paycfg_${STORE_ID}`,
      storeId: STORE_ID,
      onlinePaymentEnabled: true,
      mercadoPagoConnected: true,
      mercadoPagoAccountLabel: 'LIDINI PERU S.A.C. (Demo)',
      mercadoPagoConnectedAt: daysAgo(10).toISOString(),
      paymentTiming: OnlinePaymentTiming.al_confirmar,
      qrAttachmentEnabled: true,
      notifyNewReceipts: true,
      notifyBuyerRejection: true,
    },
  });

  await prisma.storeManualPaymentMethod.deleteMany({ where: { storeId: STORE_ID } });
  await prisma.storeManualPaymentMethod.createMany({
    data: [
      { id: `seed_pm_${STORE_ID}_yape`, storeId: STORE_ID, paymentConfigId: payCfg.id, name: 'Yape', instructions: '963 793 190 - Lidini Tech SAC', category: 'Billetera digital', isActive: true, sortOrder: 0 },
      { id: `seed_pm_${STORE_ID}_plin`, storeId: STORE_ID, paymentConfigId: payCfg.id, name: 'Plin', instructions: '963 793 190 - David B.', category: 'Billetera digital', isActive: true, sortOrder: 1 },
      { id: `seed_pm_${STORE_ID}_bcp`, storeId: STORE_ID, paymentConfigId: payCfg.id, name: 'Transferencia BCP', instructions: 'Cuenta Soles 193-94827102-0-44 · CCI 0021930094827102044', category: 'Transferencia bancaria', isActive: true, sortOrder: 2 },
      { id: `seed_pm_${STORE_ID}_cash`, storeId: STORE_ID, paymentConfigId: payCfg.id, name: 'Efectivo', instructions: 'Pago exacto contra entrega o en tienda', category: 'Efectivo', isActive: true, sortOrder: 3 },
      { id: `seed_pm_${STORE_ID}_pos`, storeId: STORE_ID, paymentConfigId: payCfg.id, name: 'POS Tarjeta', instructions: 'Aceptamos Visa / Mastercard sin recargo', category: 'Otro', isActive: true, sortOrder: 4 },
    ],
  });

  for (const pm of [
    { methodKey: 'yapePlin', name: 'Yape / Plin', isActive: true, phone: '963793190', accountHolder: 'Lidini Tech SAC', adjustmentOption: PaymentAdjustmentOption.ninguna_opcion, adjustmentUnit: PaymentAdjustmentUnit.dolar, adjustmentAmount: null, clientNote: 'Envía tu captura para confirmar rápido' },
    { methodKey: 'transfer', name: 'Transferencia', isActive: true, bankName: 'BCP', accountHolder: 'Lidini Tech SAC', accountNumber: '193-94827102-0-44', cciOrAlias: '0021930094827102044', adjustmentOption: PaymentAdjustmentOption.descuento, adjustmentUnit: PaymentAdjustmentUnit.porcentaje, adjustmentAmount: 3, clientNote: '3% de descuento pagando por transferencia' },
    { methodKey: 'cash', name: 'Efectivo', isActive: true, instructions: 'Indica con cuánto pagas para llevar vuelto', adjustmentOption: PaymentAdjustmentOption.ninguna_opcion, adjustmentUnit: PaymentAdjustmentUnit.dolar, adjustmentAmount: null, clientNote: '' },
    { methodKey: 'coordinate', name: 'A coordinar', isActive: false, instructions: 'Coordinamos por WhatsApp', adjustmentOption: PaymentAdjustmentOption.ninguna_opcion, adjustmentUnit: PaymentAdjustmentUnit.dolar, adjustmentAmount: null, clientNote: '' },
  ]) {
    await prisma.storePaymentMethod.upsert({
      where: { storeId_methodKey: { storeId: STORE_ID, methodKey: pm.methodKey } },
      update: pm,
      create: { storeId: STORE_ID, ...pm },
    });
  }

  // Campos personalizados adicionales (manteniendo los 5 systemKey)
  await prisma.orderField.upsert({
    where: { storeId_name: { storeId: STORE_ID, name: 'Comprobante de pago' } },
    update: {
      isActive: true,
      isRequired: true,
      type: OrderFieldType.radio,
      options: ['Boleta simple', 'Factura (+RUC)'],
      optionNotes: ['Emisión con DNI', 'Indica tu RUC y razón social en aclaraciones'],
      clientNote: 'Elige tu comprobante electrónico',
      sortOrder: 6,
    },
    create: {
      id: 'seed_of_comprobante',
      storeId: STORE_ID,
      name: 'Comprobante de pago',
      isActive: true,
      isRequired: true,
      type: OrderFieldType.radio,
      options: ['Boleta simple', 'Factura (+RUC)'],
      optionNotes: ['Emisión con DNI', 'Indica tu RUC y razón social en aclaraciones'],
      clientNote: 'Elige tu comprobante electrónico',
      sortOrder: 6,
    },
  });
  await prisma.orderField.upsert({
    where: { storeId_name: { storeId: STORE_ID, name: 'Garantía y entregas' } },
    update: {
      isActive: true,
      isRequired: false,
      type: OrderFieldType.note,
      clientNote: 'Todos los equipos cuentan con 6 meses de garantía directa con Lidini.',
      sortOrder: 7,
    },
    create: {
      id: 'seed_of_garantia',
      storeId: STORE_ID,
      name: 'Garantía y entregas',
      isActive: true,
      isRequired: false,
      type: OrderFieldType.note,
      clientNote: 'Todos los equipos cuentan con 6 meses de garantía directa con Lidini.',
      sortOrder: 7,
    },
  });

  // Zonas de envío completas
  await prisma.shippingZone.deleteMany({ where: { storeId: STORE_ID } });
  const zLima = await prisma.shippingZone.create({
    data: {
      id: 'seed_zone_lima',
      storeId: STORE_ID,
      name: 'Lima Metropolitana',
      isActive: true,
      regions: ['San Borja', 'Miraflores', 'Surco', 'San Isidro', 'Lince', 'Jesús María'],
      sortOrder: 0,
    },
  });
  const dtMoto = await prisma.shippingDeliveryType.create({
    data: {
      id: 'seed_dt_lima_moto',
      zoneId: zLima.id,
      template: ShippingDeliveryTemplate.motorizado,
      customName: 'Motorizado Express',
      isReady: true,
      costMode: ShippingCostMode.fijo,
      fixedCost: '12',
      freeShippingFrom: '180',
      deliveryDaysMode: 'Lunes a Sábado',
      paymentAhead: false,
      paymentOnDelivery: true,
      requiredFields: ['direccion', 'referencia'],
      sortOrder: 0,
    },
  });
  await prisma.shippingSchedulePromise.createMany({
    data: [
      { id: 'seed_sp_1', deliveryTypeId: dtMoto.id, from: '00:00', to: '14:00', promise: 'Llega hoy mismo antes de las 7:00 pm', sortOrder: 0 },
      { id: 'seed_sp_2', deliveryTypeId: dtMoto.id, from: '14:01', to: '23:59', promise: 'Llega mañana por la mañana', sortOrder: 1 },
    ],
  });
  const dtPickup = await prisma.shippingDeliveryType.create({
    data: {
      id: 'seed_dt_lima_pickup',
      zoneId: zLima.id,
      template: ShippingDeliveryTemplate.recojo_tienda,
      customName: 'Retiro en tienda San Borja',
      isReady: true,
      costMode: ShippingCostMode.gratis,
      pickupPointName: 'Showroom Lidini San Borja',
      pickupAddress: 'Av. Javier Prado Este 2450, Of. 302',
      pickupReadyValue: '2',
      pickupReadyUnit: 'horas',
      pickupCutoffTime: '18:00',
      pickupPromiseText: 'Listo para recoger en 2 horas dentro del horario de atención',
      pickupPromiseAuto: true,
      paymentAhead: false,
      paymentOnDelivery: true,
      sortOrder: 1,
    },
  });
  for (const [idx, dayLabel] of ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'].entries()) {
    const pDay = await prisma.shippingPickupDaySchedule.create({
      data: { deliveryTypeId: dtPickup.id, day: dayLabel, isOpen: true, sortOrder: idx },
    });
    await prisma.shippingPickupTimeSlot.create({
      data: { pickupDayId: pDay.id, open: '09:30', close: '19:30', sortOrder: 0 },
    });
  }

  const zProv = await prisma.shippingZone.create({
    data: {
      id: 'seed_zone_provincias',
      storeId: STORE_ID,
      name: 'Provincias Nacional',
      isActive: true,
      regions: ['Arequipa', 'Trujillo', 'Cusco', 'Piura', 'Chiclayo', 'Huancayo'],
      sortOrder: 1,
    },
  });
  await prisma.shippingDeliveryType.createMany({
    data: [
      {
        id: 'seed_dt_prov_shalom',
        zoneId: zProv.id,
        template: ShippingDeliveryTemplate.shalom,
        customName: 'Shalom Agencia',
        isReady: true,
        costMode: ShippingCostMode.transportista,
        carrierReference: 'Pago en destino o envío prepagado',
        deliveryDaysMode: 'Lunes a Sábado',
        paymentAhead: true,
        paymentOnDelivery: false,
        requiredFields: ['dni', 'agencia'],
        sortOrder: 0,
      },
      {
        id: 'seed_dt_prov_olva',
        zoneId: zProv.id,
        template: ShippingDeliveryTemplate.olva,
        customName: 'Olva Courier Domicilio',
        isReady: true,
        costMode: ShippingCostMode.fijo,
        fixedCost: '22',
        freeShippingFrom: '250',
        deliveryDaysMode: '24 a 72 horas hábiles',
        paymentAhead: true,
        paymentOnDelivery: false,
        sortOrder: 1,
      },
    ],
  });

  const zNocturno = await prisma.shippingZone.create({
    data: {
      id: 'seed_zone_pausada',
      storeId: STORE_ID,
      name: 'Express Nocturno (Pausado)',
      isActive: false,
      regions: ['Miraflores', 'Barranco'],
      sortOrder: 2,
    },
  });
  await prisma.shippingDeliveryType.create({
    data: {
      id: 'seed_dt_nocturno',
      zoneId: zNocturno.id,
      template: ShippingDeliveryTemplate.personalizado,
      customName: 'Courier Nocturno',
      isReady: false,
      costMode: ShippingCostMode.rango,
      minCost: '15',
      maxCost: '25',
      sortOrder: 0,
    },
  });

  await prisma.storeShippingIntegration.upsert({
    where: { storeId_provider: { storeId: STORE_ID, provider: 'shalom' } },
    update: {
      isConnected: true,
      accountUser: 'lidini.despachos@gmail.com',
      accountCode: 'SHL-LIDINI-01',
      documentNumber: '20601234567',
      originAgency: 'LIMA - LA VICTORIA (AV. MÉXICO)',
      connectedAt: daysAgo(12),
    },
    create: {
      storeId: STORE_ID,
      provider: 'shalom',
      isConnected: true,
      accountUser: 'lidini.despachos@gmail.com',
      accountCode: 'SHL-LIDINI-01',
      documentNumber: '20601234567',
      originAgency: 'LIMA - LA VICTORIA (AV. MÉXICO)',
      connectedAt: daysAgo(12),
    },
  });

  // 7. CRM: Tags, Campos Personalizados, Clientes, Eventos y Segmentos
  const tagDefs = [
    { id: 'seed_tag_vip', name: 'VIP', color: '#164e43' },
    { id: 'seed_tag_may', name: 'Mayorista', color: '#0369a1' },
    { id: 'seed_tag_pago', name: 'Pago pendiente', color: '#b45309' },
    { id: 'seed_tag_rec', name: 'Recurrente', color: '#0f766e' },
  ];
  const tagIdByName = new Map<string, string>();
  for (const t of tagDefs) {
    const row = await prisma.chatbotTag.upsert({
      where: { storeId_name: { storeId: STORE_ID, name: t.name } },
      update: { color: t.color },
      create: { id: t.id, storeId: STORE_ID, name: t.name, color: t.color },
    });
    tagIdByName.set(t.name, row.id);
  }

  const cfCumple = await prisma.contactCustomField.upsert({
    where: { storeId_key: { storeId: STORE_ID, key: 'cumpleanos' } },
    update: { label: 'Cumpleaños', fieldType: 'date', isVisible: true, sortOrder: 0 },
    create: { id: 'seed_cf_cumple', storeId: STORE_ID, key: 'cumpleanos', label: 'Cumpleaños', fieldType: 'date', isVisible: true, sortOrder: 0 },
  });
  const cfDistrito = await prisma.contactCustomField.upsert({
    where: { storeId_key: { storeId: STORE_ID, key: 'distrito' } },
    update: { label: 'Distrito', fieldType: 'text', isVisible: true, sortOrder: 1 },
    create: { id: 'seed_cf_distrito', storeId: STORE_ID, key: 'distrito', label: 'Distrito', fieldType: 'text', isVisible: true, sortOrder: 1 },
  });

  const custDefs = [
    {
      id: 'seed_cust_lucia',
      name: 'Lucía Fernández',
      phone: '51987111222',
      email: 'lucia.fernandez@example.com',
      docType: 'DNI',
      docNumber: '72458910',
      channel: ChatbotChannel.whatsapp,
      country: 'Perú',
      language: 'es',
      optInStatus: ContactOptInStatus.confirmado,
      optInSource: 'checkout_web',
      optInAt: daysAgo(15),
      lastActivityAt: daysAgo(0, 2),
      repurchaseCycleDays: 30,
      nextRepurchaseAt: daysAhead(5),
      tags: ['VIP', 'Recurrente'],
      distrito: 'Miraflores',
      cumple: '1995-04-12',
    },
    {
      id: 'seed_cust_mateo',
      name: 'Mateo Quispe',
      phone: '51988222333',
      email: 'mateo.quispe@example.com',
      docType: 'RUC',
      docNumber: '10445566778',
      channel: ChatbotChannel.whatsapp,
      country: 'Perú',
      language: 'es',
      optInStatus: ContactOptInStatus.confirmado,
      optInSource: 'whatsapp',
      optInAt: daysAgo(10),
      lastActivityAt: daysAgo(1),
      repurchaseCycleDays: 15,
      nextRepurchaseAt: daysAhead(2),
      tags: ['Mayorista', 'Pago pendiente'],
      distrito: 'Arequipa',
      cumple: '1991-09-23',
    },
    {
      id: 'seed_cust_camila',
      name: 'Camila Torres',
      phone: '51977333444',
      email: 'camila.torres@example.com',
      docType: 'DNI',
      docNumber: '74123698',
      channel: ChatbotChannel.instagram,
      country: 'Perú',
      language: 'es',
      optInStatus: ContactOptInStatus.sin_confirmar,
      optInSource: 'instagram_dm',
      lastActivityAt: daysAgo(0, 5),
      repurchaseCycleDays: null,
      nextRepurchaseAt: null,
      tags: ['VIP'],
      distrito: 'San Borja',
      cumple: '1998-07-08',
    },
    {
      id: 'seed_cust_diego',
      name: 'Diego Paredes',
      phone: '51966444555',
      email: 'diego.paredes@example.com',
      docType: 'DNI',
      docNumber: '45891234',
      channel: ChatbotChannel.webchat,
      country: 'Perú',
      language: 'es',
      optInStatus: ContactOptInStatus.confirmado,
      optInSource: 'formulario',
      optInAt: daysAgo(4),
      lastActivityAt: daysAgo(2),
      repurchaseCycleDays: 45,
      nextRepurchaseAt: daysAhead(20),
      tags: ['Recurrente'],
      distrito: 'Trujillo',
      cumple: '1993-11-30',
    },
    {
      id: 'seed_cust_valeria',
      name: 'Valeria Mendoza',
      phone: '51955666777',
      email: 'valeria.mendoza@example.com',
      docType: 'DNI',
      docNumber: '70998811',
      channel: ChatbotChannel.messenger,
      country: 'Perú',
      language: 'es',
      optInStatus: ContactOptInStatus.de_baja,
      optInSource: 'baja_manual',
      lastActivityAt: daysAgo(9),
      repurchaseCycleDays: null,
      nextRepurchaseAt: null,
      tags: [],
      distrito: 'Surco',
      cumple: '1996-02-14',
    },
  ];

  for (const c of custDefs) {
    await prisma.storeCustomer.upsert({
      where: { id: c.id },
      update: {
        name: c.name,
        phone: c.phone,
        email: c.email,
        docType: c.docType,
        docNumber: c.docNumber,
        channel: c.channel,
        country: c.country,
        language: c.language,
        optInStatus: c.optInStatus,
        optInSource: c.optInSource,
        optInAt: c.optInAt || null,
        lastActivityAt: c.lastActivityAt,
        repurchaseCycleDays: c.repurchaseCycleDays,
        nextRepurchaseAt: c.nextRepurchaseAt,
      },
      create: {
        id: c.id,
        storeId: STORE_ID,
        name: c.name,
        phone: c.phone,
        countryCode: '+51',
        email: c.email,
        docType: c.docType,
        docNumber: c.docNumber,
        channel: c.channel,
        country: c.country,
        language: c.language,
        optInStatus: c.optInStatus,
        optInSource: c.optInSource,
        optInAt: c.optInAt || null,
        lastActivityAt: c.lastActivityAt,
        repurchaseCycleDays: c.repurchaseCycleDays,
        nextRepurchaseAt: c.nextRepurchaseAt,
      },
    });
    for (const tagName of c.tags) {
      const tagId = tagIdByName.get(tagName);
      if (tagId) {
        await prisma.storeCustomerTag.upsert({
          where: { customerId_tagId: { customerId: c.id, tagId } },
          update: {},
          create: { customerId: c.id, tagId },
        });
      }
    }
    await prisma.storeCustomerFieldValue.upsert({
      where: { customerId_fieldId: { customerId: c.id, fieldId: cfDistrito.id } },
      update: { value: c.distrito },
      create: { customerId: c.id, fieldId: cfDistrito.id, value: c.distrito },
    });
    await prisma.storeCustomerFieldValue.upsert({
      where: { customerId_fieldId: { customerId: c.id, fieldId: cfCumple.id } },
      update: { value: c.cumple },
      create: { customerId: c.id, fieldId: cfCumple.id, value: c.cumple },
    });
  }

  for (const ev of [
    { id: 'seed_ev_1', customerId: 'seed_cust_lucia', eventType: 'contacto_creado', title: 'Contacto registrado', details: 'Checkout catálogo web', occurredAt: daysAgo(15) },
    { id: 'seed_ev_2', customerId: 'seed_cust_lucia', eventType: 'optin_confirmado', title: 'Permiso WhatsApp confirmado', details: 'Aceptó recibir novedades y alertas', occurredAt: daysAgo(15) },
    { id: 'seed_ev_3', customerId: 'seed_cust_mateo', eventType: 'compra', title: 'Compra mayorista en proceso', details: 'Pedido con pago parcial Yape', occurredAt: daysAgo(2) },
    { id: 'seed_ev_4', customerId: 'seed_cust_valeria', eventType: 'optin_baja', title: 'Contacto dado de baja', details: 'Solicitó no recibir campañas', occurredAt: daysAgo(9) },
  ]) {
    await prisma.storeCustomerEvent.upsert({
      where: { id: ev.id },
      update: { ...ev, storeId: STORE_ID },
      create: { ...ev, storeId: STORE_ID },
    });
  }

  // Segmentos guardados
  const existingSeg1 = await prisma.contactSegment.findFirst({ where: { storeId: STORE_ID, name: 'Compradores VIP > S/ 200' } });
  const segVip = existingSeg1 || await prisma.contactSegment.create({
    data: {
      id: 'seed_seg_vip',
      storeId: STORE_ID,
      name: 'Compradores VIP > S/ 200',
      groupOperator: 'AND',
      groups: {
        create: [{
          sortOrder: 0,
          logicOp: 'AND',
          conditions: {
            create: [
              { fieldKey: 'optInStatus', operator: 'is', value: 'confirmado', logicOp: 'AND', sortOrder: 0 },
              { fieldKey: 'ordersCount', operator: 'gte', value: '1', logicOp: 'AND', sortOrder: 1 },
            ],
          },
        }],
      },
    },
  });

  const existingSeg2 = await prisma.contactSegment.findFirst({ where: { storeId: STORE_ID, name: 'Recompra próximos 7 días' } });
  if (!existingSeg2) {
    await prisma.contactSegment.create({
      data: {
        id: 'seed_seg_recompra',
        storeId: STORE_ID,
        name: 'Recompra próximos 7 días',
        groupOperator: 'AND',
        groups: {
          create: [{
            sortOrder: 0,
            logicOp: 'AND',
            conditions: {
              create: [{ fieldKey: 'nextRepurchaseAt', operator: 'next_n_days', value: '7', logicOp: 'AND', sortOrder: 0 }],
            },
          }],
        },
      },
    });
  }

  // 8. Chatbot: Config, Canales, Reglas, Plantillas, Conversaciones, Mensajes y Comprobantes
  await prisma.chatbotConfig.upsert({
    where: { storeId: STORE_ID },
    update: {
      isEnabled: true,
      sellerActive: true,
      planStatus: ChatbotPlanStatus.active,
      connectionStatus: ChatbotConnectionStatus.connected,
      hasConnectedBefore: true,
      connectedPhone: '51963793190',
      showCampaignsModule: true,
      showMiWebModule: true,
      showCommentsModule: true,
      excludedPhones: ['51999000111'],
    },
    create: {
      id: `cbcfg_${STORE_ID}`,
      storeId: STORE_ID,
      isEnabled: true,
      sellerActive: true,
      planStatus: ChatbotPlanStatus.active,
      connectionStatus: ChatbotConnectionStatus.connected,
      hasConnectedBefore: true,
      connectedPhone: '51963793190',
      showCampaignsModule: true,
      showMiWebModule: true,
      showCommentsModule: true,
      excludedPhones: ['51999000111'],
    },
  });

  for (const ch of [ChatbotChannel.whatsapp, ChatbotChannel.instagram, ChatbotChannel.messenger, ChatbotChannel.tiktok]) {
    await prisma.chatbotChannelConfig.upsert({
      where: { storeId_channel: { storeId: STORE_ID, channel: ch } },
      update: { isEnabled: true },
      create: { storeId: STORE_ID, channel: ch, isEnabled: true },
    });
  }

  for (const rl of [
    { ruleKey: ChatbotPauseRuleKey.manual, whenOccurs: 'El vendedor se pausa', resumeMode: 'Cuando quites la pausa manualmente' },
    { ruleKey: ChatbotPauseRuleKey.handoff, whenOccurs: 'El vendedor se pausa', resumeMode: 'Después de 2 horas' },
    { ruleKey: ChatbotPauseRuleKey.sale, whenOccurs: 'No se pausa por este motivo', resumeMode: 'Cuando quites la pausa manualmente' },
    { ruleKey: ChatbotPauseRuleKey.cell_reply, whenOccurs: 'El vendedor se pausa', resumeMode: 'Después de 30 minutos' },
    { ruleKey: ChatbotPauseRuleKey.history, whenOccurs: 'El vendedor se pausa', resumeMode: 'Cuando quites la pausa manualmente' },
  ]) {
    await prisma.chatbotPauseRule.upsert({
      where: { storeId_ruleKey: { storeId: STORE_ID, ruleKey: rl.ruleKey } },
      update: rl,
      create: { storeId: STORE_ID, ...rl },
    });
  }

  for (const tpl of [
    { id: 'seed_cbtpl_1', name: 'Saludo y catálogo', content: '¡Hola! Soy el asistente de LIDINI. Mira nuestro catálogo con promos vigentes aquí: https://lidini.pe' },
    { id: 'seed_cbtpl_2', name: 'Datos Yape / BCP', content: 'Puedes yapear al 963 793 190 (Lidini Tech SAC) y enviarnos la captura por aquí.' },
    { id: 'seed_cbtpl_3', name: 'Confirmación Shalom', content: 'Tu encomienda ya fue dejada en agencia Shalom. Envíanos un mensaje si necesitas tu guía.' },
  ]) {
    await prisma.chatbotTemplate.upsert({
      where: { id: tpl.id },
      update: { name: tpl.name, content: tpl.content },
      create: { ...tpl, storeId: STORE_ID },
    });
  }

  const convDefs = [
    {
      id: 'seed_conv_lucia',
      channel: ChatbotChannel.whatsapp,
      customerPhone: '51987111222@s.whatsapp.net',
      realPhone: '51987111222',
      customerName: 'Lucía Fernández',
      mode: ChatbotConversationMode.IA,
      completed: true,
      unreadCount: 0,
      leadTemperature: ChatbotLeadTemperature.caliente,
      adSource: 'Meta Ads',
      adTitle: 'Promo Semana Tech 15%',
      isSale: true,
      pauseReason: null,
      unsubscribed: false,
      contactEmail: 'lucia.fernandez@example.com',
      contactCountry: 'Perú',
      contactLanguage: 'es',
      contactPermission: true,
      customerId: 'seed_cust_lucia',
      lastMessageAt: daysAgo(0, 2),
      lastMessagePreview: '✅ ¡Pedido confirmado! Gracias por tu compra en LIDINI.',
      tagIds: [tagIdByName.get('VIP')!, tagIdByName.get('Recurrente')!],
      msgs: [
        { id: 'seed_msg_l1', sender: ChatbotMessageSender.client, text: 'Hola, quiero los Audífonos ANC Pro X2 con el cupón TECH15', createdAt: daysAgo(0, 3) },
        { id: 'seed_msg_l2', sender: ChatbotMessageSender.bot, text: '¡Excelente elección Lucía! Con TECH15 te quedan en S/ 110.42. ¿Coordinamos el envío?', createdAt: daysAgo(0, 2.5) },
        { id: 'seed_msg_l3', sender: ChatbotMessageSender.bot, text: '✅ ¡Pedido confirmado! Gracias por tu compra en LIDINI.', createdAt: daysAgo(0, 2) },
      ],
    },
    {
      id: 'seed_conv_mateo',
      channel: ChatbotChannel.whatsapp,
      customerPhone: '51988222333@s.whatsapp.net',
      realPhone: '51988222333',
      customerName: 'Mateo Quispe',
      mode: ChatbotConversationMode.PERSONAL,
      completed: false,
      unreadCount: 2,
      leadTemperature: ChatbotLeadTemperature.caliente,
      isSale: false,
      pauseReason: ChatbotPauseRuleKey.handoff,
      autoResumeAt: daysAhead(0.08),
      unsubscribed: false,
      contactEmail: 'mateo.quispe@example.com',
      contactCountry: 'Perú',
      contactLanguage: 'es',
      contactPermission: true,
      customerId: 'seed_cust_mateo',
      lastMessageAt: daysAgo(0, 1),
      lastMessagePreview: 'Adjunto el Yape del adelanto por los 2 Smartwatch para Arequipa.',
      tagIds: [tagIdByName.get('Mayorista')!, tagIdByName.get('Pago pendiente')!],
      msgs: [
        { id: 'seed_msg_m1', sender: ChatbotMessageSender.client, text: 'Necesito cotización mayorista de Smartwatch Fit Pulse para Arequipa por Shalom', createdAt: daysAgo(0, 1.5) },
        { id: 'seed_msg_m2', sender: ChatbotMessageSender.store, text: 'Hola Mateo, te atiende David directamente. Te dejé precio especial por 2 unidades.', createdAt: daysAgo(0, 1.2) },
        { id: 'seed_msg_m3', sender: ChatbotMessageSender.client, text: 'Adjunto el Yape del adelanto por los 2 Smartwatch para Arequipa.', createdAt: daysAgo(0, 1), deliveryStatus: ChatbotDeliveryStatus.delivered },
      ],
    },
    {
      id: 'seed_conv_camila',
      channel: ChatbotChannel.instagram,
      customerPhone: 'ig_camila_torres',
      realPhone: '51977333444',
      customerName: 'Camila Torres',
      mode: ChatbotConversationMode.IA,
      completed: false,
      unreadCount: 1,
      leadTemperature: ChatbotLeadTemperature.tibio,
      isSale: false,
      unsubscribed: false,
      contactEmail: 'camila.torres@example.com',
      contactCountry: 'Perú',
      contactLanguage: 'es',
      contactPermission: true,
      customerId: 'seed_cust_camila',
      lastMessageAt: daysAgo(0, 5),
      lastMessagePreview: '¿Tienen disponible el Smartwatch en color Plata?',
      tagIds: [tagIdByName.get('VIP')!],
      msgs: [
        { id: 'seed_msg_c1', sender: ChatbotMessageSender.client, text: '¿Tienen disponible el Smartwatch en color Plata?', createdAt: daysAgo(0, 5) },
      ],
    },
  ];

  for (const cv of convDefs) {
    const { tagIds, msgs, ...cvData } = cv;
    await prisma.chatbotConversation.upsert({
      where: { id: cv.id },
      update: { ...cvData, storeId: STORE_ID },
      create: { ...cvData, storeId: STORE_ID },
    });
    await prisma.chatbotConversationTag.deleteMany({ where: { conversationId: cv.id } });
    if (tagIds.length > 0) {
      await prisma.chatbotConversationTag.createMany({
        data: tagIds.map((tagId) => ({ conversationId: cv.id, tagId })),
        skipDuplicates: true,
      });
    }
    for (const m of msgs) {
      await prisma.chatbotMessage.upsert({
        where: { id: m.id },
        update: { text: m.text, sender: m.sender, createdAt: m.createdAt },
        create: {
          id: m.id,
          conversationId: cv.id,
          sender: m.sender,
          text: m.text,
          deliveryStatus: (m as any).deliveryStatus || ChatbotDeliveryStatus.read,
          createdAt: m.createdAt,
        },
      });
    }
  }

  for (const payReq of [
    {
      id: 'seed_cbpay_pendiente',
      amount: 120.0,
      days: 30,
      operationCode: 'YAPE-CHAT-4411',
      notes: 'Renovación mensual asistente WhatsApp IA',
      status: BalanceTransactionStatus.pendiente_verificacion,
      createdAt: daysAgo(0, 4),
    },
    {
      id: 'seed_cbpay_aprobado',
      amount: 120.0,
      days: 30,
      operationCode: 'BCP-CHAT-1102',
      notes: 'Activación inicial chatbot WhatsApp',
      status: BalanceTransactionStatus.completado,
      adminNotes: 'Verificado correctamente',
      reviewedByUserId: USER_ID,
      reviewedAt: daysAgo(14),
      createdAt: daysAgo(14),
    },
  ]) {
    await prisma.chatbotPaymentRequest.upsert({
      where: { id: payReq.id },
      update: { ...payReq, storeId: STORE_ID },
      create: { ...payReq, storeId: STORE_ID },
    });
  }

  // 9. Pedidos cubriendo TODOS los estados, workflowStage, paymentCondition, canales y tracking
  const orderDefs = [
    {
      id: 'seed_ord_validacion',
      orderNumber: '880101',
      amount: 122.42,
      status: OrderStatus.Pendiente,
      workflowStage: OrderWorkflowStage.en_validacion,
      paymentCondition: OrderPaymentCondition.por_validar,
      pendingPaymentAmount: 122.42,
      paidAmount: 0,
      salesChannel: 'Página web',
      orderOrigin: 'Catálogo web',
      customerId: 'seed_cust_diego',
      customerName: 'Diego Paredes',
      customerPhone: '51966444555',
      customerEmail: 'diego.paredes@example.com',
      paymentMethod: 'Yape',
      deliveryMethod: 'Motorizado Express',
      shippingCarrier: 'Motorizado',
      shippingCost: 12,
      shippingAddress: 'Av. España 510, Trujillo',
      shippingCity: 'Trujillo',
      promotionId: 'seed_promo_cat_tech',
      promotionName: '15% Off Semana Tech',
      discountAmount: 19.48,
      notes: 'Validar captura Yape antes de despachar',
      items: [{ name: 'Audífonos ANC Pro X2', price: 129.9, quantity: 1, productId: 'seed_prod_audifonos' }],
      createdAt: daysAgo(0, 3),
    },
    {
      id: 'seed_ord_preparacion',
      orderNumber: '880102',
      amount: 418.0,
      status: OrderStatus.Confirmado,
      workflowStage: OrderWorkflowStage.en_preparacion,
      paymentCondition: OrderPaymentCondition.parcial,
      pendingPaymentAmount: 218.0,
      paidAmount: 200.0,
      salesChannel: 'WhatsApp',
      orderOrigin: 'Atención humana',
      customerId: 'seed_cust_mateo',
      customerName: 'Mateo Quispe',
      customerPhone: '51988222333',
      customerEmail: 'mateo.quispe@example.com',
      customerDocType: 'RUC',
      customerDocNumber: '10445566778',
      paymentMethod: 'Yape',
      deliveryMethod: 'Shalom Agencia',
      shippingCarrier: 'Shalom',
      shippingCost: 0,
      shippingCity: 'Arequipa',
      shippingRegion: 'Arequipa',
      billingType: 'Factura',
      billingName: 'Mateo Quispe E.I.R.L.',
      billingDocType: 'RUC',
      billingDocNumber: '10445566778',
      notes: 'Adelanto S/ 200 verificado; saldo contra envío',
      items: [{ name: 'Smartwatch Fit Pulse AMOLED (Negro Titanio)', price: 199.0, quantity: 2, productId: 'seed_prod_smartwatch', variantOptionIds: ['seed_opt_sw_negro'] }],
      createdAt: daysAgo(1),
    },
    {
      id: 'seed_ord_listo_envio',
      orderNumber: '880103',
      amount: 75.0,
      status: OrderStatus.Cobrado,
      workflowStage: OrderWorkflowStage.listo_para_envio,
      paymentCondition: OrderPaymentCondition.completo,
      pendingPaymentAmount: 0,
      paidAmount: 75.0,
      salesChannel: 'Caja',
      orderOrigin: 'Caja',
      customerId: 'seed_cust_camila',
      customerName: 'Camila Torres',
      customerPhone: '51977333444',
      paymentMethod: 'POS Tarjeta',
      deliveryMethod: 'Retiro en tienda San Borja',
      shippingCost: 0,
      items: [{ name: 'Cargador GaN 65W Dual USB-C', price: 75.0, quantity: 1, productId: 'seed_prod_cargador_bajo' }],
      createdAt: daysAgo(1, 5),
    },
    {
      id: 'seed_ord_enviado_shalom',
      orderNumber: '880104',
      amount: 211.0,
      status: OrderStatus.Enviado,
      workflowStage: OrderWorkflowStage.enviado,
      paymentCondition: OrderPaymentCondition.completo,
      pendingPaymentAmount: 0,
      paidAmount: 211.0,
      salesChannel: 'WhatsApp',
      orderOrigin: 'Atención de IA',
      chatbotConversationId: 'seed_conv_lucia',
      customerId: 'seed_cust_lucia',
      customerName: 'Lucía Fernández',
      customerPhone: '51987111222',
      paymentMethod: 'Transferencia BCP',
      deliveryMethod: 'Shalom Agencia',
      shippingCarrier: 'Shalom',
      shippingCost: 0,
      trackingCode: 'SHL-99881122',
      trackingStatus: 'En tránsito hacia agencia destino',
      trackingUrl: 'https://rastreo.shalom.pe/SHL-99881122',
      shippingCity: 'Cusco',
      items: [{ name: 'Smartwatch Fit Pulse AMOLED (Plata Glaciar + Mica)', price: 211.0, quantity: 1, productId: 'seed_prod_smartwatch', variantOptionIds: ['seed_opt_sw_plata', 'seed_opt_sw_mica'] }],
      createdAt: daysAgo(2),
    },
    {
      id: 'seed_ord_entregado_ce',
      orderNumber: '880105',
      amount: 141.9,
      status: OrderStatus.Entregado,
      workflowStage: OrderWorkflowStage.entregado,
      paymentCondition: OrderPaymentCondition.contra_entrega,
      pendingPaymentAmount: 141.9,
      paidAmount: 0,
      salesChannel: 'Página web',
      orderOrigin: 'Catálogo web',
      customerId: 'seed_cust_lucia',
      customerName: 'Lucía Fernández',
      customerPhone: '51987111222',
      paymentMethod: 'Efectivo',
      deliveryMethod: 'Motorizado Express',
      shippingCarrier: 'Motorizado',
      shippingCost: 12,
      shippingDistrict: 'Miraflores',
      items: [{ name: 'Audífonos ANC Pro X2', price: 129.9, quantity: 1, productId: 'seed_prod_audifonos' }],
      createdAt: daysAgo(4),
    },
    {
      id: 'seed_ord_cancelado',
      orderNumber: '880106',
      amount: 75.0,
      status: OrderStatus.Cancelado,
      workflowStage: OrderWorkflowStage.cancelado,
      paymentCondition: OrderPaymentCondition.pendiente,
      pendingPaymentAmount: 75.0,
      paidAmount: 0,
      salesChannel: 'Página web',
      orderOrigin: 'Catálogo web',
      customerId: 'seed_cust_valeria',
      customerName: 'Valeria Mendoza',
      customerPhone: '51955666777',
      paymentMethod: 'Efectivo',
      rejectionReason: 'Cliente no respondió',
      rejectionComment: 'Solicitó cancelar por viaje',
      items: [{ name: 'Cargador GaN 65W Dual USB-C', price: 75.0, quantity: 1, productId: 'seed_prod_cargador_bajo' }],
      createdAt: daysAgo(7),
    },
    {
      id: 'seed_ord_rechazado',
      orderNumber: '880107',
      amount: 129.9,
      status: OrderStatus.Rechazado,
      workflowStage: OrderWorkflowStage.rechazado,
      paymentCondition: OrderPaymentCondition.pendiente,
      pendingPaymentAmount: 129.9,
      paidAmount: 0,
      salesChannel: 'Página web',
      orderOrigin: 'Catálogo web',
      customerId: 'seed_cust_valeria',
      customerName: 'Valeria Mendoza',
      customerPhone: '51955666777',
      paymentMethod: 'Yape',
      rejectionReason: 'Pago inválido',
      rejectionComment: 'Captura falsificada / operación inexistente',
      items: [{ name: 'Audífonos ANC Pro X2', price: 129.9, quantity: 1, productId: 'seed_prod_audifonos' }],
      createdAt: daysAgo(9),
    },
    {
      id: 'seed_ord_prueba_test',
      orderNumber: '880108',
      amount: 129.9,
      status: OrderStatus.Entregado,
      workflowStage: OrderWorkflowStage.finalizado,
      paymentCondition: OrderPaymentCondition.completo,
      pendingPaymentAmount: 0,
      paidAmount: 129.9,
      salesChannel: 'Página web',
      orderOrigin: 'Prueba interna',
      isTestOrder: true,
      customerId: null,
      customerName: 'Pedido de prueba',
      customerPhone: '51963793190',
      paymentMethod: 'Efectivo',
      notes: 'Pedido demo con isTestOrder=true (no descuenta stock real)',
      items: [{ name: 'Audífonos ANC Pro X2', price: 129.9, quantity: 1, productId: 'seed_prod_audifonos' }],
      createdAt: daysAgo(0, 1),
    },
  ];

  for (const ord of orderDefs) {
    const exists = await prisma.order.findUnique({ where: { id: ord.id }, select: { id: true } });
    if (!exists) {
      const { items, ...ordData } = ord;
      await prisma.order.create({
        data: {
          ...ordData,
          storeId: STORE_ID,
          currency: 'PEN',
          items: { create: items },
          history: {
            create: {
              action: 'created',
              fromStage: null,
              toStage: ord.workflowStage,
              title: `Pedido #${ord.orderNumber} (${ord.workflowStage})`,
              details: `Pedido demo en estado ${ord.status} / ${ord.paymentCondition}`,
              actor: ord.orderOrigin,
              createdAt: ord.createdAt,
            },
          },
        },
      });
    }
  }

  // 10. Campañas y Plantillas Meta/WhatsApp
  const tplAprobada = await prisma.campaignTemplate.upsert({
    where: { id: 'seed_ctpl_promo_vip' },
    update: {
      name: 'Oferta Exclusiva VIP',
      metaName: 'oferta_exclusiva_vip',
      status: CampaignTemplateStatus.aprobada,
      category: CampaignTemplateCategory.marketing,
      quality: 'Alta',
      headerType: 'text',
      headerText: 'Hola {{1}}, tenemos un beneficio VIP',
      bodyText: 'Por ser parte de LIDINI tienes 15% de descuento usando el código {{2}} hasta fin de mes.',
      footerText: 'Responde SALIR para dejar de recibir avisos',
    },
    create: {
      id: 'seed_ctpl_promo_vip',
      storeId: STORE_ID,
      name: 'Oferta Exclusiva VIP',
      metaName: 'oferta_exclusiva_vip',
      status: CampaignTemplateStatus.aprobada,
      category: CampaignTemplateCategory.marketing,
      quality: 'Alta',
      headerType: 'text',
      headerText: 'Hola {{1}}, tenemos un beneficio VIP',
      bodyText: 'Por ser parte de LIDINI tienes 15% de descuento usando el código {{2}} hasta fin de mes.',
      footerText: 'Responde SALIR para dejar de recibir avisos',
      buttons: {
        create: [{ id: 'seed_cbtn_1', buttonType: 'url', text: 'Ver catálogo', url: 'https://lidini.pe', sortOrder: 0 }],
      },
      variables: {
        create: [
          { id: 'seed_cvar_1', varKey: '1', source: 'contact_name', fallbackValue: 'cliente', sampleValue: 'Lucía', sortOrder: 0 },
          { id: 'seed_cvar_2', varKey: '2', source: 'manual', fallbackValue: 'TECH15', sampleValue: 'TECH15', sortOrder: 1 },
        ],
      },
    },
  });

  await prisma.campaignTemplate.upsert({
    where: { id: 'seed_ctpl_pendiente' },
    update: {
      name: 'Recordatorio Carrito Abandonado',
      metaName: 'recordatorio_carrito_v2',
      status: CampaignTemplateStatus.pendiente,
      category: CampaignTemplateCategory.utilidad,
    },
    create: {
      id: 'seed_ctpl_pendiente',
      storeId: STORE_ID,
      name: 'Recordatorio Carrito Abandonado',
      metaName: 'recordatorio_carrito_v2',
      status: CampaignTemplateStatus.pendiente,
      category: CampaignTemplateCategory.utilidad,
      headerType: 'none',
      bodyText: 'Hola {{1}}, guardamos tus productos en LIDINI. Completa tu pedido cuando estés listo.',
    },
  });

  await prisma.campaignTemplate.upsert({
    where: { id: 'seed_ctpl_borrador' },
    update: { status: CampaignTemplateStatus.borrador },
    create: {
      id: 'seed_ctpl_borrador',
      storeId: STORE_ID,
      name: 'Lanzamiento Nuevo Lote (Borrador)',
      metaName: 'lanzamiento_nuevo_lote',
      status: CampaignTemplateStatus.borrador,
      category: CampaignTemplateCategory.marketing,
      bodyText: 'Muy pronto llegan nuevos gadgets a LIDINI.',
    },
  });

  await prisma.campaign.updateMany({
    where: { storeId: STORE_ID, triggerKey: 'shalom_tracking' },
    data: { status: CampaignStatus.activo },
  });

  const campEnviada = await prisma.campaign.upsert({
    where: { id: 'seed_camp_envio_vip' },
    update: {
      name: 'Lanzamiento Semana Tech VIP',
      type: CampaignType.envio,
      status: CampaignStatus.enviado,
      whenLabel: 'Enviado hace 3 días',
      segmentId: segVip.id,
      templateId: tplAprobada.id,
      recipientCount: 4,
      sentCount: 2,
      failedCount: 1,
      sentAt: daysAgo(3),
    },
    create: {
      id: 'seed_camp_envio_vip',
      storeId: STORE_ID,
      name: 'Lanzamiento Semana Tech VIP',
      type: CampaignType.envio,
      status: CampaignStatus.enviado,
      whenLabel: 'Enviado hace 3 días',
      segmentId: segVip.id,
      templateId: tplAprobada.id,
      recipientCount: 4,
      sentCount: 2,
      failedCount: 1,
      sentAt: daysAgo(3),
    },
  });

  await prisma.campaignRecipient.deleteMany({ where: { campaignId: campEnviada.id } });
  await prisma.campaignRecipient.createMany({
    data: [
      { id: 'seed_cr_1', campaignId: campEnviada.id, customerId: 'seed_cust_lucia', phone: '51987111222', customerName: 'Lucía Fernández', status: CampaignRecipientStatus.enviado, sentAt: daysAgo(3) },
      { id: 'seed_cr_2', campaignId: campEnviada.id, customerId: 'seed_cust_mateo', phone: '51988222333', customerName: 'Mateo Quispe', status: CampaignRecipientStatus.enviado, sentAt: daysAgo(3) },
      { id: 'seed_cr_3', campaignId: campEnviada.id, customerId: 'seed_cust_diego', phone: '51966444555', customerName: 'Diego Paredes', status: CampaignRecipientStatus.fallido, errorMessage: 'Número fuera de línea / ventana 24h' },
      { id: 'seed_cr_4', campaignId: campEnviada.id, customerId: 'seed_cust_valeria', phone: '51955666777', customerName: 'Valeria Mendoza', status: CampaignRecipientStatus.omitido, errorMessage: 'Contacto dado de baja (opt-out)' },
    ],
  });

  await prisma.campaign.upsert({
    where: { id: 'seed_camp_programada' },
    update: {
      name: 'Recordatorio Recompra Mensual',
      type: CampaignType.envio,
      status: CampaignStatus.programado,
      whenLabel: 'Programada para mañana',
      builtinSegmentKey: 'vence_ciclo',
      templateId: tplAprobada.id,
      scheduledAt: daysAhead(1),
    },
    create: {
      id: 'seed_camp_programada',
      storeId: STORE_ID,
      name: 'Recordatorio Recompra Mensual',
      type: CampaignType.envio,
      status: CampaignStatus.programado,
      whenLabel: 'Programada para mañana',
      builtinSegmentKey: 'vence_ciclo',
      templateId: tplAprobada.id,
      scheduledAt: daysAhead(1),
    },
  });

  for (const col of [
    { tableScope: 'campaigns', key: 'canal_origen', label: 'Canal', sortOrder: 0 },
    { tableScope: 'templates', key: 'tasa_apertura', label: 'Apertura est.', sortOrder: 0 },
  ]) {
    await prisma.campaignCustomColumn.upsert({
      where: { storeId_tableScope_key: { storeId: STORE_ID, tableScope: col.tableScope, key: col.key } },
      update: { label: col.label, isVisible: true },
      create: { storeId: STORE_ID, ...col, isVisible: true },
    });
  }

  // 11. Visitas (últimos 14 días), Feedback y Novedad de tienda
  for (let d = 0; d < 14; d++) {
    const countForDay = (d % 3) + 2;
    for (let i = 0; i < countForDay; i++) {
      const id = `seed_visit_d${d}_i${i}`;
      await prisma.storeVisit.upsert({
        where: { id },
        update: {},
        create: {
          id,
          storeId: STORE_ID,
          sessionKey: `seed_sess_${d}_${i}`,
          visitedAt: daysAgo(d, i * 2),
        },
      });
    }
  }

  await prisma.feedback.upsert({
    where: { id: 'seed_feedback_bytedav' },
    update: { message: 'Datos de auditoría y pruebas integrales listos en LIDINI.' },
    create: {
      id: 'seed_feedback_bytedav',
      storeId: STORE_ID,
      userId: USER_ID,
      message: 'Datos de auditoría y pruebas integrales listos en LIDINI.',
    },
  });

  await prisma.newsItem.upsert({
    where: { id: 'seed_news_lidini_audit' },
    update: {
      badge: NewsBadge.MEJORA,
      title: 'Base de datos auditada y normalizada',
      description:
        'Se aplicaron relaciones normalizadas para promociones, sincronización CRM-Inbox, métodos de pago unificados y control de stock.',
      isPublished: true,
      targetAudience: NewsTargetAudience.todos,
      authorId: USER_ID,
      storeId: STORE_ID,
    },
    create: {
      id: 'seed_news_lidini_audit',
      badge: NewsBadge.MEJORA,
      title: 'Base de datos auditada y normalizada',
      description:
        'Se aplicaron relaciones normalizadas para promociones, sincronización CRM-Inbox, métodos de pago unificados y control de stock.',
      isPublished: true,
      targetAudience: NewsTargetAudience.todos,
      authorId: USER_ID,
      storeId: STORE_ID,
    },
  });

  console.log('✅ Seed completo finalizado exitosamente.');
}

main()
  .catch((e) => {
    console.error('❌ Error ejecutando seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabaseUrl = process.env.VITE_SUPABASE_URL || '';
const supabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';

if (!supabaseUrl || !supabaseKey) {
  console.error('Faltan variables de entorno VITE_SUPABASE_URL o VITE_SUPABASE_PUBLISHABLE_KEY');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function runSeed() {
  console.log('🌱 Iniciando seed en Supabase...');

  // 1. Usuarios
  const { error: errUsers } = await supabase.from('users').upsert([
    { id: 'usr_demon1', email: 'demon1@lidini.com', passwordHash: 'password123' },
    { id: 'usr_pepe', email: 'pepe@tiendapepe.com', passwordHash: 'password123' },
    { id: 'usr_belisario', email: 'belisario@tienda.com', passwordHash: 'password123' },
  ], { onConflict: 'email' });
  if (errUsers) console.warn('Aviso usuarios:', errUsers.message);

  // 2. Tiendas
  const { error: errStores } = await supabase.from('stores').upsert([
    {
      id: 'store_demon1',
      userId: 'usr_demon1',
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
    },
    {
      id: 'store_pepe',
      userId: 'usr_pepe',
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
      hasBusinessHours: false,
      businessHoursTimezone: 'America/Lima',
      primaryColor: '#2a9d8f',
      isDarkMode: false,
      hideDecimals: false,
      groupingMode: 'colapsada',
      layoutBlock: 'horizontal',
      deliveryCost: 10.00,
      balance: 50.00,
      minOrderGeneral: 0.00,
    },
    {
      id: 'store_belisario',
      userId: 'usr_belisario',
      username: 'belisario',
      businessName: 'Bodega Belisario',
      description: 'Abarrotes y víveres frescos todos los días.',
      category: 'Bodega y Abarrotes',
      whatsappNumber: '+51 998 877 665',
      personalPhone: '+51 998 877 665',
      country: 'Perú',
      email: 'belisario@tienda.com',
      address: 'Jr. Junín 567, Trujillo',
      highlightMessage: 'Atención rápida y entregas a domicilio.',
      keywords: 'bodega, abarrotes, viveres, trujillo',
      hasBusinessHours: true,
      businessHoursTimezone: 'America/Lima',
      primaryColor: '#e76f51',
      isDarkMode: false,
      hideDecimals: false,
      groupingMode: 'fluida',
      layoutBlock: 'vertical',
      deliveryCost: 5.00,
      balance: 15.00,
      minOrderGeneral: 0.00,
    },
  ], { onConflict: 'username' });
  if (errStores) console.warn('Aviso tiendas:', errStores.message);

  // 3. Suscripciones
  const { error: errSubs } = await supabase.from('subscriptions').upsert([
    { id: 'sub_demon1', storeId: 'store_demon1', planName: 'PLAN_COMERCIAL', billingCycle: 'trimestral', planExpiryDate: '31/12/2026', planIsActive: true },
    { id: 'sub_pepe', storeId: 'store_pepe', planName: 'PLAN_INICIAL', billingCycle: 'mensual', planExpiryDate: '30/11/2026', planIsActive: true },
    { id: 'sub_belisario', storeId: 'store_belisario', planName: 'PRUEBA_GRATUITA', billingCycle: 'mensual', planExpiryDate: '15/12/2026', planIsActive: true },
  ], { onConflict: 'storeId' });
  if (errSubs) console.warn('Aviso suscripciones:', errSubs.message);

  // 4. Categorías
  const { error: errCats } = await supabase.from('categories').upsert([
    { id: 'cat_calzado_demon1', storeId: 'store_demon1', name: 'Calzado' },
    { id: 'cat_ropa_demon1', storeId: 'store_demon1', name: 'Ropa' },
    { id: 'cat_accesorios_demon1', storeId: 'store_demon1', name: 'Accesorios' },
    { id: 'cat_ropa_pepe', storeId: 'store_pepe', name: 'Ropa' },
    { id: 'cat_abarrotes_belisario', storeId: 'store_belisario', name: 'Abarrotes' },
  ]);
  if (errCats) console.warn('Aviso categorías:', errCats.message);

  // 5. Productos
  const { error: errProds } = await supabase.from('products').upsert([
    {
      id: 'prod_demon_1',
      storeId: 'store_demon1',
      categoryId: 'cat_calzado_demon1',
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
    },
    {
      id: 'prod_demon_2',
      storeId: 'store_demon1',
      categoryId: 'cat_ropa_demon1',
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
  ]);
  if (errProds) console.warn('Aviso productos:', errProds.message);

  // 6. Pedidos
  const { error: errOrders } = await supabase.from('orders').upsert([
    {
      id: 'DEM-3Z8ZF',
      storeId: 'store_demon1',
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
    },
    {
      id: 'DEM-SE9AN',
      storeId: 'store_demon1',
      dateStr: '06 Nov - 03:55hs',
      amount: 444.00,
      currency: 'PEN',
      status: 'Entregado',
      customerName: 'Cliente Demo',
      customerPhone: '+51 987 654 321',
      paymentMethod: 'Efectivo',
      deliveryMethod: 'Retiro en el comercio',
      additionalFieldValues: {
        'Nombre completo': 'Cliente Demo',
        'Forma de pago': 'Efectivo',
        'Método de entrega': 'Retiro en el comercio',
      },
    },
  ]);
  if (errOrders) console.warn('Aviso pedidos:', errOrders.message);

  console.log('✅ Proceso de seed finalizado.');
}

runSeed().catch((err) => {
  console.error('Error durante el seed:', err);
  process.exit(1);
});

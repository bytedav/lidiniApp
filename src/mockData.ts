import { Product, StoreSettings, OrderField, Coupon, PaymentMethodsConfig, MinimumOrderConfig } from './types';

export const initialOrderFields: OrderField[] = [
  { id: 'f1', name: 'Nombre completo', isActive: true, isRequired: true, type: 'text' },
  { id: 'f2', name: 'Forma de pago', isActive: true, isRequired: true, description: 'Esta opción podrás modificarla desde - métodos de pago -.' },
  { id: 'f3', name: 'Método de entrega', isActive: true, isRequired: true, description: '1ra opcion para punto de encuentro' },
  { id: 'f4', name: 'Vendedor con el que te contactaste', isActive: true, isRequired: true, type: 'radio', options: ['Nahuel', 'Romina', 'Jorge'] },
  { id: 'f5', name: 'Dirección de envío', isActive: true, isRequired: false, type: 'text', description: 'Calle, número y departamento' },
  { id: 'f6', name: 'Aclaraciones del pedido', isActive: true, isRequired: false, type: 'textarea' },
];

export const initialCoupons: Coupon[] = [
  { 
    id: 'c1', 
    code: 'BIENVENIDO10', 
    description: '10% de descuento en tu primera compra', 
    type: 'percentage', 
    value: 10, 
    minPurchase: 50, 
    isActive: true 
  },
  { 
    id: 'c2', 
    code: 'LIDINI20', 
    description: 'S/ 20 de descuento en compras mayores a S/ 100', 
    type: 'fixed', 
    value: 20, 
    minPurchase: 100, 
    isActive: true 
  },
];

export const initialPaymentMethods: PaymentMethodsConfig = {
  mercadoPago: {
    isActive: true,
    publicKey: 'APP_USR-72819-xxxx-xxxx',
    accessToken: 'APP_USR-xxxx-xxxx-xxxx',
  },
  cash: {
    isActive: true,
    instructions: 'Pago en efectivo al recibir el pedido. Por favor indicar con cuánto pagas para llevar cambio.',
  },
  transfer: {
    isActive: true,
    bankName: 'BCP / Interbank',
    accountHolder: 'DEMON1 TIENDA S.A.C.',
    accountNumber: '193-94827102-0-44',
    cciOrAlias: '0021930094827102044',
  },
  coordinate: {
    isActive: true,
    instructions: 'Coordinamos el método de pago más conveniente por chat de WhatsApp.',
  },
  yapePlin: {
    isActive: true,
    phone: '+51 963 793 190',
    holderName: 'DEMON1 / LIDINI STORE',
  },
};

export const initialMinOrder: MinimumOrderConfig = {
  general: 20,
  pickup: 0,
  delivery: 35,
};

export const initialSettings: StoreSettings = {
  businessName: 'demon1',
  username: 'demon1',
  description: 'Armá tu tienda y recibí los pedidos vía WhatsApp con LIDINI',
  category: 'Moda y accesorios',
  whatsappNumber: '+51963793190',
  personalPhone: '+51963793190',
  country: 'Perú',
  email: 'asoranaperu@gmail.com',
  address: 'Av. Eduardo Madero 470, Lima',
  highlightMessage: 'Despachamos pedidos de lunes a viernes entre las 9 y las 18hs',
  keywords: 'lidini, tienda, online, whatsapp, pedidos',
  hasBusinessHours: true,
  facebookPage: 'lidiniapp',
  instagramUser: 'lidiniapp',
  twitterUser: 'lidiniapp',
  tiktokUser: '@lidiniapp',
  primaryColor: '#1e5144',
  isDarkMode: false,
  hideDecimals: false,
  groupingMode: 'fluida',
  layoutBlock: 'vertical',
  bannerUrl: '',
  logoUrl: '',
  orderFields: initialOrderFields,
  paymentMethods: initialPaymentMethods,
  coupons: initialCoupons,
  minOrder: initialMinOrder,
  deliveryCost: 10,
};

export const colorPalette = [
  { name: 'Verde Pino (Lidini)', hex: '#1e5144' },
  { name: 'Ocre', hex: '#ca8a04' },
  { name: 'Azul Real', hex: '#2563eb' },
  { name: 'Celeste', hex: '#00b4d8' },
  { name: 'Gris azulado', hex: '#64748b' },
  { name: 'Naranja', hex: '#ea580c' },
  { name: 'Violeta', hex: '#8b5cf6' },
  { name: 'Rojo', hex: '#e11d48' },
  { name: 'Fucsia', hex: '#db2777' },
  { name: 'Turquesa', hex: '#14b8a6' },
  { name: 'Verde Esmeralda', hex: '#22c55e' },
  { name: 'Negro Elegante', hex: '#0f172a' },
];

export const initialProducts: Product[] = [
  {
    id: 'prod-1',
    name: 'Chaqueta de Cuero Vegetal demon',
    price: 444.0,
    category: 'Chaquetas',
    description: 'Chaqueta de cuero vegetal premium con apliques metálicos y forro térmico suave.',
    isAvailable: true,
    hasStock: true,
    isFeatured: true,
    badges: ['Nuevo', 'Más vendido'],
    variants: [
      {
        id: 'var-1',
        title: 'Talla',
        isRequired: true,
        selectionType: 'una',
        options: [
          { id: 'opt-t1', name: 'Talla S', price: 0, hasStock: true, visible: true },
          { id: 'opt-t2', name: 'Talla M', price: 0, hasStock: true, visible: true },
          { id: 'opt-t3', name: 'Talla L', price: 0, hasStock: true, visible: true },
          { id: 'opt-t4', name: 'Talla XL (+S/ 15)', price: 15, hasStock: true, visible: true },
        ],
      },
    ],
  },
  {
    id: 'prod-2',
    name: 'Campera Oversize Denim Vintage',
    price: 189.0,
    category: 'Chaquetas',
    description: 'Denim rígido 100% algodón lavado a la piedra con botones de metal reforzados.',
    isAvailable: true,
    hasStock: true,
    isFeatured: false,
    badges: ['Edición limitada'],
    variants: [
      {
        id: 'var-2',
        title: 'Color',
        isRequired: false,
        selectionType: 'una',
        options: [
          { id: 'opt-c1', name: 'Azul Clásico', price: 0, hasStock: true, visible: true },
          { id: 'opt-c2', name: 'Negro Desgastado', price: 10, hasStock: true, visible: true },
        ],
      },
    ],
  },
  {
    id: 'prod-3',
    name: 'Polo Heavy Cotton Boxy Fit',
    price: 79.0,
    category: 'Polos y Remeras',
    description: 'Algodón peinado 240g con cuello redondo acanalado y corte boxy moderno.',
    isAvailable: true,
    hasStock: true,
    isFeatured: true,
    badges: ['Recomendado'],
    variants: [
      {
        id: 'var-3',
        title: 'Talla',
        isRequired: true,
        selectionType: 'una',
        options: [
          { id: 'opt-p1', name: 'M', price: 0, hasStock: true, visible: true },
          { id: 'opt-p2', name: 'L', price: 0, hasStock: true, visible: true },
          { id: 'opt-p3', name: 'XL', price: 0, hasStock: true, visible: true },
        ],
      },
    ],
  },
  {
    id: 'prod-4',
    name: 'Gorra Trucker Bordada Edición demon',
    price: 55.0,
    category: 'Accesorios',
    description: 'Malla respirable trasera, visera curva y parche bordado en relieve frontal.',
    isAvailable: true,
    hasStock: true,
    isFeatured: false,
    badges: ['Artesanal'],
    variants: [],
  },
  {
    id: 'prod-5',
    name: 'Billetera Minimalista Cuero Vegano',
    price: 49.0,
    category: 'Accesorios',
    description: 'Protección RFID, capacidad para 8 tarjetas y compartimento para billetes.',
    isAvailable: true,
    hasStock: true,
    isFeatured: false,
    badges: ['Vegano'],
    variants: [],
  },
];

export const availableBadges = [
  { id: 'nuevo', label: 'Nuevo', emoji: '🆕' },
  { id: 'mas-vendido', label: 'Más vendido', emoji: '🔥' },
  { id: 'recomendado', label: 'Recomendado', emoji: '⭐' },
  { id: 'vegano', label: 'Vegano', emoji: '🌱' },
  { id: 'vegetariano', label: 'Vegetariano', emoji: '🥗' },
  { id: 'sin-gluten', label: 'Sin gluten', emoji: '🌾' },
  { id: 'sin-lactosa', label: 'Sin lactosa', emoji: '🥛' },
  { id: 'sin-azucar', label: 'Sin azúcar', emoji: '🍓' },
  { id: 'picante', label: 'Picante', emoji: '🌶' },
  { id: 'organico', label: 'Orgánico', emoji: '🍃' },
  { id: 'artesanal', label: 'Artesanal', emoji: '🤲' },
  { id: 'edicion-limitada', label: 'Edición limitada', emoji: '⏳' },
  { id: 'congelado', label: 'Congelado', emoji: '❄️' },
];

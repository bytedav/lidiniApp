import { Product, StoreSettings, OrderField } from './types';

export const initialSettings: StoreSettings = {
  businessName: 'demon1',
  username: 'demon1',
  description: 'Armá tu tienda y recibí los pedidos via WhatsApp',
  category: 'Moda y accesorios',
  whatsappNumber: '+51963793190',
  personalPhone: '+51963793190',
  country: 'Perú',
  email: 'asoranaperu@gmail.com',
  address: 'Av. Eduardo Madero 470',
  highlightMessage: 'Despachamos pedidos de lunes a viernes entre las 9 y las 18hs',
  keywords: 'lidini, tienda, online, whatsapp, pedidos',
  hasBusinessHours: false,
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
};

export const colorPalette = [
  { name: 'Ocre', hex: '#ca8a04' },
  { name: 'Azul', hex: '#2563eb' },
  { name: 'Celeste', hex: '#00b4d8' },
  { name: 'Gris azulado', hex: '#64748b' },
  { name: 'Naranja', hex: '#ea580c' },
  { name: 'Violeta', hex: '#8b5cf6' },
  { name: 'Rojo', hex: '#e11d48' },
  { name: 'Fucsia', hex: '#db2777' },
  { name: 'Turquesa', hex: '#14b8a6' },
  { name: 'Verde', hex: '#22c55e' },
];

export const initialProducts: Product[] = [
  {
    id: 'prod-1',
    name: 'demon',
    price: 444.0,
    category: 'denu',
    description: 'Chaqueta de cuero vegetal con apliques',
    isAvailable: true,
    hasStock: true,
    isFeatured: true,
    badges: ['Nuevo'],
    variants: [
      {
        id: 'var-1',
        title: 'Adicionales',
        isRequired: false,
        selectionType: 'una',
        options: [
          { id: 'opt-1', name: 'Queso cheddar', price: 0, hasStock: true, visible: true },
          { id: 'opt-2', name: 'Bacon crujiente', price: 5, hasStock: true, visible: true },
        ],
      },
    ],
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

export const initialOrderFields: OrderField[] = [
  { id: 'f1', name: 'Nombre completo', isActive: false, isRequired: true },
  { id: 'f2', name: 'Forma de pago', isActive: true, isRequired: true, description: 'Esta opción podrás modificarla desde - métodos de pago -.' },
  { id: 'f3', name: 'Método de entrega', isActive: false, isRequired: true },
  { id: 'f4', name: 'Dirección de envío', isActive: false, isRequired: true },
  { id: 'f5', name: 'Aclaraciones del pedido', isActive: false, isRequired: true },
];

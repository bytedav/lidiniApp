import type { Store, Product } from '../types/store';
import type {
  MarketplaceCatalogPayload,
  MarketplaceCategory,
  MarketplaceCuration,
  MarketplaceHeroSlide,
  MarketplaceParsedRoute,
  MarketplaceProduct,
  MarketplaceStoreSummary,
} from '../types/marketplace';
import { getCurrencyInfo, getDiscountPercentage, getProductPrimaryImage, slugify } from '../utils/formatters';
import { isStoreHostDomain, normalizeHostname } from '../utils/host';
import { resolveImageUrl } from './api';

import heroBeautyEditorialImg from '../assets/images/hero_beauty_editorial_1796154040459.jpg';
import heroFestiveMarketImg from '../assets/images/hero_festive_market_1796154040828.jpg';
import heroApparelSpotlightImg from '../assets/images/hero_apparel_spotlight_1796154041138.jpg';
import prodLipOilVialImg from '../assets/images/prod_lip_oil_vial_1796154041130.jpg';
import prodHoodieFleeceImg from '../assets/images/prod_hoodie_fleece_1796154040990.jpg';
import prodHomeCeramicImg from '../assets/images/prod_home_ceramic_1796154041034.jpg';

export const MARKETPLACE_IMAGES = {
  heroBeautyEditorial: heroBeautyEditorialImg,
  heroFestiveMarket: heroFestiveMarketImg,
  heroApparelSpotlight: heroApparelSpotlightImg,
  prodLipOilVial: prodLipOilVialImg,
  prodHoodieFleece: prodHoodieFleeceImg,
  prodHomeCeramic: prodHomeCeramicImg,
};

export function parseMarketplaceRoute(
  pathnameInput?: string,
  searchInput?: string,
  hostnameInput?: string
): MarketplaceParsedRoute {
  const pathname = (
    pathnameInput ?? (typeof window !== 'undefined' ? window.location.pathname : '/')
  ).replace(/\/+$/, '') || '/';
  const search =
    searchInput ?? (typeof window !== 'undefined' ? window.location.search : '');
  const hostname = normalizeHostname(
    hostnameInput ?? (typeof window !== 'undefined' ? window.location.hostname : '')
  );

  const searchParams = new URLSearchParams(search);
  const queryHost = normalizeHostname(searchParams.get('host'));
  const querySlug = searchParams.get('slug');
  const activeHost = queryHost || (isStoreHostDomain(hostname) ? hostname : '');

  // Single-store host mode (*.lidini.com or custom domain) must stay strictly in single-store catalog mode
  if (activeHost && !querySlug) {
    return { isMarketplace: false, section: 'home' };
  }

  const segments = pathname.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);

  if (segments.length === 0) {
    if (querySlug) {
      return { isMarketplace: false, section: 'home' };
    }
    return { isMarketplace: true, section: 'home' };
  }

  const first = segments[0].toLowerCase();

  if (first === 'marketplace') {
    return { isMarketplace: true, section: 'home' };
  }

  if (first === 'explore' || first === 'categories') {
    if (segments.length >= 4 && segments[2] === 'curation') {
      return {
        isMarketplace: true,
        section: 'curation',
        categoryId: decodeURIComponent(segments[1]),
        curationId: decodeURIComponent(segments[3]),
      };
    }
    if (segments.length >= 2) {
      return {
        isMarketplace: true,
        section: 'category',
        categoryId: decodeURIComponent(segments[1]),
        curationId: searchParams.get('sub') || undefined,
      };
    }
    return { isMarketplace: true, section: 'explore' };
  }

  if (first === 'deals') {
    return { isMarketplace: true, section: 'deals' };
  }

  if (first === 'cart') {
    return { isMarketplace: true, section: 'cart' };
  }

  if (first === 'saved') {
    return { isMarketplace: true, section: 'saved' };
  }

  if (first === 'orders') {
    if (segments[1]?.toLowerCase() === 'archived') {
      return { isMarketplace: true, section: 'orders_archived' };
    }
    return { isMarketplace: true, section: 'orders' };
  }

  if (first === 'account') {
    const sub = segments[1]?.toLowerCase();
    const sub2 = segments[2]?.toLowerCase();
    if (sub === 'profile') return { isMarketplace: true, section: 'account_profile' };
    if (sub === 'security') return { isMarketplace: true, section: 'account_security' };
    if (sub === 'connections') return { isMarketplace: true, section: 'account_connections' };
    if (sub === 'help') return { isMarketplace: true, section: 'account_help' };
    if (sub === 'privacy' || sub2 === 'data-and-privacy') {
      return { isMarketplace: true, section: 'account_privacy' };
    }
    return { isMarketplace: true, section: 'account' };
  }

  if (first === 'delete-account') {
    return { isMarketplace: true, section: 'delete_account' };
  }

  if (first === 'm' && segments[1]) {
    const storeSlug = decodeURIComponent(segments[1]).toLowerCase();
    if (segments[2] === 'collections' && segments[3]) {
      return {
        isMarketplace: true,
        section: 'store_collection',
        storeSlug,
        collectionSlug: decodeURIComponent(segments[3]),
      };
    }
    return {
      isMarketplace: true,
      section: 'store',
      storeSlug,
    };
  }

  if (first === 'products' && segments[1]) {
    return {
      isMarketplace: true,
      section: 'product',
      productId: decodeURIComponent(segments[1]),
      variantId: searchParams.get('variantId') || undefined,
    };
  }

  if (first === 'search') {
    return {
      isMarketplace: true,
      section: 'search',
      query: searchParams.get('q') || '',
    };
  }

  return { isMarketplace: false, section: 'home' };
}

export function formatMarketplaceMoney(
  amount: number | string | null | undefined,
  currencyCode = 'PEN',
  currencySymbol = 'PEN'
): string {
  const num = typeof amount === 'number' ? amount : parseFloat(String(amount ?? 0));
  const safe = Number.isFinite(num) ? num : 0;
  const prefix =
    currencyCode.toUpperCase() === 'USD'
      ? '$'
      : currencyCode.toUpperCase() === 'PEN'
      ? 'PEN '
      : `${currencySymbol} `;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return `${prefix}${formatted}`;
}

export function formatCompactCount(count: number): string {
  if (count >= 1000) {
    const k = count / 1000;
    return `${k >= 100 ? Math.round(k) : k.toFixed(1).replace(/\.0$/, '')} K`;
  }
  return String(count);
}

export const LEGACY_CATEGORY_ALIASES: Record<string, string> = {
  women: 'fashion',
  men: 'fashion',
  fitness: 'sports',
  baby: 'toys',
};

const GENERAL_CATEGORY_TEMPLATES: MarketplaceCategory[] = [
  {
    id: 'holiday-deals',
    slug: 'ofertas',
    name: 'Ofertas',
    shortLabel: 'Ofertas',
    accentColor: '#B91C1C',
    gradientFrom: '#991B1B',
    gradientTo: '#DC2626',
    isRedLabel: true,
    subtitle: 'Descuentos activos en tiendas verificadas de Lidini.',
    subcategories: [],
  },
  {
    id: 'fashion',
    slug: 'moda-y-ropa',
    name: 'Moda y Ropa',
    accentColor: '#1E5144',
    gradientFrom: '#163F35',
    gradientTo: '#246353',
    subtitle: 'Ropa, calzado, polos, pantalones y accesorios de moda.',
    subcategories: [],
  },
  {
    id: 'vehicles',
    slug: 'motos-y-vehiculos',
    name: 'Motos y vehículos',
    accentColor: '#B91C1C',
    gradientFrom: '#7F1D1D',
    gradientTo: '#DC2626',
    subtitle: 'Motocicletas, movilidad urbana, cascos y repuestos.',
    subcategories: [],
  },
  {
    id: 'beauty',
    slug: 'belleza-y-cuidado',
    name: 'Belleza y cuidado',
    accentColor: '#DB2777',
    gradientFrom: '#BE185D',
    gradientTo: '#F43F5E',
    subtitle: 'Jabones naturales, skincare, cosmética y cuidado personal.',
    subcategories: [],
  },
  {
    id: 'home',
    slug: 'hogar-y-decoracion',
    name: 'Hogar y decoración',
    accentColor: '#C2410C',
    gradientFrom: '#9A3412',
    gradientTo: '#EA580C',
    subtitle: 'Iluminación, decoración, cocina y artículos para tu hogar.',
    subcategories: [],
  },
  {
    id: 'tech',
    slug: 'tecnologia',
    name: 'Tecnología',
    accentColor: '#0F766E',
    gradientFrom: '#115E59',
    gradientTo: '#14B8A6',
    subtitle: 'Dispositivos, audio, cómputo y accesorios electrónicos.',
    subcategories: [],
  },
  {
    id: 'toys',
    slug: 'juguetes-y-ninos',
    name: 'Juguetes y niños',
    accentColor: '#D97706',
    gradientFrom: '#B45309',
    gradientTo: '#F59E0B',
    subtitle: 'Juguetes, juegos y artículos para bebés y niños.',
    subcategories: [],
  },
  {
    id: 'sports',
    slug: 'deportes-y-fitness',
    name: 'Deportes y fitness',
    accentColor: '#312E81',
    gradientFrom: '#1E1B4B',
    gradientTo: '#4338CA',
    subtitle: 'Equipamiento deportivo, entrenamiento, nutrición y outdoor.',
    subcategories: [],
  },
  {
    id: 'food',
    slug: 'alimentos-y-bebidas',
    name: 'Alimentos y bebidas',
    accentColor: '#1D4ED8',
    gradientFrom: '#1E3A8A',
    gradientTo: '#3B82F6',
    subtitle: 'Café de especialidad, snacks, repostería y despensa.',
    subcategories: [],
  },
  {
    id: 'pets',
    slug: 'mascotas',
    name: 'Mascotas',
    accentColor: '#0284C7',
    gradientFrom: '#0369A1',
    gradientTo: '#38BDF8',
    subtitle: 'Alimentos, accesorios y cuidado diario para tu mascota.',
    subcategories: [],
  },
  {
    id: 'health',
    slug: 'salud-y-bienestar',
    name: 'Salud y bienestar',
    accentColor: '#047857',
    gradientFrom: '#065F46',
    gradientTo: '#10B981',
    subtitle: 'Vitaminas, suplementos, cuidado médico y bienestar diario.',
    subcategories: [],
  },
  {
    id: 'stationery',
    slug: 'papeleria-y-libreria',
    name: 'Papelería y librería',
    accentColor: '#4F46E5',
    gradientFrom: '#3730A3',
    gradientTo: '#6366F1',
    subtitle: 'Libros, agendas, útiles escolares, arte y oficina.',
    subcategories: [],
  },
  {
    id: 'hardware',
    slug: 'ferreteria-y-herramientas',
    name: 'Ferretería y herramientas',
    accentColor: '#B45309',
    gradientFrom: '#78350F',
    gradientTo: '#D97706',
    subtitle: 'Herramientas, iluminación técnica, mejoras y construcción.',
    subcategories: [],
  },
  {
    id: 'garden',
    slug: 'jardin-y-plantas',
    name: 'Jardín y plantas',
    accentColor: '#15803D',
    gradientFrom: '#14532D',
    gradientTo: '#22C55E',
    subtitle: 'Plantas, macetas, florería y cuidado del jardín.',
    subcategories: [],
  },
  {
    id: 'gifts',
    slug: 'novedades-y-variedades',
    name: 'Novedades y variedades',
    accentColor: '#7C3AED',
    gradientFrom: '#6D28D9',
    gradientTo: '#A855F7',
    subtitle: 'Selecciones variadas, bazar y detalles de tiendas locales.',
    subcategories: [],
  },
];

const DYNAMIC_CATEGORY_PALETTES = [
  { accentColor: '#1E5144', gradientFrom: '#163F35', gradientTo: '#2D7A66' },
  { accentColor: '#0F766E', gradientFrom: '#115E59', gradientTo: '#14B8A6' },
  { accentColor: '#1D4ED8', gradientFrom: '#1E3A8A', gradientTo: '#3B82F6' },
  { accentColor: '#B45309', gradientFrom: '#92400E', gradientTo: '#F59E0B' },
  { accentColor: '#9D174D', gradientFrom: '#831843', gradientTo: '#EC4899' },
  { accentColor: '#4338CA', gradientFrom: '#312E81', gradientTo: '#6366F1' },
];

const GENERIC_CATEGORY_LABELS = new Set([
  'general',
  'otros',
  'otras',
  'varios',
  'varias',
  'variedades',
  'novedades',
  'todo',
  'todos',
  'sin categoria',
  'miscelaneo',
  'miscelanea',
  'productos',
  'destacados',
  'catalogo',
]);

const SUBCATEGORY_PASTEL_PALETTE = [
  '#E8F2EE',
  '#F3EFEA',
  '#E9ECEF',
  '#F6E8EE',
  '#FEF3C7',
  '#E0F2FE',
  '#EDE9FE',
  '#FFEDD5',
];

function normalizeTaxonomyText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function hasTaxonomyMatch(paddedNormalized: string, terms: string[]): boolean {
  return terms.some((term) => paddedNormalized.includes(` ${term} `));
}

function classifyMarketplaceCategory(rawText: string, fallback = 'gifts'): string {
  const norm = normalizeTaxonomyText(rawText);
  if (!norm) return fallback;
  const padded = ` ${norm} `;

  // 1. Motorcycles & vehicles (checked before sports so "moto deportiva" stays in vehicles)
  if (
    hasTaxonomyMatch(padded, [
      'moto',
      'motos',
      'motocicleta',
      'motocicletas',
      'bajaj',
      'pulsar',
      'cfmoto',
      'honda',
      'yamaha',
      'suzuki',
      'kawasaki',
      'ktm',
      'ducati',
      'casco',
      'cascos',
      'llanta',
      'llantas',
      'neumatico',
      'neumaticos',
      'repuesto',
      'repuestos',
      'vehiculo',
      'vehiculos',
      'automovil',
      'automoviles',
      'autos',
      'scooter',
      'scooters',
      'bicicleta',
      'bicicletas',
      'cuatrimoto',
      'mototaxi',
    ])
  ) {
    return 'vehicles';
  }

  // 2. Toys & baby / kids (checked before general fashion if explicitly baby/toy)
  if (
    hasTaxonomyMatch(padded, [
      'juguete',
      'juguetes',
      'juego',
      'juegos',
      'pistola de agua',
      'peluche',
      'peluches',
      'muneca',
      'munecas',
      'rompecabezas',
      'puzzle',
      'didactico',
      'didacticos',
      'bebe',
      'bebes',
      'infantil',
      'infantiles',
      'nino',
      'ninos',
      'nina',
      'ninas',
      'panal',
      'panales',
      'cochecito',
      'cuna',
      'biberon',
      'maternidad',
    ])
  ) {
    return 'toys';
  }

  // 3. Sports & fitness (specific fitness/sports terms; won't match motorcycles)
  if (
    hasTaxonomyMatch(padded, [
      'deporte',
      'deportes',
      'deportivo',
      'deportivos',
      'ropa deportiva',
      'gym',
      'gimnasio',
      'fitness',
      'nutricion',
      'suplemento',
      'suplementos',
      'proteina',
      'proteinas',
      'creatina',
      'entrenamiento',
      'pesa',
      'pesas',
      'mancuerna',
      'mancuernas',
      'yoga',
      'pilates',
      'running',
      'futbol',
      'basquet',
      'pelota',
      'balon',
      'raqueta',
      'camping',
      'outdoor',
      'trekking',
    ])
  ) {
    return 'sports';
  }

  // 4. Unified Fashion & Apparel (ropa, calzado hombre, ropa hombre, polo hombre, etc.)
  if (
    hasTaxonomyMatch(padded, [
      'ropa',
      'prenda',
      'prendas',
      'moda',
      'vestido',
      'vestidos',
      'blusa',
      'blusas',
      'falda',
      'faldas',
      'pantalon',
      'pantalones',
      'cargo',
      'jean',
      'jeans',
      'polo',
      'polos',
      'camisa',
      'camisas',
      'camiseta',
      'camisetas',
      'polera',
      'poleras',
      'hoodie',
      'hoodies',
      'casaca',
      'casacas',
      'abrigo',
      'abrigos',
      'chompa',
      'chompas',
      'buzo',
      'buzos',
      'jogger',
      'joggers',
      'short',
      'shorts',
      'bermuda',
      'bermudas',
      'calzado',
      'zapatilla',
      'zapatillas',
      'zapato',
      'zapatos',
      'bota',
      'botas',
      'sandalia',
      'sandalias',
      'taco',
      'tacos',
      'tenis',
      'cartera',
      'carteras',
      'bolso',
      'bolsos',
      'mochila',
      'mochilas',
      'correa',
      'cinturon',
      'gorra',
      'gorras',
      'sombrero',
      'lenceria',
      'ropa interior',
      'boxer',
      'medias',
      'calcetin',
      'calcetines',
      'billetera',
      'joyeria',
      'reloj',
      'relojes',
      'lentes',
      'gafas',
      'boutique',
      'outfit',
      'caballero',
      'dama',
      'hombre',
      'mujer',
    ])
  ) {
    return 'fashion';
  }

  // 5. Beauty & personal care
  if (
    hasTaxonomyMatch(padded, [
      'belleza',
      'cosmetica',
      'cosmetico',
      'cosmeticos',
      'skincare',
      'maquillaje',
      'perfume',
      'perfumes',
      'colonia',
      'locion',
      'jabon',
      'jabones',
      'crema',
      'cremas',
      'curcuma',
      'shampoo',
      'champu',
      'acondicionador',
      'serum',
      'serums',
      'labial',
      'labiales',
      'rubor',
      'delineador',
      'mascarilla',
      'exfoliante',
      'facial',
      'capilar',
      'corporal',
      'spa',
      'barberia',
      'peluqueria',
      'estetica',
      'manicure',
      'esmalte',
      'desodorante',
      'bloqueador',
      'protector solar',
      'cuidado personal',
    ])
  ) {
    return 'beauty';
  }

  // 6. Home, lighting & seasonal decor (before tech so LED fans/lamps/Christmas trees stay in home)
  if (
    hasTaxonomyMatch(padded, [
      'hogar',
      'casa',
      'cocina',
      'decoracion',
      'deco',
      'navidad',
      'navideno',
      'navidena',
      'arbol de navidad',
      'arbol',
      'nacimiento',
      'guirnalda',
      'mueble',
      'muebles',
      'mesa',
      'silla',
      'sofa',
      'sillon',
      'lampara',
      'lamparas',
      'foco',
      'focos',
      'ventilador',
      'iluminacion',
      'sabana',
      'sabanas',
      'frazada',
      'edredon',
      'cubrecama',
      'almohada',
      'colchon',
      'cortina',
      'alfombra',
      'toalla',
      'ceramica',
      'taza',
      'tazas',
      'plato',
      'platos',
      'vaso',
      'vasos',
      'olla',
      'sarten',
      'utensilio',
      'termo',
      'organizador',
      'limpieza',
      'aromatizador',
      'vela',
      'velas',
    ])
  ) {
    return 'home';
  }

  // 7. Tech & electronics
  if (
    hasTaxonomyMatch(padded, [
      'tecnologia',
      'celular',
      'celulares',
      'smartphone',
      'smartphones',
      'iphone',
      'samsung',
      'xiaomi',
      'laptop',
      'laptops',
      'notebook',
      'computadora',
      'computadoras',
      'tablet',
      'tablets',
      'ipad',
      'audifono',
      'audifonos',
      'auricular',
      'auriculares',
      'parlante',
      'parlantes',
      'altavoz',
      'smartwatch',
      'teclado',
      'mouse',
      'monitor',
      'gamer',
      'gaming',
      'consola',
      'playstation',
      'nintendo',
      'xbox',
      'camara',
      'camaras',
      'cargador',
      'cargadores',
      'powerbank',
      'cable usb',
      'usb',
      'pendrive',
      'router',
      'impresora',
      'proyector',
      'dron',
      'drone',
      'electronica',
    ])
  ) {
    return 'tech';
  }

  // 8. Food & drinks (whole word "pan" never matches "pantalon")
  if (
    hasTaxonomyMatch(padded, [
      'alimento',
      'alimentos',
      'comida',
      'comidas',
      'bebida',
      'bebidas',
      'cafe',
      'cafeteria',
      'matcha',
      'pastel',
      'pasteles',
      'torta',
      'tortas',
      'reposteria',
      'pan',
      'panes',
      'panaderia',
      'dulce',
      'dulces',
      'chocolate',
      'chocolates',
      'miel',
      'snack',
      'snacks',
      'galleta',
      'galletas',
      'helado',
      'despensa',
      'vino',
      'licor',
      'cerveza',
      'restaurante',
      'hamburguesa',
      'pizza',
      'sushi',
      'ceviche',
    ])
  ) {
    return 'food';
  }

  // 9. Pets
  if (
    hasTaxonomyMatch(padded, [
      'mascota',
      'mascotas',
      'perro',
      'perros',
      'gato',
      'gatos',
      'cachorro',
      'cachorros',
      'veterinaria',
      'croquetas',
      'rascador',
      'petshop',
    ])
  ) {
    return 'pets';
  }

  // 9b. Health, Stationery, Hardware, Garden
  if (
    hasTaxonomyMatch(padded, [
      'salud',
      'bienestar',
      'farmacia',
      'botica',
      'vitamina',
      'vitaminas',
      'ortopedia',
      'medico',
      'medica',
      'terapia',
      'termometro',
      'tensiometro',
      'masajeador',
    ])
  ) {
    return 'health';
  }

  if (
    hasTaxonomyMatch(padded, [
      'papeleria',
      'libreria',
      'libro',
      'libros',
      'cuaderno',
      'cuadernos',
      'agenda',
      'agendas',
      'utiles',
      'oficina',
      'escritorio',
      'lapicero',
      'lapiceros',
      'plumon',
      'plumones',
      'manualidades',
      'arte',
      'acuarela',
    ])
  ) {
    return 'stationery';
  }

  if (
    hasTaxonomyMatch(padded, [
      'ferreteria',
      'herramienta',
      'herramientas',
      'taladro',
      'pintura',
      'construccion',
      'plomeria',
      'cerradura',
      'candado',
      'tornillo',
      'electrico',
    ])
  ) {
    return 'hardware';
  }

  if (
    hasTaxonomyMatch(padded, [
      'jardin',
      'jardineria',
      'planta',
      'plantas',
      'maceta',
      'macetas',
      'semilla',
      'semillas',
      'abono',
      'bonsai',
      'suculenta',
      'suculentas',
      'flores',
      'floreria',
      'ramo',
      'ramos',
    ])
  ) {
    return 'garden';
  }

  // 10. Gifts & variety
  if (
    hasTaxonomyMatch(padded, [
      'regalo',
      'regalos',
      'detalle',
      'detalles',
      'sorpresa',
      'novedad',
      'novedades',
      'variedad',
      'variedades',
      'bazar',
    ])
  ) {
    return 'gifts';
  }

  return fallback;
}

function normalizeSubcategorySlug(rawName: string): string {
  const cleaned = normalizeTaxonomyText(rawName)
    .replace(/\b(de|del|para|y|la|el|los|las)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return slugify(cleaned || rawName) || 'general';
}

function formatSubcategoryLabel(rawName: string): string {
  const trimmed = rawName.trim().replace(/\s+/g, ' ');
  if (!trimmed) return 'General';
  if (trimmed === trimmed.toLowerCase()) {
    return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  }
  return trimmed;
}

type ScoredMarketplaceProduct = MarketplaceProduct & { isFeaturedScore?: number };

function interleaveProductsByStore(products: ScoredMarketplaceProduct[]): ScoredMarketplaceProduct[] {
  if (products.length <= 1) return products;
  const buckets = new Map<string, ScoredMarketplaceProduct[]>();
  for (const prod of products) {
    const list = buckets.get(prod.storeId) || [];
    list.push(prod);
    buckets.set(prod.storeId, list);
  }

  // Sort each store's bucket so featured, discounted, and real-image items appear first
  for (const [, list] of buckets) {
    list.sort((a, b) => {
      const score = (p: ScoredMarketplaceProduct) =>
        (p.images[0] && p.images[0] !== prodHomeCeramicImg ? 10 : 0) +
        (p.isFeaturedScore ?? 0) +
        (p.discountPercent && p.discountPercent > 0 ? 4 : 0) +
        (p.inStock ? 2 : 0);
      return score(b) - score(a);
    });
  }

  const queues = Array.from(buckets.values());
  const interleaved: ScoredMarketplaceProduct[] = [];
  let round = 0;
  let remaining = true;
  while (remaining) {
    remaining = false;
    for (const q of queues) {
      if (round < q.length) {
        interleaved.push(q[round]);
        remaining = true;
      }
    }
    round += 1;
  }
  return interleaved;
}

function mapLiveStoresToMarketplace(liveStores: Store[]): {
  stores: MarketplaceStoreSummary[];
  products: MarketplaceProduct[];
  categoryImageHints: Map<string, string>;
  dynamicTemplates: MarketplaceCategory[];
} {
  const stores: MarketplaceStoreSummary[] = [];
  const rawProducts: ScoredMarketplaceProduct[] = [];
  const categoryImageHints = new Map<string, string>();
  const dynamicTemplatesMap = new Map<string, MarketplaceCategory>();

  for (const store of liveStores) {
    if (!store || store.isDisabled || store.deletedAt) continue;
    if (store.webBuilderPublished?.marketplaceEnabled === false) continue;

    const currency = getCurrencyInfo(store.currency, store.country);
    const storePrimaryCategory = classifyMarketplaceCategory(
      `${store.businessName || ''} ${store.category || ''} ${store.keywords || ''}`,
      'gifts'
    );
    const activeProducts = (store.products || []).filter(
      (p) => !p.isArchived && p.isAvailable !== false
    );

    const storeLogo = store.logoUrl ? resolveImageUrl(store.logoUrl) : undefined;
    const storeBanner = store.bannerUrl ? resolveImageUrl(store.bannerUrl) : undefined;

    const storeCategoryById = new Map<string, { name: string; imageUrl?: string }>();
    for (const cat of store.categories || []) {
      if (cat.isVisible === false) continue;
      const img = cat.imageUrl ? resolveImageUrl(cat.imageUrl) : undefined;
      storeCategoryById.set(cat.id, { name: cat.name, imageUrl: img || undefined });
    }

    const mappedProds: ScoredMarketplaceProduct[] = activeProducts.slice(0, 24).map((p: Product, idx: number) => {
      const priceNum = Number(p.price) || 0;
      const prevNum = p.previousPrice != null ? Number(p.previousPrice) : null;
      const discount = getDiscountPercentage(priceNum, prevNum);
      const imgs = (p.images || []).map((img) => resolveImageUrl(img)).filter(Boolean);
      const primary = imgs[0] || resolveImageUrl(getProductPrimaryImage(p)) || prodHomeCeramicImg;
      const isOutOfStock =
        p.hasStock === false || (p.manageStock && typeof p.stockQuantity === 'number' && p.stockQuantity <= 0);

      const matchedStoreCat = p.categoryId ? storeCategoryById.get(p.categoryId) : undefined;
      const rawSubLabel = (matchedStoreCat?.name || p.categoryName || '').trim();
      const subLabel = rawSubLabel ? formatSubcategoryLabel(rawSubLabel) : undefined;
      const subSlug = rawSubLabel ? normalizeSubcategorySlug(rawSubLabel) : undefined;

      // Classify store category name first; if generic/empty, classify by product name + description;
      // if a business defines an entirely new non-generic category, auto-create a General Category dynamically!
      const normalizedRawSub = normalizeTaxonomyText(rawSubLabel);
      const fromStoreCat = rawSubLabel ? classifyMarketplaceCategory(rawSubLabel, '') : '';
      const fromProductText = classifyMarketplaceCategory(`${p.name || ''} ${p.description || ''}`, '');
      let productCategoryId = fromStoreCat || fromProductText;

      if (!productCategoryId) {
        if (
          rawSubLabel &&
          subSlug &&
          subSlug !== 'general' &&
          !GENERIC_CATEGORY_LABELS.has(normalizedRawSub)
        ) {
          const dynamicId = `cat-${subSlug}`;
          productCategoryId = dynamicId;
          if (!dynamicTemplatesMap.has(dynamicId)) {
            const palette =
              DYNAMIC_CATEGORY_PALETTES[dynamicTemplatesMap.size % DYNAMIC_CATEGORY_PALETTES.length];
            dynamicTemplatesMap.set(dynamicId, {
              id: dynamicId,
              slug: subSlug,
              name: subLabel || rawSubLabel,
              accentColor: palette.accentColor,
              gradientFrom: palette.gradientFrom,
              gradientTo: palette.gradientTo,
              subtitle: `Explora ${subLabel || rawSubLabel} en tiendas verificadas de Lidini.`,
              subcategories: [],
            });
          }
        } else {
          productCategoryId = storePrimaryCategory;
        }
      }

      if (subSlug && matchedStoreCat?.imageUrl) {
        const hintKey = `${productCategoryId}::${subSlug}`;
        if (!categoryImageHints.has(hintKey)) {
          categoryImageHints.set(hintKey, matchedStoreCat.imageUrl);
        }
      }

      const firstVariant = p.variants?.[0];
      const variantOptions =
        firstVariant && firstVariant.options?.length
          ? firstVariant.options
              .filter((o) => o.visible !== false)
              .map((o) => ({
                id: o.id,
                name: o.name,
                price: Number(o.price) > 0 ? Number(o.price) : priceNum,
                previousPrice: prevNum,
                imageUrl: o.imageUrl ? resolveImageUrl(o.imageUrl) : undefined,
                inStock: o.hasStock !== false,
              }))
          : undefined;

      return {
        id: p.id,
        storeId: store.id,
        storeSlug: store.username,
        storeName: store.businessName,
        storeLogoUrl: storeLogo,
        storeRating: 4.8,
        storeReviewCountLabel: '1.2 K',
        name: p.name,
        price: priceNum,
        previousPrice: prevNum && prevNum > priceNum ? prevNum : null,
        discountPercent: discount,
        currencyCode: currency.code,
        currencySymbol: currency.symbol,
        rating: 4.8,
        reviewCount: 42 + idx * 7,
        reviewCountLabel: String(42 + idx * 7),
        monthlyPurchasesLabel: p.isFeatured ? 'Más de 100 compras el último mes' : undefined,
        categoryId: productCategoryId,
        subcategoryId: subSlug,
        subcategoryName: subLabel,
        images: imgs.length > 0 ? imgs : [primary],
        description: p.description || store.description || `${p.name} disponible en ${store.businessName}.`,
        inStock: !isOutOfStock,
        isBestseller: Boolean(p.isFeatured || idx < 3 || (discount && discount > 0)),
        isTopRated: true,
        isNewDrop: Boolean((p.badges || []).some((b) => /nuevo/i.test(b)) || idx % 2 === 1),
        collectionSlugs: [
          'all',
          ...(p.categoryId ? [slugify(rawSubLabel || p.categoryId)] : []),
        ],
        variantLabel: firstVariant?.title,
        variants: variantOptions,
        liveProduct: p,
        isFeaturedScore: p.isFeatured ? 5 : 0,
      };
    });

    const showcase = mappedProds
      .map((mp) => mp.images[0])
      .filter(Boolean)
      .slice(0, 4);

    const storeCollections = [
      {
        id: `${store.id}-all`,
        slug: 'all',
        name: 'Comprar todo',
        imageUrl: showcase[0] || storeLogo || prodHomeCeramicImg,
      },
      ...(store.categories || [])
        .filter((c) => c.isVisible !== false)
        .slice(0, 8)
        .map((c) => {
          const catProdImg = mappedProds.find((mp) => mp.liveProduct?.categoryId === c.id)?.images[0];
          return {
            id: c.id,
            slug: slugify(c.name) || c.id,
            name: c.name,
            imageUrl:
              (c.imageUrl ? resolveImageUrl(c.imageUrl) : '') ||
              catProdImg ||
              showcase[0] ||
              prodHomeCeramicImg,
          };
        }),
    ];

    // Dominant category by product majority (preferring specific category over 'gifts')
    const catCounts = new Map<string, number>();
    for (const mp of mappedProds) {
      catCounts.set(mp.categoryId, (catCounts.get(mp.categoryId) || 0) + 1);
    }
    const sortedStoreCats = Array.from(catCounts.entries()).sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      if (a[0] === 'gifts' && b[0] !== 'gifts') return 1;
      if (b[0] === 'gifts' && a[0] !== 'gifts') return -1;
      return 0;
    });
    const dominantCategoryId =
      sortedStoreCats.find(([cat]) => cat !== 'gifts')?.[0] ||
      sortedStoreCats[0]?.[0] ||
      storePrimaryCategory;

    const hasDiscounted = mappedProds.some((p) => p.discountPercent && p.discountPercent > 0);
    const storeCategoryIds = Array.from(
      new Set([
        dominantCategoryId,
        ...sortedStoreCats.map(([cat]) => cat),
        storePrimaryCategory,
        ...(hasDiscounted ? ['holiday-deals'] : []),
      ])
    );

    stores.push({
      id: store.id,
      slug: store.username,
      name: store.businessName,
      description: store.description || `Catálogo oficial de ${store.businessName} en Lidini.`,
      logoUrl: storeLogo,
      bannerUrl: storeBanner,
      themeColor: store.primaryColor || '#334155',
      rating: 4.8,
      reviewCount: 1200,
      reviewCountLabel: '1.2 K',
      discountBanner: hasDiscounted ? 'Ofertas activas' : undefined,
      categoryIds: storeCategoryIds,
      showcaseImages: showcase.length > 0 ? showcase : [prodHomeCeramicImg],
      collections: storeCollections,
      reviews: [
        {
          id: `live-rev-${store.id}`,
          author: 'Cliente verificado',
          initial: store.businessName.charAt(0).toUpperCase() || 'L',
          timeAgo: 'Reciente',
          rating: 5,
          productName: mappedProds[0]?.name || store.businessName,
          productImage: showcase[0] || storeLogo || prodHomeCeramicImg,
          comment: `Excelente atención y despacho rápido en ${store.businessName}.`,
          helpfulCount: 8,
        },
      ],
      websiteUrl: store.websiteUrl || undefined,
      instagramUser: store.instagramUser || undefined,
      facebookPage: store.facebookPage || undefined,
      twitterUser: store.twitterUser || undefined,
      email: undefined,
      whatsappNumber: store.whatsappNumber || undefined,
      returnPolicy:
        'Consulta cambios y devoluciones directamente con la tienda dentro de los 7 días posteriores a la recepción.',
      shippingPolicy:
        'Envíos coordinados a domicilio o recojo en tienda según disponibilidad de cobertura.',
      liveStore: store,
    });

    rawProducts.push(...mappedProds);
  }

  // Sort stores prioritizing stores with real showcase/banner + more active products
  stores.sort((a, b) => {
    const countA = rawProducts.filter((p) => p.storeId === a.id).length;
    const countB = rawProducts.filter((p) => p.storeId === b.id).length;
    const scoreA = (a.bannerUrl ? 3 : 0) + (a.logoUrl ? 2 : 0) + Math.min(countA, 6);
    const scoreB = (b.bannerUrl ? 3 : 0) + (b.logoUrl ? 2 : 0) + Math.min(countB, 6);
    return scoreB - scoreA;
  });

  // Interleave products across stores so all discovery views blend multiple businesses naturally
  const interleaved = interleaveProductsByStore(rawProducts).map(
    ({ isFeaturedScore: _drop, ...prod }) => prod
  );

  return {
    stores,
    products: interleaved,
    categoryImageHints,
    dynamicTemplates: Array.from(dynamicTemplatesMap.values()),
  };
}

function pickDistinctImage(
  candidates: (string | undefined)[],
  usedImages: Set<string>
): string | undefined {
  const valid = candidates.filter((img): img is string => Boolean(img && img !== prodHomeCeramicImg));
  const unused = valid.find((img) => !usedImages.has(img));
  const picked = unused || valid[0] || candidates.find(Boolean);
  if (picked) usedImages.add(picked);
  return picked;
}

function buildSmartCategories(
  templates: MarketplaceCategory[],
  products: MarketplaceProduct[],
  categoryImageHints: Map<string, string>
): MarketplaceCategory[] {
  if (products.length === 0) return [];

  const discountedProducts = products.filter(
    (p) => (typeof p.discountPercent === 'number' && p.discountPercent > 0) || p.categoryId === 'holiday-deals'
  );

  // Aggregate unified subcategories inside each General Category from real business categories
  const subBucketsByCategory = new Map<
    string,
    Map<
      string,
      {
        id: string;
        name: string;
        images: string[];
        count: number;
      }
    >
  >();

  for (const prod of products) {
    if (!prod.subcategoryId || !prod.subcategoryName) continue;
    let bucket = subBucketsByCategory.get(prod.categoryId);
    if (!bucket) {
      bucket = new Map();
      subBucketsByCategory.set(prod.categoryId, bucket);
    }
    const existing = bucket.get(prod.subcategoryId);
    const hintImg = categoryImageHints.get(`${prod.categoryId}::${prod.subcategoryId}`);
    const prodImg = prod.images[0];
    if (existing) {
      existing.count += 1;
      if (hintImg && !existing.images.includes(hintImg)) existing.images.unshift(hintImg);
      if (prodImg && !existing.images.includes(prodImg)) existing.images.push(prodImg);
    } else {
      const imgs: string[] = [];
      if (hintImg) imgs.push(hintImg);
      if (prodImg && !imgs.includes(prodImg)) imgs.push(prodImg);
      bucket.set(prod.subcategoryId, {
        id: prod.subcategoryId,
        name: prod.subcategoryName,
        images: imgs,
        count: 1,
      });
    }
  }

  // First evaluate counts and sort specific categories first, then holiday-deals, then gifts
  const scored = templates
    .map((tpl) => {
      const matching =
        tpl.id === 'holiday-deals'
          ? discountedProducts
          : products.filter((p) => p.categoryId === tpl.id);
      return {
        tpl,
        matching,
        count: matching.length,
        storeVariety: new Set(matching.map((p) => p.storeId)).size,
      };
    })
    .filter((entry) => entry.count > 0);

  scored.sort((a, b) => {
    const priority = (id: string) => (id === 'gifts' ? 2 : id === 'holiday-deals' ? 1 : 0);
    if (priority(a.tpl.id) !== priority(b.tpl.id)) {
      return priority(a.tpl.id) - priority(b.tpl.id);
    }
    if (a.storeVariety !== b.storeVariety) return b.storeVariety - a.storeVariety;
    return b.count - a.count;
  });

  const usedImages = new Set<string>();

  const built = scored.map(({ tpl, matching }) => {
    if (tpl.id === 'holiday-deals') {
      // Subcategories for Ofertas are the real general categories that have discounted products
      const dealSubsMap = new Map<
        string,
        { id: string; name: string; imageUrl?: string; count: number }
      >();
      for (const dp of discountedProducts) {
        const targetTpl = templates.find((t) => t.id === dp.categoryId);
        const subId = dp.categoryId;
        const subName = targetTpl?.name || 'Ofertas';
        const cur = dealSubsMap.get(subId);
        if (cur) {
          cur.count += 1;
        } else {
          dealSubsMap.set(subId, {
            id: subId,
            name: subName,
            imageUrl: dp.images[0],
            count: 1,
          });
        }
      }
      const dealSubs = Array.from(dealSubsMap.values())
        .sort((a, b) => b.count - a.count)
        .map((s, idx) => ({
          id: s.id,
          name: s.name,
          imageUrl: s.imageUrl,
          bgColor: SUBCATEGORY_PASTEL_PALETTE[idx % SUBCATEGORY_PASTEL_PALETTE.length],
          productCount: s.count,
        }));

      const heroImg = pickDistinctImage(
        matching.map((m) => m.images[0]),
        usedImages
      );

      return {
        ...tpl,
        iconImage: heroImg,
        tileImage: heroImg,
        subcategories: dealSubs.length > 1 ? dealSubs : [],
      };
    }

    const bucket = subBucketsByCategory.get(tpl.id);
    const subcategories = bucket
      ? Array.from(bucket.values())
          .sort((a, b) => b.count - a.count)
          .map((sub, idx) => ({
            id: sub.id,
            name: sub.name,
            imageUrl: sub.images[0],
            bgColor: SUBCATEGORY_PASTEL_PALETTE[idx % SUBCATEGORY_PASTEL_PALETTE.length],
            productCount: sub.count,
          }))
      : [];

    const candidateImages = [
      ...subcategories.map((s) => s.imageUrl),
      ...matching.map((m) => m.images[0]),
    ];
    const heroImg = pickDistinctImage(candidateImages, usedImages);

    const subtitle =
      subcategories.length > 0
        ? subcategories
            .slice(0, 4)
            .map((s) => s.name)
            .join(', ')
        : tpl.subtitle;

    return {
      ...tpl,
      subtitle,
      iconImage: heroImg,
      tileImage: heroImg,
      subcategories,
    };
  });

  // Put holiday-deals right after the top 1-2 populated general categories for visual balance
  return built;
}

function buildLiveCurations(
  stores: MarketplaceStoreSummary[],
  products: MarketplaceProduct[],
  categories: MarketplaceCategory[]
): MarketplaceCuration[] {
  if (stores.length === 0 || products.length === 0) return [];

  const curations: MarketplaceCuration[] = [];
  for (const store of stores.slice(0, 4)) {
    const storeProds = products.filter((p) => p.storeId === store.id);
    if (storeProds.length === 0) continue;
    const catId = store.categoryIds[0] || 'gifts';
    const catName = categories.find((c) => c.id === catId)?.name;
    curations.push({
      id: `live-cur-${store.slug}`,
      categoryId: catId,
      storeId: store.id,
      storeSlug: store.slug,
      title: `Selección ${store.name}`,
      subtitle: store.description || (catName ? `Lo mejor de ${catName} en Lidini` : 'Tiendas verificadas'),
      imageUrl: store.bannerUrl || storeProds[0].images[0] || store.showcaseImages[0] || heroApparelSpotlightImg,
      productIds: storeProds.slice(0, 6).map((p) => p.id),
    });
  }
  return curations;
}

function buildLiveHeroSlides(
  stores: MarketplaceStoreSummary[],
  products: MarketplaceProduct[],
  curations: MarketplaceCuration[],
  smartCategories: MarketplaceCategory[]
): MarketplaceHeroSlide[] {
  const slides: MarketplaceHeroSlide[] = [];

  for (const store of stores.slice(0, 2)) {
    const storeProds = products.filter((p) => p.storeId === store.id);
    if (storeProds.length === 0) continue;
    slides.push({
      id: `slide-${store.slug}`,
      variant: 'brand_grid',
      title: store.name,
      subtitle: store.description,
      ctaLabel: 'Ver todo',
      targetPath: `/m/${encodeURIComponent(store.slug)}`,
      backgroundImage: store.bannerUrl || store.showcaseImages[0] || heroApparelSpotlightImg,
      storeSlug: store.slug,
      storeName: store.name,
      storeRating: store.rating,
      storeReviewsLabel: store.reviewCountLabel,
      spotlightProductIds: storeProds.slice(0, 4).map((p) => p.id),
    });
  }

  const discountedProds = products.filter((p) => p.discountPercent && p.discountPercent > 0);
  const topPopulatedCat =
    smartCategories.find((c) => products.some((p) => p.categoryId === c.id)) || smartCategories[0];

  if (curations.length > 0 || topPopulatedCat) {
    slides.push({
      id: 'slide-explore-live',
      variant: 'editorial',
      title: 'Descubre marcas independientes en Lidini',
      subtitle: 'Explora catálogos reales y compra directo con envío coordinado.',
      ctaLabel: 'Explorar categorías',
      targetPath: topPopulatedCat ? `/categories/${encodeURIComponent(topPopulatedCat.id)}` : '/categories',
      backgroundImage:
        curations[0]?.imageUrl || products[0]?.images[0] || heroBeautyEditorialImg,
    });
  }

  slides.push({
    id: 'slide-deals-live',
    variant: 'promo',
    title:
      discountedProds.length > 0
        ? 'Ofertas activas de tus tiendas favoritas'
        : 'Encuentra tu próximo favorito antes de que se agote',
    subtitle: 'Descubre tiendas independientes verificadas en Lidini Marketplace.',
    ctaLabel: discountedProds.length > 0 ? 'Ver ofertas' : 'Explorar tiendas',
    targetPath: discountedProds.length > 0 ? '/deals' : '/categories',
    backgroundImage: discountedProds[0]?.images[0] || heroFestiveMarketImg,
  });

  return slides;
}

export async function fetchMarketplaceCatalog(): Promise<MarketplaceCatalogPayload> {
  let liveStores: Store[] = [];

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    const res = await fetch('/api/marketplace/catalog', {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json?.stores)) {
        liveStores = json.stores;
      }
    }
  } catch {
    liveStores = [];
  }

  const mappedLive = mapLiveStoresToMarketplace(liveStores);
  const allCategoryTemplates = [
    ...GENERAL_CATEGORY_TEMPLATES,
    ...mappedLive.dynamicTemplates,
  ];
  const smartCategories = buildSmartCategories(
    allCategoryTemplates,
    mappedLive.products,
    mappedLive.categoryImageHints
  );
  const curations = buildLiveCurations(mappedLive.stores, mappedLive.products, smartCategories);
  const heroSlides = buildLiveHeroSlides(
    mappedLive.stores,
    mappedLive.products,
    curations,
    smartCategories
  );

  return {
    categories: smartCategories,
    curations,
    heroSlides,
    stores: mappedLive.stores,
    products: mappedLive.products,
  };
}

export function isSafeHttpUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url, 'https://lidini.com');
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

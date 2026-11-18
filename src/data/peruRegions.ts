export const LIMA_METROPOLITANA_DISTRICTS: string[] = [
  'Ancón',
  'Ate',
  'Barranco',
  'Breña',
  'Carabayllo',
  'Cercado de Lima',
  'Chaclacayo',
  'Chorrillos',
  'Cieneguilla',
  'Comas',
  'El Agustino',
  'Independencia',
  'Jesús María',
  'La Molina',
  'La Victoria',
  'Lince',
  'Los Olivos',
  'Lurigancho-Chosica',
  'Lurín',
  'Magdalena del Mar',
  'Miraflores',
  'Pachacámac',
  'Pucusana',
  'Pueblo Libre',
  'Puente Piedra',
  'Punta Hermosa',
  'Punta Negra',
  'Rímac',
  'San Bartolo',
  'San Borja',
  'San Isidro',
  'San Juan de Lurigancho',
  'San Juan de Miraflores',
  'San Luis',
  'San Martín de Porres',
  'San Miguel',
  'Santa Anita',
  'Santa María del Mar',
  'Santa Rosa',
  'Santiago de Surco',
  'Surquillo',
  'Villa El Salvador',
  'Villa María del Triunfo',
];

export const CALLAO_DISTRICTS: string[] = [
  'Bellavista',
  'Callao',
  'Carmen de la Legua Reynoso',
  'La Perla',
  'La Punta',
  'Mi Perú',
  'Ventanilla',
];

export const LIMA_PROVINCIAS: string[] = [
  'Barranca',
  'Cajatambo',
  'Canta',
  'Cañete',
  'Huaral',
  'Huarochirí',
  'Huaura',
  'Oyón',
  'Yauyos',
];

export const PROVINCIAS_DEPARTAMENTOS: string[] = [
  'Amazonas',
  'Áncash',
  'Apurímac',
  'Arequipa',
  'Ayacucho',
  'Cajamarca',
  'Cusco',
  'Huancavelica',
  'Huánuco',
  'Ica',
  'Junín',
  'La Libertad',
  'Lambayeque',
  'Loreto',
  'Madre de Dios',
  'Moquegua',
  'Pasco',
  'Piura',
  'Puno',
  'San Martín',
  'Tacna',
  'Tumbes',
  'Ucayali',
];

export interface PeruDepartmentGroup {
  name: string;
  count: number;
  subRegions: string[];
}

export const PERU_OTHER_DEPARTMENTS: PeruDepartmentGroup[] = [
  {
    name: 'Amazonas',
    count: 7,
    subRegions: ['Bagua', 'Bongará', 'Chachapoyas', 'Condorcanqui', 'Luya', 'Rodríguez de Mendoza', 'Utcubamba'],
  },
  {
    name: 'Áncash',
    count: 20,
    subRegions: [
      'Aija', 'Antonio Raymondi', 'Asunción', 'Bolognesi', 'Carhuaz', 'Carlos Fermín Fitzcarrald',
      'Casma', 'Corongo', 'Huaraz', 'Huari', 'Huarmey', 'Huaylas', 'Mariscal Luzuriaga', 'Ocros',
      'Pallasca', 'Pomabamba', 'Recuay', 'Santa', 'Sihuas', 'Yungay',
    ],
  },
  {
    name: 'Apurímac',
    count: 7,
    subRegions: ['Abancay', 'Andahuaylas', 'Antabamba', 'Aymaraes', 'Chincheros', 'Cotabambas', 'Grau'],
  },
  {
    name: 'Arequipa',
    count: 8,
    subRegions: ['Arequipa', 'Camaná', 'Caravelí', 'Castilla', 'Caylloma', 'Condesuyos', 'Islay', 'La Unión'],
  },
  {
    name: 'Ayacucho',
    count: 11,
    subRegions: [
      'Cangallo', 'Huamanga', 'Huanca Sancos', 'Huanta', 'La Mar', 'Lucanas',
      'Parinacochas', 'Páucar del Sara Sara', 'Sucre', 'Víctor Fajardo', 'Vilcas Huamán',
    ],
  },
  {
    name: 'Cajamarca',
    count: 13,
    subRegions: [
      'Cajabamba', 'Cajamarca', 'Celendín', 'Chota', 'Contumazá', 'Cutervo',
      'Hualgayoc', 'Jaén', 'San Ignacio', 'San Marcos', 'San Miguel de Pallaques', 'San Pablo', 'Santa Cruz',
    ],
  },
  {
    name: 'Cusco',
    count: 13,
    subRegions: [
      'Acomayo', 'Anta', 'Calca', 'Canas', 'Canchis', 'Chumbivilcas',
      'Cusco', 'Espinar', 'La Convención', 'Paruro', 'Paucartambo', 'Quispicanchi', 'Urubamba',
    ],
  },
  {
    name: 'Huancavelica',
    count: 7,
    subRegions: ['Acobamba', 'Angaraes', 'Castrovirreyna', 'Churcampa', 'Huancavelica', 'Huaytará', 'Tayacaja'],
  },
  {
    name: 'Huánuco',
    count: 11,
    subRegions: [
      'Ambo', 'Dos de Mayo', 'Huacaybamba', 'Huamalíes', 'Huánuco', 'Lauricocha',
      'Leoncio Prado', 'Marañón', 'Pachitea', 'Puerto Inca', 'Yarowilca',
    ],
  },
  {
    name: 'Ica',
    count: 5,
    subRegions: ['Chincha', 'Ica', 'Nazca', 'Palpa', 'Pisco'],
  },
  {
    name: 'Junín',
    count: 9,
    subRegions: ['Chanchamayo', 'Chupaca', 'Concepción', 'Huancayo', 'Jauja', 'Junín', 'Satipo', 'Tarma', 'Yauli'],
  },
  {
    name: 'La Libertad',
    count: 12,
    subRegions: [
      'Ascope', 'Bolívar', 'Chepén', 'Gran Chimú', 'Julcán', 'Otuzco',
      'Pacasmayo', 'Pataz', 'Sánchez Carrión', 'Santiago de Chuco', 'Trujillo', 'Virú',
    ],
  },
  {
    name: 'Lambayeque',
    count: 3,
    subRegions: ['Chiclayo', 'Ferreñafe', 'Lambayeque'],
  },
  {
    name: 'Loreto',
    count: 8,
    subRegions: [
      'Alto Amazonas', 'Datem del Marañón', 'Loreto', 'Mariscal Ramón Castilla',
      'Maynas', 'Putumayo', 'Requena', 'Ucayali',
    ],
  },
  {
    name: 'Madre de Dios',
    count: 3,
    subRegions: ['Manu', 'Tahuamanu', 'Tambopata'],
  },
  {
    name: 'Moquegua',
    count: 3,
    subRegions: ['General Sánchez Cerro', 'Ilo', 'Mariscal Nieto'],
  },
  {
    name: 'Pasco',
    count: 3,
    subRegions: ['Daniel Alcides Carrión', 'Oxapampa', 'Pasco'],
  },
  {
    name: 'Piura',
    count: 8,
    subRegions: ['Ayabaca', 'Huancabamba', 'Morropón', 'Paita', 'Piura', 'Sechura', 'Sullana', 'Talara'],
  },
  {
    name: 'Puno',
    count: 13,
    subRegions: [
      'Azángaro', 'Carabaya', 'Chucuito', 'El Collao', 'Huancané', 'Lampa',
      'Melgar', 'Moho', 'Puno', 'San Antonio de Putina', 'San Román', 'Sandia', 'Yunguyo',
    ],
  },
  {
    name: 'San Martín',
    count: 10,
    subRegions: [
      'Bellavista', 'El Dorado', 'Huallaga', 'Lamas', 'Mariscal Cáceres',
      'Moyobamba', 'Picota', 'Rioja', 'San Martín', 'Tocache',
    ],
  },
  {
    name: 'Tacna',
    count: 4,
    subRegions: ['Candarave', 'Jorge Basadre', 'Tacna', 'Tarata'],
  },
  {
    name: 'Tumbes',
    count: 3,
    subRegions: ['Contralmirante Villar', 'Tumbes', 'Zarumilla'],
  },
  {
    name: 'Ucayali',
    count: 4,
    subRegions: ['Atalaya', 'Coronel Portillo', 'Padre Abad', 'Purús'],
  },
];

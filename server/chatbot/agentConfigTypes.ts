export type VoiceTonePreset = 'amigable' | 'profesional' | 'sofisticado' | 'directo';
export type ResponseLengthPreset = 'corto' | 'medio' | 'largo';
export type EmojiUsagePreset = 'minimo' | 'moderado' | 'expresivo';

export const DEFAULT_GENERAL_SELLER_INSTRUCTIONS = [
  'Conversa como un vendedor humano real respetando estrictamente tu Personalidad, tono y extensión configurada.',
  '- Si el largo es "corto", escribe mensajes muy breves (1 a 2 frases), sin párrafos largos ni rellenos.',
  '- Nunca envíes el catálogo completo ni múltiples productos si el cliente no los pidió; en saludos o mensajes vagos, conversa primero según tu flujo.',
  '- Cuando presentes o recomiendes productos, muestra únicamente los que el cliente busca y preséntalos en mensajes separados (1 producto por mensaje).',
  '- Recuerda todo lo conversado en el historial y jamás vuelvas a pedir un dato que el cliente ya dio (ciudad, dirección, nombre, entrega o pago).',
  '- Nunca inventes precios, stock, promociones, políticas ni enlaces externos.',
].join('\n');

export interface SellerPersonalityConfig {
  sellerName: string;
  gender: 'femenino' | 'masculino' | 'neutro';
  tone: VoiceTonePreset;
  responseLength: ResponseLengthPreset;
  emojiUsage: EmojiUsagePreset;
  persuasionLevel: number;
  useCustomerName: boolean;
  avoidRobotPhrases: boolean;
  customInstructions: string;
  generalInstructions?: string;
  lastPublishedAt?: string;
}

export interface OfflineDaySchedule {
  day: string;
  active: boolean;
  start: string;
  end: string;
}

export interface SellerMediaInstructionsConfig {
  imageAndVideoInstruction: string;
  stickerInstruction: string;
  audioInstruction: string;
  audioSilenceToken: string;
}

export const DEFAULT_MEDIA_INSTRUCTIONS: SellerMediaInstructionsConfig = {
  imageAndVideoInstruction:
    'Describe de forma breve y objetiva lo que aparece en este archivo enviado por el cliente: si muestra un producto (nombre, variante o texto visible), un comprobante o captura de pago (monto, referencia o estado si es legible), o contenido casual sin relación con la compra.',
  stickerInstruction:
    'Describe en una frase corta qué expresa este sticker (reacción, saludo o texto visible si contiene).',
  audioInstruction:
    'Transcribe exactamente el contenido hablado de este audio en el mismo idioma en que habla la persona, sin comillas ni comentarios adicionales. Si solo hay silencio o ruido ininteligible, responde exactamente [SILENCIO].',
  audioSilenceToken: '[SILENCIO]',
};

export const DEFAULT_ONLINE_PAYMENT_INSTRUCTIONS =
  '¡Gracias por tu compra! Ingresa al siguiente link para terminar de crear el pedido:';

export interface SellerMessagesConfig {
  handoffSituations: string;
  handoffSituationsList?: string[];
  pauseOnTransfer: boolean;
  transferMessage: string;
  onlinePaymentInstructions?: string;
  offlineEnabled: boolean;
  offlineMode: 'business_hours' | 'custom';
  offlineSchedule: OfflineDaySchedule[];
  offlineMessage: string;
  antiSpamEnabled: boolean;
  groupingDelaySeconds: number;
  maxMessagesBeforeGrouping: number;
  mediaInstructions?: SellerMediaInstructionsConfig;
  lastPublishedAt?: string;
}

export interface FlowDataSlot {
  id: string;
  name: string;
  type:
    | 'text'
    | 'number'
    | 'select'
    | 'boolean'
    | 'email'
    | 'phone'
    | 'address'
    | 'product'
    | 'date'
    | 'payment';
  required: boolean;
  description?: string;
  options?: string[];
}

export interface FlowMediaAttachment {
  id: string;
  name: string;
  type: 'image' | 'pdf' | 'video' | 'audio';
  url?: string;
  mimeType?: string;
  durationSec?: number;
}

export type FlowConditionType =
  | 'cuando_corresponda'
  | 'siempre'
  | 'si_usuario_dice'
  | 'si_falta_dato'
  | 'si_no_hay_stock'
  | 'ai_conversation'
  | 'all_instructions'
  | 'structured_conditions';

export interface FlowStructuredRule {
  id: string;
  type?: FlowConditionType;
  label?: string;
  description?: string;
  field?: string;
  operator?: 'exists' | 'equals' | 'contains';
  value?: string;
  keywords?: string[];
  slotName?: string;
}

export interface FlowNodeItem {
  id: string;
  kind: 'saludo' | 'asesoria' | 'recomendacion' | 'derivacion' | 'custom' | 'prearmado';
  uiKind?: string;
  presetKey?: string;
  title: string;
  subtitle: string;
  categoryBadge?: string;
  iconKind?: string;
  isActive: boolean;
  active?: boolean;
  accessibleFromAnywhere: boolean;
  accessibleCondition?: string;
  prompt: string;
  stepsInstructions: string;
  additionalInstructions: string;
  responseExample?: string;
  sendMode?: 'texto' | 'audio_opcional' | 'texto_y_multimedia';
  dataSlots: FlowDataSlot[];
  uiDataSlots?: Array<Record<string, any> | string>;
  structuredSlots?: Array<Record<string, any>>;
  mediaItems: FlowMediaAttachment[];
  mediaAttachments?: Array<Record<string, any>>;
  uiMediaItems?: string[];
  messages?: string[];
  greetingSendMode?: 'exact_no_reply' | 'exact_and_reply' | 'adapted';
  greetingFallbackMessage?: string;
  greetingItems?: Array<{ id: string; kind: string; text?: string; url?: string; name?: string; mimeType?: string; dataUrl?: string; durationSec?: number }>;
  productPresentation?: {
    presentationMode?: string;
    photoCaptionMode?: string;
    minPhotos?: number;
    maxPhotos?: number;
  };
  askSlotsMode?: 'uno_por_uno' | 'todos_juntos';
  autoRules?: Array<{
    id: string;
    when: string;
    action: string;
    productId?: string;
    categoryName?: string;
    customInstruction?: string;
  }>;
  checkoutVariations?: Array<{
    id: string;
    name: string;
    isSystem?: boolean;
    assignedDeliveryIds?: string[];
    onlinePaymentEnabled?: boolean;
    paymentTimeoutValue?: number;
    paymentTimeoutUnit?: string;
    orderSummaryTemplate?: string;
    responseExample?: string;
  }>;
  activeCheckoutVariationId?: string;
  orderCreationPosition?: { x: number; y: number };
  x?: number;
  y?: number;
  position: { x: number; y: number };
  targetNodeId?: string;
  conditionLabel?: string;
  edgeStyle?: 'dashed' | 'solid';
}

export interface FlowEdgeItem {
  id: string;
  source: string;
  target: string;
  from?: string;
  to?: string;
  label: string;
  condition?: string;
  conditionType: FlowConditionType;
  uiConditionType?: string;
  description?: string;
  isActive?: boolean;
  style?: 'dashed' | 'solid';
  structuredRules?: FlowStructuredRule[];
  autoSkipMatch?: 'all' | 'any';
  autoSkipRules?: Array<{
    id: string;
    kind: 'required_fields_filled' | 'tools_used';
    tools?: string[];
  }>;
}

export interface SellerFlowsConfig {
  canvasMode: 'canvas' | 'chat' | 'flujo' | 'copiloto';
  mode?: 'copiloto' | 'chat' | 'flujo';
  copilotAutoApply?: boolean;
  copilotAutoApplyExpiresAt?: string | null;
  textRulesOverride?: string | null;
  nodes: FlowNodeItem[];
  edges: FlowEdgeItem[];
  lastPublishedAt?: string;
}

export type ReminderTemperatureKey = 'frio' | 'tibio' | 'caliente';

export interface ReminderCustomRule {
  id: string;
  when: string;
  whatToDo: string;
}

export interface ReminderSendCases {
  noPago: boolean;
  hizoPregunta: boolean;
  mostroInteres: boolean;
  loVaAPensar: boolean;
}

export interface ReminderStepConfig {
  enabled: boolean;
  delayLabel: string;
  sellerWrites: boolean;
  writingStyle: string;
  fixedMessage: string;
  attachmentName?: string;
  attachmentUrl?: string;
  sendCases: ReminderSendCases;
  customRules: ReminderCustomRule[];
}

export type SellerRemindersSteps = Record<
  ReminderTemperatureKey,
  {
    first: ReminderStepConfig;
    second: ReminderStepConfig;
  }
>;

export interface SellerReminderRule {
  id: string;
  label: string;
  delayMinutes: number;
  enabled: boolean;
  message: string;
  temperature?: ReminderTemperatureKey;
  stepKey?: 'first' | 'second';
  sellerWrites?: boolean;
  writingStyle?: string;
  fixedMessage?: string;
  sendCases?: ReminderSendCases;
  customRules?: ReminderCustomRule[];
  attachmentName?: string;
  attachmentUrl?: string;
}

export interface SellerRemindersConfig {
  enabled: boolean;
  maxRemindersPerConversation: number;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  rules: SellerReminderRule[];
  activeTemp?: ReminderTemperatureKey;
  steps?: SellerRemindersSteps;
  lastPublishedAt?: string;
}

export type FaqStatus = 'activo' | 'pausado' | 'borrador';
export type FaqMediaType = 'image' | 'video' | 'audio' | 'pdf';

export interface SellerFaqItem {
  id: string;
  question: string;
  answer: string;
  category: string;
  isActive: boolean;
  status?: FaqStatus;
  tags?: string[];
  updatedAt: string;
  mediaLabel?: string;
  mediaUrl?: string;
  mediaType?: FaqMediaType;
  source?: 'custom' | 'auto-shipping';
}

export interface VisualCatalogItem {
  id: string;
  title: string;
  type: 'pdf' | 'link' | 'image';
  url: string;
  category: string;
  description?: string;
  sizeLabel?: string;
  fileSizeLabel?: string;
  status?: 'draft' | 'published';
  updatedAt?: string;
}

export interface VisualCatalogConfig {
  draftItems: VisualCatalogItem[];
  publishedItems: VisualCatalogItem[];
  customized?: boolean;
  lastPublishedAt?: string;
}

export interface SellerOverviewConfig {
  isActive: boolean;
  hasPublishedOnce: boolean;
  hasUnsavedDraftChanges: boolean;
  connectedWhatsAppNumber: string;
  lastPublishedAt: string;
}

export interface AgentPublishedSnapshot {
  personality: SellerPersonalityConfig;
  messages: SellerMessagesConfig;
  flows: SellerFlowsConfig;
  faqs: SellerFaqItem[];
  reminders: SellerRemindersConfig;
  visualCatalog: VisualCatalogConfig;
  publishedAt: string;
}

export interface AgentConfigBundle {
  personality: SellerPersonalityConfig;
  messages: SellerMessagesConfig;
  flows: SellerFlowsConfig;
  reminders: SellerRemindersConfig;
  faqs: SellerFaqItem[];
  faqCategories?: string[];
  visualCatalog: VisualCatalogConfig;
  sellerOverview: SellerOverviewConfig;
  publishedSnapshot: AgentPublishedSnapshot | null;
}

export const DEFAULT_OFFLINE_SCHEDULE: OfflineDaySchedule[] = [
  { day: 'Lunes', active: true, start: '09:00', end: '18:00' },
  { day: 'Martes', active: true, start: '09:00', end: '18:00' },
  { day: 'Miércoles', active: true, start: '09:00', end: '18:00' },
  { day: 'Jueves', active: true, start: '09:00', end: '18:00' },
  { day: 'Viernes', active: true, start: '09:00', end: '18:00' },
  { day: 'Sábado', active: false, start: '10:00', end: '14:00' },
  { day: 'Domingo', active: false, start: '10:00', end: '14:00' },
];

export const DEFAULT_FLOW_NODES: FlowNodeItem[] = [
  {
    id: 'start',
    kind: 'custom',
    uiKind: 'start',
    title: 'Inicio',
    subtitle: 'Mensaje entrante del cliente',
    categoryBadge: 'Inicio',
    iconKind: 'flag',
    isActive: true,
    active: true,
    accessibleFromAnywhere: false,
    prompt: 'Cada conversación entrante desde WhatsApp o canales conectados inicia aquí.',
    stepsInstructions: '',
    additionalInstructions: '',
    sendMode: 'texto',
    dataSlots: [],
    mediaItems: [],
    messages: [],
    x: 340,
    y: 24,
    position: { x: 340, y: 24 },
  },
  {
    id: 'saludo',
    kind: 'saludo',
    uiKind: 'greeting',
    title: 'Saludo',
    subtitle: 'Bienvenida inicial al cliente',
    categoryBadge: 'Entrada',
    iconKind: 'flag',
    isActive: true,
    active: true,
    accessibleFromAnywhere: true,
    prompt:
      'Saluda al cliente de forma cálida, menciona tu nombre y pregunta brevemente en qué puedes ayudarle hoy.',
    stepsInstructions: '',
    additionalInstructions: '',
    sendMode: 'texto',
    greetingSendMode: 'adapted',
    greetingFallbackMessage: 'Hola, dígame que esta buscando?',
    greetingItems: [
      {
        id: 'gmsg-saludo-0',
        kind: 'text',
        text: '¡Bienvenido/a!\nHoy estaré a cargo de tu atención.\n¿Qué producto estás buscando? ✅',
      },
    ],
    dataSlots: [],
    mediaItems: [],
    messages: [
      '¡Bienvenido/a!\nHoy estaré a cargo de tu atención.\n¿Qué producto estás buscando? ✅',
    ],
    x: 255,
    y: 112,
    position: { x: 255, y: 112 },
  },
  {
    id: 'catalogo',
    kind: 'custom',
    uiKind: 'flow',
    presetKey: 'catalogo',
    title: 'Catálogo',
    subtitle: 'Catálogo',
    categoryBadge: 'Catálogo',
    iconKind: 'bag',
    isActive: true,
    active: true,
    accessibleFromAnywhere: true,
    prompt:
      'Ayuda al cliente a encontrar y elegir productos\nEl cliente pregunta por productos, precios o catálogo',
    stepsInstructions:
      '1. Muestra los productos disponibles que coincidan con lo que busca el cliente.\n2. Indica precio real, variantes y stock.\n3. Invita a elegir el producto o preguntar detalles.',
    additionalInstructions: 'Nunca inventes productos o precios que no estén en el catálogo.',
    sendMode: 'texto_y_multimedia',
    productPresentation: {
      presentationMode: 'detalle',
      photoCaptionMode: 'nombre_precio',
      minPhotos: 1,
      maxPhotos: 5,
    },
    dataSlots: [],
    structuredSlots: [],
    askSlotsMode: 'uno_por_uno',
    mediaItems: [],
    messages: ['Estos son nuestros productos disponibles en este momento:'],
    x: 70,
    y: 310,
    position: { x: 70, y: 310 },
  },
  {
    id: 'carrito',
    kind: 'custom',
    uiKind: 'flow',
    presetKey: 'carrito',
    title: 'Carrito y Checkout',
    subtitle: 'Pedido',
    categoryBadge: 'Pedido',
    iconKind: 'cart',
    isActive: true,
    active: true,
    accessibleFromAnywhere: false,
    prompt:
      'Revisa el carrito, ajusta cantidades y aplica descuentos. Recoge datos de envío y pago, y confirma la orden.\n\nEl cliente ya eligió un producto y quiere revisar o ajustar el carrito. El cliente está listo para pagar y dar datos de envío.',
    stepsInstructions:
      '1. Confirma productos, variantes y cantidades del carrito.\n2. Recoge los datos de envío según la zona elegida y valida el método de pago.\n3. Envía el resumen del pedido antes de confirmarlo.',
    additionalInstructions: '',
    sendMode: 'texto',
    dataSlots: [],
    structuredSlots: [],
    askSlotsMode: 'uno_por_uno',
    mediaItems: [],
    messages: ['¡Perfecto! Revisemos tu pedido para coordinar envío y pago.'],
    activeCheckoutVariationId: 'var-contra-entrega',
    checkoutVariations: [
      {
        id: 'var-contra-entrega',
        name: 'Contra entrega',
        isSystem: true,
        assignedDeliveryIds: [],
        onlinePaymentEnabled: false,
        paymentTimeoutValue: 1,
        paymentTimeoutUnit: 'Horas',
        orderSummaryTemplate:
          '📋 *Resumen de tu pedido*\n{{productos}}\n🚚 Envío ({{modalidad}}): {{envio}}\n💰 *Total: {{total}}*\n\n👤 Contacto: {{contacto}}\n📍 Dirección: {{direccion}}\n💳 Pago: {{metodo_pago}}',
        responseExample:
          '1. Envía un resumen del pedido incluyendo el costo de envío y pide los datos de envío\n2. Con todos los datos completos, llama confirm_order exactamente una vez.',
      },
      {
        id: 'var-pago-adelantado',
        name: 'Pago adelantado',
        isSystem: true,
        assignedDeliveryIds: [],
        onlinePaymentEnabled: true,
        paymentTimeoutValue: 1,
        paymentTimeoutUnit: 'Horas',
        orderSummaryTemplate:
          '📋 *Resumen de tu pedido*\n{{productos}}\n🚚 Envío ({{modalidad}}): {{envio}}\n💰 *Total: {{total}}*\n\n👤 Contacto: {{contacto}}\n📍 Dirección: {{direccion}}\n💳 Pago: {{metodo_pago}}',
        responseExample: '',
      },
    ],
    orderCreationPosition: { x: 815, y: 318 },
    x: 450,
    y: 310,
    position: { x: 450, y: 310 },
  },
  {
    id: 'entrega',
    kind: 'custom',
    uiKind: 'flow',
    presetKey: 'entrega',
    title: 'Entrega/flete',
    subtitle: 'Entrega',
    categoryBadge: 'Entrega',
    iconKind: 'truck',
    isActive: true,
    active: true,
    accessibleFromAnywhere: true,
    prompt:
      'Recolectar los datos de entrega según la configuración de Envíos y plazos y definir el flete antes de crear el pedido.',
    stepsInstructions:
      'Pregunta solo los datos de entrega configurados en los tipos de envío de la zona del cliente (ej.: ciudad, distrito, dirección exacta, referencia o agencia según corresponda).\n\nInforma el valor y el plazo de entrega configurados para la zona.\n\nAvanza solo cuando los datos de entrega estén recolectados.',
    additionalInstructions: 'Usa siempre las zonas activas configuradas en Envíos y plazos.',
    sendMode: 'texto',
    dataSlots: [
      { id: 'slot-entrega-0', name: 'Distrito o ciudad', type: 'text', required: false },
      { id: 'slot-entrega-1', name: 'Dirección de entrega', type: 'text', required: false },
    ],
    structuredSlots: [
      {
        id: 'slot-entrega-0',
        name: 'Distrito o ciudad',
        type: 'Texto',
        required: false,
        description: '',
      },
      {
        id: 'slot-entrega-1',
        name: 'Dirección de entrega',
        type: 'Texto',
        required: false,
        description: '',
      },
    ],
    askSlotsMode: 'uno_por_uno',
    mediaItems: [],
    messages: ['¿A qué distrito o ciudad deseas recibir tu pedido para calcular el costo y plazo?'],
    x: 70,
    y: 555,
    position: { x: 70, y: 555 },
  },
  {
    id: 'confirmacion',
    kind: 'custom',
    uiKind: 'flow',
    presetKey: 'confirmacion',
    title: 'Confirmación',
    subtitle: 'Cobro',
    categoryBadge: 'Cobro',
    iconKind: 'check',
    isActive: true,
    active: true,
    accessibleFromAnywhere: false,
    prompt:
      'Confirma que la orden fue creada y entrega datos de seguimiento\n\nLa orden fue creada correctamente en el sistema',
    stepsInstructions:
      '1. Confirma el código de pedido generado.\n2. Indica los siguientes pasos de pago o despacho.\n3. Agradece la compra.',
    additionalInstructions: '',
    sendMode: 'texto',
    dataSlots: [],
    mediaItems: [],
    messages: ['¡Tu pedido fue confirmado! Te compartimos los detalles para tu seguimiento.'],
    x: 450,
    y: 555,
    position: { x: 450, y: 555 },
  },
  {
    id: 'despedida',
    kind: 'custom',
    uiKind: 'flow',
    presetKey: 'despedida',
    title: 'Despedida',
    subtitle: 'Cierre',
    categoryBadge: 'Cierre',
    iconKind: 'close',
    isActive: true,
    active: true,
    accessibleFromAnywhere: false,
    prompt: 'Cierra la conversación de forma cálida\n\nEl cliente indica que la conversación está terminando',
    stepsInstructions: '',
    additionalInstructions: 'No envíes mensajes largos si el cliente ya se despidió.',
    sendMode: 'texto',
    dataSlots: [],
    mediaItems: [],
    messages: ['¡Muchas gracias por escribirnos! Quedamos atentos para cuando necesites algo más.'],
    x: 70,
    y: 800,
    position: { x: 70, y: 800 },
  },
];

export const DEFAULT_FLOW_EDGES: FlowEdgeItem[] = [
  {
    id: 'e-start-saludo',
    source: 'start',
    target: 'saludo',
    from: 'start',
    to: 'saludo',
    label: 'Inicio de conversación',
    condition: 'Inicio de conversación',
    description: '',
    conditionType: 'ai_conversation',
    uiConditionType: 'ai_conversation',
    isActive: true,
  },
  {
    id: 'e-saludo-catalogo',
    source: 'saludo',
    target: 'catalogo',
    from: 'saludo',
    to: 'catalogo',
    label: 'El cliente pregunta por productos, precios o catálogo',
    condition: 'El cliente pregunta por productos, precios o catálogo',
    description: '',
    conditionType: 'ai_conversation',
    uiConditionType: 'ai_conversation',
    isActive: true,
  },
  {
    id: 'e-catalogo-carrito',
    source: 'catalogo',
    target: 'carrito',
    from: 'catalogo',
    to: 'carrito',
    label: 'El cliente ya eligió un producto o quiere finalizar su pedido',
    condition: 'El cliente ya eligió un producto o quiere finalizar su pedido',
    description: '',
    conditionType: 'ai_conversation',
    uiConditionType: 'ai_conversation',
    isActive: true,
  },
  {
    id: 'e-carrito-entrega',
    source: 'carrito',
    target: 'entrega',
    from: 'carrito',
    to: 'entrega',
    label: 'El cliente ya dio los datos que pide este paso.',
    condition: 'El cliente ya dio los datos que pide este paso.',
    description: '',
    conditionType: 'ai_conversation',
    uiConditionType: 'ai_conversation',
    autoSkipMatch: 'all',
    autoSkipRules: [],
    isActive: true,
  },
  {
    id: 'e-entrega-confirmacion',
    source: 'entrega',
    target: 'confirmacion',
    from: 'entrega',
    to: 'confirmacion',
    label: 'El cliente ya dio los datos que pide este paso.',
    condition: 'El cliente ya dio los datos que pide este paso.',
    description: '',
    conditionType: 'ai_conversation',
    uiConditionType: 'ai_conversation',
    autoSkipMatch: 'all',
    autoSkipRules: [{ id: 'askip-entrega-confirmacion', kind: 'required_fields_filled' }],
    isActive: true,
  },
  {
    id: 'e-confirmacion-despedida',
    source: 'confirmacion',
    target: 'despedida',
    from: 'confirmacion',
    to: 'despedida',
    label: 'El cliente ya dio los datos que pide este paso.',
    condition: 'El cliente ya dio los datos que pide este paso.',
    description: '',
    conditionType: 'ai_conversation',
    uiConditionType: 'ai_conversation',
    autoSkipMatch: 'all',
    autoSkipRules: [{ id: 'askip-confirmacion-despedida', kind: 'required_fields_filled' }],
    isActive: true,
  },
];

export function buildDefaultStoreVisualCatalogItem(
  storeSlug?: string,
  primaryUrl?: string
): VisualCatalogItem | null {
  const cleanSlug = String(storeSlug || '').trim();
  if (!cleanSlug || cleanSlug.toLowerCase() === 'default') return null;
  const publicUrl =
    String(primaryUrl || '').trim() || `https://lidini.com/${encodeURIComponent(cleanSlug)}`;
  return {
    id: 'vc-default-store-link',
    title: publicUrl,
    type: 'link',
    url: publicUrl,
    category: 'Catálogo',
    description: 'Míralo aquí',
  };
}

export function createDefaultAgentConfigBundle(
  storeName = 'Tu Tienda',
  storeSlug?: string
): AgentConfigBundle {
  const personality: SellerPersonalityConfig = {
    sellerName: 'Asistente',
    gender: 'neutro',
    tone: 'amigable',
    responseLength: 'medio',
    emojiUsage: 'moderado',
    persuasionLevel: 70,
    useCustomerName: true,
    avoidRobotPhrases: true,
    customInstructions: '',
    generalInstructions: DEFAULT_GENERAL_SELLER_INSTRUCTIONS,
  };

  const messages: SellerMessagesConfig = {
    handoffSituations:
      'Cuando el cliente pida hablar con un humano, envíe comprobante para validar, consulte por un reembolso, reclamo o compra mayorista especial.',
    pauseOnTransfer: true,
    transferMessage:
      'Te paso con una persona de nuestro equipo para atenderte mejor en un momento.',
    onlinePaymentInstructions: DEFAULT_ONLINE_PAYMENT_INSTRUCTIONS,
    offlineEnabled: false,
    offlineMode: 'business_hours',
    offlineSchedule: DEFAULT_OFFLINE_SCHEDULE.map((d) => ({ ...d })),
    offlineMessage:
      'Hola 👋 Gracias por escribirnos. En este momento estamos fuera de horario de atención, pero te responderemos apenas volvamos.',
    antiSpamEnabled: true,
    groupingDelaySeconds: 1.8,
    maxMessagesBeforeGrouping: 5,
    mediaInstructions: { ...DEFAULT_MEDIA_INSTRUCTIONS },
  };

  const flows: SellerFlowsConfig = {
    canvasMode: 'flujo',
    mode: 'flujo',
    copilotAutoApply: false,
    copilotAutoApplyExpiresAt: null,
    nodes: JSON.parse(JSON.stringify(DEFAULT_FLOW_NODES)).map((n: FlowNodeItem) =>
      n.id === 'saludo'
        ? {
            ...n,
            prompt: `Eres asistente de ${storeName}. Saluda al cliente de forma cálida, menciona tu nombre y pregunta brevemente en qué puedes ayudarle hoy.`,
          }
        : n
    ),
    edges: JSON.parse(JSON.stringify(DEFAULT_FLOW_EDGES)),
  };

  const reminders: SellerRemindersConfig = {
    enabled: false,
    maxRemindersPerConversation: 2,
    quietHoursEnabled: true,
    quietHoursStart: '22:00',
    quietHoursEnd: '08:00',
    rules: [
      {
        id: 'rem-abandoned-1',
        label: 'Seguimiento amable si dejó su consulta abierta',
        delayMinutes: 120,
        enabled: true,
        message:
          'Hola 👋 ¿Pudiste revisar las opciones que te compartí? Avísame si deseas que te ayude a cerrar tu pedido.',
      },
      {
        id: 'rem-checkout-2',
        label: 'Recordatorio antes de perder reserva de carrito',
        delayMinutes: 1440,
        enabled: false,
        message:
          '¡Hola! Aún tenemos disponibilidad de los productos que consultaste. ¿Te gustaría confirmar tu compra hoy?',
      },
    ],
  };

  const faqs: SellerFaqItem[] = [];
  const defaultStoreCatalogItem = buildDefaultStoreVisualCatalogItem(storeSlug);
  const visualCatalog: VisualCatalogConfig = {
    draftItems: defaultStoreCatalogItem
      ? [{ ...defaultStoreCatalogItem, status: 'draft' }]
      : [],
    publishedItems: defaultStoreCatalogItem
      ? [{ ...defaultStoreCatalogItem, status: 'published' }]
      : [],
    customized: false,
  };

  const sellerOverview: SellerOverviewConfig = {
    isActive: true,
    hasPublishedOnce: false,
    hasUnsavedDraftChanges: false,
    connectedWhatsAppNumber: '',
    lastPublishedAt: '',
  };

  return {
    personality,
    messages,
    flows,
    reminders,
    faqs,
    visualCatalog,
    sellerOverview,
    publishedSnapshot: null,
  };
}

function sanitizeMediaInstructions(raw: unknown): SellerMediaInstructionsConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const cleanText = (val: unknown, fallback: string, maxLen: number): string => {
    if (typeof val !== 'string') return fallback;
    const trimmed = val.trim().slice(0, maxLen);
    return trimmed || fallback;
  };
  return {
    imageAndVideoInstruction: cleanText(
      obj.imageAndVideoInstruction,
      DEFAULT_MEDIA_INSTRUCTIONS.imageAndVideoInstruction,
      1500
    ),
    stickerInstruction: cleanText(
      obj.stickerInstruction,
      DEFAULT_MEDIA_INSTRUCTIONS.stickerInstruction,
      600
    ),
    audioInstruction: cleanText(
      obj.audioInstruction,
      DEFAULT_MEDIA_INSTRUCTIONS.audioInstruction,
      1000
    ),
    audioSilenceToken: cleanText(
      obj.audioSilenceToken,
      DEFAULT_MEDIA_INSTRUCTIONS.audioSilenceToken,
      64
    ),
  };
}

export function sanitizeAgentConfigBundle(
  raw: unknown,
  storeName = 'Tu Tienda',
  storeSlug?: string
): AgentConfigBundle {
  const def = createDefaultAgentConfigBundle(storeName, storeSlug);
  if (!raw || typeof raw !== 'object') return def;
  const obj = raw as Record<string, any>;

  const personality: SellerPersonalityConfig = {
    ...def.personality,
    ...(obj.personality && typeof obj.personality === 'object' ? obj.personality : {}),
    generalInstructions:
      typeof obj.personality?.generalInstructions === 'string'
        ? obj.personality.generalInstructions
        : def.personality.generalInstructions,
    persuasionLevel:
      typeof obj.personality?.persuasionLevel === 'number'
        ? Math.min(100, Math.max(0, Math.round(obj.personality.persuasionLevel)))
        : def.personality.persuasionLevel,
  };

  const normalizeHandoffList = (rawList: unknown): string[] | undefined => {
    if (!Array.isArray(rawList)) return undefined;
    const cleaned = rawList
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .slice(0, 40);
    return cleaned;
  };

  const normalizedDraftHandoffList = normalizeHandoffList(obj.messages?.handoffSituationsList);
  const messages: SellerMessagesConfig = {
    ...def.messages,
    ...(obj.messages && typeof obj.messages === 'object' ? obj.messages : {}),
    ...(normalizedDraftHandoffList !== undefined ? { handoffSituationsList: normalizedDraftHandoffList } : {}),
    onlinePaymentInstructions:
      typeof obj.messages?.onlinePaymentInstructions === 'string'
        ? obj.messages.onlinePaymentInstructions.slice(0, 1200)
        : def.messages.onlinePaymentInstructions,
    offlineSchedule:
      Array.isArray(obj.messages?.offlineSchedule) && obj.messages.offlineSchedule.length > 0
        ? obj.messages.offlineSchedule
        : def.messages.offlineSchedule,
    groupingDelaySeconds:
      typeof obj.messages?.groupingDelaySeconds === 'number'
        ? Math.min(30, Math.max(0, Math.round(obj.messages.groupingDelaySeconds * 10) / 10))
        : def.messages.groupingDelaySeconds,
    maxMessagesBeforeGrouping:
      typeof obj.messages?.maxMessagesBeforeGrouping === 'number'
        ? Math.min(20, Math.max(1, Math.round(obj.messages.maxMessagesBeforeGrouping)))
        : def.messages.maxMessagesBeforeGrouping,
    mediaInstructions: sanitizeMediaInstructions(obj.messages?.mediaInstructions),
  };

  const rawMode =
    obj.flows?.mode === 'copiloto' || obj.flows?.mode === 'chat' || obj.flows?.mode === 'flujo'
      ? obj.flows.mode
      : obj.flows?.canvasMode === 'chat'
        ? 'chat'
        : obj.flows?.canvasMode === 'copiloto'
          ? 'copiloto'
          : 'flujo';
  const rawExpiresAt =
    typeof obj.flows?.copilotAutoApplyExpiresAt === 'string' &&
    !Number.isNaN(Date.parse(obj.flows.copilotAutoApplyExpiresAt))
      ? obj.flows.copilotAutoApplyExpiresAt
      : null;
  const isAutoApplyExpired =
    rawExpiresAt !== null && Date.parse(rawExpiresAt) <= Date.now();
  const effectiveCopilotAutoApply = isAutoApplyExpired
    ? false
    : Boolean(obj.flows?.copilotAutoApply);

  const flows: SellerFlowsConfig = {
    canvasMode:
      obj.flows?.canvasMode === 'chat' ||
      obj.flows?.canvasMode === 'flujo' ||
      obj.flows?.canvasMode === 'copiloto' ||
      obj.flows?.canvasMode === 'canvas'
        ? obj.flows.canvasMode
        : rawMode,
    mode: rawMode,
    copilotAutoApply: effectiveCopilotAutoApply,
    copilotAutoApplyExpiresAt: effectiveCopilotAutoApply ? rawExpiresAt : null,
    ...(typeof obj.flows?.textRulesOverride === 'string'
      ? { textRulesOverride: obj.flows.textRulesOverride }
      : obj.flows?.textRulesOverride === null
        ? { textRulesOverride: null }
        : {}),
    nodes:
      Array.isArray(obj.flows?.nodes) && obj.flows.nodes.length > 0
        ? obj.flows.nodes
        : def.flows.nodes,
    edges:
      Array.isArray(obj.flows?.edges)
        ? obj.flows.edges
        : def.flows.edges,
    ...(obj.flows?.lastPublishedAt ? { lastPublishedAt: String(obj.flows.lastPublishedAt) } : {}),
  };

  const normalizeReminderRule = (r: any, idx: number): SellerReminderRule => {
    const isLockedSecond = r?.id === 'rem-frio-second' || r?.id === 'rem-tibio-second';
    return {
      id: String(r?.id || `rem-rule-${idx}`),
      label: String(r?.label || 'Recordatorio'),
      delayMinutes:
        typeof r?.delayMinutes === 'number' && Number.isFinite(r.delayMinutes)
          ? Math.max(1, Math.round(r.delayMinutes))
          : 120,
      enabled: isLockedSecond ? false : Boolean(r?.enabled),
      message: typeof r?.message === 'string' ? r.message : '',
      ...(r?.temperature === 'frio' || r?.temperature === 'tibio' || r?.temperature === 'caliente'
        ? { temperature: r.temperature }
        : {}),
      ...(r?.stepKey === 'first' || r?.stepKey === 'second' ? { stepKey: r.stepKey } : {}),
      ...(typeof r?.sellerWrites === 'boolean' ? { sellerWrites: r.sellerWrites } : {}),
      ...(typeof r?.writingStyle === 'string' ? { writingStyle: r.writingStyle } : {}),
      ...(typeof r?.fixedMessage === 'string' ? { fixedMessage: r.fixedMessage } : {}),
      ...(r?.sendCases && typeof r.sendCases === 'object'
        ? {
            sendCases: {
              noPago: Boolean(r.sendCases.noPago),
              hizoPregunta: Boolean(r.sendCases.hizoPregunta),
              mostroInteres: Boolean(r.sendCases.mostroInteres),
              loVaAPensar: Boolean(r.sendCases.loVaAPensar),
            },
          }
        : {}),
      ...(Array.isArray(r?.customRules)
        ? {
            customRules: r.customRules
              .filter((cr: any) => cr && (cr.when || cr.whatToDo))
              .slice(0, 3)
              .map((cr: any, crIdx: number) => ({
                id: String(cr.id || `rule-${crIdx}`),
                when: String(cr.when || '').trim(),
                whatToDo: String(cr.whatToDo || '').trim(),
              })),
          }
        : {}),
      ...(typeof r?.attachmentName === 'string' && r.attachmentName.trim()
        ? { attachmentName: r.attachmentName.trim() }
        : {}),
      ...(typeof r?.attachmentUrl === 'string' &&
      r.attachmentUrl.trim() &&
      !r.attachmentUrl.trim().startsWith('blob:') &&
      !r.attachmentUrl.trim().startsWith('data:')
        ? { attachmentUrl: r.attachmentUrl.trim() }
        : {}),
    };
  };

  const sanitizeStep = (step: any, forceDisabled = false): any => {
    if (!step || typeof step !== 'object') return step;
    const rawUrl = typeof step.attachmentUrl === 'string' ? step.attachmentUrl.trim() : '';
    const safeUrl =
      rawUrl && !rawUrl.startsWith('blob:') && !rawUrl.startsWith('data:') ? rawUrl : undefined;
    return {
      ...step,
      ...(forceDisabled ? { enabled: false } : {}),
      ...(safeUrl ? { attachmentUrl: safeUrl } : { attachmentUrl: undefined }),
    };
  };

  const rawRemSteps = obj.reminders?.steps;
  const sanitizedSteps: SellerRemindersSteps | undefined =
    rawRemSteps && typeof rawRemSteps === 'object'
      ? {
          frio: {
            first: sanitizeStep(rawRemSteps.frio?.first),
            second: sanitizeStep(rawRemSteps.frio?.second, true),
          },
          tibio: {
            first: sanitizeStep(rawRemSteps.tibio?.first),
            second: sanitizeStep(rawRemSteps.tibio?.second, true),
          },
          caliente: {
            first: sanitizeStep(rawRemSteps.caliente?.first),
            second: sanitizeStep(rawRemSteps.caliente?.second),
          },
        }
      : undefined;

  const reminders: SellerRemindersConfig = {
    ...def.reminders,
    ...(obj.reminders && typeof obj.reminders === 'object' ? obj.reminders : {}),
    maxRemindersPerConversation:
      typeof obj.reminders?.maxRemindersPerConversation === 'number'
        ? Math.min(5, Math.max(1, Math.round(obj.reminders.maxRemindersPerConversation)))
        : def.reminders.maxRemindersPerConversation,
    rules: (
      Array.isArray(obj.reminders?.rules) && obj.reminders.rules.length > 0
        ? obj.reminders.rules
        : def.reminders.rules
    ).map(normalizeReminderRule),
    ...(obj.reminders?.activeTemp === 'frio' ||
    obj.reminders?.activeTemp === 'tibio' ||
    obj.reminders?.activeTemp === 'caliente'
      ? { activeTemp: obj.reminders.activeTemp }
      : {}),
    ...(sanitizedSteps ? { steps: sanitizedSteps } : {}),
  };

  const sanitizeFaqList = (list: unknown): SellerFaqItem[] | null => {
    if (!Array.isArray(list)) return null;
    return list
      .filter((f: any) => f && typeof f === 'object' && typeof f.question === 'string')
      .map((f: any, idx: number): SellerFaqItem => {
        const rawStatus =
          f.status === 'activo' || f.status === 'pausado' || f.status === 'borrador'
            ? (f.status as FaqStatus)
            : undefined;
        const isActive = rawStatus ? rawStatus === 'activo' : f.isActive !== false;
        const status: FaqStatus = rawStatus || (isActive ? 'activo' : 'pausado');
        const tags: string[] | undefined = Array.isArray(f.tags)
          ? Array.from(
              new Set<string>(
                f.tags
                  .map((t: any) => String(t || '').trim())
                  .filter((t: string) => Boolean(t))
                  .slice(0, 20)
              )
            )
          : undefined;
        const mediaType =
          f.mediaType === 'image' ||
          f.mediaType === 'video' ||
          f.mediaType === 'audio' ||
          f.mediaType === 'pdf'
            ? (f.mediaType as FaqMediaType)
            : undefined;
        return {
          id: String(f.id || `faq-${idx}`),
          question: String(f.question || '').trim(),
          answer: String(f.answer || '').trim(),
          category: String(f.category || 'Otros').trim() || 'Otros',
          isActive,
          status,
          ...(tags && tags.length > 0 ? { tags } : {}),
          updatedAt: String(f.updatedAt || ''),
          ...(typeof f.mediaLabel === 'string' && f.mediaLabel.trim()
            ? { mediaLabel: f.mediaLabel.trim() }
            : {}),
          ...(typeof f.mediaUrl === 'string' && f.mediaUrl.trim()
            ? { mediaUrl: f.mediaUrl.trim() }
            : {}),
          ...(mediaType ? { mediaType } : {}),
          ...(f.source === 'custom' || f.source === 'auto-shipping' ? { source: f.source } : {}),
        };
      });
  };

  const faqs: SellerFaqItem[] = sanitizeFaqList(obj.faqs) ?? def.faqs;

  const sanitizeVisualCatalogList = (
    list: unknown,
    defaultStatus: 'draft' | 'published'
  ): VisualCatalogItem[] => {
    if (!Array.isArray(list)) return [];
    return list
      .filter((it: any) => it && typeof it === 'object' && typeof it.url === 'string' && it.url.trim())
      .map((it: any, idx: number): VisualCatalogItem => {
        const type: 'pdf' | 'image' | 'link' =
          it.type === 'pdf' || it.type === 'image' ? it.type : 'link';
        const desc = typeof it.description === 'string' ? it.description.trim() : '';
        const size = typeof (it.sizeLabel || it.fileSizeLabel) === 'string'
          ? String(it.sizeLabel || it.fileSizeLabel).trim()
          : '';
        return {
          id: String(it.id || `vc-${idx}`),
          title: String(it.title || it.url || 'Catálogo').trim(),
          type,
          url: String(it.url).trim(),
          category: String(it.category || 'Catálogo').trim() || 'Catálogo',
          ...(desc ? { description: desc } : {}),
          ...(size ? { sizeLabel: size, fileSizeLabel: size } : {}),
          status: it.status === 'published' || it.status === 'draft' ? it.status : defaultStatus,
          ...(typeof it.updatedAt === 'string' && it.updatedAt ? { updatedAt: it.updatedAt } : {}),
        };
      });
  };

  const rawDraftCatalog = sanitizeVisualCatalogList(obj.visualCatalog?.draftItems, 'draft');
  const rawPublishedCatalog = sanitizeVisualCatalogList(obj.visualCatalog?.publishedItems, 'published');
  const explicitCatalogCustomized =
    typeof obj.visualCatalog?.customized === 'boolean' ? obj.visualCatalog.customized : undefined;
  const hasAnyCatalogItems = rawDraftCatalog.length > 0 || rawPublishedCatalog.length > 0;
  const isCatalogCustomized = explicitCatalogCustomized ?? hasAnyCatalogItems;

  const visualCatalog: VisualCatalogConfig =
    !isCatalogCustomized && !hasAnyCatalogItems && def.visualCatalog.draftItems.length > 0
      ? {
          draftItems: def.visualCatalog.draftItems.map((it) => ({ ...it })),
          publishedItems: def.visualCatalog.publishedItems.map((it) => ({ ...it })),
          customized: false,
          ...(obj.visualCatalog?.lastPublishedAt
            ? { lastPublishedAt: String(obj.visualCatalog.lastPublishedAt) }
            : {}),
        }
      : {
          draftItems: rawDraftCatalog,
          publishedItems: rawPublishedCatalog,
          ...(explicitCatalogCustomized !== undefined
            ? { customized: explicitCatalogCustomized }
            : hasAnyCatalogItems
              ? { customized: true }
              : {}),
          ...(obj.visualCatalog?.lastPublishedAt
            ? { lastPublishedAt: String(obj.visualCatalog.lastPublishedAt) }
            : {}),
        };

  const sellerOverview: SellerOverviewConfig = {
    ...def.sellerOverview,
    ...(obj.sellerOverview && typeof obj.sellerOverview === 'object' ? obj.sellerOverview : {}),
  };

  let publishedSnapshot: AgentPublishedSnapshot | null = null;
  if (obj.publishedSnapshot && typeof obj.publishedSnapshot === 'object') {
    const ps = obj.publishedSnapshot as Record<string, any>;
    const psRemRaw = ps.reminders && typeof ps.reminders === 'object' ? ps.reminders : {};
    const psRawRemSteps = psRemRaw.steps;
    const psSanitizedSteps: SellerRemindersSteps | undefined =
      psRawRemSteps && typeof psRawRemSteps === 'object'
        ? {
            frio: {
              first: sanitizeStep(psRawRemSteps.frio?.first),
              second: sanitizeStep(psRawRemSteps.frio?.second, true),
            },
            tibio: {
              first: sanitizeStep(psRawRemSteps.tibio?.first),
              second: sanitizeStep(psRawRemSteps.tibio?.second, true),
            },
            caliente: {
              first: sanitizeStep(psRawRemSteps.caliente?.first),
              second: sanitizeStep(psRawRemSteps.caliente?.second),
            },
          }
        : undefined;
    const psFlowsRaw = ps.flows && typeof ps.flows === 'object' ? ps.flows : {};
    const psMode =
      psFlowsRaw.mode === 'copiloto' || psFlowsRaw.mode === 'chat' || psFlowsRaw.mode === 'flujo'
        ? psFlowsRaw.mode
        : psFlowsRaw.canvasMode === 'chat'
          ? 'chat'
          : psFlowsRaw.canvasMode === 'copiloto'
            ? 'copiloto'
            : 'flujo';
    publishedSnapshot = {
      personality: {
        ...def.personality,
        ...(ps.personality && typeof ps.personality === 'object' ? ps.personality : {}),
        generalInstructions:
          typeof ps.personality?.generalInstructions === 'string'
            ? ps.personality.generalInstructions
            : def.personality.generalInstructions,
        persuasionLevel:
          typeof ps.personality?.persuasionLevel === 'number'
            ? Math.min(100, Math.max(0, Math.round(ps.personality.persuasionLevel)))
            : def.personality.persuasionLevel,
      },
      messages: {
        ...def.messages,
        ...(ps.messages && typeof ps.messages === 'object' ? ps.messages : {}),
        ...(normalizeHandoffList(ps.messages?.handoffSituationsList) !== undefined
          ? { handoffSituationsList: normalizeHandoffList(ps.messages?.handoffSituationsList) }
          : {}),
        onlinePaymentInstructions:
          typeof ps.messages?.onlinePaymentInstructions === 'string'
            ? ps.messages.onlinePaymentInstructions.slice(0, 1200)
            : def.messages.onlinePaymentInstructions,
        offlineSchedule:
          Array.isArray(ps.messages?.offlineSchedule) && ps.messages.offlineSchedule.length > 0
            ? ps.messages.offlineSchedule
            : def.messages.offlineSchedule,
        mediaInstructions: sanitizeMediaInstructions(ps.messages?.mediaInstructions),
      },
      flows: {
        canvasMode:
          psFlowsRaw.canvasMode === 'chat' ||
          psFlowsRaw.canvasMode === 'flujo' ||
          psFlowsRaw.canvasMode === 'copiloto' ||
          psFlowsRaw.canvasMode === 'canvas'
            ? psFlowsRaw.canvasMode
            : psMode,
        mode: psMode,
        ...(typeof psFlowsRaw.textRulesOverride === 'string'
          ? { textRulesOverride: psFlowsRaw.textRulesOverride }
          : psFlowsRaw.textRulesOverride === null
            ? { textRulesOverride: null }
            : {}),
        nodes:
          Array.isArray(psFlowsRaw.nodes) && psFlowsRaw.nodes.length > 0
            ? psFlowsRaw.nodes
            : def.flows.nodes,
        edges: Array.isArray(psFlowsRaw.edges) ? psFlowsRaw.edges : def.flows.edges,
        ...(psFlowsRaw.lastPublishedAt ? { lastPublishedAt: String(psFlowsRaw.lastPublishedAt) } : {}),
      },
      faqs: sanitizeFaqList(ps.faqs) ?? def.faqs,
      reminders: {
        ...def.reminders,
        ...psRemRaw,
        maxRemindersPerConversation:
          typeof psRemRaw.maxRemindersPerConversation === 'number'
            ? Math.min(5, Math.max(1, Math.round(psRemRaw.maxRemindersPerConversation)))
            : def.reminders.maxRemindersPerConversation,
        rules: (
          Array.isArray(psRemRaw.rules) && psRemRaw.rules.length > 0
            ? psRemRaw.rules
            : def.reminders.rules
        ).map(normalizeReminderRule),
        ...(psSanitizedSteps ? { steps: psSanitizedSteps } : {}),
      },
      visualCatalog: (() => {
        const psDraft = sanitizeVisualCatalogList(ps.visualCatalog?.draftItems, 'draft');
        const psPublished = sanitizeVisualCatalogList(ps.visualCatalog?.publishedItems, 'published');
        const psExplicitCustomized =
          typeof ps.visualCatalog?.customized === 'boolean'
            ? ps.visualCatalog.customized
            : undefined;
        const psHasItems = psDraft.length > 0 || psPublished.length > 0;
        const psCustomized =
          psExplicitCustomized ?? (psHasItems || visualCatalog.customized === true);
        if (!psCustomized && !psHasItems && def.visualCatalog.draftItems.length > 0) {
          return {
            draftItems: def.visualCatalog.draftItems.map((it) => ({ ...it })),
            publishedItems: def.visualCatalog.publishedItems.map((it) => ({ ...it })),
            customized: false,
            ...(ps.visualCatalog?.lastPublishedAt
              ? { lastPublishedAt: String(ps.visualCatalog.lastPublishedAt) }
              : {}),
          };
        }
        return {
          draftItems: psDraft,
          publishedItems: psPublished,
          ...(psExplicitCustomized !== undefined
            ? { customized: psExplicitCustomized }
            : psHasItems
              ? { customized: true }
              : {}),
          ...(ps.visualCatalog?.lastPublishedAt
            ? { lastPublishedAt: String(ps.visualCatalog.lastPublishedAt) }
            : {}),
        };
      })(),
      publishedAt: String(ps.publishedAt || obj.lastPublishedAt || ''),
    };
  }

  const faqCategories: string[] | undefined = Array.isArray(obj.faqCategories)
    ? Array.from(
        new Set<string>(
          obj.faqCategories
            .map((c: any) => String(c || '').trim().slice(0, 60))
            .filter((c: string) => Boolean(c))
        )
      ).slice(0, 40)
    : undefined;

  return {
    personality,
    messages,
    flows,
    reminders,
    faqs,
    ...(faqCategories ? { faqCategories } : {}),
    visualCatalog,
    sellerOverview,
    publishedSnapshot,
  };
}

export function buildPublishedSnapshotFromBundle(
  bundle: AgentConfigBundle,
  publishedAt: string
): AgentPublishedSnapshot {
  return {
    personality: JSON.parse(JSON.stringify({ ...bundle.personality, lastPublishedAt: publishedAt })),
    messages: JSON.parse(JSON.stringify({ ...bundle.messages, lastPublishedAt: publishedAt })),
    flows: JSON.parse(JSON.stringify({ ...bundle.flows, lastPublishedAt: publishedAt })),
    faqs: JSON.parse(JSON.stringify(bundle.faqs)),
    reminders: JSON.parse(JSON.stringify({ ...bundle.reminders, lastPublishedAt: publishedAt })),
    visualCatalog: JSON.parse(
      JSON.stringify({
        draftItems: bundle.visualCatalog.draftItems,
        publishedItems: (bundle.visualCatalog.draftItems || []).map((it) => ({
          ...it,
          status: 'published' as const,
        })),
        ...(typeof bundle.visualCatalog.customized === 'boolean'
          ? { customized: bundle.visualCatalog.customized }
          : {}),
        lastPublishedAt: publishedAt,
      })
    ),
    publishedAt,
  };
}

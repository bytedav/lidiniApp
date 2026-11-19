// Persistent workspace configuration service for Seller AI, Business Settings,
// Integrations, Channels, and Metrics Dashboard customization.

export type VoiceTonePreset = 'amigable' | 'profesional' | 'sofisticado' | 'directo';
export type ResponseLengthPreset = 'corto' | 'medio' | 'largo';
export type EmojiUsagePreset = 'moderado' | 'minimo' | 'expresivo';

export interface SellerPersonalityConfig {
  sellerName: string;
  gender: 'Femenino' | 'Masculino' | 'Neutro';
  tone: VoiceTonePreset;
  responseLength: ResponseLengthPreset;
  emojiUsage: EmojiUsagePreset;
  persuasionLevel: 'consultivo' | 'equilibrado' | 'directo';
  useCustomerName: boolean;
  avoidRobotPhrases: boolean;
  customInstructions: string;
  lastPublishedAt?: string;
}

export interface OfflineDayRule {
  day: string;
  enabled: boolean;
  from: string;
  to: string;
}

export interface SellerMessagesConfig {
  handoffSituations: string[];
  pauseOnTransfer: boolean;
  transferMessage: string;
  offlineEnabled: boolean;
  offlineMode: 'business_hours' | 'custom';
  offlineSchedule: OfflineDayRule[];
  offlineMessage: string;
  antiSpamEnabled: boolean;
  groupingDelaySeconds: number;
  lastPublishedAt?: string;
}

export type FlowCanvasMode = 'copiloto' | 'chat' | 'flujo';

export type FlowIconKind = 'sparkle' | 'bag' | 'flag' | 'handoff' | 'cart' | 'truck' | 'check' | 'close';

export interface FlowNodeItem {
  id: string;
  kind: 'start' | 'greeting' | 'flow' | 'handoff';
  title: string;
  subtitle: string;
  categoryBadge?: string;
  iconKind?: FlowIconKind;
  accessibleFromAnywhere?: boolean;
  prompt: string;
  stepsInstructions?: string;
  additionalInstructions?: string;
  active: boolean;
  x: number;
  y: number;
  sendMode: 'texto' | 'audio_opcional' | 'texto_y_multimedia';
  messages: string[];
  dataSlots: string[];
  mediaItems: string[];
}

export type FlowConditionType = 'ai_conversation' | 'all_instructions' | 'structured_conditions';

export interface FlowStructuredRule {
  id: string;
  field: string;
  operator: 'exists' | 'equals' | 'contains';
  value: string;
}

export interface FlowEdgeItem {
  id: string;
  from: string;
  to: string;
  condition: string;
  conditionType?: FlowConditionType;
  structuredRules?: FlowStructuredRule[];
}

export interface SellerFlowsConfig {
  mode: FlowCanvasMode;
  nodes: FlowNodeItem[];
  edges: FlowEdgeItem[];
  copilotAutoApply?: boolean;
  lastPublishedAt?: string;
}

export type ReminderTemperatureKey = 'frio' | 'tibio' | 'caliente';

export interface ReminderCustomRule {
  id: string;
  when: string;
  whatToDo: string;
}

export interface ReminderStepConfig {
  enabled: boolean;
  delayLabel: string;
  sellerWrites: boolean;
  writingStyle: string;
  fixedMessage: string;
  attachmentName?: string;
  sendCases: {
    noPago: boolean;
    hizoPregunta: boolean;
    mostroInteres: boolean;
    loVaAPensar: boolean;
  };
  customRules: ReminderCustomRule[];
}

export interface SellerRemindersConfig {
  activeTemp: ReminderTemperatureKey;
  steps: Record<
    ReminderTemperatureKey,
    {
      first: ReminderStepConfig;
      second: ReminderStepConfig;
    }
  >;
  lastPublishedAt?: string;
}

export type FaqCategory = 'Productos' | 'Horarios' | 'Envíos' | 'Pagos' | 'Devoluciones' | 'Otros';

export interface CustomFaqItem {
  id: string;
  question: string;
  answer: string;
  category: FaqCategory;
  isActive: boolean;
  mediaLabel?: string;
  updatedAt: string;
}

export interface QuickTemplateItem {
  id: string;
  shortcut: string;
  title: string;
  category: 'Ventas' | 'Pagos' | 'Envíos' | 'Seguimiento';
  content: string;
  isActive: boolean;
  updatedAt: string;
}

export interface BusinessMemberItem {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: 'Admin' | 'Usuario';
  isOwner?: boolean;
}

export interface BusinessPendingInvite {
  id: string;
  email: string;
  role: 'Admin' | 'Usuario';
  sentAt: string;
}

export interface BusinessBillingCard {
  id: string;
  brand: 'Visa' | 'Mastercard' | 'Amex';
  last4: string;
  expiry: string;
  holderName: string;
  isDefault: boolean;
}

export interface BusinessApiKeyItem {
  id: string;
  name: string;
  prefix: string;
  secretPreview: string;
  scope: 'Lectura y escritura' | 'Solo lectura' | 'Webhooks y pedidos';
  createdAt: string;
  lastUsedAt: string;
  active: boolean;
}

export interface MayaAuthorizedNumber {
  id: string;
  label: string;
  phone: string;
  permissions: 'Completo' | 'Solo consultas';
  active: boolean;
}

export interface BusinessWorkspaceConfig {
  country: string;
  currency: string;
  members: BusinessMemberItem[];
  pendingInvites: BusinessPendingInvite[];
  modules: {
    mayoristas: boolean;
    asesores: boolean;
  };
  mayaNumbers: MayaAuthorizedNumber[];
  notifications: {
    soundEnabled: boolean;
    emailNewOrder: boolean;
    emailLowStock: boolean;
    emailDailySummary: boolean;
    recipientEmails: string[];
  };
  billingCards: BusinessBillingCard[];
  apiKeys: BusinessApiKeyItem[];
}

export interface ExtraChannelState {
  connected: boolean;
  handle: string;
  autoReply: boolean;
  welcomeText: string;
  widgetColor?: string;
  domains?: string[];
  suggestedQuestions?: string[];
  buttonPosition?: 'left' | 'right';
  language?: 'es' | 'en' | 'pt';
  widgetKey?: string;
}

export interface IntegrationsWorkspaceConfig {
  connectedIds: string[];
  metaAds: {
    connected: boolean;
    adAccountId: string;
    pixelId: string;
    capiEnabled: boolean;
    attributionWindow: '7d_click' | '1d_view';
  };
  extraChannels: {
    instagram: ExtraChannelState;
    messenger: ExtraChannelState;
    tiktok: ExtraChannelState;
    telegram: ExtraChannelState;
    chatweb: ExtraChannelState;
    metaads: ExtraChannelState;
  };
}

export interface MetricsPanelConfig {
  id: string;
  name: string;
  widgetIds: string[];
}

export interface MetricsWorkspaceConfig {
  activePanelId: string;
  panels: MetricsPanelConfig[];
  granularity: 'diario' | 'semanal' | 'mensual';
  dateRange: '7d' | '30d' | 'month' | 'custom';
  customFrom: string;
  customTo: string;
  comparePrevious: boolean;
  heatmapMetric: 'actividad' | 'ventas';
}

export type VisualCatalogItemType = 'pdf' | 'image' | 'link';

export interface VisualCatalogItem {
  id: string;
  type: VisualCatalogItemType;
  title: string;
  url: string;
  description: string;
  fileSizeLabel?: string;
}

export interface VisualCatalogConfig {
  draftItems: VisualCatalogItem[];
  publishedItems: VisualCatalogItem[];
  lastPublishedAt?: string;
}

export interface CommentReplyRule {
  id: string;
  keyword: string;
  publicReply: string;
  dmMessage: string;
  active: boolean;
}

export interface CommentsModuleConfig {
  showCommentsModule: boolean;
  instagramConnected: boolean;
  instagramHandle: string;
  tiktokConnected: boolean;
  tiktokHandle: string;
  autoReplyEnabled: boolean;
  replyDelaySeconds: number;
  sendDmOnComment: boolean;
  defaultPublicReply: string;
  rules: CommentReplyRule[];
}

export interface SellerChecklistSteps {
  vendedorCreado: boolean;
  productosSubidos: boolean;
  configRevisada: boolean;
  comunidadWa: boolean;
  canalConectado: boolean;
}

export interface SellerOverviewConfig {
  checklist: SellerChecklistSteps;
  hasUnpublishedDraft: boolean;
  lastPublishedAt?: string;
}

export interface SimulatorChatMessage {
  id: string;
  sender: 'customer' | 'seller';
  text: string;
  time: string;
  attachmentLabel?: string;
  locationLabel?: string;
}

export interface SimulatorTestSession {
  id: string;
  title: string;
  updatedAt: string;
  messages: SimulatorChatMessage[];
}

export interface MayaAssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  time: string;
}

export interface MayaAssistantSession {
  id: string;
  title: string;
  dateLabel: string;
  messages: MayaAssistantMessage[];
}

export interface SimulatorWorkspaceConfig {
  testMode: 'publicado' | 'borrador';
  activeTestSessionId: string;
  testSessions: SimulatorTestSession[];
  activeMayaSessionId: string;
  mayaSessions: MayaAssistantSession[];
}

export interface PublishedAgentSnapshot {
  personality: SellerPersonalityConfig;
  messages: SellerMessagesConfig;
  flows: SellerFlowsConfig;
  publishedAt: string;
}

export interface WorkspaceConfigBundle {
  personality: SellerPersonalityConfig;
  messages: SellerMessagesConfig;
  flows: SellerFlowsConfig;
  reminders: SellerRemindersConfig;
  faqs: CustomFaqItem[];
  templates: QuickTemplateItem[];
  business: BusinessWorkspaceConfig;
  integrations: IntegrationsWorkspaceConfig;
  metrics: MetricsWorkspaceConfig;
  visualCatalog: VisualCatalogConfig;
  comments: CommentsModuleConfig;
  sellerOverview: SellerOverviewConfig;
  simulator: SimulatorWorkspaceConfig;
  publishedAgent?: PublishedAgentSnapshot;
}

export const DEFAULT_OFFLINE_SCHEDULE: OfflineDayRule[] = [
  { day: 'Lunes', enabled: true, from: '09:00', to: '20:00' },
  { day: 'Martes', enabled: true, from: '09:00', to: '20:00' },
  { day: 'Miércoles', enabled: true, from: '09:00', to: '20:00' },
  { day: 'Jueves', enabled: true, from: '09:00', to: '20:00' },
  { day: 'Viernes', enabled: true, from: '09:00', to: '20:00' },
  { day: 'Sábado', enabled: true, from: '10:00', to: '18:00' },
  { day: 'Domingo', enabled: false, from: '10:00', to: '14:00' },
];

export const PREARMADO_FLOW_PRESETS: Array<{
  key: string;
  title: string;
  subtitle: string;
  categoryBadge: string;
  iconKind: FlowIconKind;
  accessibleFromAnywhere: boolean;
  prompt: string;
  stepsInstructions: string;
  additionalInstructions: string;
  messages: string[];
  dataSlots: string[];
  defaultCondition: string;
}> = [
  {
    key: 'confirmacion',
    title: 'Confirmación',
    subtitle: 'Flujo',
    categoryBadge: 'Flujo',
    iconKind: 'check',
    accessibleFromAnywhere: false,
    prompt: 'Resume productos, cantidades, monto total, método de pago y dirección para que el cliente confirme su pedido antes de cerrarlo.',
    stepsInstructions:
      '1. Repite brevemente los productos seleccionados y el total.\n2. Confirma el distrito o dirección de entrega.\n3. Solicita confirmación final para registrar el pedido.',
    additionalInstructions: 'Si el cliente desea cambiar algo, vuelve amablemente al paso anterior sin perder el carrito.',
    messages: ['Aquí tienes el resumen de tu pedido. ¿Confirmamos con estos datos para procesarlo?'],
    dataSlots: ['Confirmación del cliente', 'Método de pago'],
    defaultCondition: 'Si · El cliente ya eligió sus productos y dio sus datos de entrega',
  },
  {
    key: 'carrito',
    title: 'Carrito y Checkout',
    subtitle: 'Flujo',
    categoryBadge: 'Catálogo',
    iconKind: 'cart',
    accessibleFromAnywhere: true,
    prompt: 'Ayuda al cliente a armar su pedido, confirmar cantidades y pasar al pago sin fricción.',
    stepsInstructions:
      '1. Confirma el producto y cantidad deseada.\n2. Calcula el subtotal y pregunta por método de pago.\n3. Envía los datos de pago o enlace de checkout.',
    additionalInstructions: 'Si el cliente duda entre 2 unidades o más, menciona promociones activas.',
    messages: ['¡Perfecto! Te ayudo a completar tu pedido al toque. ¿Qué método de pago prefieres?'],
    dataSlots: ['Producto elegido', 'Cantidad', 'Método de pago'],
    defaultCondition: 'Si · El cliente quiere comprar o confirmar su pedido',
  },
  {
    key: 'entrega',
    title: 'Entrega/flete',
    subtitle: 'Flujo',
    categoryBadge: 'Flujo',
    iconKind: 'truck',
    accessibleFromAnywhere: true,
    prompt: 'Informa costos de envío, cobertura por distrito/provincia y plazos estimados de despacho.',
    stepsInstructions:
      '1. Pregunta el distrito o ciudad si aún no lo indicó.\n2. Indica tarifa exacta y tiempo de entrega.\n3. Ofrece continuar con la compra.',
    additionalInstructions: 'Usa siempre las zonas activas configuradas en Envíos y plazos.',
    messages: ['Hacemos envíos a Lima y provincias. ¿A qué distrito deseas recibir tu pedido?'],
    dataSlots: ['Distrito o ciudad', 'Dirección de entrega'],
    defaultCondition: 'Si · El cliente pregunta por costos, tiempos o cobertura de envío',
  },
  {
    key: 'despedida',
    title: 'Despedida',
    subtitle: 'Flujo',
    categoryBadge: 'Flujo',
    iconKind: 'flag',
    accessibleFromAnywhere: false,
    prompt: 'Cierra la conversación con cordialidad agradeciendo la compra o consulta y dejando la puerta abierta.',
    stepsInstructions:
      '1. Agradece al cliente por escribir.\n2. Recuérdale que puede escribir ante cualquier duda.\n3. Despídete con el tono de la marca.',
    additionalInstructions: 'No envíes mensajes largos si el cliente ya agradeció.',
    messages: ['¡Muchas gracias por escribirnos! Quedamos atentos para cuando necesites algo más.'],
    dataSlots: [],
    defaultCondition: 'Si · El cliente agradece o cierra la conversación',
  },
  {
    key: 'terminar',
    title: 'Terminar conversación',
    subtitle: 'Flujo',
    categoryBadge: 'Flujo',
    iconKind: 'close',
    accessibleFromAnywhere: false,
    prompt: 'Finaliza la atención automática cuando el pedido fue confirmado o el cliente indicó que no requiere más ayuda.',
    stepsInstructions:
      '1. Verifica que no queden dudas pendientes.\n2. Marca la conversación como cerrada cordial y brevemente.',
    additionalInstructions: '',
    messages: ['¡Listo! Tu atención quedó completada. ¡Que tengas un excelente día!'],
    dataSlots: [],
    defaultCondition: 'Si · Pedido confirmado o consulta resuelta por completo',
  },
];

export const DEFAULT_FLOW_NODES: FlowNodeItem[] = [
  {
    id: 'start',
    kind: 'start',
    title: 'Inicio',
    subtitle: 'Mensaje entrante del cliente',
    categoryBadge: 'Inicio',
    iconKind: 'flag',
    accessibleFromAnywhere: false,
    prompt: 'Cada conversación entrante desde WhatsApp o canales conectados inicia aquí.',
    stepsInstructions: '',
    additionalInstructions: '',
    active: true,
    x: 340,
    y: 28,
    sendMode: 'texto',
    messages: [],
    dataSlots: [],
    mediaItems: [],
  },
  {
    id: 'saludo',
    kind: 'greeting',
    title: 'Saludo',
    subtitle: 'Entrada · siempre primero',
    categoryBadge: 'Entrada',
    iconKind: 'flag',
    accessibleFromAnywhere: false,
    prompt: 'Da la bienvenida con el tono de la marca, detecta el producto o duda principal del cliente y decide a qué flujo enrutar.',
    stepsInstructions:
      '1. Saluda cordialmente presentando tu nombre y la tienda.\n2. Identifica si el cliente busca un producto puntual o necesita asesoría.',
    additionalInstructions: 'Evita enviar todo el catálogo de golpe en el primer mensaje.',
    active: true,
    x: 255,
    y: 112,
    sendMode: 'texto',
    messages: [
      '¡Hola! Soy Maya de tu tienda. Cuéntame qué producto buscas hoy y te ayudo al toque.',
    ],
    dataSlots: ['Nombre del cliente'],
    mediaItems: [],
  },
  {
    id: 'asesoria',
    kind: 'flow',
    title: 'Asesoría',
    subtitle: 'Flujo',
    categoryBadge: 'Flujo',
    iconKind: 'sparkle',
    accessibleFromAnywhere: false,
    prompt: 'Entiende qué necesita el cliente con 1 o 2 preguntas clave antes de recomendarle productos, en lugar de enviarle todo el catálogo de golpe.',
    stepsInstructions:
      'Instrucciones (procedimiento)\n\nIdentifica la necesidad o caso de uso del cliente.\n\nSi el catálogo es amplio, haz 1 o 2 preguntas clave para acotar (para quién, ocasión, presupuesto o preferencia).\n\nSi el negocio tiene 1 o muy pocos productos, omite las preguntas y recomienda directo.',
    additionalInstructions: '',
    active: true,
    x: 70,
    y: 315,
    sendMode: 'texto',
    messages: [
      '¿Para qué ocasión lo buscas o qué talla/color prefieres para mostrarte las mejores opciones?',
    ],
    dataSlots: ['Preferencia o talla', 'Presupuesto aproximado'],
    mediaItems: [],
  },
  {
    id: 'recomendacion',
    kind: 'flow',
    title: 'Recomendación de productos',
    subtitle: 'Catálogo · desde cualquier flujo',
    categoryBadge: 'Catálogo',
    iconKind: 'bag',
    accessibleFromAnywhere: true,
    prompt: 'Ayuda al cliente a encontrar y elegir productos cuando pregunta por precios, stock o modelos disponibles.',
    stepsInstructions:
      '1. Muestra hasta 3 productos relevantes del catálogo con precio y disponibilidad real.\n2. Resalta beneficios clave de cada opción.\n3. Pregunta cuál le interesa para pasar al pedido.',
    additionalInstructions: 'Nunca inventes productos o precios que no estén en el catálogo.',
    active: true,
    x: 240,
    y: 590,
    sendMode: 'texto_y_multimedia',
    messages: [
      'Te comparto nuestras mejores alternativas disponibles para envío inmediato:',
    ],
    dataSlots: ['Producto elegido', 'Cantidad'],
    mediaItems: ['Foto del catálogo automático'],
  },
  {
    id: 'derivacion',
    kind: 'handoff',
    title: 'Derivación humana',
    subtitle: 'Transferencia · desde cualquier flujo',
    categoryBadge: 'Transferencia',
    iconKind: 'handoff',
    accessibleFromAnywhere: true,
    prompt: 'Si el cliente solicita atención personalizada, reporta un reclamo o tiene un problema con el pago, transfiere la conversación al equipo.',
    stepsInstructions:
      '1. Valida brevemente la situación reportada.\n2. Envía el mensaje de derivación configurado.\n3. Pausa las respuestas automáticas si corresponde.',
    additionalInstructions: '',
    active: true,
    x: 470,
    y: 315,
    sendMode: 'texto',
    messages: [
      'Te pondré en contacto con uno de nuestros asesores para que te atienda de forma personalizada.',
    ],
    dataSlots: ['Motivo de transferencia'],
    mediaItems: [],
  },
];

export const DEFAULT_FLOW_EDGES: FlowEdgeItem[] = [
  { id: 'e-start-saludo', from: 'start', to: 'saludo', condition: '', conditionType: 'ai_conversation' },
  {
    id: 'e-saludo-asesoria',
    from: 'saludo',
    to: 'asesoria',
    condition: 'Si · Enruta aquí SOLO si el cliente aún no elige producto',
    conditionType: 'ai_conversation',
  },
  {
    id: 'e-saludo-derivacion',
    from: 'saludo',
    to: 'derivacion',
    condition: 'Si · Enruta aquí si el cliente pregunta por un asesor o reclamo',
    conditionType: 'ai_conversation',
  },
  {
    id: 'e-asesoria-reco',
    from: 'asesoria',
    to: 'recomendacion',
    condition: 'Si · 1. Cuando el cliente ya dio la información clave',
    conditionType: 'ai_conversation',
  },
];

export const DEFAULT_WIDGET_IDS = [
  'monto_pedidos',
  'ventas',
  'pedidos',
  'conversaciones',
  'tasa_conversion',
  'funnel_conversion',
  'ventas_periodo',
  'clientes_ventas',
  'horarios_actividad',
  'top_productos',
  'rendimiento_anuncio',
];

export function buildDefaultWorkspaceConfig(
  storeName: string = 'Mi Tienda',
  ownerEmail: string = '',
  ownerPhone: string = '',
  country: string = 'Perú'
): WorkspaceConfigBundle {
  const safeEmail = ownerEmail || 'contacto@lidini.com';
  return {
    personality: {
      sellerName: 'Maya',
      gender: 'Femenino',
      tone: 'amigable',
      responseLength: 'corto',
      emojiUsage: 'moderado',
      persuasionLevel: 'consultivo',
      useCustomerName: true,
      avoidRobotPhrases: true,
      customInstructions: '',
      lastPublishedAt: '18 nov, 16:22',
    },
    messages: {
      handoffSituations: ['Problema con el pago', 'Sin stock'],
      pauseOnTransfer: true,
      transferMessage:
        'Te pondré en contacto con uno de nuestros asesores para que te atienda de forma personalizada.',
      offlineEnabled: false,
      offlineMode: 'business_hours',
      offlineSchedule: DEFAULT_OFFLINE_SCHEDULE,
      offlineMessage:
        '¡Hola! Gracias por escribirnos. En este momento estamos fuera de nuestro horario de atención, pero apenas abramos te responderemos.',
      antiSpamEnabled: true,
      groupingDelaySeconds: 8,
      lastPublishedAt: '18 nov, 16:22',
    },
    flows: {
      mode: 'flujo',
      nodes: DEFAULT_FLOW_NODES,
      edges: DEFAULT_FLOW_EDGES,
      lastPublishedAt: '18 nov, 16:22',
    },
    reminders: {
      activeTemp: 'caliente',
      steps: {
        frio: {
          first: {
            enabled: true,
            delayLabel: '4-6h',
            sellerWrites: true,
            writingStyle: 'Suave y sin presión. Recuerda que seguimos disponibles por si tiene alguna duda.',
            fixedMessage: '¡Hola! Seguimos por aquí si te animas a revisar nuestro catálogo. Cualquier consulta me escribes.',
            sendCases: { noPago: false, hizoPregunta: true, mostroInteres: true, loVaAPensar: true },
            customRules: [],
          },
          second: {
            enabled: false,
            delayLabel: 'Sin segundo recordatorio',
            sellerWrites: false,
            writingStyle: 'Corto y directo. Sin insistir.',
            fixedMessage: '',
            sendCases: { noPago: false, hizoPregunta: true, mostroInteres: false, loVaAPensar: false },
            customRules: [],
          },
        },
        tibio: {
          first: {
            enabled: true,
            delayLabel: '3-4h',
            sellerWrites: true,
            writingStyle: 'Amable y servicial. Pregunta si desea ver fotos adicionales o resolver dudas de talla/envío.',
            fixedMessage: '¡Hola! ¿Te ayudamos a elegir tu producto o te envío más detalles de entrega?',
            sendCases: { noPago: true, hizoPregunta: true, mostroInteres: true, loVaAPensar: false },
            customRules: [],
          },
          second: {
            enabled: true,
            delayLabel: '22-23h',
            sellerWrites: true,
            writingStyle: 'Corto y con cariño. Como mucho 1 emoji. No insiste más de una vez.',
            fixedMessage: '¡Hola! Quería confirmar si aún te interesa el pedido antes de cerrar el despacho de hoy.',
            sendCases: { noPago: true, hizoPregunta: true, mostroInteres: true, loVaAPensar: false },
            customRules: [],
          },
        },
        caliente: {
          first: {
            enabled: true,
            delayLabel: '2-3h',
            sellerWrites: true,
            writingStyle: 'Corto y con cariño. Como mucho 1 emoji. No insiste más de una vez.',
            fixedMessage:
              'Gracias por tu interés 🙌 Estás a un paso de tener tu pedido listo. ¿Hay algo que te impida concretar? Estoy aquí para ayudarte.',
            sendCases: { noPago: true, hizoPregunta: true, mostroInteres: true, loVaAPensar: false },
            customRules: [],
          },
          second: {
            enabled: true,
            delayLabel: '22-23h',
            sellerWrites: true,
            writingStyle: 'Corto y con cariño. Como mucho 1 emoji. No insiste más de una vez.',
            fixedMessage:
              '¡Hola! Separamos temporalmente tu pedido. Si ya realizaste el pago, compárteme tu comprobante para despacharlo.',
            sendCases: { noPago: true, hizoPregunta: true, mostroInteres: true, loVaAPensar: false },
            customRules: [],
          },
        },
      },
      lastPublishedAt: '18 nov, 16:22',
    },
    faqs: [
      {
        id: 'faq-cambios',
        question: '¿Cuál es su política de cambios o devoluciones?',
        answer:
          'Aceptamos cambios dentro de los primeros 7 días calendario presentando tu comprobante y el producto en buen estado con su empaque original.',
        category: 'Devoluciones',
        isActive: true,
        updatedAt: 'Hoy',
      },
    ],
    templates: [
      {
        id: 'tpl-bienvenida',
        shortcut: '/hola',
        title: 'Bienvenida rápida',
        category: 'Ventas',
        content: '¡Hola! Gracias por escribir a {tienda}. ¿Qué producto estabas buscando hoy?',
        isActive: true,
        updatedAt: 'Hoy',
      },
      {
        id: 'tpl-yape',
        shortcut: '/pago',
        title: 'Datos de pago Yape / Plin',
        category: 'Pagos',
        content:
          'Puedes completar tu pedido por Yape o transferencia. Apenas realices el abono, envíame la captura para confirmar tu despacho.',
        isActive: true,
        updatedAt: 'Hoy',
      },
      {
        id: 'tpl-envio',
        shortcut: '/envio',
        title: 'Información de despacho',
        category: 'Envíos',
        content:
          'Realizamos envíos a todo Lima y provincias. Indícanos tu distrito o ciudad para cotizar el costo exacto.',
        isActive: true,
        updatedAt: 'Hoy',
      },
    ],
    business: {
      country: country || 'Perú',
      currency: 'PEN - Sol Peruano',
      members: [
        {
          id: 'owner-1',
          name: storeName || 'Administrador',
          email: safeEmail,
          phone: ownerPhone || '',
          role: 'Admin',
          isOwner: true,
        },
      ],
      pendingInvites: [],
      modules: {
        mayoristas: false,
        asesores: false,
      },
      mayaNumbers: ownerPhone
        ? [
            {
              id: 'maya-owner',
              label: 'Propietario',
              phone: ownerPhone,
              permissions: 'Completo',
              active: true,
            },
          ]
        : [],
      notifications: {
        soundEnabled: true,
        emailNewOrder: true,
        emailLowStock: true,
        emailDailySummary: false,
        recipientEmails: safeEmail ? [safeEmail] : [],
      },
      billingCards: [],
      apiKeys: [],
    },
    integrations: {
      connectedIds: ['whatsapp'],
      metaAds: {
        connected: false,
        adAccountId: '',
        pixelId: '',
        capiEnabled: false,
        attributionWindow: '7d_click',
      },
      extraChannels: {
        instagram: {
          connected: false,
          handle: '',
          autoReply: true,
          welcomeText: '¡Hola! Gracias por escribirnos por Instagram. ¿En qué producto estás interesado?',
        },
        messenger: {
          connected: false,
          handle: '',
          autoReply: true,
          welcomeText: '¡Hola! Bienvenido a nuestra página. Cuéntanos qué buscas hoy.',
        },
        tiktok: {
          connected: false,
          handle: '',
          autoReply: true,
          welcomeText: '¡Hola! Vimos que llegaste desde TikTok. ¿Te envío los precios y stock disponible?',
        },
        telegram: {
          connected: false,
          handle: '',
          autoReply: true,
          welcomeText: '¡Hola! Soy el asistente de la tienda en Telegram. ¿Qué producto deseas cotizar?',
        },
        chatweb: {
          connected: true,
          handle: 'Widget integrado en Mi web',
          autoReply: true,
          welcomeText: '¡Hola! ¿Necesitas ayuda para armar tu pedido?',
          widgetColor: '#164e43',
        },
        metaads: {
          connected: false,
          handle: '',
          autoReply: true,
          welcomeText: '¡Hola! Vimos que vienes de nuestro anuncio. Aquí tienes la info completa.',
        },
      },
    },
    metrics: {
      activePanelId: 'principal',
      panels: [
        {
          id: 'principal',
          name: 'Panel principal',
          widgetIds: DEFAULT_WIDGET_IDS,
        },
      ],
      granularity: 'diario',
      dateRange: '30d',
      customFrom: '',
      customTo: '',
      comparePrevious: false,
      heatmapMetric: 'actividad',
    },
    visualCatalog: {
      draftItems: [],
      publishedItems: [],
      lastPublishedAt: undefined,
    },
    comments: {
      showCommentsModule: true,
      instagramConnected: false,
      instagramHandle: '',
      tiktokConnected: false,
      tiktokHandle: '',
      autoReplyEnabled: true,
      replyDelaySeconds: 10,
      sendDmOnComment: true,
      defaultPublicReply: '¡Te enviamos toda la info por mensaje directo!',
      rules: [
        {
          id: 'rule-precio',
          keyword: 'precio, info, cuanto, quiero',
          publicReply: '¡Hola! Te acabo de escribir al DM con precios y disponibilidad 🙌',
          dmMessage: '¡Hola! Gracias por comentar en nuestro post. Cuéntame qué modelo o talla te interesa y te paso el precio exacto.',
          active: true,
        },
        {
          id: 'rule-envio',
          keyword: 'envio, delivery, provincia',
          publicReply: '¡Sí hacemos envíos! Revisa tu bandeja de mensajes 📦',
          dmMessage: 'Realizamos envíos a todo el país. Indícanos tu distrito o ciudad para confirmar tarifa y tiempo de entrega.',
          active: true,
        },
      ],
    },
    sellerOverview: {
      checklist: {
        vendedorCreado: true,
        productosSubidos: false,
        configRevisada: false,
        comunidadWa: false,
        canalConectado: false,
      },
      hasUnpublishedDraft: false,
      lastPublishedAt: '18 nov, 16:22',
    },
    simulator: {
      testMode: 'borrador',
      activeTestSessionId: 'sim-initial',
      testSessions: [
        {
          id: 'sim-initial',
          title: 'Nueva prueba',
          updatedAt: 'Hoy',
          messages: [],
        },
      ],
      activeMayaSessionId: 'maya-initial',
      mayaSessions: [
        {
          id: 'maya-initial',
          title: 'Conversación inicial',
          dateLabel: 'Hoy',
          messages: [
            {
              id: 'm-welcome',
              role: 'assistant',
              text: '¡Hola! Soy Maya, tu copiloto en LIDINI. Puedo ayudarte a revisar tu catálogo, actualizar precios o stock de prueba, redactar respuestas o guiarte en tu tienda.',
              time: '09:50',
            },
          ],
        },
      ],
    },
  };
}

function storageKey(slug?: string): string {
  const clean = (slug || 'default').toLowerCase().trim() || 'default';
  return `lidini_ws_cfg_${clean}`;
}

export function loadWorkspaceConfig(
  slug?: string,
  seed?: { storeName?: string; email?: string; phone?: string; country?: string }
): WorkspaceConfigBundle {
  const defaults = buildDefaultWorkspaceConfig(
    seed?.storeName,
    seed?.email,
    seed?.phone,
    seed?.country
  );
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(storageKey(slug));
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<WorkspaceConfigBundle>;
    return {
      personality: { ...defaults.personality, ...(parsed.personality || {}) },
      messages: { ...defaults.messages, ...(parsed.messages || {}) },
      flows: {
        ...defaults.flows,
        ...(parsed.flows || {}),
        nodes: parsed.flows?.nodes?.length ? parsed.flows.nodes : defaults.flows.nodes,
        edges: parsed.flows?.edges?.length ? parsed.flows.edges : defaults.flows.edges,
      },
      reminders: {
        ...defaults.reminders,
        ...(parsed.reminders || {}),
        steps: {
          frio: {
            first: {
              ...defaults.reminders.steps.frio.first,
              ...(parsed.reminders?.steps?.frio?.first || {}),
            },
            second: {
              ...defaults.reminders.steps.frio.second,
              ...(parsed.reminders?.steps?.frio?.second || {}),
            },
          },
          tibio: {
            first: {
              ...defaults.reminders.steps.tibio.first,
              ...(parsed.reminders?.steps?.tibio?.first || {}),
            },
            second: {
              ...defaults.reminders.steps.tibio.second,
              ...(parsed.reminders?.steps?.tibio?.second || {}),
            },
          },
          caliente: {
            first: {
              ...defaults.reminders.steps.caliente.first,
              ...(parsed.reminders?.steps?.caliente?.first || {}),
            },
            second: {
              ...defaults.reminders.steps.caliente.second,
              ...(parsed.reminders?.steps?.caliente?.second || {}),
            },
          },
        },
      },
      faqs: Array.isArray(parsed.faqs) ? parsed.faqs : defaults.faqs,
      templates: Array.isArray(parsed.templates) ? parsed.templates : defaults.templates,
      business: {
        ...defaults.business,
        ...(parsed.business || {}),
        modules: {
          ...defaults.business.modules,
          ...(parsed.business?.modules || {}),
        },
        notifications: {
          ...defaults.business.notifications,
          ...(parsed.business?.notifications || {}),
        },
      },
      integrations: {
        ...defaults.integrations,
        ...(parsed.integrations || {}),
        metaAds: {
          ...defaults.integrations.metaAds,
          ...(parsed.integrations?.metaAds || {}),
        },
        extraChannels: {
          ...defaults.integrations.extraChannels,
          ...(parsed.integrations?.extraChannels || {}),
        },
      },
      metrics: {
        ...defaults.metrics,
        ...(parsed.metrics || {}),
        panels: parsed.metrics?.panels?.length ? parsed.metrics.panels : defaults.metrics.panels,
      },
      visualCatalog: {
        ...defaults.visualCatalog,
        ...(parsed.visualCatalog || {}),
        draftItems: Array.isArray(parsed.visualCatalog?.draftItems)
          ? parsed.visualCatalog!.draftItems
          : defaults.visualCatalog.draftItems,
        publishedItems: Array.isArray(parsed.visualCatalog?.publishedItems)
          ? parsed.visualCatalog!.publishedItems
          : defaults.visualCatalog.publishedItems,
      },
      comments: {
        ...defaults.comments,
        ...(parsed.comments || {}),
        rules: Array.isArray(parsed.comments?.rules)
          ? parsed.comments!.rules
          : defaults.comments.rules,
      },
      sellerOverview: {
        ...defaults.sellerOverview,
        ...(parsed.sellerOverview || {}),
        checklist: {
          ...defaults.sellerOverview.checklist,
          ...(parsed.sellerOverview?.checklist || {}),
        },
      },
      simulator: {
        ...defaults.simulator,
        ...(parsed.simulator || {}),
        testSessions: parsed.simulator?.testSessions?.length
          ? parsed.simulator.testSessions
          : defaults.simulator.testSessions,
        mayaSessions: parsed.simulator?.mayaSessions?.length
          ? parsed.simulator.mayaSessions
          : defaults.simulator.mayaSessions,
      },
      publishedAgent: parsed.publishedAgent,
    };
  } catch {
    return defaults;
  }
}

export function saveWorkspaceConfigSection<K extends keyof WorkspaceConfigBundle>(
  slug: string | undefined,
  section: K,
  value: WorkspaceConfigBundle[K]
): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadWorkspaceConfig(slug);
    const next: WorkspaceConfigBundle = {
      ...existing,
      [section]: value,
    };
    window.localStorage.setItem(storageKey(slug), JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('lidini:workspace-cfg-changed', { detail: { section } }));
  } catch {
    // ignore quota errors
  }
}

export function publishAgentSnapshot(slug: string | undefined, publishedAt: string): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadWorkspaceConfig(slug);
    const snapshot: PublishedAgentSnapshot = {
      personality: { ...existing.personality, lastPublishedAt: publishedAt },
      messages: { ...existing.messages, lastPublishedAt: publishedAt },
      flows: { ...existing.flows, lastPublishedAt: publishedAt },
      publishedAt,
    };
    const next: WorkspaceConfigBundle = {
      ...existing,
      personality: snapshot.personality,
      messages: snapshot.messages,
      flows: snapshot.flows,
      publishedAgent: snapshot,
      visualCatalog: {
        ...existing.visualCatalog,
        publishedItems: existing.visualCatalog.draftItems,
        lastPublishedAt: publishedAt,
      },
      sellerOverview: {
        ...existing.sellerOverview,
        hasUnpublishedDraft: false,
        lastPublishedAt: publishedAt,
      },
    };
    window.localStorage.setItem(storageKey(slug), JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('lidini:workspace-cfg-changed', { detail: { section: 'publishedAgent' } }));
  } catch {
    // ignore quota errors
  }
}

export function markSellerDraftDirty(slug: string | undefined, dirty: boolean = true): void {
  if (typeof window === 'undefined') return;
  const existing = loadWorkspaceConfig(slug);
  if (existing.sellerOverview.hasUnpublishedDraft === dirty) return;
  saveWorkspaceConfigSection(slug, 'sellerOverview', {
    ...existing.sellerOverview,
    hasUnpublishedDraft: dirty,
  });
}

export function openGlobalFeedbackModal(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('lidini:open-feedback-modal'));
}

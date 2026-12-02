// Persistent workspace configuration service for Seller AI, Business Settings,
// Integrations, Channels, and Metrics Dashboard customization.

import { notifyAction } from '../components/ActionToast';
import { AgentDbSummaryDTO, saveAgentConfigApi } from './chatbotService';
import { getActiveSession, saveWorkspaceSettingsToBackend } from './storeService';
import type {
  CustomDomainRecord,
  StoreDomainSslStatus,
  StoreDomainStatus,
  StoreDomainsWorkspaceConfig,
  StoreSettings,
} from '../types';
import {
  LIDINI_ROOT_DOMAIN,
  resolvePrimaryStoreLink,
  sanitizeSlugCandidate,
  validarNombre,
} from '@/lib/reserved';

export type VoiceTonePreset = 'amigable' | 'profesional' | 'sofisticado' | 'directo';
export type ResponseLengthPreset = 'corto' | 'medio' | 'largo';
export type EmojiUsagePreset = 'moderado' | 'minimo' | 'expresivo';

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
  gender: 'Femenino' | 'Masculino' | 'Neutro';
  tone: VoiceTonePreset;
  responseLength: ResponseLengthPreset;
  emojiUsage: EmojiUsagePreset;
  persuasionLevel: 'consultivo' | 'equilibrado' | 'directo';
  useCustomerName: boolean;
  avoidRobotPhrases: boolean;
  customInstructions: string;
  generalInstructions?: string;
  lastPublishedAt?: string;
}

export interface OfflineDayRule {
  day: string;
  enabled: boolean;
  from: string;
  to: string;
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
  handoffSituations: string[];
  pauseOnTransfer: boolean;
  transferMessage: string;
  onlinePaymentInstructions?: string;
  offlineEnabled: boolean;
  offlineMode: 'business_hours' | 'custom';
  offlineSchedule: OfflineDayRule[];
  offlineMessage: string;
  antiSpamEnabled: boolean;
  groupingDelaySeconds: number;
  mediaInstructions?: SellerMediaInstructionsConfig;
  lastPublishedAt?: string;
}

export type FlowCanvasMode = 'copiloto' | 'chat' | 'flujo';

export type FlowIconKind = 'sparkle' | 'bag' | 'flag' | 'handoff' | 'cart' | 'truck' | 'check' | 'close';

export type GreetingSendMode = 'exact_no_reply' | 'exact_and_reply' | 'adapted';

export interface GreetingMessageItem {
  id: string;
  kind: 'text' | 'link' | 'media' | 'audio';
  text?: string;
  url?: string;
  name?: string;
  mimeType?: string;
  dataUrl?: string;
  durationSec?: number;
}

export type StructuredDataSlotType =
  | 'Texto'
  | 'Teléfono'
  | 'Email'
  | 'Dirección'
  | 'Producto'
  | 'Fecha'
  | 'Número'
  | 'Lista de opciones'
  | 'Pago'
  | 'Correo';

export interface StructuredDataSlot {
  id: string;
  name: string;
  type: StructuredDataSlotType;
  required: boolean;
  description: string;
  options?: string[];
}

export type AutoRuleAction = 'send_product' | 'send_category' | 'other';

export interface AutoRuleItem {
  id: string;
  when: string;
  action: AutoRuleAction;
  productId?: string;
  categoryName?: string;
  customInstruction?: string;
}

export interface NodeMediaItem {
  id: string;
  name: string;
  kind: 'image' | 'video' | 'audio' | 'pdf' | 'link';
  mimeType?: string;
  sizeLabel?: string;
  dataUrl?: string;
  url?: string;
  durationSec?: number;
}

export interface ProductPresentationConfig {
  presentationMode:
    | 'detalle'
    | 'solo_cierre'
    | 'sin_texto_final'
    | 'lista_resumida'
    | 'solo_texto'
    | 'sin_presentacion';
  photoCaptionMode: 'nombre_precio' | 'solo_nombre' | 'sin_texto';
  minPhotos: number;
  maxPhotos: number;
}

export interface CheckoutVariationConfig {
  id: string;
  name: string;
  isSystem?: boolean;
  assignedDeliveryIds: string[];
  onlinePaymentEnabled: boolean;
  paymentTimeoutValue: number;
  paymentTimeoutUnit: 'Minutos' | 'Horas' | 'Días';
  orderSummaryTemplate: string;
  responseExample: string;
}

export interface EdgeAutoSkipRule {
  id: string;
  kind: 'required_fields_filled' | 'tools_used';
  tools?: string[];
}

export interface FlowNodeItem {
  id: string;
  kind: 'start' | 'greeting' | 'flow' | 'handoff';
  presetKey?: string;
  title: string;
  subtitle: string;
  categoryBadge?: string;
  iconKind?: FlowIconKind;
  accessibleFromAnywhere?: boolean;
  accessibleCondition?: string;
  prompt: string;
  stepsInstructions?: string;
  additionalInstructions?: string;
  responseExample?: string;
  active: boolean;
  x: number;
  y: number;
  sendMode: 'texto' | 'audio_opcional' | 'texto_y_multimedia';
  messages: string[];
  dataSlots: string[];
  mediaItems: string[];
  greetingItems?: GreetingMessageItem[];
  greetingSendMode?: GreetingSendMode;
  greetingFallbackMessage?: string;
  productPresentation?: ProductPresentationConfig;
  structuredSlots?: StructuredDataSlot[];
  askSlotsMode?: 'uno_por_uno' | 'todos_juntos';
  autoRules?: AutoRuleItem[];
  mediaAttachments?: NodeMediaItem[];
  checkoutVariations?: CheckoutVariationConfig[];
  activeCheckoutVariationId?: string;
  orderCreationPosition?: { x: number; y: number };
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
  description?: string;
  isActive?: boolean;
  conditionType?: FlowConditionType;
  structuredRules?: FlowStructuredRule[];
  autoSkipMatch?: 'all' | 'any';
  autoSkipRules?: EdgeAutoSkipRule[];
}

export interface SellerFlowsConfig {
  mode: FlowCanvasMode;
  nodes: FlowNodeItem[];
  edges: FlowEdgeItem[];
  textRulesOverride?: string | null;
  copilotAutoApply?: boolean;
  copilotAutoApplyExpiresAt?: string | null;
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
  attachmentUrl?: string;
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

export const DEFAULT_FAQ_CATEGORIES = [
  'Productos',
  'Horarios',
  'Envíos',
  'Pagos',
  'Devoluciones',
  'Otros',
] as const;

export type FaqCategory = string;
export type FaqStatus = 'activo' | 'pausado' | 'borrador';
export type FaqMediaType = 'image' | 'video' | 'audio' | 'pdf';

export interface CustomFaqItem {
  id: string;
  question: string;
  answer: string;
  category: FaqCategory;
  isActive: boolean;
  status?: FaqStatus;
  tags?: string[];
  mediaLabel?: string;
  mediaUrl?: string;
  mediaType?: FaqMediaType;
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
  inviteToken?: string;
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
  rawKey?: string;
  keyType: 'secret' | 'publishable';
  publicKey?: string | null;
  allowedOrigins?: string[];
  scope: 'Lectura y escritura' | 'Solo lectura' | 'Webhooks y pedidos' | 'Storefront público';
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
  domains: StoreDomainsWorkspaceConfig;
}

export const REMOVED_INTEGRATION_IDS = new Set([
  'claude_mcp',
  'claude-mcp',
  'claude',
  'chatgpt_mcp',
  'chatgpt-mcp',
  'chatgpt',
  'shopify',
  'woocommerce',
]);

export function filterActiveIntegrationIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  return Array.from(
    new Set(
      ids
        .map((id) => String(id || '').trim().toLowerCase())
        .filter((id) => Boolean(id) && !REMOVED_INTEGRATION_IDS.has(id))
    )
  );
}

export interface IntegrationConnectionDetail {
  externalLabel?: string;
  configJson?: Record<string, any>;
  connectedAt?: string;
}

export interface IntegrationsWorkspaceConfig {
  connectedIds: string[];
  details?: Record<string, IntegrationConnectionDetail>;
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
  customized?: boolean;
  lastPublishedAt?: string;
}

export function buildDefaultStoreVisualCatalogItem(
  slug?: string,
  domains?: StoreDomainsWorkspaceConfig | null
): VisualCatalogItem | null {
  const cleanSlug = String(slug || '').trim();
  if (!cleanSlug || cleanSlug.toLowerCase() === 'default') return null;
  const publicUrl = resolvePrimaryStoreLink({
    slug: cleanSlug,
    subdomainEnabled: domains?.subdomainEnabled,
    subdomain: domains?.subdomain,
    customDomains: domains?.customDomains,
  }).url;
  return {
    id: 'vc-default-store-link',
    type: 'link',
    title: publicUrl,
    url: publicUrl,
    description: 'Míralo aquí',
  };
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
  mediaAttachments?: Array<{
    type: 'pdf' | 'image' | 'link' | 'audio' | 'video';
    url: string;
    title: string;
    description?: string;
    source?: string;
  }>;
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
  isError?: boolean;
  pendingConfirmation?: {
    confirmationId: string;
    toolName: string;
    moduleKey: string;
    previewSummary: string;
    reversible: boolean;
  } | null;
  confirmationStatus?: 'approved' | 'rejected';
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
  faqCategories?: string[];
  business: BusinessWorkspaceConfig;
  integrations: IntegrationsWorkspaceConfig;
  metrics: MetricsWorkspaceConfig;
  visualCatalog: VisualCatalogConfig;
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
  productPresentation?: ProductPresentationConfig;
}> = [
  {
    key: 'catalogo',
    title: 'Catálogo',
    subtitle: 'Catálogo',
    categoryBadge: 'Catálogo',
    iconKind: 'bag',
    accessibleFromAnywhere: true,
    prompt: 'Ayuda al cliente a encontrar y elegir productos\nEl cliente pregunta por productos, precios o catálogo',
    stepsInstructions:
      '1. Muestra los productos disponibles que coincidan con lo que busca el cliente.\n2. Indica precio real, variantes y stock.\n3. Invita a elegir el producto o preguntar detalles.',
    additionalInstructions: 'Nunca inventes productos o precios que no estén en el catálogo.',
    messages: ['Estos son nuestros productos disponibles en este momento:'],
    dataSlots: ['Producto', 'Cantidad'],
    defaultCondition: 'El cliente pregunta por productos, precios o catálogo',
    productPresentation: {
      presentationMode: 'detalle',
      photoCaptionMode: 'nombre_precio',
      minPhotos: 1,
      maxPhotos: 5,
    },
  },
  {
    key: 'carrito',
    title: 'Carrito y Checkout',
    subtitle: 'Pedido',
    categoryBadge: 'Pedido',
    iconKind: 'cart',
    accessibleFromAnywhere: true,
    prompt:
      'Revisa el carrito, ajusta cantidades y aplica descuentos. Recoge datos de envío y pago, y confirma la orden.\nEl cliente ya eligió un producto y quiere revisar o ajustar el carrito. El cliente está listo para pagar y dar datos de envío.',
    stepsInstructions:
      '1. Confirma productos, variantes y cantidades del carrito.\n2. Recoge los datos de envío según la zona elegida y valida el método de pago.\n3. Envía el resumen del pedido antes de confirmarlo.',
    additionalInstructions: '',
    messages: ['¡Perfecto! Revisemos tu pedido para coordinar envío y pago.'],
    dataSlots: ['Nombre', 'Teléfono', 'Dirección'],
    defaultCondition: 'El cliente ya eligió un producto o quiere finalizar su pedido',
  },
  {
    key: 'entrega',
    title: 'Entrega/flete',
    subtitle: 'Entrega',
    categoryBadge: 'Entrega',
    iconKind: 'truck',
    accessibleFromAnywhere: true,
    prompt:
      'Recolectar los datos de entrega según la configuración de Envíos y plazos y definir el flete antes de crear el pedido.',
    stepsInstructions:
      'Pregunta solo los datos de entrega configurados en los tipos de envío de la zona del cliente (ej.: ciudad, distrito, dirección exacta, referencia o agencia según corresponda).\n\nInforma el valor y el plazo de entrega configurados para la zona.\n\nAvanza solo cuando los datos de entrega estén recolectados.',
    additionalInstructions: 'Usa siempre las zonas activas configuradas en Envíos y plazos.',
    messages: ['¿A qué distrito o ciudad deseas recibir tu pedido para calcular el costo y plazo?'],
    dataSlots: ['Distrito o ciudad', 'Dirección de entrega'],
    defaultCondition: 'El cliente pregunta por costos, tiempos o cobertura de envío',
  },
  {
    key: 'confirmacion',
    title: 'Confirmación',
    subtitle: 'Cobro',
    categoryBadge: 'Cobro',
    iconKind: 'check',
    accessibleFromAnywhere: false,
    prompt:
      'Confirma que la orden fue creada y entrega datos de seguimiento\nLa orden fue creada correctamente en el sistema',
    stepsInstructions:
      '1. Confirma el código de pedido generado.\n2. Indica los siguientes pasos de pago o despacho.\n3. Agradece la compra.',
    additionalInstructions: '',
    messages: ['¡Tu pedido fue confirmado! Te compartimos los detalles para tu seguimiento.'],
    dataSlots: [],
    defaultCondition: 'La orden fue creada correctamente en el sistema',
  },
  {
    key: 'despedida',
    title: 'Despedida',
    subtitle: 'Cierre',
    categoryBadge: 'Cierre',
    iconKind: 'close',
    accessibleFromAnywhere: false,
    prompt:
      'Cierra la conversación de forma cálida\nEl cliente indica que la conversación está terminando',
    stepsInstructions:
      '1. Agradece al cliente por escribirnos.\n2. Recuérdale que estamos atentos si necesita algo más.',
    additionalInstructions: 'No envíes mensajes largos si el cliente ya se despidió.',
    messages: ['¡Muchas gracias por escribirnos! Quedamos atentos para cuando necesites algo más.'],
    dataSlots: [],
    defaultCondition: 'El cliente indica que la conversación está terminando',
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
    y: 24,
    sendMode: 'texto',
    messages: [],
    dataSlots: [],
    mediaItems: [],
  },
  {
    id: 'saludo',
    kind: 'greeting',
    title: 'Saludo',
    subtitle: 'Bienvenida inicial al cliente',
    categoryBadge: 'Entrada',
    iconKind: 'flag',
    accessibleFromAnywhere: true,
    prompt:
      'Saluda al cliente de forma cálida, menciona tu nombre y pregunta brevemente en qué puedes ayudarle hoy.',
    stepsInstructions: '',
    additionalInstructions: '',
    active: true,
    x: 255,
    y: 112,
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
    messages: [
      '¡Bienvenido/a!\nHoy estaré a cargo de tu atención.\n¿Qué producto estás buscando? ✅',
    ],
    dataSlots: [],
    mediaItems: [],
  },
  {
    id: 'catalogo',
    kind: 'flow',
    presetKey: 'catalogo',
    title: 'Catálogo',
    subtitle: 'Catálogo',
    categoryBadge: 'Catálogo',
    iconKind: 'bag',
    accessibleFromAnywhere: true,
    prompt:
      'Ayuda al cliente a encontrar y elegir productos\nEl cliente pregunta por productos, precios o catálogo',
    stepsInstructions:
      '1. Muestra los productos disponibles que coincidan con lo que busca el cliente.\n2. Indica precio real, variantes y stock.\n3. Invita a elegir el producto o preguntar detalles.',
    additionalInstructions: 'Nunca inventes productos o precios que no estén en el catálogo.',
    active: true,
    x: 70,
    y: 310,
    sendMode: 'texto_y_multimedia',
    messages: ['Estos son nuestros productos disponibles en este momento:'],
    dataSlots: [],
    structuredSlots: [],
    mediaItems: [],
    productPresentation: {
      presentationMode: 'detalle',
      photoCaptionMode: 'nombre_precio',
      minPhotos: 1,
      maxPhotos: 5,
    },
  },
  {
    id: 'carrito',
    kind: 'flow',
    presetKey: 'carrito',
    title: 'Carrito y Checkout',
    subtitle: 'Pedido',
    categoryBadge: 'Pedido',
    iconKind: 'cart',
    accessibleFromAnywhere: false,
    prompt:
      'Revisa el carrito, ajusta cantidades y aplica descuentos. Recoge datos de envío y pago, y confirma la orden.\n\nEl cliente ya eligió un producto y quiere revisar o ajustar el carrito. El cliente está listo para pagar y dar datos de envío.',
    stepsInstructions:
      '1. Confirma productos, variantes y cantidades del carrito.\n2. Recoge los datos de envío según la zona elegida y valida el método de pago.\n3. Envía el resumen del pedido antes de confirmarlo.',
    additionalInstructions: '',
    active: true,
    x: 450,
    y: 310,
    sendMode: 'texto',
    messages: ['¡Perfecto! Revisemos tu pedido para coordinar envío y pago.'],
    dataSlots: [],
    structuredSlots: [],
    mediaItems: [],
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
  },
  {
    id: 'entrega',
    kind: 'flow',
    presetKey: 'entrega',
    title: 'Entrega/flete',
    subtitle: 'Entrega',
    categoryBadge: 'Entrega',
    iconKind: 'truck',
    accessibleFromAnywhere: true,
    prompt:
      'Recolectar los datos de entrega según la configuración de Envíos y plazos y definir el flete antes de crear el pedido.',
    stepsInstructions:
      'Pregunta solo los datos de entrega configurados en los tipos de envío de la zona del cliente (ej.: ciudad, distrito, dirección exacta, referencia o agencia según corresponda).\n\nInforma el valor y el plazo de entrega configurados para la zona.\n\nAvanza solo cuando los datos de entrega estén recolectados.',
    additionalInstructions: 'Usa siempre las zonas activas configuradas en Envíos y plazos.',
    active: true,
    x: 70,
    y: 555,
    sendMode: 'texto',
    messages: ['¿A qué distrito o ciudad deseas recibir tu pedido para calcular el costo y plazo?'],
    dataSlots: ['Distrito o ciudad', 'Dirección de entrega'],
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
    mediaItems: [],
  },
  {
    id: 'confirmacion',
    kind: 'flow',
    presetKey: 'confirmacion',
    title: 'Confirmación',
    subtitle: 'Cobro',
    categoryBadge: 'Cobro',
    iconKind: 'check',
    accessibleFromAnywhere: false,
    prompt:
      'Confirma que la orden fue creada y entrega datos de seguimiento\n\nLa orden fue creada correctamente en el sistema',
    stepsInstructions:
      '1. Confirma el código de pedido generado.\n2. Indica los siguientes pasos de pago o despacho.\n3. Agradece la compra.',
    additionalInstructions: '',
    active: true,
    x: 450,
    y: 555,
    sendMode: 'texto',
    messages: ['¡Tu pedido fue confirmado! Te compartimos los detalles para tu seguimiento.'],
    dataSlots: [],
    mediaItems: [],
  },
  {
    id: 'despedida',
    kind: 'flow',
    presetKey: 'despedida',
    title: 'Despedida',
    subtitle: 'Cierre',
    categoryBadge: 'Cierre',
    iconKind: 'close',
    accessibleFromAnywhere: false,
    prompt: 'Cierra la conversación de forma cálida\n\nEl cliente indica que la conversación está terminando',
    stepsInstructions: '',
    additionalInstructions: 'No envíes mensajes largos si el cliente ya se despidió.',
    active: true,
    x: 70,
    y: 800,
    sendMode: 'texto',
    messages: ['¡Muchas gracias por escribirnos! Quedamos atentos para cuando necesites algo más.'],
    dataSlots: [],
    mediaItems: [],
  },
];

export const DEFAULT_FLOW_EDGES: FlowEdgeItem[] = [
  {
    id: 'e-start-saludo',
    from: 'start',
    to: 'saludo',
    condition: 'Inicio de conversación',
    description: '',
    isActive: true,
    conditionType: 'ai_conversation',
  },
  {
    id: 'e-saludo-catalogo',
    from: 'saludo',
    to: 'catalogo',
    condition: 'El cliente pregunta por productos, precios o catálogo',
    description: '',
    isActive: true,
    conditionType: 'ai_conversation',
  },
  {
    id: 'e-catalogo-carrito',
    from: 'catalogo',
    to: 'carrito',
    condition: 'El cliente ya eligió un producto o quiere finalizar su pedido',
    description: '',
    isActive: true,
    conditionType: 'ai_conversation',
  },
  {
    id: 'e-carrito-entrega',
    from: 'carrito',
    to: 'entrega',
    condition: 'El cliente ya dio los datos que pide este paso.',
    description: '',
    isActive: true,
    conditionType: 'ai_conversation',
    autoSkipMatch: 'all',
    autoSkipRules: [],
  },
  {
    id: 'e-entrega-confirmacion',
    from: 'entrega',
    to: 'confirmacion',
    condition: 'El cliente ya dio los datos que pide este paso.',
    description: '',
    isActive: true,
    conditionType: 'ai_conversation',
    autoSkipMatch: 'all',
    autoSkipRules: [{ id: 'askip-entrega-confirmacion', kind: 'required_fields_filled' }],
  },
  {
    id: 'e-confirmacion-despedida',
    from: 'confirmacion',
    to: 'despedida',
    condition: 'El cliente ya dio los datos que pide este paso.',
    description: '',
    isActive: true,
    conditionType: 'ai_conversation',
    autoSkipMatch: 'all',
    autoSkipRules: [{ id: 'askip-confirmacion-despedida', kind: 'required_fields_filled' }],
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
];

const PLACEHOLDER_MEMBER_EMAIL = 'contacto@lidini.com';

function isPlaceholderDemoMemberEmail(
  email?: string | null,
  expectedOwnerEmail?: string | null
): boolean {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean) return true;
  const cleanOwner = String(expectedOwnerEmail || '').trim().toLowerCase();
  return clean === PLACEHOLDER_MEMBER_EMAIL && cleanOwner !== PLACEHOLDER_MEMBER_EMAIL;
}

function sanitizeMembersList(
  members: BusinessMemberItem[] | undefined,
  expectedOwnerEmail?: string | null
): BusinessMemberItem[] {
  if (!Array.isArray(members)) return [];
  return members.filter(
    (m) => m && typeof m === 'object' && !isPlaceholderDemoMemberEmail(m.email, expectedOwnerEmail)
  );
}

export function buildDefaultWorkspaceConfig(
  storeName: string = '',
  ownerEmail: string = '',
  ownerPhone: string = '',
  country: string = 'Perú',
  ownerName: string = '',
  slug: string = ''
): WorkspaceConfigBundle {
  const safeEmail = (ownerEmail || '').trim().toLowerCase();
  const cleanStoreName = (storeName || '').trim();
  const resolvedOwnerName =
    (ownerName || '').trim() ||
    (cleanStoreName && cleanStoreName.toLowerCase() !== 'mi tienda' ? cleanStoreName : '') ||
    (safeEmail ? safeEmail.split('@')[0] : '');
  return {
    personality: {
      sellerName: 'Asistente',
      gender: 'Neutro',
      tone: 'amigable',
      responseLength: 'corto',
      emojiUsage: 'moderado',
      persuasionLevel: 'consultivo',
      useCustomerName: true,
      avoidRobotPhrases: true,
      customInstructions: '',
      generalInstructions: DEFAULT_GENERAL_SELLER_INSTRUCTIONS,
      lastPublishedAt: undefined,
    },
    messages: {
      handoffSituations: ['Problema con el pago', 'Sin stock'],
      pauseOnTransfer: true,
      transferMessage:
        'Te pondré en contacto con uno de nuestros asesores para que te atienda de forma personalizada.',
      onlinePaymentInstructions: DEFAULT_ONLINE_PAYMENT_INSTRUCTIONS,
      offlineEnabled: false,
      offlineMode: 'business_hours',
      offlineSchedule: DEFAULT_OFFLINE_SCHEDULE,
      offlineMessage:
        '¡Hola! Gracias por escribirnos. En este momento estamos fuera de nuestro horario de atención, pero apenas abramos te responderemos.',
      antiSpamEnabled: true,
      groupingDelaySeconds: 1.8,
      mediaInstructions: { ...DEFAULT_MEDIA_INSTRUCTIONS },
      lastPublishedAt: undefined,
    },
    flows: {
      mode: 'flujo',
      nodes: DEFAULT_FLOW_NODES.map((n) =>
        n.id === 'saludo'
          ? {
              ...n,
              prompt: `Eres asistente de ${storeName || 'Mi Tienda'}. Saluda al cliente de forma cálida, menciona tu nombre y pregunta brevemente en qué puedes ayudarle hoy.`,
            }
          : n
      ),
      edges: DEFAULT_FLOW_EDGES,
      lastPublishedAt: undefined,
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
            fixedMessage: '',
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
            writingStyle: 'Amable y servicial. Pregunta si desea resolver dudas de producto o entrega.',
            fixedMessage: '',
            sendCases: { noPago: true, hizoPregunta: true, mostroInteres: true, loVaAPensar: false },
            customRules: [],
          },
          second: {
            enabled: false,
            delayLabel: 'Sin segundo recordatorio',
            sellerWrites: false,
            writingStyle: 'Solo disponible para clientes Caliente.',
            fixedMessage: '',
            sendCases: { noPago: false, hizoPregunta: false, mostroInteres: false, loVaAPensar: false },
            customRules: [],
          },
        },
        caliente: {
          first: {
            enabled: true,
            delayLabel: '2-3h',
            sellerWrites: true,
            writingStyle: 'Corto y con cariño. Como mucho 1 emoji. No insiste más de una vez.',
            fixedMessage: '',
            sendCases: { noPago: true, hizoPregunta: true, mostroInteres: true, loVaAPensar: false },
            customRules: [],
          },
          second: {
            enabled: true,
            delayLabel: '22-23h',
            sellerWrites: true,
            writingStyle: 'Corto y con cariño. Como mucho 1 emoji. No insiste más de una vez.',
            fixedMessage: '',
            sendCases: { noPago: true, hizoPregunta: true, mostroInteres: true, loVaAPensar: false },
            customRules: [],
          },
        },
      },
      lastPublishedAt: undefined,
    },
    faqs: [],
    faqCategories: [],
    business: {
      country: country || 'Perú',
      currency: 'PEN - Sol Peruano',
      members: safeEmail
        ? [
            {
              id: `owner-${safeEmail}`,
              name: resolvedOwnerName || safeEmail.split('@')[0],
              email: safeEmail,
              phone: ownerPhone || '',
              role: 'Admin',
              isOwner: true,
            },
          ]
        : [],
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
      domains: {
        subdomainEnabled: true,
        subdomain: slug
          ? validarNombre(slug).valid
            ? validarNombre(slug).normalized
            : sanitizeSlugCandidate(slug)
          : '',
        subdomainUpdatedAt: null,
        canonicalRedirect: false,
        customDomains: [],
      },
    },
    integrations: {
      connectedIds: ['whatsapp'],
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
    visualCatalog: (() => {
      const defaultCatalogItem = buildDefaultStoreVisualCatalogItem(slug);
      return {
        draftItems: defaultCatalogItem ? [{ ...defaultCatalogItem }] : [],
        publishedItems: defaultCatalogItem ? [{ ...defaultCatalogItem }] : [],
        customized: false,
        lastPublishedAt: undefined,
      };
    })(),
    sellerOverview: {
      checklist: {
        vendedorCreado: true,
        productosSubidos: false,
        configRevisada: false,
        comunidadWa: false,
        canalConectado: false,
      },
      hasUnpublishedDraft: false,
      lastPublishedAt: undefined,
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
  seed?: {
    storeName?: string;
    email?: string;
    phone?: string;
    country?: string;
    ownerName?: string;
  }
): WorkspaceConfigBundle {
  const defaults = buildDefaultWorkspaceConfig(
    seed?.storeName,
    seed?.email,
    seed?.phone,
    seed?.country,
    seed?.ownerName,
    slug
  );
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(storageKey(slug));
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<WorkspaceConfigBundle>;
    const sanitizedParsedMembers = sanitizeMembersList(parsed.business?.members, seed?.email);
    const resolvedMembers =
      sanitizedParsedMembers.length > 0 ? sanitizedParsedMembers : defaults.business.members;
    const sanitizedRecipients = Array.isArray(parsed.business?.notifications?.recipientEmails)
      ? parsed.business!.notifications!.recipientEmails.filter(
          (em) => !isPlaceholderDemoMemberEmail(em, seed?.email)
        )
      : defaults.business.notifications.recipientEmails;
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
              enabled: false,
              delayLabel: 'Sin segundo recordatorio',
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
              enabled: false,
              delayLabel: 'Sin segundo recordatorio',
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
      faqCategories: Array.isArray(parsed.faqCategories)
        ? parsed.faqCategories
            .map((c: any) => String(c || '').trim())
            .filter(Boolean)
        : defaults.faqCategories,
      business: {
        ...defaults.business,
        ...(parsed.business || {}),
        members: resolvedMembers,
        modules: {
          ...defaults.business.modules,
          ...(parsed.business?.modules || {}),
        },
        notifications: {
          ...defaults.business.notifications,
          ...(parsed.business?.notifications || {}),
          recipientEmails: sanitizedRecipients,
        },
        domains: {
          ...defaults.business.domains,
          ...(parsed.business?.domains || {}),
          subdomainEnabled: true,
          subdomain:
            parsed.business?.domains?.subdomain !== undefined
              ? String(parsed.business.domains.subdomain || '').toLowerCase()
              : defaults.business.domains.subdomain,
          customDomains: Array.isArray(parsed.business?.domains?.customDomains)
            ? parsed.business!.domains!.customDomains
            : defaults.business.domains.customDomains,
        },
      },
      integrations: {
        ...defaults.integrations,
        ...(parsed.integrations || {}),
        connectedIds: filterActiveIntegrationIds(
          Array.isArray(parsed.integrations?.connectedIds)
            ? parsed.integrations!.connectedIds
            : defaults.integrations.connectedIds
        ),
        details:
          parsed.integrations?.details && typeof parsed.integrations.details === 'object'
            ? parsed.integrations.details
            : {},
      },
      metrics: {
        ...defaults.metrics,
        ...(parsed.metrics || {}),
        panels: parsed.metrics?.panels?.length ? parsed.metrics.panels : defaults.metrics.panels,
      },
      visualCatalog: (() => {
        const parsedDraft = Array.isArray(parsed.visualCatalog?.draftItems)
          ? parsed.visualCatalog!.draftItems
          : [];
        const parsedPublished = Array.isArray(parsed.visualCatalog?.publishedItems)
          ? parsed.visualCatalog!.publishedItems
          : [];
        const explicitCustomized =
          typeof parsed.visualCatalog?.customized === 'boolean'
            ? parsed.visualCatalog!.customized
            : undefined;
        const hasParsedItems = parsedDraft.length > 0 || parsedPublished.length > 0;
        const isCustomized = explicitCustomized ?? hasParsedItems;

        if (!isCustomized && !hasParsedItems && defaults.visualCatalog.draftItems.length > 0) {
          return {
            ...defaults.visualCatalog,
            lastPublishedAt: parsed.visualCatalog?.lastPublishedAt ?? defaults.visualCatalog.lastPublishedAt,
          };
        }

        return {
          ...defaults.visualCatalog,
          ...(parsed.visualCatalog || {}),
          draftItems: Array.isArray(parsed.visualCatalog?.draftItems)
            ? parsed.visualCatalog!.draftItems
            : defaults.visualCatalog.draftItems,
          publishedItems: Array.isArray(parsed.visualCatalog?.publishedItems)
            ? parsed.visualCatalog!.publishedItems
            : defaults.visualCatalog.publishedItems,
          customized: isCustomized,
        };
      })(),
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

const BACKEND_SYNC_SECTIONS = new Set<keyof WorkspaceConfigBundle>([
  'personality',
  'messages',
  'flows',
  'reminders',
  'faqs',
  'faqCategories',
  'visualCatalog',
  'sellerOverview',
]);

const WORKSPACE_SETTINGS_SYNC_SECTIONS = new Set<keyof WorkspaceConfigBundle>([
  'business',
  'integrations',
  'metrics',
]);

const dbSummaryBySlug = new Map<string, AgentDbSummaryDTO>();
const syncTimersBySlug = new Map<string, number>();
const workspaceSyncTimersBySlug = new Map<string, number>();
const inFlightAgentWriteCountBySlug = new Map<string, number>();
const agentWriteChainBySlug = new Map<string, Promise<unknown>>();
const inFlightWorkspaceWritesBySlug = new Set<string>();
const inFlightWorkspaceWriteCountBySlug = new Map<string, number>();
const workspaceWriteChainBySlug = new Map<string, Promise<unknown>>();
const lastWriteFinishedAtBySlug = new Map<string, number>();
const transientRawApiKeysById = new Map<string, string>();
let flushListenersAttached = false;

export function hasPendingWorkspaceWrites(slug?: string): boolean {
  const clean = (slug || '').toLowerCase().trim();
  if (!clean) {
    let anyAgentInFlight = false;
    for (const count of inFlightAgentWriteCountBySlug.values()) {
      if (count > 0) {
        anyAgentInFlight = true;
        break;
      }
    }
    return (
      syncTimersBySlug.size > 0 ||
      workspaceSyncTimersBySlug.size > 0 ||
      anyAgentInFlight ||
      inFlightWorkspaceWritesBySlug.size > 0
    );
  }
  if (
    syncTimersBySlug.has(clean) ||
    workspaceSyncTimersBySlug.has(clean) ||
    (inFlightAgentWriteCountBySlug.get(clean) || 0) > 0 ||
    inFlightWorkspaceWritesBySlug.has(clean)
  ) {
    return true;
  }
  const lastFinished = lastWriteFinishedAtBySlug.get(clean) || 0;
  return Date.now() - lastFinished < 2200;
}

function enqueueAgentWrite<T>(cleanSlug: string, task: () => Promise<T>): Promise<T> {
  const prevCount = inFlightAgentWriteCountBySlug.get(cleanSlug) || 0;
  inFlightAgentWriteCountBySlug.set(cleanSlug, prevCount + 1);
  const previous = agentWriteChainBySlug.get(cleanSlug) || Promise.resolve();
  const nextPromise = previous
    .catch(() => undefined)
    .then(task)
    .finally(() => {
      const cur = (inFlightAgentWriteCountBySlug.get(cleanSlug) || 1) - 1;
      if (cur <= 0) {
        inFlightAgentWriteCountBySlug.delete(cleanSlug);
      } else {
        inFlightAgentWriteCountBySlug.set(cleanSlug, cur);
      }
      lastWriteFinishedAtBySlug.set(cleanSlug, Date.now());
    });
  agentWriteChainBySlug.set(cleanSlug, nextPromise);
  return nextPromise;
}

function isRestrictedSessionMember(): boolean {
  const session = getActiveSession();
  return Boolean(session && !session.isAdmin && session.currentUserAccessRole === 'Usuario');
}

function enqueueWorkspaceWrite<T>(cleanSlug: string, task: () => Promise<T>): Promise<T> {
  const prevCount = inFlightWorkspaceWriteCountBySlug.get(cleanSlug) || 0;
  inFlightWorkspaceWriteCountBySlug.set(cleanSlug, prevCount + 1);
  inFlightWorkspaceWritesBySlug.add(cleanSlug);
  const previous = workspaceWriteChainBySlug.get(cleanSlug) || Promise.resolve();
  const nextPromise = previous
    .catch(() => undefined)
    .then(task)
    .finally(() => {
      const cur = (inFlightWorkspaceWriteCountBySlug.get(cleanSlug) || 1) - 1;
      if (cur <= 0) {
        inFlightWorkspaceWriteCountBySlug.delete(cleanSlug);
        inFlightWorkspaceWritesBySlug.delete(cleanSlug);
      } else {
        inFlightWorkspaceWriteCountBySlug.set(cleanSlug, cur);
      }
      lastWriteFinishedAtBySlug.set(cleanSlug, Date.now());
    });
  workspaceWriteChainBySlug.set(cleanSlug, nextPromise);
  return nextPromise;
}

function executeAgentBackendSync(cleanSlug: string): void {
  if (!cleanSlug || cleanSlug === 'default') return;
  if (isRestrictedSessionMember()) return;
  void enqueueAgentWrite(cleanSlug, async () => {
    const latest = loadWorkspaceConfig(cleanSlug);
    const res = await saveAgentConfigApi(
      { patch: serializeAgentBundleForBackend(latest), publish: false },
      cleanSlug
    );
    if (!res?.success) {
      notifyAction(res?.error || 'No se pudieron guardar los cambios del vendedor.', 'error');
    }
    return res;
  });
}

function executeWorkspaceBackendSync(cleanSlug: string): void {
  if (!cleanSlug || cleanSlug === 'default') return;
  if (isRestrictedSessionMember()) return;
  void enqueueWorkspaceWrite(cleanSlug, async () => {
    const latest = loadWorkspaceConfig(cleanSlug);
    const rawKeyIdsUsed: string[] = [];
    const apiKeysPayload = (latest.business.apiKeys || []).map((ak) => {
      const rawKey = transientRawApiKeysById.get(ak.id);
      if (rawKey) rawKeyIdsUsed.push(ak.id);
      const isPub =
        ak.keyType === 'publishable' || String(ak.prefix || '').startsWith('pk_live_');
      return {
        id: ak.id,
        name: ak.name,
        prefix: ak.prefix,
        secretPreview: ak.secretPreview,
        keyType: isPub ? 'publishable' : 'secret',
        ...(isPub && ak.publicKey ? { publicKey: ak.publicKey } : {}),
        ...(isPub ? { allowedOrigins: Array.isArray(ak.allowedOrigins) ? ak.allowedOrigins : [] } : {}),
        ...(rawKey ? { rawKey } : {}),
        scope: ak.scope,
        active: ak.active,
      };
    });
    const activeIntegrationIds = filterActiveIntegrationIds(latest.integrations.connectedIds || []);
    const integrationDetails = latest.integrations.details || {};
    const knownProviderKeys = Array.from(
      new Set([...activeIntegrationIds, ...Object.keys(integrationDetails)])
    ).filter((id) => filterActiveIntegrationIds([id]).length > 0);
    const activeSet = new Set(activeIntegrationIds);

    const cleanMembersPayload = [
      ...sanitizeMembersList(latest.business.members).map((m) => ({
        id: m.id,
        name: m.name,
        email: m.email,
        phone: m.phone || '',
        role: m.role,
        status: 'active',
        isOwner: Boolean(m.isOwner),
      })),
      ...(latest.business.pendingInvites || []).map((inv) => ({
        id: inv.id,
        name: inv.email.split('@')[0] || 'Invitado',
        email: inv.email,
        phone: '',
        role: inv.role,
        status: 'pending',
        isOwner: false,
      })),
    ];

    const res = await saveWorkspaceSettingsToBackend(cleanSlug, {
      moduleMayoristas: latest.business.modules.mayoristas,
      moduleAsesores: latest.business.modules.asesores,
      notifySoundEnabled: latest.business.notifications.soundEnabled,
      notifyEmailNewOrder: latest.business.notifications.emailNewOrder,
      notifyEmailLowStock: latest.business.notifications.emailLowStock,
      notifyEmailDailySummary: latest.business.notifications.emailDailySummary,
      notifyRecipientEmails: latest.business.notifications.recipientEmails.filter(
        (em) => !isPlaceholderDemoMemberEmail(em)
      ),
      metricsConfigJson: latest.metrics,
      ...(cleanMembersPayload.length > 0 ? { members: cleanMembersPayload } : {}),
      mayaNumbers: (latest.business.mayaNumbers || []).map((mn) => ({
        id: mn.id,
        label: mn.label,
        phone: mn.phone,
        permissions: [mn.permissions],
        active: mn.active,
      })),
      billingCards: (latest.business.billingCards || []).map((bc) => ({
        id: bc.id,
        brand: bc.brand,
        last4: bc.last4,
        expiry: bc.expiry,
        holderName: bc.holderName,
        isDefault: bc.isDefault,
      })),
      apiKeys: apiKeysPayload,
      integrations: knownProviderKeys.map((id) => {
        const detail = integrationDetails[id];
        const isConnected = activeSet.has(id);
        return {
          providerKey: id,
          isConnected,
          ...(detail?.externalLabel ? { externalLabel: detail.externalLabel } : {}),
          ...(detail?.configJson ? { configJson: detail.configJson } : {}),
          ...(detail?.connectedAt ? { connectedAt: detail.connectedAt } : {}),
        };
      }),
    });

    if (res.success) {
      for (const usedId of rawKeyIdsUsed) {
        transientRawApiKeysById.delete(usedId);
      }
    } else {
      notifyAction(res.error || 'No se pudo guardar la configuración en el servidor.', 'error');
    }
    return res;
  });
}

export function flushPendingWorkspaceSyncs(slug?: string): void {
  if (typeof window === 'undefined') return;
  const targetClean = slug ? slug.toLowerCase().trim() : null;
  for (const [s, timerId] of Array.from(syncTimersBySlug.entries())) {
    if (!targetClean || s === targetClean) {
      window.clearTimeout(timerId);
      syncTimersBySlug.delete(s);
      executeAgentBackendSync(s);
    }
  }
  for (const [s, timerId] of Array.from(workspaceSyncTimersBySlug.entries())) {
    if (!targetClean || s === targetClean) {
      window.clearTimeout(timerId);
      workspaceSyncTimersBySlug.delete(s);
      executeWorkspaceBackendSync(s);
    }
  }
}

function ensureFlushListeners(): void {
  if (flushListenersAttached || typeof window === 'undefined') return;
  flushListenersAttached = true;
  window.addEventListener('beforeunload', () => {
    flushPendingWorkspaceSyncs();
  });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushPendingWorkspaceSyncs();
      }
    });
  }
}

export function getStoredAgentDbSummary(slug?: string): AgentDbSummaryDTO | null {
  const clean = (slug || '').toLowerCase().trim();
  return clean ? dbSummaryBySlug.get(clean) || null : null;
}

function parseDelayMinutes(delayLabel: string): number {
  const s = (delayLabel || '').toLowerCase();
  const numMatch = s.match(/(\d+)/);
  const num = numMatch ? Number(numMatch[1]) : 60;
  if (s.includes('día') || s.includes('dia')) return num * 1440;
  if (s.includes('hora')) return num * 60;
  return num;
}

export function serializeAgentBundleForBackend(ws: WorkspaceConfigBundle): Record<string, any> {
  const persuasionMap: Record<SellerPersonalityConfig['persuasionLevel'], number> = {
    consultivo: 35,
    equilibrado: 65,
    directo: 90,
  };
  const genderMap: Record<SellerPersonalityConfig['gender'], string> = {
    Femenino: 'femenino',
    Masculino: 'masculino',
    Neutro: 'neutro',
  };

  const mapBackendNodeKind = (n: FlowNodeItem): string => {
    if (n.kind === 'greeting' || n.id === 'saludo') return 'saludo';
    if (n.kind === 'handoff' || n.id === 'derivacion') return 'derivacion';
    if (n.id === 'asesoria') return 'asesoria';
    if (n.id === 'recomendacion' || n.id === 'recomendaciones') return 'recomendacion';
    return 'custom';
  };

  const reminderRules: Array<{
    id: string;
    label: string;
    delayMinutes: number;
    enabled: boolean;
    message: string;
    temperature: ReminderTemperatureKey;
    stepKey: 'first' | 'second';
    sellerWrites: boolean;
    writingStyle: string;
    fixedMessage: string;
    sendCases: ReminderStepConfig['sendCases'];
    customRules: ReminderCustomRule[];
    attachmentName?: string;
    attachmentUrl?: string;
  }> = [];
  (['frio', 'tibio', 'caliente'] as const).forEach((temp) => {
    (['first', 'second'] as const).forEach((stepKey) => {
      if (stepKey === 'second' && temp !== 'caliente') return;
      const st = ws.reminders.steps[temp][stepKey];
      reminderRules.push({
        id: `rem-${temp}-${stepKey}`,
        label: `Recordatorio ${stepKey === 'first' ? '1' : '2'} (${temp})`,
        delayMinutes: parseDelayMinutes(st.delayLabel),
        enabled: Boolean(st.enabled),
        message: st.sellerWrites ? '' : st.fixedMessage || '',
        temperature: temp,
        stepKey,
        sellerWrites: Boolean(st.sellerWrites),
        writingStyle: st.writingStyle || '',
        fixedMessage: st.fixedMessage || '',
        sendCases: st.sendCases,
        customRules: st.customRules || [],
        ...(st.attachmentName ? { attachmentName: st.attachmentName } : {}),
        ...(st.attachmentUrl && !st.attachmentUrl.startsWith('blob:') && !st.attachmentUrl.startsWith('data:')
          ? { attachmentUrl: st.attachmentUrl }
          : {}),
      });
    });
  });

  return {
    personality: {
      sellerName: ws.personality.sellerName,
      gender: genderMap[ws.personality.gender] || 'femenino',
      tone: ws.personality.tone,
      responseLength: ws.personality.responseLength,
      emojiUsage: ws.personality.emojiUsage,
      persuasionLevel: persuasionMap[ws.personality.persuasionLevel] ?? 65,
      useCustomerName: ws.personality.useCustomerName,
      avoidRobotPhrases: ws.personality.avoidRobotPhrases,
      customInstructions: ws.personality.customInstructions,
      generalInstructions:
        typeof ws.personality.generalInstructions === 'string'
          ? ws.personality.generalInstructions
          : DEFAULT_GENERAL_SELLER_INSTRUCTIONS,
      lastPublishedAt: ws.personality.lastPublishedAt,
    },
    messages: {
      handoffSituations: (ws.messages.handoffSituations || []).join(', '),
      handoffSituationsList: ws.messages.handoffSituations || [],
      pauseOnTransfer: ws.messages.pauseOnTransfer,
      transferMessage: ws.messages.transferMessage,
      onlinePaymentInstructions:
        typeof ws.messages.onlinePaymentInstructions === 'string'
          ? ws.messages.onlinePaymentInstructions
          : DEFAULT_ONLINE_PAYMENT_INSTRUCTIONS,
      offlineEnabled: ws.messages.offlineEnabled,
      offlineMode: ws.messages.offlineMode,
      offlineSchedule: (ws.messages.offlineSchedule || []).map((d) => ({
        day: d.day,
        active: d.enabled,
        enabled: d.enabled,
        start: d.from,
        from: d.from,
        end: d.to,
        to: d.to,
      })),
      offlineMessage: ws.messages.offlineMessage,
      antiSpamEnabled: ws.messages.antiSpamEnabled,
      groupingDelaySeconds: ws.messages.groupingDelaySeconds,
      maxMessagesBeforeGrouping: 5,
      mediaInstructions: ws.messages.mediaInstructions || { ...DEFAULT_MEDIA_INSTRUCTIONS },
      lastPublishedAt: ws.messages.lastPublishedAt,
    },
    flows: {
      canvasMode: 'flujo',
      mode: 'flujo',
      textRulesOverride: ws.flows.textRulesOverride ?? null,
      copilotAutoApply: Boolean(ws.flows.copilotAutoApply),
      copilotAutoApplyExpiresAt: ws.flows.copilotAutoApplyExpiresAt || null,
      nodes: (ws.flows.nodes || []).map((n) => {
        const structuredSlots = Array.isArray(n.structuredSlots) ? n.structuredSlots : undefined;
        const slotNames = structuredSlots
          ? structuredSlots.map((s) => s.name).filter(Boolean)
          : n.dataSlots || [];
        const greetingMsgs =
          Array.isArray(n.greetingItems) && n.greetingItems.length > 0
            ? n.greetingItems
                .map((g) => (g.kind === 'link' ? g.url || g.text || '' : g.kind === 'text' ? g.text || '' : g.name || ''))
                .filter(Boolean)
            : n.messages || [];
        const mediaAttach = Array.isArray(n.mediaAttachments) ? n.mediaAttachments : undefined;
        const mediaNames = mediaAttach
          ? mediaAttach.map((m) => m.name).filter(Boolean)
          : n.mediaItems || [];
        return {
          ...n,
          uiKind: n.kind,
          kind: mapBackendNodeKind(n),
          isActive: n.active,
          position: { x: n.x, y: n.y },
          messages: greetingMsgs,
          dataSlots: structuredSlots
            ? structuredSlots.map((s) => ({
                id: s.id,
                name: s.name,
                type:
                  s.type === 'Número'
                    ? 'number'
                    : s.type === 'Lista de opciones'
                      ? 'select'
                      : s.type === 'Email' || s.type === 'Correo'
                        ? 'email'
                        : s.type === 'Teléfono'
                          ? 'phone'
                          : s.type === 'Dirección'
                            ? 'address'
                            : s.type === 'Producto'
                              ? 'product'
                              : s.type === 'Fecha'
                                ? 'date'
                                : s.type === 'Pago'
                                  ? 'payment'
                                  : 'text',
                required: Boolean(s.required),
                description: s.description,
                ...(Array.isArray(s.options) ? { options: s.options } : {}),
              }))
            : (n.dataSlots || []).map((slotName, idx) => ({
                id: `slot-${n.id}-${idx}`,
                name: slotName,
                type: 'text',
                required: false,
              })),
          uiDataSlots: slotNames,
          mediaItems: mediaAttach
            ? mediaAttach.map((m) => ({
                id: m.id,
                name: m.name,
                type:
                  m.kind === 'pdf'
                    ? 'pdf'
                    : m.kind === 'video'
                      ? 'video'
                      : m.kind === 'audio'
                        ? 'audio'
                        : 'image',
                url: m.url || m.dataUrl,
                ...(m.mimeType ? { mimeType: m.mimeType } : {}),
                ...(typeof m.durationSec === 'number' ? { durationSec: m.durationSec } : {}),
              }))
            : (n.mediaItems || []).map((m, idx) => ({
                id: `media-${n.id}-${idx}`,
                name: m,
                type: 'image',
              })),
          uiMediaItems: mediaNames,
        };
      }),
      edges: (ws.flows.edges || []).map((e) => ({
        ...e,
        source: e.from,
        target: e.to,
        label: e.condition || 'Cuando corresponda',
        description: e.description || '',
        isActive: e.isActive !== false,
        uiConditionType: e.conditionType || 'ai_conversation',
        conditionType:
          e.conditionType === 'all_instructions'
            ? 'siempre'
            : e.conditionType === 'structured_conditions'
              ? 'si_usuario_dice'
              : 'cuando_corresponda',
      })),
      lastPublishedAt: ws.flows.lastPublishedAt,
    },
    reminders: {
      enabled: reminderRules.some((r) => r.enabled),
      maxRemindersPerConversation: 2,
      quietHoursEnabled: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '08:00',
      rules: reminderRules,
      activeTemp: ws.reminders.activeTemp,
      steps: ws.reminders.steps,
      lastPublishedAt: ws.reminders.lastPublishedAt,
    },
    faqs: ws.faqs || [],
    ...(Array.isArray(ws.faqCategories) ? { faqCategories: ws.faqCategories } : {}),
    visualCatalog: {
      draftItems: (ws.visualCatalog.draftItems || []).map((it) => ({
        ...it,
        category: (it as any).category || 'Catálogo',
        sizeLabel: it.fileSizeLabel,
      })),
      publishedItems: (ws.visualCatalog.publishedItems || []).map((it) => ({
        ...it,
        category: (it as any).category || 'Catálogo',
        sizeLabel: it.fileSizeLabel,
      })),
      ...(typeof ws.visualCatalog.customized === 'boolean'
        ? { customized: ws.visualCatalog.customized }
        : {}),
      lastPublishedAt: ws.visualCatalog.lastPublishedAt,
    },
    sellerOverview: {
      isActive: true,
      hasPublishedOnce: Boolean(ws.sellerOverview.lastPublishedAt),
      hasUnsavedDraftChanges: ws.sellerOverview.hasUnpublishedDraft,
      lastPublishedAt: ws.sellerOverview.lastPublishedAt || '',
      checklist: ws.sellerOverview.checklist,
      hasUnpublishedDraft: ws.sellerOverview.hasUnpublishedDraft,
    },
  };
}

function mapBackendPersonalityToWorkspace(
  bPersRaw: Record<string, any> | null | undefined,
  fallback: SellerPersonalityConfig
): SellerPersonalityConfig {
  const bPers = bPersRaw && typeof bPersRaw === 'object' ? bPersRaw : {};
  const persuasionLevel: SellerPersonalityConfig['persuasionLevel'] =
    bPers.persuasionLevel === 'consultivo' ||
    bPers.persuasionLevel === 'equilibrado' ||
    bPers.persuasionLevel === 'directo'
      ? bPers.persuasionLevel
      : typeof bPers.persuasionLevel === 'number'
        ? bPers.persuasionLevel <= 48
          ? 'consultivo'
          : bPers.persuasionLevel <= 78
            ? 'equilibrado'
            : 'directo'
        : fallback.persuasionLevel;

  const rawGender = String(bPers.gender || '').toLowerCase();
  const gender: SellerPersonalityConfig['gender'] =
    rawGender === 'masculino'
      ? 'Masculino'
      : rawGender === 'neutro'
        ? 'Neutro'
        : rawGender === 'femenino'
          ? 'Femenino'
          : fallback.gender;

  return {
    ...fallback,
    ...(typeof bPers.sellerName === 'string' && bPers.sellerName.trim() ? { sellerName: bPers.sellerName } : {}),
    gender,
    tone: bPers.tone || fallback.tone,
    responseLength: bPers.responseLength || fallback.responseLength,
    emojiUsage: bPers.emojiUsage || fallback.emojiUsage,
    persuasionLevel,
    useCustomerName:
      typeof bPers.useCustomerName === 'boolean' ? bPers.useCustomerName : fallback.useCustomerName,
    avoidRobotPhrases:
      typeof bPers.avoidRobotPhrases === 'boolean' ? bPers.avoidRobotPhrases : fallback.avoidRobotPhrases,
    customInstructions:
      typeof bPers.customInstructions === 'string' ? bPers.customInstructions : fallback.customInstructions,
    generalInstructions:
      typeof bPers.generalInstructions === 'string'
        ? bPers.generalInstructions
        : fallback.generalInstructions ?? DEFAULT_GENERAL_SELLER_INSTRUCTIONS,
    lastPublishedAt: bPers.lastPublishedAt || fallback.lastPublishedAt,
  };
}

function mapBackendMessagesToWorkspace(
  bMsgRaw: Record<string, any> | null | undefined,
  fallback: SellerMessagesConfig
): SellerMessagesConfig {
  const bMsg = bMsgRaw && typeof bMsgRaw === 'object' ? bMsgRaw : {};
  const handoffSituations: string[] = Array.isArray(bMsg.handoffSituationsList)
    ? bMsg.handoffSituationsList.filter(Boolean)
    : Array.isArray(bMsg.handoffSituations)
      ? bMsg.handoffSituations.filter(Boolean)
      : typeof bMsg.handoffSituations === 'string' && bMsg.handoffSituations.trim()
        ? bMsg.handoffSituations
            .split(',')
            .map((s: string) => s.trim())
            .filter(Boolean)
        : fallback.handoffSituations;

  const offlineSchedule: OfflineDayRule[] =
    Array.isArray(bMsg.offlineSchedule) && bMsg.offlineSchedule.length > 0
      ? bMsg.offlineSchedule.map((d: any) => ({
          day: String(d.day || 'Lunes'),
          enabled: Boolean(d.enabled ?? d.active),
          from: String(d.from ?? d.start ?? '09:00'),
          to: String(d.to ?? d.end ?? '18:00'),
        }))
      : fallback.offlineSchedule;

  return {
    ...fallback,
    handoffSituations,
    pauseOnTransfer:
      typeof bMsg.pauseOnTransfer === 'boolean' ? bMsg.pauseOnTransfer : fallback.pauseOnTransfer,
    transferMessage:
      typeof bMsg.transferMessage === 'string' ? bMsg.transferMessage : fallback.transferMessage,
    onlinePaymentInstructions:
      typeof bMsg.onlinePaymentInstructions === 'string'
        ? bMsg.onlinePaymentInstructions
        : fallback.onlinePaymentInstructions ?? DEFAULT_ONLINE_PAYMENT_INSTRUCTIONS,
    offlineEnabled:
      typeof bMsg.offlineEnabled === 'boolean' ? bMsg.offlineEnabled : fallback.offlineEnabled,
    offlineMode:
      bMsg.offlineMode === 'custom' || bMsg.offlineMode === 'business_hours'
        ? bMsg.offlineMode
        : fallback.offlineMode,
    offlineSchedule,
    offlineMessage:
      typeof bMsg.offlineMessage === 'string' ? bMsg.offlineMessage : fallback.offlineMessage,
    antiSpamEnabled:
      typeof bMsg.antiSpamEnabled === 'boolean' ? bMsg.antiSpamEnabled : fallback.antiSpamEnabled,
    groupingDelaySeconds:
      typeof bMsg.groupingDelaySeconds === 'number'
        ? bMsg.groupingDelaySeconds
        : fallback.groupingDelaySeconds,
    mediaInstructions:
      bMsg.mediaInstructions && typeof bMsg.mediaInstructions === 'object'
        ? {
            imageAndVideoInstruction:
              typeof bMsg.mediaInstructions.imageAndVideoInstruction === 'string' &&
              bMsg.mediaInstructions.imageAndVideoInstruction.trim()
                ? bMsg.mediaInstructions.imageAndVideoInstruction
                : DEFAULT_MEDIA_INSTRUCTIONS.imageAndVideoInstruction,
            stickerInstruction:
              typeof bMsg.mediaInstructions.stickerInstruction === 'string' &&
              bMsg.mediaInstructions.stickerInstruction.trim()
                ? bMsg.mediaInstructions.stickerInstruction
                : DEFAULT_MEDIA_INSTRUCTIONS.stickerInstruction,
            audioInstruction:
              typeof bMsg.mediaInstructions.audioInstruction === 'string' &&
              bMsg.mediaInstructions.audioInstruction.trim()
                ? bMsg.mediaInstructions.audioInstruction
                : DEFAULT_MEDIA_INSTRUCTIONS.audioInstruction,
            audioSilenceToken:
              typeof bMsg.mediaInstructions.audioSilenceToken === 'string' &&
              bMsg.mediaInstructions.audioSilenceToken.trim()
                ? bMsg.mediaInstructions.audioSilenceToken
                : DEFAULT_MEDIA_INSTRUCTIONS.audioSilenceToken,
          }
        : fallback.mediaInstructions || { ...DEFAULT_MEDIA_INSTRUCTIONS },
    lastPublishedAt: bMsg.lastPublishedAt || fallback.lastPublishedAt,
  };
}

function mapBackendFlowsToWorkspace(
  bFlowsRaw: Record<string, any> | null | undefined,
  fallback: SellerFlowsConfig
): SellerFlowsConfig {
  const bFlows = bFlowsRaw && typeof bFlowsRaw === 'object' ? bFlowsRaw : {};
  const hasUiFlowNodes =
    Array.isArray(bFlows.nodes) &&
    bFlows.nodes.some((n: any) => n && (n.uiKind || n.x !== undefined || n.id === 'start'));

  const mappedNodes: FlowNodeItem[] = hasUiFlowNodes
    ? bFlows.nodes.map((n: any, idx: number): FlowNodeItem => {
        const uiKind: FlowNodeItem['kind'] =
          n.uiKind ||
          (n.kind === 'saludo'
            ? 'greeting'
            : n.kind === 'derivacion'
              ? 'handoff'
              : n.id === 'start'
                ? 'start'
                : 'flow');
        const dataSlots: string[] = Array.isArray(n.uiDataSlots)
          ? n.uiDataSlots
          : Array.isArray(n.dataSlots)
            ? n.dataSlots.map((s: any) => (typeof s === 'string' ? s : String(s?.name || ''))).filter(Boolean)
            : [];
        const mediaItems: string[] = Array.isArray(n.uiMediaItems)
          ? n.uiMediaItems
          : Array.isArray(n.mediaItems)
            ? n.mediaItems.map((m: any) => (typeof m === 'string' ? m : String(m?.name || ''))).filter(Boolean)
            : [];
        return {
          id: String(n.id || `node-${idx}`),
          kind: uiKind,
          presetKey: n.presetKey ? String(n.presetKey) : undefined,
          title: String(n.title || 'Paso'),
          subtitle: String(n.subtitle || 'Flujo'),
          categoryBadge: n.categoryBadge,
          iconKind: n.iconKind,
          accessibleFromAnywhere: Boolean(n.accessibleFromAnywhere),
          accessibleCondition: n.accessibleCondition ? String(n.accessibleCondition) : undefined,
          prompt: String(n.prompt || ''),
          stepsInstructions: n.stepsInstructions ? String(n.stepsInstructions) : '',
          additionalInstructions: n.additionalInstructions ? String(n.additionalInstructions) : '',
          ...(typeof n.responseExample === 'string' && n.responseExample ? { responseExample: n.responseExample } : {}),
          active: n.active !== undefined ? Boolean(n.active) : n.isActive !== undefined ? Boolean(n.isActive) : true,
          x: typeof n.x === 'number' ? n.x : typeof n.position?.x === 'number' ? n.position.x : 260,
          y: typeof n.y === 'number' ? n.y : typeof n.position?.y === 'number' ? n.position.y : 160 + idx * 140,
          sendMode: n.sendMode || 'texto',
          messages: Array.isArray(n.messages) ? n.messages.map(String) : [],
          dataSlots,
          mediaItems,
          ...(Array.isArray(n.greetingItems) ? { greetingItems: n.greetingItems } : {}),
          ...(n.greetingSendMode ? { greetingSendMode: n.greetingSendMode } : {}),
          ...(n.greetingFallbackMessage !== undefined ? { greetingFallbackMessage: String(n.greetingFallbackMessage) } : {}),
          ...(n.productPresentation ? { productPresentation: n.productPresentation } : {}),
          ...(Array.isArray(n.structuredSlots) ? { structuredSlots: n.structuredSlots } : {}),
          ...(n.askSlotsMode ? { askSlotsMode: n.askSlotsMode } : {}),
          ...(Array.isArray(n.autoRules) ? { autoRules: n.autoRules } : {}),
          ...(Array.isArray(n.mediaAttachments) ? { mediaAttachments: n.mediaAttachments } : {}),
          ...(Array.isArray(n.checkoutVariations) ? { checkoutVariations: n.checkoutVariations } : {}),
          ...(n.activeCheckoutVariationId ? { activeCheckoutVariationId: String(n.activeCheckoutVariationId) } : {}),
          ...(n.orderCreationPosition ? { orderCreationPosition: n.orderCreationPosition } : {}),
        };
      })
    : fallback.nodes;

  const hasUiFlowEdges =
    Array.isArray(bFlows.edges) &&
    bFlows.edges.some((e: any) => e && (e.from || e.uiConditionType));

  const mappedEdges: FlowEdgeItem[] = hasUiFlowEdges
    ? bFlows.edges.map((e: any, idx: number): FlowEdgeItem => ({
        id: String(e.id || `edge-${idx}`),
        from: String(e.from || e.source || ''),
        to: String(e.to || e.target || ''),
        condition: String(e.condition ?? e.label ?? ''),
        ...(e.description !== undefined ? { description: String(e.description) } : {}),
        ...(e.isActive !== undefined ? { isActive: Boolean(e.isActive) } : {}),
        conditionType: e.uiConditionType || 'ai_conversation',
        structuredRules: Array.isArray(e.structuredRules) ? e.structuredRules : undefined,
        ...(e.autoSkipMatch ? { autoSkipMatch: e.autoSkipMatch } : {}),
        ...(Array.isArray(e.autoSkipRules) ? { autoSkipRules: e.autoSkipRules } : {}),
      }))
    : fallback.edges;

  return {
    mode:
      bFlows.mode === 'copiloto' || bFlows.mode === 'chat' || bFlows.mode === 'flujo'
        ? bFlows.mode
        : bFlows.canvasMode === 'chat'
          ? 'chat'
          : bFlows.canvasMode === 'copiloto'
            ? 'copiloto'
            : fallback.mode,
    nodes: mappedNodes,
    edges: mappedEdges,
    ...(bFlows.textRulesOverride !== undefined
      ? { textRulesOverride: bFlows.textRulesOverride ? String(bFlows.textRulesOverride) : null }
      : fallback.textRulesOverride !== undefined
        ? { textRulesOverride: fallback.textRulesOverride }
        : {}),
    copilotAutoApply:
      typeof bFlows.copilotAutoApply === 'boolean' ? bFlows.copilotAutoApply : fallback.copilotAutoApply,
    copilotAutoApplyExpiresAt:
      typeof bFlows.copilotAutoApplyExpiresAt === 'string'
        ? bFlows.copilotAutoApplyExpiresAt
        : bFlows.copilotAutoApplyExpiresAt === null
          ? null
          : fallback.copilotAutoApplyExpiresAt,
    lastPublishedAt: bFlows.lastPublishedAt || fallback.lastPublishedAt,
  };
}

export function hydrateWorkspaceConfigFromServer(
  slug: string | undefined,
  backendBundle: Record<string, any> | null | undefined,
  dbSummary?: AgentDbSummaryDTO
): WorkspaceConfigBundle {
  const cleanSlug = (slug || '').toLowerCase().trim();
  if (cleanSlug && dbSummary) {
    dbSummaryBySlug.set(cleanSlug, dbSummary);
  }
  const current = loadWorkspaceConfig(slug);
  if (cleanSlug && hasPendingWorkspaceWrites(cleanSlug)) {
    return current;
  }
  if (!backendBundle || typeof backendBundle !== 'object') {
    if (typeof window !== 'undefined' && dbSummary) {
      window.dispatchEvent(new CustomEvent('lidini:workspace-cfg-changed', { detail: { section: 'dbSummary' } }));
    }
    return current;
  }

  const nextPersonality = mapBackendPersonalityToWorkspace(
    backendBundle.personality,
    current.personality
  );
  const nextMessages = mapBackendMessagesToWorkspace(
    backendBundle.messages,
    current.messages
  );
  const nextFlows = mapBackendFlowsToWorkspace(
    backendBundle.flows,
    current.flows
  );

  const bRem = backendBundle.reminders || {};
  const nextReminders: SellerRemindersConfig = bRem.steps
    ? {
        activeTemp: bRem.activeTemp || current.reminders.activeTemp,
        steps: {
          frio: {
            first: { ...current.reminders.steps.frio.first, ...(bRem.steps.frio?.first || {}) },
            second: {
              ...current.reminders.steps.frio.second,
              ...(bRem.steps.frio?.second || {}),
              enabled: false,
              delayLabel: 'Sin segundo recordatorio',
            },
          },
          tibio: {
            first: { ...current.reminders.steps.tibio.first, ...(bRem.steps.tibio?.first || {}) },
            second: {
              ...current.reminders.steps.tibio.second,
              ...(bRem.steps.tibio?.second || {}),
              enabled: false,
              delayLabel: 'Sin segundo recordatorio',
            },
          },
          caliente: {
            first: { ...current.reminders.steps.caliente.first, ...(bRem.steps.caliente?.first || {}) },
            second: { ...current.reminders.steps.caliente.second, ...(bRem.steps.caliente?.second || {}) },
          },
        },
        lastPublishedAt: bRem.lastPublishedAt || current.reminders.lastPublishedAt,
      }
    : current.reminders;

  const bVis = backendBundle.visualCatalog || {};
  const mappedDraftVis: VisualCatalogItem[] = Array.isArray(bVis.draftItems)
    ? bVis.draftItems.map((it: any) => ({
        id: String(it.id),
        type: (it.type === 'pdf' || it.type === 'image' || it.type === 'link' ? it.type : 'link') as VisualCatalogItemType,
        title: String(it.title || 'Archivo'),
        url: String(it.url || ''),
        description: String(it.description || ''),
        fileSizeLabel: it.fileSizeLabel || it.sizeLabel,
      }))
    : current.visualCatalog.draftItems;
  const mappedPublishedVis: VisualCatalogItem[] = Array.isArray(bVis.publishedItems)
    ? bVis.publishedItems.map((it: any) => ({
        id: String(it.id),
        type: (it.type === 'pdf' || it.type === 'image' || it.type === 'link' ? it.type : 'link') as VisualCatalogItemType,
        title: String(it.title || 'Archivo'),
        url: String(it.url || ''),
        description: String(it.description || ''),
        fileSizeLabel: it.fileSizeLabel || it.sizeLabel,
      }))
    : current.visualCatalog.publishedItems;
  const serverVisCustomized =
    typeof bVis.customized === 'boolean'
      ? bVis.customized
      : current.visualCatalog.customized;
  const hasMappedVisItems = mappedDraftVis.length > 0 || mappedPublishedVis.length > 0;
  const defaultStoreVisItem = buildDefaultStoreVisualCatalogItem(slug, current.business.domains);

  const nextVisualCatalog: VisualCatalogConfig =
    !serverVisCustomized && !hasMappedVisItems && defaultStoreVisItem
      ? {
          draftItems: [{ ...defaultStoreVisItem }],
          publishedItems: [{ ...defaultStoreVisItem }],
          customized: false,
          lastPublishedAt: bVis.lastPublishedAt || current.visualCatalog.lastPublishedAt,
        }
      : {
          draftItems: mappedDraftVis,
          publishedItems: mappedPublishedVis,
          customized: Boolean(serverVisCustomized || hasMappedVisItems),
          lastPublishedAt: bVis.lastPublishedAt || current.visualCatalog.lastPublishedAt,
        };

  const bOverview = backendBundle.sellerOverview || {};
  const nextOverview: SellerOverviewConfig = {
    checklist: bOverview.checklist
      ? { ...current.sellerOverview.checklist, ...bOverview.checklist }
      : current.sellerOverview.checklist,
    hasUnpublishedDraft:
      typeof bOverview.hasUnpublishedDraft === 'boolean'
        ? bOverview.hasUnpublishedDraft
        : typeof bOverview.hasUnsavedDraftChanges === 'boolean'
          ? bOverview.hasUnsavedDraftChanges
          : current.sellerOverview.hasUnpublishedDraft,
    lastPublishedAt: bOverview.lastPublishedAt || current.sellerOverview.lastPublishedAt,
  };

  const ps = backendBundle.publishedSnapshot;
  const publishedFallback = buildDefaultWorkspaceConfig();
  const nextPublishedAgent: PublishedAgentSnapshot | undefined =
    ps && typeof ps === 'object' && ps.publishedAt
      ? {
          personality: mapBackendPersonalityToWorkspace(ps.personality, publishedFallback.personality),
          messages: mapBackendMessagesToWorkspace(ps.messages, publishedFallback.messages),
          flows: mapBackendFlowsToWorkspace(ps.flows, publishedFallback.flows),
          publishedAt: String(ps.publishedAt),
        }
      : undefined;

  const nextBundle: WorkspaceConfigBundle = {
    ...current,
    personality: nextPersonality,
    messages: nextMessages,
    flows: nextFlows,
    reminders: nextReminders,
    faqs: Array.isArray(backendBundle.faqs) ? backendBundle.faqs : current.faqs,
    faqCategories: Array.isArray(backendBundle.faqCategories)
      ? backendBundle.faqCategories
          .map((c: any) => String(c || '').trim())
          .filter(Boolean)
      : current.faqCategories,
    visualCatalog: nextVisualCatalog,
    sellerOverview: nextOverview,
    publishedAgent: nextPublishedAgent,
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(storageKey(slug), JSON.stringify(nextBundle));
      window.dispatchEvent(
        new CustomEvent('lidini:workspace-cfg-changed', { detail: { section: 'serverHydration' } })
      );
    } catch {
      // ignore quota errors
    }
  }
  return nextBundle;
}

function resolveDomainsFromSettings(
  slug: string,
  rawDomains: StoreSettings['domains'],
  fallback: StoreDomainsWorkspaceConfig
): StoreDomainsWorkspaceConfig {
  if (!Array.isArray(rawDomains)) {
    return {
      ...fallback,
      subdomainEnabled: true,
      subdomain: slug || fallback.subdomain,
    };
  }
  const suffix = `.${LIDINI_ROOT_DOMAIN}`;
  const subRow = rawDomains.find((d) => d.tipo === 'subdominio' && d.estado !== 'error');
  let nextSubdomain = slug || fallback.subdomain;
  if (subRow?.hostname) {
    const cleanHost = String(subRow.hostname).trim().toLowerCase();
    nextSubdomain = cleanHost.endsWith(suffix)
      ? cleanHost.slice(0, -suffix.length) || nextSubdomain
      : cleanHost;
  }

  const existingCustomById = new Map<string, CustomDomainRecord>();
  const existingCustomByHost = new Map<string, CustomDomainRecord>();
  for (const c of fallback.customDomains || []) {
    if (c.id) existingCustomById.set(c.id, c);
    if (c.hostname) existingCustomByHost.set(c.hostname.toLowerCase(), c);
  }

  const customRows = rawDomains.filter((d) => d.tipo === 'personalizado');
  const nextCustomDomains: CustomDomainRecord[] = customRows.map((row) => {
    const cleanHost = String(row.hostname || '').trim().toLowerCase();
    const prev = existingCustomById.get(row.id) || existingCustomByHost.get(cleanHost);
    const estado: StoreDomainStatus =
      row.estado === 'activo' || row.estado === 'error' ? row.estado : 'pendiente';
    const sslEstado: StoreDomainSslStatus =
      row.sslEstado === 'activo' || row.sslEstado === 'validando' || row.sslEstado === 'error'
        ? row.sslEstado
        : estado === 'activo'
          ? 'activo'
          : 'pendiente';
    return {
      id: row.id,
      hostname: cleanHost,
      tipo: 'personalizado',
      cfCustomHostnameId: prev?.cfCustomHostnameId ?? null,
      estado,
      sslEstado,
      verificacionDetalle: prev?.verificacionDetalle ?? [],
      errorMensaje: prev?.errorMensaje ?? null,
      creadoEn: prev?.creadoEn ?? new Date().toISOString(),
      verificadoEn: prev?.verificadoEn ?? null,
      lastCheckedAt: prev?.lastCheckedAt ?? null,
    };
  });

  const canonicalRedirect = customRows.some(
    (d) => d.estado === 'activo' && Boolean(d.canonicalRedirect)
  );

  return {
    ...fallback,
    subdomainEnabled: true,
    subdomain: nextSubdomain,
    canonicalRedirect,
    customDomains: nextCustomDomains,
  };
}

export function migrateWorkspaceConfigSlug(oldSlug?: string, newSlug?: string): void {
  if (typeof window === 'undefined') return;
  const cleanOld = (oldSlug || '').toLowerCase().trim();
  const cleanNew = (newSlug || '').toLowerCase().trim();
  if (!cleanNew || cleanOld === cleanNew) return;

  try {
    let hadPendingAgentTimer = false;
    let hadPendingWsTimer = false;
    if (cleanOld) {
      const agentTimer = syncTimersBySlug.get(cleanOld);
      if (agentTimer) {
        window.clearTimeout(agentTimer);
        syncTimersBySlug.delete(cleanOld);
        hadPendingAgentTimer = true;
      }
      const wsTimer = workspaceSyncTimersBySlug.get(cleanOld);
      if (wsTimer) {
        window.clearTimeout(wsTimer);
        workspaceSyncTimersBySlug.delete(cleanOld);
        hadPendingWsTimer = true;
      }
      const oldSummary = dbSummaryBySlug.get(cleanOld);
      if (oldSummary && !dbSummaryBySlug.has(cleanNew)) {
        dbSummaryBySlug.set(cleanNew, oldSummary);
      }
      dbSummaryBySlug.delete(cleanOld);
    }

    const oldRaw = cleanOld ? window.localStorage.getItem(storageKey(cleanOld)) : null;
    const base = oldRaw ? loadWorkspaceConfig(cleanOld) : loadWorkspaceConfig(cleanNew);
    const nextDomains: StoreDomainsWorkspaceConfig = {
      ...base.business.domains,
      subdomainEnabled: true,
      subdomain: cleanNew,
      subdomainUpdatedAt: new Date().toISOString(),
    };
    const defaultItem = !base.visualCatalog.customized
      ? buildDefaultStoreVisualCatalogItem(cleanNew, nextDomains)
      : null;
    const nextVisualCatalog =
      !base.visualCatalog.customized && defaultItem
        ? {
            ...base.visualCatalog,
            draftItems: [{ ...defaultItem }],
            publishedItems: [{ ...defaultItem }],
          }
        : base.visualCatalog;

    const nextBundle: WorkspaceConfigBundle = {
      ...base,
      business: {
        ...base.business,
        domains: nextDomains,
      },
      visualCatalog: nextVisualCatalog,
    };

    window.localStorage.setItem(storageKey(cleanNew), JSON.stringify(nextBundle));
    if (cleanOld && cleanOld !== 'default') {
      window.localStorage.removeItem(storageKey(cleanOld));
    }

    if (!isRestrictedSessionMember() && cleanNew !== 'default') {
      if (hadPendingAgentTimer) {
        const timerId = window.setTimeout(() => {
          syncTimersBySlug.delete(cleanNew);
          executeAgentBackendSync(cleanNew);
        }, 550);
        syncTimersBySlug.set(cleanNew, timerId);
      }
      if (hadPendingWsTimer) {
        const timerId = window.setTimeout(() => {
          workspaceSyncTimersBySlug.delete(cleanNew);
          executeWorkspaceBackendSync(cleanNew);
        }, 450);
        workspaceSyncTimersBySlug.set(cleanNew, timerId);
      }
    }

    window.dispatchEvent(
      new CustomEvent('lidini:workspace-cfg-changed', { detail: { section: 'domains' } })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function hydrateStoreWorkspaceFromSettings(settings: StoreSettings): WorkspaceConfigBundle {
  const slug = (settings.username || '').toLowerCase().trim();
  const current = loadWorkspaceConfig(slug, {
    storeName: settings.businessName,
    email: settings.email,
    phone: settings.whatsappNumber || settings.personalPhone,
    country: settings.country,
  });
  if (!slug || hasPendingWorkspaceWrites(slug)) return current;

  const ownerEmail = (settings.email || '').trim().toLowerCase();
  const membersFromDbProvided = Array.isArray(settings.members);
  const sanitizedDbMembers = membersFromDbProvided
    ? settings.members!.filter((m) => !isPlaceholderDemoMemberEmail(m.email, ownerEmail))
    : [];
  const activeMembersFromDb: BusinessMemberItem[] = sanitizedDbMembers
    .filter((m) => m.status !== 'pending')
    .map((m) => ({
      id: m.id,
      name: m.name,
      email: m.email,
      phone: m.phone || undefined,
      role: m.role === 'Admin' ? 'Admin' : 'Usuario',
      isOwner: Boolean(m.isOwner),
    }));

  const fallbackOwnerMembers: BusinessMemberItem[] = ownerEmail
    ? [
        {
          id: `owner-${ownerEmail}`,
          name:
            (settings.businessName || '').trim() ||
            ownerEmail.split('@')[0] ||
            'Propietario',
          email: ownerEmail,
          phone: (settings.whatsappNumber || settings.personalPhone || '').trim() || undefined,
          role: 'Admin',
          isOwner: true,
        },
      ]
    : [];

  const activeMembers: BusinessMemberItem[] =
    activeMembersFromDb.length > 0
      ? activeMembersFromDb
      : membersFromDbProvided
        ? fallbackOwnerMembers
        : sanitizeMembersList(current.business.members, ownerEmail).length > 0
          ? sanitizeMembersList(current.business.members, ownerEmail)
          : fallbackOwnerMembers;

  const pendingInvites: BusinessPendingInvite[] = membersFromDbProvided
    ? sanitizedDbMembers
        .filter((m) => m.status === 'pending')
        .map((m) => ({
          id: m.id,
          email: m.email,
          role: m.role === 'Admin' ? 'Admin' : 'Usuario',
          sentAt: m.invitedAt
            ? new Date(m.invitedAt).toLocaleDateString('es-PE')
            : new Date().toLocaleDateString('es-PE'),
          ...(m.inviteToken ? { inviteToken: m.inviteToken } : {}),
        }))
    : current.business.pendingInvites;

  const mayaNumbers: MayaAuthorizedNumber[] = Array.isArray(settings.mayaNumbers)
    ? settings.mayaNumbers.map((mn) => ({
        id: mn.id,
        label: mn.label,
        phone: mn.phone,
        permissions: mn.permissions?.[0] === 'Solo consultas' ? 'Solo consultas' : 'Completo',
        active: Boolean(mn.active),
      }))
    : current.business.mayaNumbers;

  const billingCards: BusinessBillingCard[] = Array.isArray(settings.billingCards)
    ? settings.billingCards.map((bc) => ({
        id: bc.id,
        brand: bc.brand === 'Mastercard' || bc.brand === 'Amex' ? bc.brand : 'Visa',
        last4: bc.last4,
        expiry: bc.expiry,
        holderName: bc.holderName,
        isDefault: Boolean(bc.isDefault),
      }))
    : current.business.billingCards;

  const apiKeys: BusinessApiKeyItem[] = Array.isArray(settings.apiKeys)
    ? settings.apiKeys.map((ak) => {
        const isPub =
          ak.keyType === 'publishable' || String(ak.prefix || '').startsWith('pk_live_');
        return {
          id: ak.id,
          name: ak.name,
          prefix: ak.prefix,
          secretPreview: ak.secretPreview,
          keyType: isPub ? 'publishable' : 'secret',
          publicKey: isPub ? (ak.publicKey ?? null) : null,
          allowedOrigins: isPub && Array.isArray(ak.allowedOrigins) ? ak.allowedOrigins : [],
          scope:
            ak.scope === 'Solo lectura' ||
            ak.scope === 'Webhooks y pedidos' ||
            ak.scope === 'Storefront público'
              ? ak.scope
              : isPub
                ? 'Storefront público'
                : 'Lectura y escritura',
          createdAt: ak.createdAt ? new Date(ak.createdAt).toLocaleDateString('es-PE') : '',
          lastUsedAt: ak.lastUsedAt ? new Date(ak.lastUsedAt).toLocaleDateString('es-PE') : 'Sin uso aún',
          active: Boolean(ak.active),
        };
      })
    : current.business.apiKeys.map((ak) => ({
        ...ak,
        keyType:
          ak.keyType === 'publishable' || String(ak.prefix || '').startsWith('pk_live_')
            ? 'publishable'
            : 'secret',
        allowedOrigins: Array.isArray(ak.allowedOrigins) ? ak.allowedOrigins : [],
      }));

  const hydratedDomains = resolveDomainsFromSettings(
    slug,
    settings.domains,
    current.business.domains
  );

  const nextBusiness: BusinessWorkspaceConfig = {
    country: settings.country || current.business.country,
    currency: settings.currency || current.business.currency,
    members: activeMembers,
    pendingInvites,
    modules: {
      mayoristas:
        settings.moduleMayoristas !== undefined
          ? Boolean(settings.moduleMayoristas)
          : current.business.modules.mayoristas,
      asesores:
        settings.moduleAsesores !== undefined
          ? Boolean(settings.moduleAsesores)
          : current.business.modules.asesores,
    },
    mayaNumbers,
    notifications: {
      soundEnabled:
        settings.notifySoundEnabled !== undefined
          ? Boolean(settings.notifySoundEnabled)
          : current.business.notifications.soundEnabled,
      emailNewOrder:
        settings.notifyEmailNewOrder !== undefined
          ? Boolean(settings.notifyEmailNewOrder)
          : current.business.notifications.emailNewOrder,
      emailLowStock:
        settings.notifyEmailLowStock !== undefined
          ? Boolean(settings.notifyEmailLowStock)
          : current.business.notifications.emailLowStock,
      emailDailySummary:
        settings.notifyEmailDailySummary !== undefined
          ? Boolean(settings.notifyEmailDailySummary)
          : current.business.notifications.emailDailySummary,
      recipientEmails: Array.isArray(settings.notifyRecipientEmails)
        ? settings.notifyRecipientEmails.filter(
            (em) => !isPlaceholderDemoMemberEmail(em, ownerEmail)
          )
        : current.business.notifications.recipientEmails.filter(
            (em) => !isPlaceholderDemoMemberEmail(em, ownerEmail)
          ),
    },
    billingCards,
    apiKeys,
    domains: hydratedDomains,
  };

  const defaultStoreVisItem = !current.visualCatalog.customized
    ? buildDefaultStoreVisualCatalogItem(slug, hydratedDomains)
    : null;
  const nextVisualCatalog =
    !current.visualCatalog.customized && defaultStoreVisItem
      ? {
          ...current.visualCatalog,
          draftItems: [{ ...defaultStoreVisItem }],
          publishedItems: [{ ...defaultStoreVisItem }],
        }
      : current.visualCatalog;

  const nextIntegrations: IntegrationsWorkspaceConfig = Array.isArray(settings.integrations)
    ? (() => {
        const details: Record<string, IntegrationConnectionDetail> = {};
        for (const item of settings.integrations) {
          const key = String(item?.providerKey || '').trim().toLowerCase();
          if (!key || filterActiveIntegrationIds([key]).length === 0) continue;
          if (item.externalLabel || item.configJson || item.connectedAt) {
            details[key] = {
              ...(item.externalLabel ? { externalLabel: String(item.externalLabel) } : {}),
              ...(item.configJson && typeof item.configJson === 'object' ? { configJson: item.configJson } : {}),
              ...(item.connectedAt ? { connectedAt: String(item.connectedAt) } : {}),
            };
          }
        }
        return {
          connectedIds: filterActiveIntegrationIds(
            settings.integrations.filter((i) => i.isConnected).map((i) => i.providerKey)
          ),
          details,
        };
      })()
    : {
        ...current.integrations,
        connectedIds: filterActiveIntegrationIds(current.integrations.connectedIds),
      };

  const rawMetrics =
    settings.metricsConfigJson && typeof settings.metricsConfigJson === 'object'
      ? settings.metricsConfigJson
      : null;
  const nextMetrics: MetricsWorkspaceConfig = rawMetrics
    ? {
        ...current.metrics,
        ...rawMetrics,
        panels:
          Array.isArray(rawMetrics.panels) && rawMetrics.panels.length > 0
            ? rawMetrics.panels
            : current.metrics.panels,
      }
    : current.metrics;

  const nextBundle: WorkspaceConfigBundle = {
    ...current,
    business: nextBusiness,
    integrations: nextIntegrations,
    metrics: nextMetrics,
    visualCatalog: nextVisualCatalog,
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(storageKey(slug), JSON.stringify(nextBundle));
      if (settings.notifySoundEnabled !== undefined) {
        window.localStorage.setItem('lidini_notif_sound', String(Boolean(settings.notifySoundEnabled)));
        window.dispatchEvent(
          new CustomEvent('lidini:notif-sound-changed', {
            detail: { enabled: Boolean(settings.notifySoundEnabled) },
          })
        );
      }
      window.dispatchEvent(
        new CustomEvent('lidini:workspace-cfg-changed', { detail: { section: 'workspaceHydration' } })
      );
    } catch {
      // ignore quota errors
    }
  }

  return nextBundle;
}

export function saveWorkspaceConfigSection<K extends keyof WorkspaceConfigBundle>(
  slug: string | undefined,
  section: K,
  value: WorkspaceConfigBundle[K]
): void {
  if (typeof window === 'undefined') return;
  try {
    ensureFlushListeners();
    let sanitizedValue = value;
    if (section === 'business' && value && typeof value === 'object') {
      const bizVal = value as BusinessWorkspaceConfig;
      for (const ak of bizVal.apiKeys || []) {
        if (ak.rawKey) {
          transientRawApiKeysById.set(ak.id, ak.rawKey);
        }
      }
      sanitizedValue = {
        ...bizVal,
        apiKeys: (bizVal.apiKeys || []).map(({ rawKey: _omit, ...rest }) => rest),
      } as WorkspaceConfigBundle[K];
      try {
        window.localStorage.setItem(
          'lidini_notif_sound',
          String(Boolean(bizVal.notifications?.soundEnabled ?? true))
        );
        window.dispatchEvent(
          new CustomEvent('lidini:notif-sound-changed', {
            detail: { enabled: Boolean(bizVal.notifications?.soundEnabled ?? true) },
          })
        );
      } catch {
        // ignore
      }
    }

    const existing = loadWorkspaceConfig(slug);
    const next: WorkspaceConfigBundle = {
      ...existing,
      [section]: sanitizedValue,
    };
    window.localStorage.setItem(storageKey(slug), JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('lidini:workspace-cfg-changed', { detail: { section } }));

    const cleanSlug = (slug || '').toLowerCase().trim();
    if (!isRestrictedSessionMember()) {
      if (cleanSlug && cleanSlug !== 'default' && BACKEND_SYNC_SECTIONS.has(section)) {
        const existingTimer = syncTimersBySlug.get(cleanSlug);
        if (existingTimer) window.clearTimeout(existingTimer);
        const timerId = window.setTimeout(() => {
          syncTimersBySlug.delete(cleanSlug);
          executeAgentBackendSync(cleanSlug);
        }, 550);
        syncTimersBySlug.set(cleanSlug, timerId);
      }

      if (cleanSlug && cleanSlug !== 'default' && WORKSPACE_SETTINGS_SYNC_SECTIONS.has(section)) {
        const existingWsTimer = workspaceSyncTimersBySlug.get(cleanSlug);
        if (existingWsTimer) window.clearTimeout(existingWsTimer);
        const timerId = window.setTimeout(() => {
          workspaceSyncTimersBySlug.delete(cleanSlug);
          executeWorkspaceBackendSync(cleanSlug);
        }, 450);
        workspaceSyncTimersBySlug.set(cleanSlug, timerId);
      }
    }
  } catch {
    // ignore quota errors
  }
}

export function setPendingInvitesLocally(
  slug: string | undefined,
  pendingInvites: BusinessPendingInvite[]
): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadWorkspaceConfig(slug);
    const next: WorkspaceConfigBundle = {
      ...existing,
      business: {
        ...existing.business,
        pendingInvites,
      },
    };
    window.localStorage.setItem(storageKey(slug), JSON.stringify(next));
    window.dispatchEvent(
      new CustomEvent('lidini:workspace-cfg-changed', {
        detail: { section: 'workspaceHydration' },
      })
    );
  } catch {
    // ignore quota errors
  }
}

export function setStoreDomainsLocally(
  slug: string | undefined,
  domains: StoreDomainsWorkspaceConfig
): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadWorkspaceConfig(slug);
    const defaultItem = !existing.visualCatalog.customized
      ? buildDefaultStoreVisualCatalogItem(slug, domains)
      : null;
    const nextVisualCatalog =
      !existing.visualCatalog.customized && defaultItem
        ? {
            ...existing.visualCatalog,
            draftItems: [{ ...defaultItem }],
            publishedItems: [{ ...defaultItem }],
          }
        : existing.visualCatalog;
    const next: WorkspaceConfigBundle = {
      ...existing,
      business: {
        ...existing.business,
        domains,
      },
      visualCatalog: nextVisualCatalog,
    };
    window.localStorage.setItem(storageKey(slug), JSON.stringify(next));
    window.dispatchEvent(
      new CustomEvent('lidini:workspace-cfg-changed', {
        detail: { section: 'domains' },
      })
    );
  } catch {
    // ignore quota errors
  }
}

export function publishAgentSnapshot(
  slug: string | undefined,
  publishedAt: string,
  storeId?: string
): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  try {
    const cleanSlug = (slug || '').toLowerCase().trim();
    if (cleanSlug) {
      const existingTimer = syncTimersBySlug.get(cleanSlug);
      if (existingTimer) {
        window.clearTimeout(existingTimer);
        syncTimersBySlug.delete(cleanSlug);
      }
    }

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
      reminders: { ...existing.reminders, lastPublishedAt: publishedAt },
      publishedAgent: snapshot,
      visualCatalog: {
        ...existing.visualCatalog,
        publishedItems: existing.visualCatalog.draftItems,
        customized: true,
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

    if (cleanSlug && cleanSlug !== 'default') {
      if (isRestrictedSessionMember()) {
        return Promise.resolve(false);
      }
      return enqueueAgentWrite(cleanSlug, async () => {
        const res = await saveAgentConfigApi(
          {
            patch: serializeAgentBundleForBackend(next),
            publish: true,
            publishedAt,
          },
          cleanSlug,
          storeId
        );
        return Boolean(res?.success);
      });
    }
    return Promise.resolve(true);
  } catch {
    return Promise.resolve(false);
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

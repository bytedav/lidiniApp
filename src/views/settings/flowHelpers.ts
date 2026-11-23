import type {
  CheckoutVariationConfig,
  FlowEdgeItem,
  FlowNodeItem,
  GreetingMessageItem,
  NodeMediaItem,
  ProductPresentationConfig,
  SellerMessagesConfig,
  SellerPersonalityConfig,
  StructuredDataSlot,
  StructuredDataSlotType,
} from '../../services/workspaceConfigService';
import { PREARMADO_FLOW_PRESETS } from '../../services/workspaceConfigService';
import type { ConfiguracionSubTab, Product, ShippingRequiredFieldKey, StoreSettings } from '../../types';

export const AVAILABLE_FLOW_TOOLS = [
  { id: 'search_product', label: 'search_product' },
  { id: 'send_multimedia_links', label: 'send_multimedia_links' },
  { id: 'calculate_shipping', label: 'calculate_shipping' },
  { id: 'create_order', label: 'create_order' },
  { id: 'send_payment_link', label: 'send_payment_link' },
  { id: 'transfer_human', label: 'transfer_human' },
] as const;

export function normalizeToolId(id: string): string {
  if (id === 'search_products') return 'search_product';
  if (id === 'send_media') return 'send_multimedia_links';
  return id;
}

export const DEFAULT_PRODUCT_PRESENTATION: ProductPresentationConfig = {
  presentationMode: 'detalle',
  photoCaptionMode: 'nombre_precio',
  minPhotos: 1,
  maxPhotos: 5,
};

export function normalizeProductPresentation(
  pp?: Partial<ProductPresentationConfig>
): ProductPresentationConfig {
  const rawMode = pp?.presentationMode || 'detalle';
  const presentationMode: 'detalle' | 'solo_cierre' | 'sin_texto_final' =
    rawMode === 'solo_cierre' || rawMode === 'lista_resumida' || rawMode === 'solo_texto'
      ? 'solo_cierre'
      : rawMode === 'sin_texto_final' || rawMode === 'sin_presentacion'
        ? 'sin_texto_final'
        : 'detalle';
  const maxPhotos = Math.max(1, Math.min(6, Number(pp?.maxPhotos ?? 5) || 5));
  const minPhotos = Math.max(1, Math.min(maxPhotos, Number(pp?.minPhotos ?? 1) || 1));
  const photoCaptionMode =
    pp?.photoCaptionMode === 'solo_nombre' || pp?.photoCaptionMode === 'sin_texto'
      ? pp.photoCaptionMode
      : 'nombre_precio';
  return {
    presentationMode,
    photoCaptionMode,
    minPhotos,
    maxPhotos,
  };
}

export const DEFAULT_ORDER_SUMMARY_TEMPLATE = [
  '📋 *Resumen de tu pedido*',
  '{{productos}}',
  '🚚 Envío ({{modalidad}}): {{envio}}',
  '💰 *Total: {{total}}*',
  '',
  '👤 Contacto: {{contacto}}',
  '📍 Dirección: {{direccion}}',
  '💳 Pago: {{metodo_pago}}',
].join('\n');

export const SHIPPING_FIELD_LABELS: Record<ShippingRequiredFieldKey, string> = {
  dni: 'DNI',
  direccion: 'Dirección',
  nombre: 'Nombre completo',
  telefono: 'Teléfono',
  ubicacion: 'Ubicación en el mapa',
  correo: 'Email',
  ciudad_departamento: 'Ciudad / Departamento',
  agencia_recojo: 'Agencia de recojo',
};

export function isGreetingNode(node: FlowNodeItem): boolean {
  return node.kind === 'greeting' || node.id === 'saludo';
}

export function isCatalogNode(node: FlowNodeItem): boolean {
  const t = node.title.toLowerCase();
  return (
    node.presetKey === 'catalogo' ||
    node.id === 'recomendacion' ||
    node.id.startsWith('catalogo-') ||
    t.includes('catálogo') ||
    t.includes('catalogo') ||
    t.includes('recomendación')
  );
}

export function isCheckoutNode(node: FlowNodeItem): boolean {
  const t = node.title.toLowerCase();
  return (
    node.presetKey === 'carrito' ||
    node.id.startsWith('carrito-') ||
    node.id === 'carrito_checkout' ||
    t.includes('carrito') ||
    t.includes('checkout')
  );
}

export function isDeliveryNode(node: FlowNodeItem): boolean {
  const t = node.title.toLowerCase();
  return (
    node.presetKey === 'entrega' ||
    node.id.startsWith('entrega-') ||
    t.includes('entrega/flete') ||
    t.includes('flete')
  );
}

export function isNodeUsingPreset(node: FlowNodeItem, presetKey: string): boolean {
  if (node.presetKey === presetKey) return true;
  if (node.id === presetKey || node.id.startsWith(`${presetKey}-`)) return true;
  const preset = PREARMADO_FLOW_PRESETS.find((p) => p.key === presetKey);
  if (!preset) return false;
  const normTitle = node.title.trim().toLowerCase();
  const normPreset = preset.title.trim().toLowerCase();
  if (normTitle === normPreset) return true;
  if (presetKey === 'catalogo' && node.id === 'recomendacion') return true;
  return false;
}

export function getAvailablePrearmadoPresets(nodes: FlowNodeItem[]) {
  return PREARMADO_FLOW_PRESETS.filter(
    (preset) => !nodes.some((n) => n.kind !== 'start' && isNodeUsingPreset(n, preset.key))
  );
}

export function isEdgeMissingCondition(edge: FlowEdgeItem): boolean {
  if (edge.from === 'start') return false;
  const cType = edge.conditionType || 'ai_conversation';
  if (cType === 'ai_conversation') return !edge.condition || !edge.condition.trim();
  if (cType === 'structured_conditions') {
    const hasAutoRules = (edge.autoSkipRules || []).length > 0;
    const hasRules = (edge.structuredRules || []).length > 0;
    return !hasRules && !hasAutoRules;
  }
  return false;
}

export function getNormalizedGreetingItems(node: FlowNodeItem): GreetingMessageItem[] {
  if (Array.isArray(node.greetingItems) && node.greetingItems.length > 0) {
    return node.greetingItems;
  }
  const msgs = node.messages && node.messages.length > 0 ? node.messages : [''];
  return msgs.map((m, idx) => {
    const trimmed = String(m || '');
    const isUrl = /^https?:\/\//i.test(trimmed.trim());
    return {
      id: `gmsg-${node.id}-${idx}`,
      kind: isUrl ? 'link' : 'text',
      ...(isUrl ? { url: trimmed.trim(), text: trimmed.trim() } : { text: trimmed }),
    };
  });
}

export function getNormalizedStructuredSlots(node: FlowNodeItem): StructuredDataSlot[] {
  if (Array.isArray(node.structuredSlots) && node.structuredSlots.length > 0) {
    return node.structuredSlots.map((s) => ({
      ...s,
      type: s.type === 'Correo' ? 'Email' : s.type,
    }));
  }
  return (node.dataSlots || []).map((name, idx) => ({
    id: `slot-${node.id}-${idx}`,
    name,
    type: inferSlotTypeFromName(name),
    required: false,
    description: 'Dato que tu vendedor IA debe recoger del cliente.',
  }));
}

function inferSlotTypeFromName(name: string): StructuredDataSlotType {
  const lower = name.toLowerCase();
  if (lower.includes('tel') || lower.includes('cel') || lower.includes('whatsapp')) return 'Teléfono';
  if (lower.includes('correo') || lower.includes('mail')) return 'Email';
  if (lower.includes('direc') || lower.includes('distrito') || lower.includes('ciudad') || lower.includes('ubic')) return 'Dirección';
  if (lower.includes('prod')) return 'Producto';
  if (lower.includes('cant') || lower.includes('presup') || lower.includes('dni')) return 'Número';
  if (lower.includes('fecha')) return 'Fecha';
  if (lower.includes('pago') || lower.includes('comprobante') || lower.includes('yape') || lower.includes('plin')) return 'Pago';
  return 'Texto';
}

export function getNormalizedMediaAttachments(node: FlowNodeItem): NodeMediaItem[] {
  if (Array.isArray(node.mediaAttachments) && node.mediaAttachments.length > 0) {
    return node.mediaAttachments;
  }
  return (node.mediaItems || []).map((name, idx) => ({
    id: `media-${node.id}-${idx}`,
    name,
    kind: name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'image',
  }));
}

export interface ZoneDeliveryDescriptor {
  id: string;
  zoneId: string;
  zoneName: string;
  deliveryTypeId: string;
  deliveryName: string;
  deliveryTypeKey: string;
  paymentCollectionMode: string;
  advancePercentage: number;
  price: number;
  deliveryTime: string;
  requiredFields: ShippingRequiredFieldKey[];
  isActive: boolean;
}

export function extractStoreDeliveries(settings: StoreSettings): ZoneDeliveryDescriptor[] {
  const out: ZoneDeliveryDescriptor[] = [];
  const templateNames: Record<string, string> = {
    motorizado: 'Motorizado',
    olva: 'Olva Courier',
    shalom: 'Shalom',
    recojo_tienda: 'Recojo en tienda',
    personalizado: 'Envío personalizado',
  };
  for (const zone of settings.shippingZones || []) {
    if (zone.isActive === false) continue;
    for (const dt of zone.deliveryTypes || []) {
      if (dt.isReady === false) continue;
      const paymentCollectionMode =
        dt.paymentOnDelivery && !dt.paymentAhead
          ? 'collect_on_delivery'
          : dt.paymentAhead && dt.allowPartialPayments
            ? 'partial_advance'
            : dt.paymentAhead
              ? 'prepaid'
              : 'checkout_default';
      const parsedPrice =
        dt.costMode === 'gratis'
          ? 0
          : Number.parseFloat(String(dt.fixedCost || dt.minCost || '0')) || 0;
      const parsedAdvancePct =
        dt.partialPaymentUnit === '%' && dt.partialPaymentMin
          ? Number.parseFloat(String(dt.partialPaymentMin)) || 50
          : 50;
      const deliveryTime =
        dt.template === 'recojo_tienda'
          ? dt.pickupPromiseText?.trim() ||
            (dt.pickupReadyValue ? `${dt.pickupReadyValue} ${dt.pickupReadyUnit || 'horas'}` : 'Según horario de tienda')
          : dt.deliverySchedules?.[0]?.promise?.trim() ||
            (dt.pickupReadyValue ? `${dt.pickupReadyValue} ${dt.pickupReadyUnit || 'horas'}` : '24 - 48 horas');
      out.push({
        id: `${zone.id}::${dt.id}`,
        zoneId: zone.id,
        zoneName: zone.name || 'Zona',
        deliveryTypeId: dt.id,
        deliveryName: dt.customName?.trim() || templateNames[dt.template] || 'Envío',
        deliveryTypeKey: dt.template,
        paymentCollectionMode,
        advancePercentage: parsedAdvancePct,
        price: parsedPrice,
        deliveryTime,
        requiredFields: Array.isArray(dt.requiredFields) ? dt.requiredFields : [],
        isActive: true,
      });
    }
  }
  return out;
}

export function isDeliveryAssignedToVariation(
  assignedIds: string[] | undefined,
  delivery: ZoneDeliveryDescriptor
): boolean {
  if (!Array.isArray(assignedIds) || assignedIds.length === 0) return false;
  return assignedIds.includes(delivery.id) || assignedIds.includes(delivery.deliveryTypeId);
}

export function getNormalizedCheckoutVariations(
  node: FlowNodeItem,
  settings: StoreSettings
): CheckoutVariationConfig[] {
  const deliveries = extractStoreDeliveries(settings);
  if (Array.isArray(node.checkoutVariations) && node.checkoutVariations.length > 0) {
    return node.checkoutVariations;
  }

  const codIds = deliveries
    .filter((d) => d.paymentCollectionMode === 'collect_on_delivery')
    .map((d) => d.id);
  const prepaidIds = deliveries
    .filter((d) => d.paymentCollectionMode !== 'collect_on_delivery')
    .map((d) => d.id);

  return [
    {
      id: 'var-contra-entrega',
      name: 'Contra entrega',
      isSystem: true,
      assignedDeliveryIds: codIds,
      onlinePaymentEnabled: false,
      paymentTimeoutValue: 1,
      paymentTimeoutUnit: 'Horas',
      orderSummaryTemplate: DEFAULT_ORDER_SUMMARY_TEMPLATE,
      responseExample: '',
    },
    {
      id: 'var-pago-adelantado',
      name: 'Pago adelantado',
      isSystem: true,
      assignedDeliveryIds: prepaidIds,
      onlinePaymentEnabled: Boolean(settings.paymentConfig?.onlinePaymentEnabled),
      paymentTimeoutValue: 1,
      paymentTimeoutUnit: 'Horas',
      orderSummaryTemplate: DEFAULT_ORDER_SUMMARY_TEMPLATE,
      responseExample: '',
    },
  ];
}

export interface OrderCreationFieldRequirement {
  key: string;
  label: string;
  modalities: string[];
  universal?: boolean;
}

export function extractOrderCreationRequirements(
  settings: StoreSettings
): OrderCreationFieldRequirement[] {
  const deliveries = extractStoreDeliveries(settings);
  const byField = new Map<string, { label: string; modalities: Set<string> }>();

  for (const d of deliveries) {
    const fields =
      d.requiredFields.length > 0 ? d.requiredFields : (['nombre', 'telefono', 'direccion'] as ShippingRequiredFieldKey[]);
    for (const fKey of fields) {
      const label = SHIPPING_FIELD_LABELS[fKey] || fKey;
      if (!byField.has(fKey)) {
        byField.set(fKey, { label, modalities: new Set() });
      }
      byField.get(fKey)!.modalities.add(d.deliveryName);
    }
  }

  if (byField.size === 0) {
    return [
      { key: 'nombre', label: 'Nombre completo', modalities: ['Todos los envíos'], universal: true },
      { key: 'telefono', label: 'Teléfono', modalities: ['Todos los envíos'], universal: true },
      { key: 'direccion', label: 'Dirección', modalities: ['Envío a domicilio'], universal: false },
    ];
  }

  return Array.from(byField.entries()).map(([key, val]) => ({
    key,
    label: val.label,
    modalities: Array.from(val.modalities),
    universal:
      (key === 'nombre' || key === 'telefono') &&
      deliveries.length > 0 &&
      val.modalities.size === deliveries.length,
  }));
}

export interface FlowDiagnosticItem {
  id: string;
  title: string;
  description: string;
  suggestion: string;
  outsideCanvas?: boolean;
  nodeId?: string;
  edgeId?: string;
  subTab?: ConfiguracionSubTab;
  actionLabel?: string;
}

export function analyzeFlowDiagnostics(params: {
  nodes: FlowNodeItem[];
  edges: FlowEdgeItem[];
  settings: StoreSettings;
  products: Product[];
}): FlowDiagnosticItem[] {
  const { nodes, edges, settings, products } = params;
  const items: FlowDiagnosticItem[] = [];

  // 1. Edges missing condition
  for (const edge of edges) {
    if (isEdgeMissingCondition(edge)) {
      const fromTitle = nodes.find((n) => n.id === edge.from)?.title || 'Paso';
      const toTitle =
        edge.to === '__end__'
          ? 'Terminar conversación'
          : nodes.find((n) => n.id === edge.to)?.title || 'Paso';
      items.push({
        id: `diag-edge-missing-${edge.id}`,
        title: `Ruta "${fromTitle} → ${toTitle}" sin condición`,
        description:
          'Esta ruta aún no tiene una condición de activación definida, por lo que el agente nunca la tomará automáticamente.',
        suggestion:
          'Haz clic en "Ir a la ruta" y describe cuándo debe avanzar el cliente o activa una regla automática.',
        edgeId: edge.id,
        actionLabel: 'Ir a la ruta',
      });
    }

    // Check autoSkip 'required_fields_filled' when source node has 0 required slots
    const hasRequiredSkipRule = (edge.autoSkipRules || []).some(
      (r) => r.kind === 'required_fields_filled'
    );
    if (hasRequiredSkipRule) {
      const srcNode = nodes.find((n) => n.id === edge.from);
      const srcSlots = srcNode ? getNormalizedStructuredSlots(srcNode) : [];
      const requiredCount = srcSlots.filter((s) => s.required).length;
      if (requiredCount === 0) {
        items.push({
          id: `diag-edge-reqskip-${edge.id}`,
          title: `Campos requeridos llenados sin datos obligatorios (${srcNode?.title || 'Paso'})`,
          description:
            'La ruta saliente tiene la condición "Campos requeridos llenados", pero el paso origen no tiene ningún dato marcado como obligatorio. Se saltará inmediatamente sin pedir datos.',
          suggestion:
            'Marca al menos un dato como obligatorio en el paso origen o quita la condición automática de la ruta.',
          edgeId: edge.id,
          actionLabel: 'Revisar ruta',
        });
      }
    }
  }

  // 2. Nodes checks
  for (const node of nodes) {
    if (node.kind === 'start') continue;

    if (node.kind !== 'greeting' && !node.prompt?.trim()) {
      items.push({
        id: `diag-node-prompt-${node.id}`,
        title: `Paso "${node.title}" sin objetivo configurado`,
        description:
          'Un paso sin objetivo claro reduce la precisión del vendedor al decidir qué responder o cuándo avanzar.',
        suggestion: 'Define el objetivo principal del paso en su panel lateral.',
        nodeId: node.id,
        actionLabel: 'Editar paso',
      });
    }

    const slots = getNormalizedStructuredSlots(node);
    if (slots.length > 0 && !slots.some((s) => s.required)) {
      items.push({
        id: `diag-node-slots-${node.id}`,
        title: `Datos sin campos obligatorios (${node.title})`,
        description:
          'Definiste datos para capturar en este flujo, pero ninguno está marcado como obligatorio. El vendedor podría avanzar sin completarlos.',
        suggestion:
          'Abre el paso y marca la casilla "obligatorio" en los datos imprescindibles antes de salir del flujo.',
        nodeId: node.id,
        actionLabel: 'Configurar datos',
      });
    }

    if (isGreetingNode(node)) {
      const gItems = getNormalizedGreetingItems(node);
      const hasContent = gItems.some(
        (g) => (g.kind === 'text' && g.text?.trim()) || g.url?.trim() || g.dataUrl || g.name
      );
      if (!hasContent) {
        items.push({
          id: `diag-greeting-empty-${node.id}`,
          title: 'Saludo sin mensaje configurado',
          description: 'El nodo Saludo es la entrada obligatoria y actualmente no tiene texto o archivo configurado.',
          suggestion: 'Agrega al menos un mensaje de bienvenida en el panel de Saludo.',
          nodeId: node.id,
          actionLabel: 'Configurar saludo',
        });
      }
    }
  }

  // 3. Outside canvas checks: Payment methods & shipping zones & products
  const pc = settings.paymentConfig;
  const activeManualMethods = (pc?.manualMethods || []).filter(
    (m) => m.isActive !== false && Boolean(m.name?.trim() || m.instructions?.trim())
  );
  const onlineReady = Boolean(pc?.onlinePaymentEnabled && pc?.mercadoPagoConnected);
  const hasAnyPayInstrument = activeManualMethods.length > 0 || onlineReady;

  if (!hasAnyPayInstrument) {
    items.push({
      id: 'diag-payments-disabled',
      title: 'Instrumentos de pago del checkout deshabilitados',
      description:
        'Para que el vendedor pueda cobrar pedidos en línea o mostrar instrucciones reales (Yape, Plin, transferencia o Mercado Pago), debes activar al menos un método en Métodos de pago.',
      suggestion:
        'Ve a Ajustes > Métodos de pago y habilita tus cuentas bancarias, billeteras QR o conecta tu pasarela en línea.',
      outsideCanvas: true,
      subTab: 'metodos-pago',
      actionLabel: 'Ir a Métodos de pago',
    });
  }

  const activeDeliveries = extractStoreDeliveries(settings);
  if (activeDeliveries.length === 0) {
    items.push({
      id: 'diag-shipping-empty',
      title: 'Sin zonas o modalidades de envío activas',
      description:
        'No hay zonas de envío activas configuradas. El flujo de Entrega/flete y Checkout no podrá calcular tarifas ni solicitar campos obligatorios reales.',
      suggestion:
        'Configura al menos una zona y modalidad de envío en Envíos y plazos.',
      outsideCanvas: true,
      subTab: 'envios-plazos',
      actionLabel: 'Ir a Envíos y plazos',
    });
  }

  const activeProducts = products.filter(
    (p) => !p.isArchived && p.isAvailable !== false && p.productType !== 'Oculto:'
  );
  if (activeProducts.length === 0) {
    items.push({
      id: 'diag-products-empty',
      title: 'Catálogo sin productos disponibles',
      description:
        'El asistente necesita productos activos en tu catálogo para recomendar precios, fotos y variantes.',
      suggestion: 'Publica o reactiva al menos un producto en tu catálogo.',
      outsideCanvas: true,
    });
  }

  return items;
}

export function generatePlainTextRules(params: {
  nodes: FlowNodeItem[];
  edges: FlowEdgeItem[];
  settings: StoreSettings;
  personality: SellerPersonalityConfig;
  messages: SellerMessagesConfig;
}): string {
  const { nodes, edges, settings, personality, messages } = params;
  const lines: string[] = [];

  lines.push(`# REGLAS COMPLETAS DEL VENDEDOR AI — ${settings.businessName.toUpperCase()}`);
  lines.push('');
  lines.push(`## 1. Personalidad (${personality.sellerName})`);
  lines.push(`- Género: ${personality.gender} | Tono: ${personality.tone} | Extensión: ${personality.responseLength}`);
  lines.push(`- Uso de emojis: ${personality.emojiUsage} | Estilo comercial: ${personality.persuasionLevel}`);
  if (personality.customInstructions?.trim()) {
    lines.push(`- Instrucciones personalizadas: ${personality.customInstructions.trim()}`);
  }

  lines.push('');
  lines.push('## 2. Flujos conversacionales activos');
  for (const node of nodes) {
    if (node.kind === 'start') continue;
    lines.push(`\n### ${node.title}${node.active ? '' : ' (DESACTIVADO)'}`);
    lines.push(`- Tipo: ${node.categoryBadge || node.subtitle || 'Flujo'}${node.accessibleFromAnywhere ? ' · Accesible desde cualquier punto' : ''}`);
    if (node.accessibleFromAnywhere && node.accessibleCondition?.trim()) {
      lines.push(`- Saltar aquí cuando: ${node.accessibleCondition.trim()}`);
    }
    if (isGreetingNode(node)) {
      const gItems = getNormalizedGreetingItems(node);
      lines.push(`- Modo de saludo: ${node.greetingSendMode || 'adapted'}`);
      gItems.forEach((gi, i) => {
        lines.push(`- Mensaje ${i + 1}: ${gi.kind === 'link' ? gi.url : gi.text || gi.name || ''}`);
      });
    } else {
      if (node.prompt?.trim()) lines.push(`- Objetivo: ${node.prompt.trim()}`);
      if (node.stepsInstructions?.trim()) lines.push(`- Pasos:\n  ${node.stepsInstructions.trim().replace(/\n+/g, '\n  ')}`);
      if (node.additionalInstructions?.trim()) lines.push(`- Instrucciones adicionales: ${node.additionalInstructions.trim()}`);
    }
    const slots = getNormalizedStructuredSlots(node);
    if (slots.length > 0) {
      lines.push(`- Datos a recoger (${node.askSlotsMode === 'todos_juntos' ? 'todos juntos' : 'uno por uno'}): ${slots.map((s) => `${s.name}${s.required ? ' (obligatorio)' : ''}`).join(', ')}`);
    }
    if (Array.isArray(node.autoRules) && node.autoRules.length > 0) {
      node.autoRules.forEach((r) => {
        lines.push(`- Regla automática: Cuando "${r.when}" -> ${r.action} ${r.categoryName || r.customInstruction || ''}`);
      });
    }
    const outEdges = edges.filter((e) => e.from === node.id);
    if (outEdges.length > 0) {
      outEdges.forEach((oe) => {
        const targetTitle =
          oe.to === '__end__'
            ? 'Terminar conversación'
            : nodes.find((x) => x.id === oe.to)?.title || oe.to;
        lines.push(
          `  → Ruta hacia "${targetTitle}": ${oe.condition || oe.conditionType || 'Sin condición'}${
            oe.description?.trim() ? ` (${oe.description.trim()})` : ''
          }`
        );
      });
    }
  }

  lines.push('');
  lines.push('## 3. Reglas de derivación humana');
  lines.push(`- Situaciones: ${(messages.handoffSituations || []).join(', ') || 'No especificadas'}`);
  lines.push(`- Mensaje al derivar: ${messages.transferMessage}`);

  return lines.join('\n');
}

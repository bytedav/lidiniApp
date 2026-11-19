import { Product, StoreSettings } from '../types';
import {
  FlowEdgeItem,
  FlowNodeItem,
  PREARMADO_FLOW_PRESETS,
  SellerFlowsConfig,
  SellerMessagesConfig,
  SellerPersonalityConfig,
  WorkspaceConfigBundle,
} from './workspaceConfigService';

export interface AgentConversationState {
  currentNodeId: string;
  turnCount: number;
  collectedData: Record<string, string>;
}

export interface AgentResponseResult {
  text: string;
  attachmentLabel?: string;
  activeNodeId: string;
  activeNodeTitle: string;
  nextState: AgentConversationState;
  triggeredHandoff?: boolean;
}

const normalize = (val: string) =>
  val
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

function stripEmojis(text: string): string {
  return text
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function applyPersonalityStyle(
  baseText: string,
  personality: SellerPersonalityConfig,
  isGreetingTurn: boolean
): string {
  let out = baseText.trim();
  const sellerName = (personality.sellerName || 'Maya').trim();

  // Replace default Maya name if seller renamed their agent
  if (sellerName && sellerName.toLowerCase() !== 'maya') {
    out = out.replace(/\bMaya\b/g, sellerName);
  }

  // Tone adaptation
  if (personality.tone === 'profesional') {
    out = out
      .replace(/¡Hola!/g, 'Buenos días,')
      .replace(/al toque/gi, 'de inmediato')
      .replace(/¡Claro!/g, 'Por supuesto.')
      .replace(/¡/g, '');
    if (isGreetingTurn && !out.toLowerCase().includes('estimad')) {
      out = out.replace(/^Buenos días,/, 'Estimado(a) cliente, buenos días.');
    }
  } else if (personality.tone === 'sofisticado') {
    out = out
      .replace(/al toque/gi, 'con todo gusto')
      .replace(/¿Cuál te gustaría ver más a detalle\?/gi, '¿Qué pieza o referencia te gustaría explorar a detalle?');
    if (isGreetingTurn) {
      out = out.replace(/^¡Hola!/, 'Es un placer saludarte.');
    }
  } else if (personality.tone === 'directo') {
    out = out
      .replace(/^¡Hola!\s*(Soy [^.]+\.)?\s*/i, '')
      .replace(/Con gusto te ayudo[^.]*\./gi, '')
      .replace(/¡Claro!\s*/gi, '')
      .trim();
  }

  // Response length adaptation
  if (personality.responseLength === 'corto') {
    const lines = out.split('\n').filter((l) => l.trim().length > 0);
    if (lines.length > 5) {
      out = [...lines.slice(0, 4), lines[lines.length - 1]].join('\n');
    }
  } else if (personality.responseLength === 'largo') {
    if (!out.toLowerCase().includes('envío') && !out.toLowerCase().includes('pago')) {
      out += '\n\nRecuerda que contamos con despacho rápido y atención personalizada para resolver cualquier duda sobre tallas, stock o formas de pago.';
    }
  }

  // Emoji usage adaptation
  if (personality.emojiUsage === 'minimo') {
    out = stripEmojis(out);
  } else if (personality.emojiUsage === 'expresivo') {
    if (!/[\u{1F300}-\u{1FAFF}]/u.test(out)) {
      out = `${out} ✨🛍️`;
    }
  }

  // Custom instructions hints
  const custom = (personality.customInstructions || '').trim();
  if (custom) {
    const normCustom = normalize(custom);
    if (
      (normCustom.includes('envio') || normCustom.includes('delivery')) &&
      !normalize(out).includes('envio')
    ) {
      out += '\n📦 También realizamos envíos rápidos a domicilio.';
    }
    if (
      (normCustom.includes('garantia') || normCustom.includes('original')) &&
      !normalize(out).includes('garantia')
    ) {
      out += ' Todos nuestros productos cuentan con garantía.';
    }
  }

  return out.trim();
}

function edgeMatchesMessage(
  edge: FlowEdgeItem,
  sourceNode: FlowNodeItem | undefined,
  targetNode: FlowNodeItem | undefined,
  userNorm: string,
  state: AgentConversationState
): boolean {
  if (!targetNode || !targetNode.active) return false;
  const cType = edge.conditionType || 'ai_conversation';

  if (cType === 'all_instructions') {
    return state.turnCount >= 1;
  }

  if (cType === 'structured_conditions') {
    const rules = edge.structuredRules || [];
    if (rules.length === 0) return false;
    return rules.some((rule) => {
      const f = normalize(rule.field || '');
      const v = normalize(rule.value || '');
      if (rule.operator === 'exists') {
        return userNorm.length > 0 && (!f || userNorm.includes(f) || Boolean(state.collectedData[rule.field]));
      }
      if (rule.operator === 'equals') {
        return v.length > 0 && userNorm === v;
      }
      return v.length > 0 && userNorm.includes(v);
    });
  }

  // ai_conversation
  const condNorm = normalize(edge.condition || '');
  const targetTitleNorm = normalize(targetNode.title || '');
  if (!condNorm && !sourceNode) return false;

  const keywords = `${condNorm} ${targetTitleNorm}`
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !['cuando', 'cliente', 'enruta', 'aqui', 'solo', 'paso', 'flujo', 'datos', 'para'].includes(w));

  return keywords.some((kw) => userNorm.includes(kw));
}

export function generateAgentResponse(params: {
  bundle: WorkspaceConfigBundle;
  settings: StoreSettings;
  products: Product[];
  userMessage: string;
  mode?: 'publicado' | 'borrador';
  conversationState?: AgentConversationState;
}): AgentResponseResult {
  const { bundle, settings, products, userMessage, mode = 'borrador', conversationState } = params;

  const snapshot = mode === 'publicado' && bundle.publishedAgent ? bundle.publishedAgent : null;
  const personality: SellerPersonalityConfig = snapshot ? snapshot.personality : bundle.personality;
  const messagesCfg: SellerMessagesConfig = snapshot ? snapshot.messages : bundle.messages;
  const flowsCfg: SellerFlowsConfig = snapshot ? snapshot.flows : bundle.flows;

  const state: AgentConversationState = conversationState || {
    currentNodeId: 'saludo',
    turnCount: 0,
    collectedData: {},
  };

  const qRaw = userMessage.trim();
  const q = normalize(qRaw);
  const storeDisplay = settings.businessName || settings.username || 'nuestra tienda';
  const sellerName = personality.sellerName || 'Maya';
  const activeNodes = flowsCfg.nodes.filter((n) => n.active);
  const availableProducts = products.filter((p) => !p.isArchived && p.isAvailable && p.hasStock);
  const catalogFiles =
    mode === 'borrador' ? bundle.visualCatalog.draftItems : bundle.visualCatalog.publishedItems;

  // 1. Check Handoff Situations from Mensajes
  const matchedSituation = (messagesCfg.handoffSituations || []).find((sit) => {
    const words = normalize(sit)
      .split(/\s+/)
      .filter((w) => w.length >= 4);
    return words.some((w) => q.includes(w));
  });
  const handoffRequested =
    Boolean(matchedSituation) ||
    q.includes('asesor') ||
    q.includes('humano') ||
    q.includes('persona') ||
    q.includes('reclamo') ||
    q.includes('queja');

  const derivacionNode = activeNodes.find((n) => n.kind === 'handoff' || n.id === 'derivacion');
  if (handoffRequested && derivacionNode) {
    const rawTransfer =
      messagesCfg.transferMessage?.trim() ||
      derivacionNode.messages?.[0] ||
      'Te pondré en contacto con uno de nuestros asesores para que te atienda de forma personalizada.';
    return {
      text: applyPersonalityStyle(rawTransfer, personality, false),
      activeNodeId: derivacionNode.id,
      activeNodeTitle: derivacionNode.title,
      nextState: {
        currentNodeId: derivacionNode.id,
        turnCount: state.turnCount + 1,
        collectedData: state.collectedData,
      },
      triggeredHandoff: true,
    };
  }

  // 2. Check Quick Templates shortcuts (e.g. /pago, /envio)
  const matchedTemplate = (bundle.templates || []).find(
    (tpl) => tpl.isActive && qRaw.startsWith('/') && normalize(tpl.shortcut) === normalize(qRaw)
  );
  if (matchedTemplate) {
    const resolved = matchedTemplate.content.replace(/\{tienda\}/gi, storeDisplay);
    return {
      text: applyPersonalityStyle(resolved, personality, false),
      activeNodeId: state.currentNodeId,
      activeNodeTitle: activeNodes.find((n) => n.id === state.currentNodeId)?.title || 'Plantilla',
      nextState: { ...state, turnCount: state.turnCount + 1 },
    };
  }

  // 3. Check Active FAQs
  const matchedFaq = (bundle.faqs || []).find(
    (f) =>
      f.isActive &&
      normalize(f.question)
        .split(/\s+/)
        .some((word) => word.length > 4 && q.includes(word))
  );
  if (matchedFaq) {
    return {
      text: applyPersonalityStyle(matchedFaq.answer, personality, false),
      activeNodeId: state.currentNodeId,
      activeNodeTitle: 'Preguntas frecuentes',
      nextState: { ...state, turnCount: state.turnCount + 1 },
    };
  }

  // 4. Evaluate outgoing edges from current node OR accessibleFromAnywhere nodes
  const currentNode = activeNodes.find((n) => n.id === state.currentNodeId) || activeNodes.find((n) => n.id === 'saludo');
  const outgoingEdges = flowsCfg.edges.filter((e) => e.from === currentNode?.id);
  let routedNode: FlowNodeItem | undefined;

  for (const edge of outgoingEdges) {
    const candidate = activeNodes.find((n) => n.id === edge.to);
    if (edgeMatchesMessage(edge, currentNode, candidate, q, state)) {
      routedNode = candidate;
      break;
    }
  }

  if (!routedNode) {
    // Check accessibleFromAnywhere active nodes whose title/prompt/steps match
    routedNode = activeNodes.find((node) => {
      if (!node.accessibleFromAnywhere || node.id === currentNode?.id) return false;
      const hay = normalize(`${node.title} ${node.prompt} ${node.stepsInstructions || ''}`);
      const tokens = q.split(/\s+/).filter((w) => w.length >= 4);
      return tokens.some((t) => hay.includes(t));
    });
  }

  // 5. Greeting intent
  const isGreetingMsg = /^(hola|buenas|buenos dias|buenas tardes|buenas noches|hey|hi)\b/.test(q);
  const saludoNode = activeNodes.find((n) => n.kind === 'greeting' || n.id === 'saludo');
  if (isGreetingMsg && saludoNode && q.split(/\s+/).length <= 4) {
    const greetingTemplate =
      saludoNode.messages?.[0] ||
      `¡Hola! Soy ${sellerName} de ${storeDisplay}. Cuéntame qué producto buscas hoy y te ayudo al toque.`;
    const finalGreeting = greetingTemplate.replace(/tu tienda/gi, storeDisplay);
    return {
      text: applyPersonalityStyle(finalGreeting, personality, true),
      activeNodeId: saludoNode.id,
      activeNodeTitle: saludoNode.title,
      nextState: {
        currentNodeId: saludoNode.id,
        turnCount: state.turnCount + 1,
        collectedData: state.collectedData,
      },
    };
  }

  // 6. Specific Product Match
  const matchedProduct = availableProducts.find((p) => {
    const pName = normalize(p.name);
    return q.includes(pName) || pName.split(/\s+/).some((w) => w.length >= 4 && q.includes(w));
  });
  const recoNode = activeNodes.find((n) => n.id === 'recomendacion' || normalize(n.title).includes('recomend'));

  if (matchedProduct && (recoNode || !routedNode)) {
    const targetNode = recoNode || routedNode || currentNode;
    const intro = targetNode?.messages?.[0] ? `${targetNode.messages[0]}\n` : '';
    const raw = `${intro}• *${matchedProduct.name}* — S/ ${Number(matchedProduct.price || 0).toFixed(2)}\n${
      matchedProduct.description ? matchedProduct.description.slice(0, 110) : 'Disponible para despacho inmediato.'
    }\n¿Cuántas unidades deseas reservar?`;
    return {
      text: applyPersonalityStyle(raw, personality, false),
      activeNodeId: targetNode?.id || 'recomendacion',
      activeNodeTitle: targetNode?.title || 'Recomendación de productos',
      nextState: {
        currentNodeId: targetNode?.id || 'recomendacion',
        turnCount: state.turnCount + 1,
        collectedData: { ...state.collectedData, Producto: matchedProduct.name },
      },
    };
  }

  // 7. Shipping / Location
  if (
    q.includes('envio') ||
    q.includes('entrega') ||
    q.includes('flete') ||
    q.includes('region') ||
    q.includes('ubicaci') ||
    q.includes('distrito') ||
    q.includes('lima') ||
    q.includes('provincia')
  ) {
    const deliveryNode =
      activeNodes.find((n) => normalize(n.title).includes('entrega') || normalize(n.title).includes('envio')) ||
      routedNode ||
      currentNode;
    const zones = (settings.shippingZones || []).filter((z) => z.isActive);
    if (zones.length > 0) {
      const zoneSummary = zones
        .slice(0, 3)
        .map((z) => {
          const dtype = z.deliveryTypes[0];
          const rawCost = dtype
            ? dtype.costMode === 'gratis'
              ? 'Gratis'
              : dtype.costMode === 'fijo' && dtype.fixedCost
                ? `S/ ${Number(dtype.fixedCost || 0).toFixed(2)}`
                : dtype.costMode === 'rango' && dtype.minCost
                  ? `desde S/ ${Number(dtype.minCost || 0).toFixed(2)}`
                  : 'a coordinar'
            : 'a coordinar';
          return `• ${z.name} (${rawCost})`;
        })
        .join('\n');
      return {
        text: applyPersonalityStyle(
          `¡Sí hacemos entregas! Estas son nuestras zonas activas:\n${zoneSummary}\n\nIndícame tu distrito exacto para confirmar el tiempo de entrega.`,
          personality,
          false
        ),
        activeNodeId: deliveryNode?.id || 'asesoria',
        activeNodeTitle: deliveryNode?.title || 'Entrega/flete',
        nextState: { ...state, currentNodeId: deliveryNode?.id || state.currentNodeId, turnCount: state.turnCount + 1 },
      };
    }
    return {
      text: applyPersonalityStyle(
        deliveryNode?.messages?.[0] ||
          `¡Sí hacemos envíos desde ${storeDisplay}! Dinos tu distrito o ciudad para cotizar el envío al instante.`,
        personality,
        false
      ),
      activeNodeId: deliveryNode?.id || 'asesoria',
      activeNodeTitle: deliveryNode?.title || 'Asesoría',
      nextState: { ...state, turnCount: state.turnCount + 1 },
    };
  }

  // 8. Payment methods
  if (q.includes('pago') || q.includes('yape') || q.includes('plin') || q.includes('tarjeta') || q.includes('transfer')) {
    const checkoutNode =
      activeNodes.find((n) => normalize(n.title).includes('carrito') || normalize(n.title).includes('confirm')) ||
      routedNode ||
      currentNode;
    const methods = (settings.paymentConfig?.manualMethods || [])
      .filter((m) => m.isActive)
      .map((m) => m.name);
    const paymentStr =
      methods.length > 0
        ? `Aceptamos ${methods.join(', ')}${settings.paymentConfig?.onlinePaymentEnabled ? ' y pago en línea' : ''}. ¿Te ayudo a confirmar tu pedido?`
        : 'Aceptamos Yape, Plin, transferencia bancaria y pagos contra entrega según tu zona. ¿Cuál prefieres?';
    return {
      text: applyPersonalityStyle(paymentStr, personality, false),
      activeNodeId: checkoutNode?.id || 'asesoria',
      activeNodeTitle: checkoutNode?.title || 'Carrito y Checkout',
      nextState: { ...state, currentNodeId: checkoutNode?.id || state.currentNodeId, turnCount: state.turnCount + 1 },
    };
  }

  // 9. Catalog / Available Products
  if (
    q.includes('producto') ||
    q.includes('disponible') ||
    q.includes('catalogo') ||
    q.includes('vendes') ||
    q.includes('tienes') ||
    q.includes('precio')
  ) {
    const targetNode = recoNode || activeNodes.find((n) => n.id === 'asesoria') || currentNode;
    if (catalogFiles.length > 0 && q.includes('catalogo')) {
      const first = catalogFiles[0];
      return {
        text: applyPersonalityStyle(
          `¡Claro! Te comparto nuestro catálogo actualizado de ${storeDisplay} (${catalogFiles.length} ${
            catalogFiles.length === 1 ? 'archivo' : 'archivos'
          }):`,
          personality,
          false
        ),
        attachmentLabel: `${first.type.toUpperCase()}: ${first.title}`,
        activeNodeId: targetNode?.id || 'recomendacion',
        activeNodeTitle: targetNode?.title || 'Recomendación de productos',
        nextState: { ...state, currentNodeId: targetNode?.id || state.currentNodeId, turnCount: state.turnCount + 1 },
      };
    }

    if (availableProducts.length > 0) {
      const topList = availableProducts
        .slice(0, 4)
        .map((p) => `• ${p.name} — S/ ${Number(p.price || 0).toFixed(2)}`)
        .join('\n');
      const lead = targetNode?.messages?.[0] || `Estas son algunas opciones disponibles ahora mismo en ${storeDisplay}:`;
      return {
        text: applyPersonalityStyle(`${lead}\n${topList}\n\n¿Cuál te gustaría ver más a detalle?`, personality, state.turnCount === 0),
        activeNodeId: targetNode?.id || 'recomendacion',
        activeNodeTitle: targetNode?.title || 'Recomendación de productos',
        nextState: { ...state, currentNodeId: targetNode?.id || state.currentNodeId, turnCount: state.turnCount + 1 },
      };
    }
  }

  // 10. If a custom/routed node matched by condition/title
  if (routedNode) {
    const msgText =
      routedNode.messages?.[0] ||
      (routedNode.prompt && !routedNode.prompt.startsWith('Describe qué')
        ? `${routedNode.title}: ${routedNode.prompt}`
        : `Perfecto, continuemos con ${routedNode.title}. ¿Qué detalle adicional me compartes?`);
    return {
      text: applyPersonalityStyle(msgText, personality, false),
      activeNodeId: routedNode.id,
      activeNodeTitle: routedNode.title,
      nextState: { ...state, currentNodeId: routedNode.id, turnCount: state.turnCount + 1 },
    };
  }

  // 11. Help choosing / Advisory step (`Asesoría`)
  const asesoriaNode = activeNodes.find((n) => n.id === 'asesoria');
  if (asesoriaNode && (q.includes('elegir') || q.includes('ayud') || q.includes('recom') || q.includes('regalo') || q.includes('busc'))) {
    const customMsg = asesoriaNode.messages?.[0];
    const sample = availableProducts[0];
    const body = customMsg
      ? sample
        ? `${customMsg} Por ejemplo, uno de nuestros favoritos es *${sample.name}* (S/ ${Number(sample.price || 0).toFixed(2)}).`
        : customMsg
      : '¡Con gusto te ayudo! Cuéntame qué uso le darás o tu presupuesto aproximado para recomendarte lo mejor.';
    return {
      text: applyPersonalityStyle(body, personality, false),
      activeNodeId: asesoriaNode.id,
      activeNodeTitle: asesoriaNode.title,
      nextState: { ...state, currentNodeId: asesoriaNode.id, turnCount: state.turnCount + 1 },
    };
  }

  // 12. Fallback using active node guide message or saludo
  const fallbackNode = asesoriaNode || saludoNode || currentNode;
  const fallbackRaw =
    fallbackNode?.messages?.[0] ||
    `¡Hola! Soy ${sellerName} de ${storeDisplay}. ¿En qué producto estás interesado o deseas que te ayude a armar tu pedido?`;
  return {
    text: applyPersonalityStyle(fallbackRaw.replace(/tu tienda/gi, storeDisplay), personality, state.turnCount === 0),
    activeNodeId: fallbackNode?.id || 'saludo',
    activeNodeTitle: fallbackNode?.title || 'Saludo',
    nextState: { ...state, currentNodeId: fallbackNode?.id || state.currentNodeId, turnCount: state.turnCount + 1 },
  };
}

export interface CopilotCommandResult {
  replyText: string;
  appliedSummary?: string;
  highlightNodeId?: string;
  applyToFlows: (prev: SellerFlowsConfig) => SellerFlowsConfig;
}

export function interpretCopilotFlowCommand(
  prompt: string,
  currentFlows: SellerFlowsConfig
): CopilotCommandResult | null {
  const raw = prompt.trim();
  const q = normalize(raw);

  // 1. Add a prebuilt or custom node: "agrega/crea un flujo/paso de X"
  const addMatch = raw.match(/(?:agrega|añade|crea|inserta)\s+(?:un\s+)?(?:flujo|paso|nodo)?\s*(?:de|para|llamado)?\s+["']?([^"'.!?]{2,48})["']?/i);
  if (addMatch) {
    const requestedTitle = addMatch[1].trim();
    const reqNorm = normalize(requestedTitle);
    const preset = PREARMADO_FLOW_PRESETS.find((p) => normalize(p.title).includes(reqNorm) || reqNorm.includes(normalize(p.title)));
    const newId = `flow-${Date.now()}`;
    const anchor = currentFlows.nodes.find((n) => n.id === 'asesoria') || currentFlows.nodes[currentFlows.nodes.length - 1];
    const newNode: FlowNodeItem = preset
      ? {
          id: newId,
          kind: 'flow',
          title: preset.title,
          subtitle: preset.subtitle,
          categoryBadge: preset.categoryBadge,
          iconKind: preset.iconKind,
          accessibleFromAnywhere: preset.accessibleFromAnywhere,
          prompt: preset.prompt,
          stepsInstructions: preset.stepsInstructions,
          additionalInstructions: preset.additionalInstructions,
          active: true,
          x: (anchor?.x ?? 250) + 180,
          y: (anchor?.y ?? 320) + 190,
          sendMode: 'texto',
          messages: [...preset.messages],
          dataSlots: [...preset.dataSlots],
          mediaItems: [],
        }
      : {
          id: newId,
          kind: 'flow',
          title: requestedTitle.charAt(0).toUpperCase() + requestedTitle.slice(1),
          subtitle: 'Flujo',
          categoryBadge: 'Flujo',
          iconKind: 'sparkle',
          accessibleFromAnywhere: false,
          prompt: `Atiende y resuelve las consultas relacionadas con ${requestedTitle}.`,
          stepsInstructions: `1. Identifica la necesidad sobre ${requestedTitle}.\n2. Brinda una respuesta clara y orienta al cierre.`,
          additionalInstructions: '',
          active: true,
          x: (anchor?.x ?? 250) + 180,
          y: (anchor?.y ?? 320) + 190,
          sendMode: 'texto',
          messages: [`Con gusto te ayudo con ${requestedTitle}. ¿Qué detalle necesitas?`],
          dataSlots: [],
          mediaItems: [],
        };

    const newEdge: FlowEdgeItem = {
      id: `edge-${Date.now()}`,
      from: anchor?.id || 'saludo',
      to: newId,
      condition: preset ? preset.defaultCondition : `Si · El cliente consulta por ${requestedTitle}`,
      conditionType: 'ai_conversation',
    };

    return {
      replyText: `Agregué el paso "${newNode.title}" conectado desde ${anchor?.title || 'Saludo'} con su condición de ruta lista.`,
      appliedSummary: `Nuevo paso "${newNode.title}" añadido`,
      highlightNodeId: newId,
      applyToFlows: (prev) => ({
        ...prev,
        nodes: [...prev.nodes, newNode],
        edges: [...prev.edges, newEdge],
      }),
    };
  }

  // 2. Toggle "accesible desde cualquier punto"
  if (q.includes('desde cualquier') || q.includes('cualquier punto') || q.includes('cualquier flujo')) {
    const target = currentFlows.nodes.find(
      (n) => n.kind !== 'start' && q.includes(normalize(n.title))
    );
    if (target) {
      const nextVal = !q.includes('desactiva') && !q.includes('quita');
      return {
        replyText: `${nextVal ? 'Activé' : 'Desactivé'} "Accesible desde cualquier punto" en ${target.title}.`,
        appliedSummary: `${target.title} · acceso global ${nextVal ? 'activado' : 'desactivado'}`,
        highlightNodeId: target.id,
        applyToFlows: (prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) =>
            n.id === target.id ? { ...n, accessibleFromAnywhere: nextVal } : n
          ),
        }),
      };
    }
  }

  // 3. Edit greeting message directly
  if (q.includes('saludo') && (q.includes('cambia') || q.includes('pon') || q.includes('di ') || raw.includes(':'))) {
    const parts = raw.split(':');
    const candidateMsg = (parts.length > 1 ? parts.slice(1).join(':') : raw.replace(/.*saludo\s*(?:a|por)?/i, '')).trim();
    if (candidateMsg.length > 4) {
      return {
        replyText: `Actualicé el mensaje principal del paso Saludo a: "${candidateMsg}".`,
        appliedSummary: 'Saludo actualizado',
        highlightNodeId: 'saludo',
        applyToFlows: (prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) =>
            n.id === 'saludo' ? { ...n, messages: [candidateMsg, ...n.messages.slice(1)] } : n
          ),
        }),
      };
    }
  }

  return null;
}

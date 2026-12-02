import type { PrismaClient } from '@prisma/client';
import { publishStoreEvent } from '../../chatbot/chatbotRealtime';
import {
  getEvolutionConfig,
  normalizeWhatsappNumber,
  normalizeWhatsappTarget,
  sendQueuedEvolutionAlert,
} from '../../chatbot/evolutionClient';
import { DEFAULT_ONLINE_PAYMENT_INSTRUCTIONS } from '../../chatbot/agentConfigTypes';
import {
  ChatbotConversationRecord,
  getAgentConfigForStore,
  getEffectivePublishedAgentSnapshot,
} from '../../chatbot/chatbotStoreRepo';
import {
  appendChatMessage,
  findConversationIdByStoreAndPhoneCandidateInRepo,
  findLatestConversationIdByRealPhoneInRepo,
  getConversationById,
  getOrCreateChatbotConfig,
  isPhoneExcludedFromBot,
  updateConversationFields,
} from '../chatbot/chatbotRepo';
import {
  createMercadoPagoOrderPaymentLink,
  isMercadoPagoOrderPaymentMethod,
  MercadoPagoOrderError,
} from './mercadoPagoOrdersService';
import { MercadoPagoAuthError } from './mercadoPagoService';
import { findOrderForAgentPaymentLink } from './shippingPaymentsRepo';

export interface SendOrderPaymentLinkAgentParams {
  prisma: PrismaClient;
  storeId: string;
  orderIdentifier: string;
  customMessage?: string;
  sendToChatbot?: boolean;
  actorLabel?: string;
  invalidateStoreLookupCache?: (keyOrId?: string) => void;
}

export interface SendOrderPaymentLinkAgentResult {
  success: boolean;
  summary: string;
  error?: string;
  affectedIds?: string[];
  data?: {
    orderId: string;
    orderNumber: string;
    paymentId: string;
    mpOrderId: string;
    checkoutUrl: string;
    amount: number;
    currency: 'PEN';
    reused: boolean;
    sentToChatbot: boolean;
    conversationId: string | null;
    deliveryStatus: 'sent' | 'failed' | 'not_requested' | 'skipped';
    deliveryNote?: string;
  };
}

function sanitizeCustomPaymentNote(raw: string | undefined): string {
  return String(raw || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/<\/?(?:system|assistant|tool_call|function_call)[^>]*>/gi, '')
    .trim()
    .slice(0, 600);
}

function applyPaymentTemplatePlaceholders(
  template: string,
  params: {
    businessName: string;
    customerName?: string | null;
    orderLabel: string;
    amount: number;
    checkoutUrl: string;
  }
): string {
  const firstName = params.customerName ? params.customerName.trim().split(/\s+/)[0] : '';
  const formattedAmount = `S/ ${Number(params.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  let out = template
    .replace(/\{\{\s*cliente\s*\}\}/gi, firstName || 'cliente')
    .replace(/\{\{\s*(?:tienda|negocio)\s*\}\}/gi, params.businessName || 'la tienda')
    .replace(/\{\{\s*(?:pedido|orden)\s*\}\}/gi, params.orderLabel)
    .replace(/\{\{\s*(?:monto|total)\s*\}\}/gi, formattedAmount);

  if (/\{\{\s*link_pago\s*\}\}/i.test(out)) {
    out = out.replace(/\{\{\s*link_pago\s*\}\}/gi, params.checkoutUrl);
  } else if (!out.includes(params.checkoutUrl)) {
    out = `${out}\n${params.checkoutUrl}`;
  }
  return out.trim();
}

function buildPaymentLinkChatMessage(params: {
  businessName: string;
  customerName?: string | null;
  orderLabel: string;
  amount: number;
  checkoutUrl: string;
  customMessage?: string;
  configuredInstructions?: string;
}): string {
  const custom = sanitizeCustomPaymentNote(params.customMessage);
  if (custom) {
    return applyPaymentTemplatePlaceholders(custom, params);
  }

  const configured = sanitizeCustomPaymentNote(params.configuredInstructions);
  if (configured) {
    return applyPaymentTemplatePlaceholders(configured, params);
  }

  return applyPaymentTemplatePlaceholders(DEFAULT_ONLINE_PAYMENT_INSTRUCTIONS, params);
}

async function resolveTargetConversation(
  prisma: PrismaClient,
  storeId: string,
  order: { chatbotConversationId: string | null; customerPhone: string | null }
): Promise<ChatbotConversationRecord | null> {
  if (order.chatbotConversationId) {
    const byId = await getConversationById(prisma, order.chatbotConversationId).catch(() => null);
    if (byId && byId.storeId === storeId) return byId;
  }

  if (order.customerPhone) {
    const cleanTarget = normalizeWhatsappTarget(order.customerPhone);
    const cleanDigits = normalizeWhatsappNumber(order.customerPhone);
    const candidates = Array.from(
      new Set(
        [
          cleanTarget,
          cleanDigits,
          cleanDigits ? `${cleanDigits}@s.whatsapp.net` : '',
          cleanDigits ? `${cleanDigits}@lid` : '',
        ].filter(Boolean)
      )
    );

    for (const candidate of candidates) {
      const foundId = await findConversationIdByStoreAndPhoneCandidateInRepo(
        prisma,
        storeId,
        candidate
      ).catch(() => null);
      if (foundId) {
        const conv = await getConversationById(prisma, foundId).catch(() => null);
        if (conv) return conv;
      }
    }

    if (cleanDigits) {
      const foundId = await findLatestConversationIdByRealPhoneInRepo(
        prisma,
        storeId,
        cleanDigits
      ).catch(() => null);
      if (foundId) {
        const conv = await getConversationById(prisma, foundId).catch(() => null);
        if (conv) return conv;
      }
    }
  }

  return null;
}

export async function sendOrderPaymentLinkViaChatbotForAgent(
  params: SendOrderPaymentLinkAgentParams
): Promise<SendOrderPaymentLinkAgentResult> {
  const { prisma, storeId, orderIdentifier, customMessage, actorLabel, invalidateStoreLookupCache } =
    params;
  const shouldSendToChatbot = params.sendToChatbot !== false;

  const order = await findOrderForAgentPaymentLink(prisma, storeId, orderIdentifier);
  if (!order || !order.store || order.store.deletedAt) {
    return {
      success: false,
      summary: `No se encontró ningún pedido coincidente con "${orderIdentifier}" en esta tienda.`,
      error: 'ORDER_NOT_FOUND',
    };
  }

  if (!isMercadoPagoOrderPaymentMethod(order.paymentMethod)) {
    return {
      success: false,
      summary: `El pedido ${order.orderNumber ? `#${order.orderNumber}` : `#${order.id.slice(0, 8)}`} tiene como método de pago "${order.paymentMethod || 'Sin especificar'}". El link de pago de Mercado Pago solo se puede generar cuando el método de pago elegido es Mercado Pago.`,
      error: 'PAYMENT_METHOD_NOT_MERCADOPAGO',
    };
  }

  let linkResult;
  try {
    linkResult = await createMercadoPagoOrderPaymentLink({
      prisma,
      order,
      invalidateStoreLookupCache,
    });
  } catch (err: any) {
    if (err instanceof MercadoPagoOrderError || err instanceof MercadoPagoAuthError) {
      return {
        success: false,
        summary: err.message,
        error: err.code,
      };
    }
    return {
      success: false,
      summary: err?.message || 'No se pudo generar el link de pago en Mercado Pago.',
      error: 'MP_LINK_FAILED',
    };
  }

  const orderLabel = order.orderNumber ? `#${order.orderNumber}` : `#${order.id.slice(0, 8)}`;
  let sentToChatbot = false;
  let deliveryStatus: 'sent' | 'failed' | 'not_requested' | 'skipped' = shouldSendToChatbot
    ? 'skipped'
    : 'not_requested';
  let deliveryNote: string | undefined;
  let conversationId: string | null = null;

  if (shouldSendToChatbot) {
    const cfg = await getOrCreateChatbotConfig(prisma, storeId);
    const conv = await resolveTargetConversation(prisma, storeId, order);
    conversationId = conv?.id || null;

    const fallbackPhoneTarget = order.customerPhone
      ? normalizeWhatsappTarget(order.customerPhone) || normalizeWhatsappNumber(order.customerPhone)
      : '';
    const targetPhone = conv?.customerPhone || fallbackPhoneTarget;

    if (!targetPhone) {
      deliveryStatus = 'skipped';
      deliveryNote = 'El pedido no tiene conversación ni número WhatsApp registrado.';
    } else if (
      isPhoneExcludedFromBot(
        cfg.excludedPhones,
        conv?.customerPhone,
        conv?.realPhone,
        order.customerPhone
      )
    ) {
      deliveryStatus = 'skipped';
      deliveryNote = 'El teléfono del cliente está en la lista de números excluidos del bot.';
    } else if (
      !cfg.isEnabled ||
      !cfg.channels.whatsapp ||
      cfg.connectionStatus !== 'connected' ||
      !cfg.evolutionInstanceName ||
      !getEvolutionConfig().isConfigured
    ) {
      deliveryStatus = 'skipped';
      deliveryNote = 'El canal de WhatsApp no está conectado actualmente en la tienda.';
    } else {
      const storeBusinessName = order.store.businessName || order.store.username;
      const agentBundle = await getAgentConfigForStore(
        prisma,
        storeId,
        storeBusinessName,
        order.store.username
      ).catch(() => null);
      const publishedAgent = getEffectivePublishedAgentSnapshot(
        agentBundle,
        storeBusinessName,
        'publicado',
        order.store.username
      );
      const messageText = buildPaymentLinkChatMessage({
        businessName: storeBusinessName,
        customerName: order.customerName || conv?.customerName,
        orderLabel,
        amount: linkResult.amount,
        checkoutUrl: linkResult.checkoutUrl,
        customMessage,
        configuredInstructions: publishedAgent.messages?.onlinePaymentInstructions,
      });

      const sent = await sendQueuedEvolutionAlert(
        cfg.evolutionInstanceName,
        targetPhone,
        messageText,
        conv?.realPhone || null
      );

      if (sent.ok) {
        sentToChatbot = true;
        deliveryStatus = 'sent';
        if (conv && sent.resolvedTarget && sent.resolvedTarget !== conv.customerPhone) {
          await updateConversationFields(prisma, conv.id, {
            customerPhone: sent.resolvedTarget,
          }).catch(() => {});
        }
      } else {
        deliveryStatus = 'failed';
        deliveryNote = sent.error || 'Fallo enviando mensaje por WhatsApp.';
      }

      if (conv) {
        const savedMsg = await appendChatMessage(prisma, {
          conversationId: conv.id,
          sender: 'store',
          text: messageText,
          externalMessageId: sent.externalMessageId || null,
          deliveryStatus: sent.ok ? 'sent' : 'failed',
        }).catch(() => null);

        if (savedMsg) {
          publishStoreEvent({
            type: 'message:created',
            storeId,
            conversationId: conv.id,
            message: savedMsg,
            conversationPatch: {
              lastMessageAt: savedMsg.createdAt,
              lastMessagePreview: messageText.replace(/\n+/g, ' ').slice(0, 140),
            },
          });
        }
      }
    }
  }

  const formattedLinkAmount = Number(linkResult.amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  await prisma.orderHistory
    .create({
      data: {
        orderId: order.id,
        action: 'payment_updated',
        title: sentToChatbot
          ? 'Link de pago Mercado Pago enviado por WhatsApp'
          : 'Link de pago Mercado Pago generado',
        details: `Orden MP ${linkResult.mpOrderId} · S/ ${formattedLinkAmount}${deliveryNote ? ` · ${deliveryNote}` : ''}`,
        actor: actorLabel || 'Agente IA',
      },
    })
    .catch(() => {});

  const summary = sentToChatbot
    ? `Link de pago generado para pedido ${orderLabel} (S/ ${formattedLinkAmount}) y enviado al cliente por WhatsApp.`
    : shouldSendToChatbot
      ? `Link de pago generado para pedido ${orderLabel} (S/ ${formattedLinkAmount}), pero no se envió por WhatsApp: ${deliveryNote || 'canal no disponible'}.`
      : `Link de pago generado para pedido ${orderLabel} (S/ ${formattedLinkAmount}).`;

  return {
    success: true,
    summary,
    affectedIds: [order.id],
    data: {
      orderId: order.id,
      orderNumber: order.orderNumber || order.id,
      paymentId: linkResult.paymentId,
      mpOrderId: linkResult.mpOrderId,
      checkoutUrl: linkResult.checkoutUrl,
      amount: linkResult.amount,
      currency: 'PEN',
      reused: linkResult.reused,
      sentToChatbot,
      conversationId,
      deliveryStatus,
      ...(deliveryNote ? { deliveryNote } : {}),
    },
  };
}

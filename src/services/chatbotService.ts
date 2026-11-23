import { fetchWithAuthRetry } from './storeService';

export type ChatbotConnectionStatus = 'disconnected' | 'connecting' | 'qr' | 'connected';
export type ChatbotConversationMode = 'IA' | 'PERSONAL';
export type ChatbotMessageSender = 'client' | 'bot' | 'store';
export type ChatbotDeliveryStatus = 'sent' | 'delivered' | 'read' | 'failed';
export type ChatbotMediaType = 'image' | 'audio' | 'video' | 'document' | 'sticker';

export type ChatbotChannelType = 'whatsapp';
export type ChatbotLeadTemperatureType = 'frio' | 'tibio' | 'caliente';
export type ChatbotPauseReasonType = 'manual' | 'handoff' | 'sale' | 'cell_reply' | 'history';

export interface ChatbotAnalysisResult {
  summary: string;
  intent: string;
  suggestedReply: string;
  recommendedTemp: ChatbotLeadTemperatureType;
  nextSteps: string[];
}

export interface SellerChannelsDTO {
  whatsapp: boolean;
}

export interface SellerPauseRulesDTO {
  manualResumeMode: string;
  handoffWhenOccurs: string;
  handoffResumeMode: string;
  saleWhenOccurs: string;
  cellReplyWhenOccurs: string;
  cellReplyResumeMode: string;
  historyWhenOccurs: string;
  historyResumeMode: string;
}

export interface ChatbotTagDTO {
  id: string;
  storeId: string;
  name: string;
  color: string;
}

export interface ChatbotConfigDTO {
  id: string;
  storeId: string;
  sellerActive?: boolean;
  channels?: SellerChannelsDTO;
  rules?: SellerPauseRulesDTO;
  evolutionInstanceName: string | null;
  connectionStatus: ChatbotConnectionStatus;
  hasConnectedBefore: boolean;
  connectedPhone: string | null;
  lastQrCode: string | null;
  lastQrAt: string | null;
  lastHealthCheckAt: string | null;
  disconnectNotifiedAt: string | null;
  excludedPhones?: string[];
}

export interface ChatbotMessageDTO {
  id: string;
  conversationId: string;
  sender: ChatbotMessageSender;
  text: string;
  mediaUrl?: string | null;
  mediaType?: ChatbotMediaType | null;
  mediaMimeType?: string | null;
  mediaFileName?: string | null;
  externalMessageId: string | null;
  deliveryStatus: ChatbotDeliveryStatus;
  createdAt: string;
}

export interface ChatbotConversationDTO {
  id: string;
  storeId: string;
  channel?: ChatbotChannelType;
  customerPhone: string;
  realPhone?: string | null;
  customerName: string | null;
  mode: ChatbotConversationMode;
  completed: boolean;
  unreadCount: number;
  leadTemperature?: ChatbotLeadTemperatureType | null;
  autoResumeAt?: string | null;
  tagIds?: string[];
  createdAt?: string;
  lastMessageAt: string;
  lastMessagePreview: string;
  isSale?: boolean;
  pauseReason?: ChatbotPauseReasonType | null;
  unsubscribed?: boolean;
  contactEmail?: string | null;
  contactCountry?: string | null;
  contactLanguage?: string | null;
  contactPermission?: boolean;
  messages: ChatbotMessageDTO[];
}

export interface ChatbotStatusResponse {
  success: boolean;
  evolutionConfigured: boolean;
  config: ChatbotConfigDTO;
  conversations: ChatbotConversationDTO[];
  tags?: ChatbotTagDTO[];
  typingConversationIds?: string[];
  error?: string;
}

function storeParam(storeSlug?: string, storeId?: string): string {
  const params = new URLSearchParams();
  if (storeSlug) params.set('storeSlug', storeSlug);
  if (storeId) params.set('storeId', storeId);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export async function fetchChatbotStatus(
  storeSlug?: string,
  storeId?: string
): Promise<ChatbotStatusResponse | null> {
  try {
    const res = await fetchWithAuthRetry(`/api/chatbot/status${storeParam(storeSlug, storeId)}`);
    return await res.json();
  } catch {
    return null;
  }
}

export async function connectChatbotWhatsapp(
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  evolutionConfigured?: boolean;
  config?: ChatbotConfigDTO;
  qrBase64?: string | null;
  qrCode?: string | null;
  error?: string;
}> {
  const res = await fetchWithAuthRetry('/api/chatbot/connect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storeSlug, storeId }),
  });
  return res.json();
}

export async function pollChatbotQr(
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  config?: ChatbotConfigDTO;
  qrBase64?: string | null;
  qrCode?: string | null;
  connected?: boolean;
}> {
  try {
    const res = await fetchWithAuthRetry(`/api/chatbot/qr${storeParam(storeSlug, storeId)}`);
    return await res.json();
  } catch {
    return { success: false };
  }
}

export async function disconnectChatbotWhatsapp(
  storeSlug?: string,
  storeId?: string
): Promise<{ success: boolean; config?: ChatbotConfigDTO; error?: string }> {
  const res = await fetchWithAuthRetry('/api/chatbot/disconnect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storeSlug, storeId }),
  });
  return res.json();
}

export async function updateChatbotExcludedPhones(
  excludedPhones: string[],
  storeSlug?: string,
  storeId?: string
): Promise<{ success: boolean; config?: ChatbotConfigDTO; error?: string }> {
  const res = await fetchWithAuthRetry('/api/chatbot/excluded-phones', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ excludedPhones, storeSlug, storeId }),
  });
  return res.json();
}

export async function updateSellerConfigApi(
  payload: {
    sellerActive?: boolean;
    channels?: Partial<SellerChannelsDTO>;
    rules?: Partial<SellerPauseRulesDTO>;
  },
  storeSlug?: string,
  storeId?: string
): Promise<{ success: boolean; config?: ChatbotConfigDTO; error?: string }> {
  const res = await fetchWithAuthRetry('/api/chatbot/seller-config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, storeSlug, storeId }),
  });
  return res.json();
}

export async function reactivatePausedConversationsApi(
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  config?: ChatbotConfigDTO;
  reactivatedIds?: string[];
  error?: string;
}> {
  const res = await fetchWithAuthRetry('/api/chatbot/seller-config/reactivate-paused', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storeSlug, storeId }),
  });
  return res.json();
}

export async function createChatbotTagApi(
  name: string,
  color = '#164e43',
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  tag?: ChatbotTagDTO;
  created?: boolean;
  tags?: ChatbotTagDTO[];
  error?: string;
}> {
  const res = await fetchWithAuthRetry('/api/chatbot/tags', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, color, storeSlug, storeId }),
  });
  return res.json();
}

export async function updateChatbotTagApi(
  tagId: string,
  patch: { name?: string; color?: string },
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  tag?: ChatbotTagDTO;
  tags?: ChatbotTagDTO[];
  error?: string;
}> {
  const res = await fetchWithAuthRetry(
    `/api/chatbot/tags/${encodeURIComponent(tagId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...patch, storeSlug, storeId }),
    }
  );
  return res.json();
}

export async function deleteChatbotTagApi(
  tagId: string,
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  deleted?: boolean;
  tags?: ChatbotTagDTO[];
  error?: string;
}> {
  const res = await fetchWithAuthRetry(
    `/api/chatbot/tags/${encodeURIComponent(tagId)}${storeParam(storeSlug, storeId)}`,
    { method: 'DELETE' }
  );
  return res.json();
}

export async function updateConversationTagsApi(
  conversationId: string,
  tagIds: string[],
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  tagIds?: string[];
  conversationPatch?: Partial<ChatbotConversationDTO> & { id: string };
  error?: string;
}> {
  const res = await fetchWithAuthRetry(
    `/api/chatbot/conversations/${encodeURIComponent(conversationId)}/tags`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tagIds, storeSlug, storeId }),
    }
  );
  return res.json();
}

export async function updateConversationMetadataApi(
  conversationId: string,
  patch: {
    customerName?: string | null;
    leadTemperature?: ChatbotLeadTemperatureType | null;
    isSale?: boolean;
    pauseReason?: ChatbotPauseReasonType | null;
    unsubscribed?: boolean;
    contactEmail?: string | null;
    contactCountry?: string | null;
    contactLanguage?: string | null;
    contactPermission?: boolean;
  },
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  conversationPatch?: Partial<ChatbotConversationDTO> & { id: string };
  error?: string;
}> {
  const res = await fetchWithAuthRetry(
    `/api/chatbot/conversations/${encodeURIComponent(conversationId)}/metadata`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...patch, storeSlug, storeId }),
    }
  );
  return res.json();
}

export type ChatbotRealtimeEvent =
  | {
      type: 'message:created';
      storeId: string;
      conversationId: string;
      message: ChatbotMessageDTO;
      conversationPatch?: Partial<ChatbotConversationDTO>;
    }
  | {
      type: 'message:status';
      storeId: string;
      conversationId?: string;
      messageId?: string;
      externalMessageId?: string | null;
      deliveryStatus: ChatbotDeliveryStatus;
    }
  | {
      type: 'conversation:updated';
      storeId: string;
      conversationId: string;
      patch: Partial<ChatbotConversationDTO>;
    }
  | {
      type: 'config:updated';
      storeId: string;
      config: ChatbotConfigDTO;
    }
  | {
      type: 'tags:updated';
      storeId: string;
      tags: ChatbotTagDTO[];
    }
  | {
      type: 'conversation:typing';
      storeId: string;
      conversationId: string;
      sender: 'bot';
      isTyping: boolean;
    }
  | {
      type: 'receipt:received';
      storeId: string;
      conversationId?: string | null;
      orderId?: string | null;
      orderNumber?: string | null;
      customerName?: string | null;
      customerPhone?: string | null;
      receivedAt: string;
    };

export function subscribeChatbotEvents(params: {
  storeSlug?: string;
  storeId?: string;
  onEvent: (event: ChatbotRealtimeEvent) => void;
  onConnectionChange?: (connected: boolean) => void;
}): () => void {
  let stopped = false;
  let controller: AbortController | null = null;
  let retryAttempt = 0;
  let retryTimer: number | null = null;

  const scheduleReconnect = () => {
    if (stopped) return;
    params.onConnectionChange?.(false);
    const delay = Math.min(10000, 800 * Math.pow(1.6, retryAttempt));
    retryAttempt += 1;
    retryTimer = window.setTimeout(() => {
      void connect();
    }, delay);
  };

  const connect = async () => {
    if (stopped) return;
    controller = new AbortController();
    try {
      const url = `/api/chatbot/events${storeParam(params.storeSlug, params.storeId)}`;
      const res = await fetchWithAuthRetry(url, {
        method: 'GET',
        headers: { Accept: 'text/event-stream' },
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        scheduleReconnect();
        return;
      }

      retryAttempt = 0;
      params.onConnectionChange?.(true);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!stopped) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundaryIdx = buffer.indexOf('\n\n');
        while (boundaryIdx !== -1) {
          const rawBlock = buffer.slice(0, boundaryIdx);
          buffer = buffer.slice(boundaryIdx + 2);
          boundaryIdx = buffer.indexOf('\n\n');

          if (!rawBlock.trim() || rawBlock.startsWith(':')) continue;

          let eventName = '';
          const dataLines: string[] = [];
          for (const line of rawBlock.split(/\r?\n/)) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim());
            }
          }

          if (dataLines.length === 0 || eventName === 'connected') continue;
          try {
            const parsed = JSON.parse(dataLines.join('\n')) as ChatbotRealtimeEvent;
            if (parsed && parsed.type) {
              params.onEvent(parsed);
            }
          } catch {
            /* ignore malformed frame */
          }
        }
      }

      if (!stopped) scheduleReconnect();
    } catch {
      if (!stopped) scheduleReconnect();
    }
  };

  void connect();

  return () => {
    stopped = true;
    params.onConnectionChange?.(false);
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
    try {
      controller?.abort();
    } catch {
      /* ignore */
    }
  };
}

export async function markConversationRead(
  conversationId: string,
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  conversation?: ChatbotConversationDTO;
  conversationPatch?: Partial<ChatbotConversationDTO> & { id: string };
}> {
  const res = await fetchWithAuthRetry(
    `/api/chatbot/conversations/${encodeURIComponent(conversationId)}/read${storeParam(storeSlug, storeId)}`,
    { method: 'POST' }
  );
  return res.json();
}

export async function markConversationUnread(
  conversationId: string,
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  conversationPatch?: Partial<ChatbotConversationDTO> & { id: string };
  error?: string;
}> {
  const res = await fetchWithAuthRetry(
    `/api/chatbot/conversations/${encodeURIComponent(conversationId)}/unread${storeParam(storeSlug, storeId)}`,
    { method: 'POST' }
  );
  return res.json();
}

export async function analyzeConversationApi(
  conversationId: string,
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  analysis?: ChatbotAnalysisResult;
  error?: string;
}> {
  const res = await fetchWithAuthRetry(
    `/api/chatbot/conversations/${encodeURIComponent(conversationId)}/analyze`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug, storeId }),
    }
  );
  return res.json();
}

export async function changeConversationMode(
  conversationId: string,
  mode: ChatbotConversationMode,
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  config?: ChatbotConfigDTO;
  conversation?: ChatbotConversationDTO;
  conversationPatch?: Partial<ChatbotConversationDTO> & { id: string };
  error?: string;
}> {
  const res = await fetchWithAuthRetry(
    `/api/chatbot/conversations/${encodeURIComponent(conversationId)}/mode`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, storeSlug, storeId }),
    }
  );
  return res.json();
}

export async function completeConversation(
  conversationId: string,
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  conversation?: ChatbotConversationDTO;
  conversationPatch?: Partial<ChatbotConversationDTO> & { id: string };
  error?: string;
}> {
  const res = await fetchWithAuthRetry(
    `/api/chatbot/conversations/${encodeURIComponent(conversationId)}/complete`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug, storeId }),
    }
  );
  return res.json();
}

export async function reopenConversation(
  conversationId: string,
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  conversation?: ChatbotConversationDTO;
  conversationPatch?: Partial<ChatbotConversationDTO> & { id: string };
  error?: string;
}> {
  const res = await fetchWithAuthRetry(
    `/api/chatbot/conversations/${encodeURIComponent(conversationId)}/reopen`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug, storeId }),
    }
  );
  return res.json();
}

export async function sendStoreReply(
  conversationId: string,
  text: string,
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  message?: ChatbotMessageDTO;
  conversationPatch?: Partial<ChatbotConversationDTO> & { id: string };
  conversation?: ChatbotConversationDTO;
  error?: string;
}> {
  const res = await fetchWithAuthRetry(
    `/api/chatbot/conversations/${encodeURIComponent(conversationId)}/reply`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, storeSlug, storeId }),
    }
  );
  return res.json();
}

export async function sendStoreMediaReply(
  conversationId: string,
  params: {
    file: Blob | File;
    caption?: string;
    mediaType?: 'image' | 'audio' | 'video' | 'document';
    fileName?: string;
  },
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  message?: ChatbotMessageDTO;
  conversationPatch?: Partial<ChatbotConversationDTO> & { id: string };
  conversation?: ChatbotConversationDTO;
  error?: string;
}> {
  const formData = new FormData();
  const fileName =
    params.fileName || (params.file instanceof File ? params.file.name : 'archivo');
  formData.append('file', params.file, fileName);
  if (params.caption) formData.append('caption', params.caption);
  if (params.mediaType) formData.append('mediaType', params.mediaType);
  if (storeSlug) formData.append('storeSlug', storeSlug);
  if (storeId) formData.append('storeId', storeId);

  const res = await fetchWithAuthRetry(
    `/api/chatbot/conversations/${encodeURIComponent(conversationId)}/reply-media${storeParam(storeSlug, storeId)}`,
    {
      method: 'POST',
      body: formData,
    }
  );
  return res.json();
}

// Admin API helpers
export async function fetchAdminChatbotOverview(): Promise<{
  success: boolean;
  evolutionConfigured: boolean;
  configs: Array<{
    id: string;
    storeId: string;
    storeName: string;
    storeUsername: string;
    connectedPhone: string | null;
    email: string;
    connectionStatus: ChatbotConnectionStatus;
    evolutionInstanceName: string | null;
  }>;
}> {
  const res = await fetchWithAuthRetry('/api/admin/chatbot/overview');
  return res.json();
}

export interface AgentDbSummaryDTO {
  productsCount: number;
  unavailableProductsCount?: number;
  categoriesCount?: number;
  shippingZonesCount: number;
  paymentMethodsCount: number;
  activePromotionsCount: number;
  hasAiProvider?: boolean;
}

export async function fetchAgentConfigApi(
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  bundle?: Record<string, any>;
  dbSummary?: AgentDbSummaryDTO;
  error?: string;
}> {
  try {
    const res = await fetchWithAuthRetry(`/api/chatbot/agent-config${storeParam(storeSlug, storeId)}`);
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error cargando Agente AI' };
  }
}

export async function saveAgentConfigApi(
  params: {
    patch?: Record<string, any>;
    publish?: boolean;
    publishedAt?: string;
  },
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  bundle?: Record<string, any>;
  error?: string;
}> {
  try {
    const res = await fetchWithAuthRetry(`/api/chatbot/agent-config${storeParam(storeSlug, storeId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...params, storeSlug, storeId }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error guardando configuración del Agente AI' };
  }
}

export interface AgentConversationState {
  currentNodeId?: string;
  turnCount?: number;
  collectedData?: Record<string, string>;
  step?: 'menu' | 'browsing' | 'configuring_product' | 'checkout_field' | 'confirming_order';
  items?: any[];
  [key: string]: any;
}

export interface OutboundMediaAttachmentDTO {
  type: 'pdf' | 'image' | 'audio' | 'video' | 'link';
  url: string;
  title: string;
  description?: string;
  source?: string;
}

export interface OutboundTurnMessageDTO {
  text?: string;
  media?: OutboundMediaAttachmentDTO;
}

export interface ChatbotSimulationResponse {
  success: boolean;
  code?: string;
  mode?: 'publicado' | 'borrador';
  sellerPaused?: boolean;
  sellerActive?: boolean;
  channelWhatsappEnabled?: boolean;
  pausedBlocked?: boolean;
  replyText?: string;
  replyMessages?: string[];
  outboundMessages?: OutboundTurnMessageDTO[];
  mediaAttachments?: OutboundMediaAttachmentDTO[];
  skippedAsPersonal?: boolean;
  nextState?: any;
  escalateToPersonal?: boolean;
  activeNodeId?: string;
  activeNodeTitle?: string;
  matchedSources?: string[];
  dbSummary?: AgentDbSummaryDTO;
  error?: string;
}

export async function simulateChatbotApi(
  params: {
    message: string;
    mode: 'publicado' | 'borrador';
    draftOverride?: Record<string, any>;
    conversationState?: any;
    recentHistory?: Array<{ sender: string; text: string }>;
    customerName?: string;
  },
  storeSlug?: string,
  storeId?: string
): Promise<ChatbotSimulationResponse> {
  try {
    const res = await fetchWithAuthRetry(`/api/chatbot/simulate${storeParam(storeSlug, storeId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...params, storeSlug, storeId }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error simulando respuesta del vendedor' };
  }
}

export interface FlowCopilotOperation {
  action: 'add_node' | 'update_node' | 'toggle_node' | 'delete_node' | 'add_edge';
  nodeId?: string;
  targetTitleHint?: string;
  isActive?: boolean;
  connectAfterNodeId?: string;
  title?: string;
  subtitle?: string;
  uiKind?: 'greeting' | 'flow' | 'handoff';
  promptText?: string;
  stepsInstructions?: string;
  additionalInstructions?: string;
  messages?: string[];
  accessibleFromAnywhere?: boolean;
  structuredSlots?: Array<{
    name: string;
    type?: string;
    required?: boolean;
    description?: string;
  }>;
  autoRules?: Array<{
    when: string;
    action: 'send_product' | 'send_category' | 'other';
    productId?: string;
    categoryName?: string;
    customInstruction?: string;
  }>;
  productPresentation?: {
    presentationMode?: 'detalle' | 'solo_cierre' | 'sin_texto_final';
    photoCaptionMode?: 'nombre_precio' | 'solo_nombre' | 'sin_texto';
    minPhotos?: number;
    maxPhotos?: number;
  };
  edgeFrom?: string;
  edgeTo?: string;
  edgeCondition?: string;
  edgeConditionType?: 'ai_conversation' | 'all_instructions' | 'structured_conditions';
  autoSkipMatch?: 'all' | 'any';
  autoSkipRules?: Array<{
    kind: 'tools_used' | 'required_fields_filled';
    tools?: string[];
  }>;
}

export interface FlowCopilotResponse {
  success: boolean;
  code?: string;
  replyText?: string;
  operations?: FlowCopilotOperation[];
  sessionId?: string;
  userMessageId?: string;
  mayaMessageId?: string;
  error?: string;
}

export interface PersistedCopilotMessageDTO {
  id: string;
  role: 'user' | 'maya';
  text: string;
  time: string;
  isError?: boolean;
  appliedSummary?: string;
  pendingOperations?: FlowCopilotOperation[];
  suggestedProductIds?: string[];
}

export interface PersistedCopilotSessionDTO {
  id: string;
  title: string;
  updatedAt: string;
  messages: PersistedCopilotMessageDTO[];
}

export async function flowsCopilotApi(
  params: {
    prompt: string;
    flows?: Record<string, any>;
    personality?: Record<string, any>;
    recentHistory?: Array<{ role: string; text: string }>;
    sessionId?: string;
    timeLabel?: string;
    autoApplied?: boolean;
    suggestedProductIds?: string[];
  },
  storeSlug?: string,
  storeId?: string
): Promise<FlowCopilotResponse> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/chatbot/flows/copilot${storeParam(storeSlug, storeId)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...params, storeSlug, storeId }),
      }
    );
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error consultando el Copiloto IA' };
  }
}

export async function fetchCopilotSessionsApi(
  storeSlug?: string,
  storeId?: string
): Promise<{ success: boolean; sessions?: PersistedCopilotSessionDTO[]; error?: string }> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/chatbot/flows/copilot/sessions${storeParam(storeSlug, storeId)}`
    );
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error cargando conversaciones de Copiloto' };
  }
}

export async function createCopilotSessionApi(
  title: string,
  storeSlug?: string,
  storeId?: string
): Promise<{ success: boolean; session?: PersistedCopilotSessionDTO; error?: string }> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/chatbot/flows/copilot/sessions${storeParam(storeSlug, storeId)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, storeSlug, storeId }),
      }
    );
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error creando conversación de Copiloto' };
  }
}

export async function markCopilotMessageAppliedApi(
  sessionId: string,
  messageId: string,
  appliedSummary: string,
  storeSlug?: string,
  storeId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/chatbot/flows/copilot/sessions/${encodeURIComponent(sessionId)}/messages/${encodeURIComponent(messageId)}/applied${storeParam(storeSlug, storeId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appliedSummary, storeSlug, storeId }),
      }
    );
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error guardando aplicación' };
  }
}

export async function updateCopilotAuthApi(
  enabled: boolean,
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  copilotAutoApply?: boolean;
  copilotAutoApplyExpiresAt?: string | null;
  error?: string;
}> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/chatbot/flows/copilot/auth${storeParam(storeSlug, storeId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled, storeSlug, storeId }),
      }
    );
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error actualizando autorización' };
  }
}

export interface PlatformAgentPendingConfirmation {
  confirmationId: string;
  toolName: string;
  moduleKey: string;
  previewSummary: string;
  reversible: boolean;
}

export interface PlatformAgentChatResponse {
  ok: boolean;
  mode?: 'ventas' | 'administracion';
  replyText?: string;
  providerUsed?: string;
  pendingConfirmation?: PlatformAgentPendingConfirmation | null;
  error?: string;
}

export async function chatPlatformAgentApi(params: {
  mode: 'ventas' | 'administracion';
  message: string;
  storeId?: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
}): Promise<PlatformAgentChatResponse> {
  try {
    const res = await fetchWithAuthRetry('/api/agent/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Error conectando con Maya IA',
    };
  }
}

export async function confirmPlatformAgentApi(params: {
  confirmationId: string;
  approve: boolean;
  storeId?: string;
}): Promise<{ ok: boolean; message?: string; error?: string }> {
  try {
    const res = await fetchWithAuthRetry('/api/agent/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Error confirmando acción' };
  }
}

export async function fetchRemindersPreviewApi(
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  enabled?: boolean;
  sellerPaused?: boolean;
  activeRulesCount?: number;
  candidates?: Array<{
    conversationId: string;
    customerName: string;
    leadTemperature?: string | null;
    lastMessageAt: string;
  }>;
  error?: string;
}> {
  try {
    const res = await fetchWithAuthRetry(`/api/chatbot/reminders-preview${storeParam(storeSlug, storeId)}`);
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error evaluando recordatorios' };
  }
}

export interface GenerateReminderMessageResponse {
  success: boolean;
  code?: string;
  shouldSend?: boolean;
  blockedReason?: string;
  messageText?: string;
  suggestions?: string[];
  detectedCase?: string;
  appliedRules?: string[];
  sampleConversation?: Array<{ who: 'client' | 'store'; text: string }>;
  error?: string;
}

export async function generateReminderMessageApi(
  params: {
    temperature: 'frio' | 'tibio' | 'caliente';
    stepKey: 'first' | 'second';
    sellerWrites: boolean;
    writingStyle?: string;
    fixedMessage?: string;
    sendCases?: {
      noPago?: boolean;
      hizoPregunta?: boolean;
      mostroInteres?: boolean;
      loVaAPensar?: boolean;
    };
    customRules?: Array<{ id?: string; when: string; whatToDo: string }>;
    attachmentName?: string;
    scenarioKey?: string;
    conversationId?: string;
    customerName?: string;
    recentHistory?: Array<{ sender: string; text: string }>;
    mode?: 'generate' | 'suggest_template';
    draftOverride?: Record<string, any>;
  },
  storeSlug?: string,
  storeId?: string
): Promise<GenerateReminderMessageResponse> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/chatbot/reminders/generate-message${storeParam(storeSlug, storeId)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      }
    );
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error generando recordatorio con IA' };
  }
}



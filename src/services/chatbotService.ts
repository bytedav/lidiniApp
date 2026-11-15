import { fetchWithAuthRetry } from './storeService';

export type ChatbotPlanStatus = 'inactive' | 'trial' | 'active' | 'expired' | 'pending_payment';
export type ChatbotConnectionStatus = 'disconnected' | 'connecting' | 'qr' | 'connected';
export type ChatbotConversationMode = 'IA' | 'PERSONAL';
export type ChatbotMessageSender = 'client' | 'bot' | 'store';
export type ChatbotDeliveryStatus = 'sent' | 'delivered' | 'read' | 'failed';

export interface ChatbotConfigDTO {
  id: string;
  storeId: string;
  isEnabled: boolean;
  trialUsed: boolean;
  trialStartedAt: string | null;
  serviceExpiresAt: string | null;
  planStatus: ChatbotPlanStatus;
  evolutionInstanceName: string | null;
  connectionStatus: ChatbotConnectionStatus;
  hasConnectedBefore: boolean;
  connectedPhone: string | null;
  lastQrCode: string | null;
  lastQrAt: string | null;
  lastHealthCheckAt: string | null;
  disconnectNotifiedAt: string | null;
}

export interface ChatbotMessageDTO {
  id: string;
  conversationId: string;
  sender: ChatbotMessageSender;
  text: string;
  externalMessageId: string | null;
  deliveryStatus: ChatbotDeliveryStatus;
  createdAt: string;
}

export interface ChatbotConversationDTO {
  id: string;
  storeId: string;
  customerPhone: string;
  customerName: string | null;
  mode: ChatbotConversationMode;
  completed: boolean;
  unreadCount: number;
  lastMessageAt: string;
  lastMessagePreview: string;
  messages: ChatbotMessageDTO[];
}

export interface ChatbotPaymentRequestDTO {
  id: string;
  storeId: string;
  storeName?: string;
  storeUsername?: string;
  amount: number;
  days: number;
  receiptUrl: string | null;
  receiptName: string | null;
  operationCode: string | null;
  notes: string | null;
  status: 'pendiente_verificacion' | 'completado' | 'rechazado';
  adminNotes: string | null;
  createdAt: string;
}

export interface ChatbotStatusResponse {
  success: boolean;
  evolutionConfigured: boolean;
  serviceActive: boolean;
  config: ChatbotConfigDTO;
  conversations: ChatbotConversationDTO[];
  paymentRequests: ChatbotPaymentRequestDTO[];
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

export async function activateChatbotTrial(
  storeSlug?: string,
  storeId?: string
): Promise<{ success: boolean; config?: ChatbotConfigDTO; error?: string }> {
  const res = await fetchWithAuthRetry('/api/chatbot/activate-trial', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storeSlug, storeId }),
  });
  return res.json();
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
  pairingCode?: string | null;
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
  const res = await fetchWithAuthRetry(`/api/chatbot/qr${storeParam(storeSlug, storeId)}`);
  return res.json();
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

export async function submitChatbotPaymentRequest(payload: {
  storeSlug?: string;
  storeId?: string;
  amount: number;
  days?: number;
  receiptUrl?: string;
  receiptName?: string;
  operationCode?: string;
  notes?: string;
}): Promise<{ success: boolean; paymentRequest?: ChatbotPaymentRequestDTO; config?: ChatbotConfigDTO; error?: string }> {
  const res = await fetchWithAuthRetry('/api/chatbot/payment-request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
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

export async function changeConversationMode(
  conversationId: string,
  mode: ChatbotConversationMode,
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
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

export async function simulateChatbotMessage(payload: {
  text: string;
  phone?: string;
  storeSlug?: string;
  storeId?: string;
}): Promise<{
  success: boolean;
  conversation?: ChatbotConversationDTO;
  botReplied?: boolean;
  botReplyText?: string | null;
  createdOrderId?: string | null;
  error?: string;
}> {
  const res = await fetchWithAuthRetry('/api/chatbot/simulate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

// Admin API helpers
export async function fetchAdminChatbotOverview(): Promise<{
  success: boolean;
  evolutionConfigured: boolean;
  requests: ChatbotPaymentRequestDTO[];
  configs: Array<{
    id: string;
    storeId: string;
    storeName: string;
    storeUsername: string;
    connectedPhone: string | null;
    email: string;
    isEnabled: boolean;
    trialUsed: boolean;
    planStatus: ChatbotPlanStatus;
    connectionStatus: ChatbotConnectionStatus;
    serviceExpiresAt: string | null;
    evolutionInstanceName: string | null;
  }>;
}> {
  const res = await fetchWithAuthRetry('/api/admin/chatbot/overview');
  return res.json();
}

export async function reviewAdminChatbotPayment(payload: {
  requestId: string;
  approve: boolean;
  adminNotes?: string;
  days?: number;
}): Promise<{ success: boolean; error?: string }> {
  const res = await fetchWithAuthRetry('/api/admin/chatbot/review', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function manageAdminStoreChatbot(payload: {
  storeId: string;
  action: 'activate' | 'deactivate';
  days?: number;
}): Promise<{ success: boolean; error?: string }> {
  const res = await fetchWithAuthRetry('/api/admin/chatbot/manage-store', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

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

export async function markConversationRead(
  conversationId: string,
  storeSlug?: string,
  storeId?: string
): Promise<{ success: boolean; conversation?: ChatbotConversationDTO }> {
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
): Promise<{ success: boolean; conversation?: ChatbotConversationDTO; error?: string }> {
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
): Promise<{ success: boolean; conversation?: ChatbotConversationDTO; error?: string }> {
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
): Promise<{ success: boolean; conversation?: ChatbotConversationDTO; error?: string }> {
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
): Promise<{ success: boolean; conversation?: ChatbotConversationDTO; error?: string }> {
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
    whatsappNumber: string;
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

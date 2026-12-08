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
  metaConfigured?: boolean;
  whatsappProvider?: 'meta_cloud' | 'evolution' | 'none';
  config: ChatbotConfigDTO;
  conversations: ChatbotConversationDTO[];
  tags?: ChatbotTagDTO[];
  typingConversationIds?: string[];
  error?: string;
}

export interface MetaCloudStatusDTO {
  connected: boolean;
  source: 'store' | 'env' | 'none';
  isStoreConfigured: boolean;
  isEnvConfigured: boolean;
  phoneNumberId: string;
  businessAcctId: string;
  appId: string;
  embeddedSignupConfigId?: string;
  embeddedSignupReady?: boolean;
  connectionMode?: 'coexistence' | 'cloud_api' | null;
  apiVersion: string;
  hasAccessToken: boolean;
  accessTokenMasked: string;
  hasAppSecret: boolean;
  appSecretMasked: string;
  hasWebhookVerificationToken: boolean;
  displayPhone: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
  connectedAt: string | null;
  webhookUrl: string;
  globalWebhookUrl: string;
}

function storeParam(
  storeSlug?: string,
  storeId?: string,
  extra?: Record<string, string | number | undefined>
): string {
  const params = new URLSearchParams();
  if (storeSlug) params.set('storeSlug', storeSlug);
  if (storeId) params.set('storeId', storeId);
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v !== undefined && v !== null && String(v) !== '') {
        params.set(k, String(v));
      }
    }
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

const inFlightChatbotStatus = new Map<string, Promise<ChatbotStatusResponse | null>>();
const inFlightConvMessages = new Map<
  string,
  Promise<{ success: boolean; messages?: ChatbotMessageDTO[]; error?: string }>
>();

export async function fetchChatbotStatus(
  storeSlug?: string,
  storeId?: string,
  options?: { messagesLimit?: number }
): Promise<ChatbotStatusResponse | null> {
  const messagesLimit = options?.messagesLimit ?? 1;
  const key = `${(storeSlug || '').toLowerCase()}|${storeId || ''}|${messagesLimit}`;
  const existing = inFlightChatbotStatus.get(key);
  if (existing) return existing;

  const task = (async () => {
    try {
      const res = await fetchWithAuthRetry(
        `/api/chatbot/status${storeParam(storeSlug, storeId, { messagesLimit })}`
      );
      return await res.json();
    } catch {
      return null;
    }
  })().finally(() => {
    if (inFlightChatbotStatus.get(key) === task) {
      inFlightChatbotStatus.delete(key);
    }
  });

  inFlightChatbotStatus.set(key, task);
  return task;
}

export async function fetchConversationMessages(
  conversationId: string,
  storeSlug?: string,
  storeId?: string,
  limit = 120
): Promise<{ success: boolean; messages?: ChatbotMessageDTO[]; error?: string }> {
  const cleanId = (conversationId || '').trim();
  if (!cleanId) return { success: false, error: 'Conversación inválida' };
  const key = `${(storeSlug || '').toLowerCase()}|${storeId || ''}|${cleanId}|${limit}`;
  const existing = inFlightConvMessages.get(key);
  if (existing) return existing;

  const task = (async () => {
    try {
      const res = await fetchWithAuthRetry(
        `/api/chatbot/conversations/${encodeURIComponent(cleanId)}/messages${storeParam(storeSlug, storeId, { limit })}`
      );
      return await res.json();
    } catch (err: any) {
      return { success: false, error: err?.message || 'Error cargando mensajes' };
    }
  })().finally(() => {
    if (inFlightConvMessages.get(key) === task) {
      inFlightConvMessages.delete(key);
    }
  });

  inFlightConvMessages.set(key, task);
  return task;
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

export async function fetchMetaCloudStatusApi(
  storeSlug?: string,
  storeId?: string
): Promise<{ success: boolean; status?: MetaCloudStatusDTO; error?: string }> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/chatbot/meta/status${storeParam(storeSlug, storeId)}`
    );
    return await res.json();
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Error consultando configuración de Meta Cloud API',
    };
  }
}

export async function saveMetaCloudConfigApi(
  payload: {
    phoneNumberId: string;
    accessToken?: string;
    businessAcctId?: string;
    appId?: string;
    appSecret?: string;
    apiVersion?: string;
    webhookVerificationToken?: string;
    verifyBeforeSave?: boolean;
  },
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  config?: ChatbotConfigDTO;
  meta?: {
    phoneNumberId: string;
    displayPhone?: string | null;
    verifiedName?: string | null;
    qualityRating?: string | null;
    apiVersion?: string;
    webhookUrl?: string;
  };
  error?: string;
}> {
  const res = await fetchWithAuthRetry(
    `/api/chatbot/meta/config${storeParam(storeSlug, storeId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, storeSlug, storeId }),
    }
  );
  return res.json();
}

export async function testMetaCloudConnectionApi(
  storeSlug?: string,
  storeId?: string
): Promise<{
  ok?: boolean;
  success: boolean;
  displayPhoneNumber?: string | null;
  verifiedName?: string | null;
  qualityRating?: string | null;
  error?: string;
}> {
  const res = await fetchWithAuthRetry('/api/chatbot/meta/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storeSlug, storeId }),
  });
  return res.json();
}

export async function disconnectMetaCloudConfigApi(
  storeSlug?: string,
  storeId?: string
): Promise<{ success: boolean; config?: ChatbotConfigDTO; error?: string }> {
  const res = await fetchWithAuthRetry(
    `/api/chatbot/meta/config${storeParam(storeSlug, storeId)}`,
    {
      method: 'DELETE',
    }
  );
  return res.json();
}

export async function completeMetaEmbeddedSignupApi(
  payload: {
    code: string;
    wabaId?: string;
    phoneNumberId?: string;
    connectionMode?: 'coexistence' | 'cloud_api';
  },
  storeSlug?: string,
  storeId?: string
): Promise<{
  success: boolean;
  config?: ChatbotConfigDTO;
  meta?: {
    phoneNumberId: string;
    businessAcctId?: string;
    connectionMode?: 'coexistence' | 'cloud_api';
    displayPhone?: string | null;
    verifiedName?: string | null;
    qualityRating?: string | null;
    apiVersion?: string;
    webhookUrl?: string;
  };
  error?: string;
}> {
  const res = await fetchWithAuthRetry(
    `/api/chatbot/meta/embedded-signup${storeParam(storeSlug, storeId)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, storeSlug, storeId }),
    }
  );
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

export type StoreInvalidateScope =
  | 'core'
  | 'catalog'
  | 'orders'
  | 'visits'
  | 'workspace'
  | 'balance'
  | 'settings'
  | 'shipping'
  | 'payment'
  | 'promotions'
  | 'contacts'
  | 'all';

export type PlatformInvalidateScope = 'plans' | 'news' | 'saas_config' | 'rubros';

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
    }
  | {
      type: 'store:invalidate';
      storeId: string;
      scopes: StoreInvalidateScope[];
      entityId?: string | null;
      originClientId?: string | null;
      emittedAt: string;
    }
  | {
      type: 'platform:invalidate';
      storeId?: string;
      scope: PlatformInvalidateScope;
      emittedAt: string;
    };

interface SseListenerEntry {
  onEvent: (event: ChatbotRealtimeEvent) => void;
  onConnectionChange?: (connected: boolean) => void;
}

interface SseChannelState {
  key: string;
  storeSlug?: string;
  storeId?: string;
  listeners: Set<SseListenerEntry>;
  connected: boolean;
  hasConnectedBefore: boolean;
  stopped: boolean;
  controller: AbortController | null;
  retryAttempt: number;
  retryTimer: number | null;
}

const sseChannels = new Map<string, SseChannelState>();

function resolveSseChannelKey(storeSlug?: string, storeId?: string): string {
  const cleanId = (storeId || '').trim();
  if (cleanId) return cleanId;
  const cleanSlug = (storeSlug || '').toLowerCase().trim();
  return cleanSlug ? `slug:${cleanSlug}` : '';
}

export function isStoreRealtimeConnected(storeSlug?: string, storeId?: string): boolean {
  const key = resolveSseChannelKey(storeSlug, storeId);
  if (key) {
    return Boolean(sseChannels.get(key)?.connected);
  }
  for (const ch of sseChannels.values()) {
    if (ch.connected) return true;
  }
  return false;
}

function setChannelConnected(channel: SseChannelState, connected: boolean): void {
  if (channel.connected === connected) return;
  channel.connected = connected;
  for (const listener of Array.from(channel.listeners)) {
    try {
      listener.onConnectionChange?.(connected);
    } catch {
      /* ignore */
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('lidini:sse-status', {
        detail: {
          connected,
          storeId: channel.storeId,
          storeSlug: channel.storeSlug,
        },
      })
    );
  }
}

function dispatchRealtimeEvent(channel: SseChannelState, event: ChatbotRealtimeEvent): void {
  if (typeof window !== 'undefined') {
    if (event.type === 'platform:invalidate') {
      window.dispatchEvent(new CustomEvent('lidini:platform-invalidate', { detail: event }));
    } else if (event.type === 'store:invalidate') {
      window.dispatchEvent(new CustomEvent('lidini:store-invalidate', { detail: event }));
    }
  }
  for (const listener of Array.from(channel.listeners)) {
    try {
      listener.onEvent(event);
    } catch {
      /* isolate listener errors */
    }
  }
}

const SSE_READ_WATCHDOG_MS = 45_000;

function startSseChannelLoop(channel: SseChannelState): void {
  const scheduleReconnect = () => {
    if (channel.stopped) return;
    setChannelConnected(channel, false);
    const baseDelay = Math.min(10000, 800 * Math.pow(1.6, channel.retryAttempt));
    const jitter = Math.floor(baseDelay * (Math.random() * 0.35));
    channel.retryAttempt += 1;
    channel.retryTimer = window.setTimeout(() => {
      channel.retryTimer = null;
      void connect();
    }, baseDelay + jitter);
  };

  const connect = async () => {
    if (channel.stopped) return;
    const controller = new AbortController();
    channel.controller = controller;
    let watchdogTimer: number | null = null;
    const clearWatchdog = () => {
      if (watchdogTimer !== null) {
        window.clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
    };
    const armWatchdog = () => {
      clearWatchdog();
      watchdogTimer = window.setTimeout(() => {
        if (channel.stopped || channel.controller !== controller) return;
        setChannelConnected(channel, false);
        try {
          controller.abort();
        } catch {
          /* ignore */
        }
      }, SSE_READ_WATCHDOG_MS);
    };

    try {
      const url = `/api/chatbot/events${storeParam(channel.storeSlug, channel.storeId)}`;
      const res = await fetchWithAuthRetry(url, {
        method: 'GET',
        headers: { Accept: 'text/event-stream' },
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        clearWatchdog();
        scheduleReconnect();
        return;
      }

      const isReconnect = channel.hasConnectedBefore;
      channel.hasConnectedBefore = true;
      channel.retryAttempt = 0;
      setChannelConnected(channel, true);
      if (isReconnect && typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('lidini:sse-reconnected', {
            detail: {
              storeId: channel.storeId,
              storeSlug: channel.storeSlug,
            },
          })
        );
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      armWatchdog();

      while (!channel.stopped) {
        const { done, value } = await reader.read();
        if (done) break;
        armWatchdog();
        buffer += decoder.decode(value, { stream: true });

        let boundaryIdx = buffer.indexOf('\n\n');
        while (boundaryIdx !== -1) {
          const rawBlock = buffer.slice(0, boundaryIdx);
          buffer = buffer.slice(boundaryIdx + 2);
          boundaryIdx = buffer.indexOf('\n\n');

          if (!rawBlock.trim()) continue;

          let eventName = '';
          const dataLines: string[] = [];
          for (const line of rawBlock.split(/\r?\n/)) {
            if (!line || line.startsWith(':')) continue;
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(line.startsWith('data: ') ? 6 : 5));
            }
          }

          if (dataLines.length === 0 || eventName === 'connected') continue;
          try {
            const parsed = JSON.parse(dataLines.join('\n')) as ChatbotRealtimeEvent;
            if (parsed && parsed.type) {
              dispatchRealtimeEvent(channel, parsed);
            }
          } catch {
            /* ignore malformed frame */
          }
        }
      }

      clearWatchdog();
      if (!channel.stopped) scheduleReconnect();
    } catch {
      clearWatchdog();
      if (!channel.stopped) scheduleReconnect();
    }
  };

  void connect();
}

export function subscribeChatbotEvents(params: {
  storeSlug?: string;
  storeId?: string;
  onEvent: (event: ChatbotRealtimeEvent) => void;
  onConnectionChange?: (connected: boolean) => void;
}): () => void {
  const key = resolveSseChannelKey(params.storeSlug, params.storeId);
  if (!key) {
    return () => {};
  }

  let channel = sseChannels.get(key);
  const listener: SseListenerEntry = {
    onEvent: params.onEvent,
    onConnectionChange: params.onConnectionChange,
  };

  if (!channel) {
    channel = {
      key,
      storeSlug: params.storeSlug,
      storeId: params.storeId,
      listeners: new Set([listener]),
      connected: false,
      hasConnectedBefore: false,
      stopped: false,
      controller: null,
      retryAttempt: 0,
      retryTimer: null,
    };
    sseChannels.set(key, channel);
    startSseChannelLoop(channel);
  } else {
    if (!channel.storeSlug && params.storeSlug) channel.storeSlug = params.storeSlug;
    if (!channel.storeId && params.storeId) channel.storeId = params.storeId;
    channel.listeners.add(listener);
    if (channel.connected) {
      params.onConnectionChange?.(true);
    }
  }

  return () => {
    const active = sseChannels.get(key);
    if (!active) return;
    active.listeners.delete(listener);
    params.onConnectionChange?.(false);
    if (active.listeners.size === 0) {
      active.stopped = true;
      setChannelConnected(active, false);
      if (active.retryTimer !== null) {
        window.clearTimeout(active.retryTimer);
        active.retryTimer = null;
      }
      try {
        active.controller?.abort();
      } catch {
        /* ignore */
      }
      sseChannels.delete(key);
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

export async function disconnectAdminChatbotInstance(params: {
  storeId?: string;
  instanceName?: string;
}): Promise<{ success: boolean; disconnected?: boolean; error?: string }> {
  try {
    const res = await fetchWithAuthRetry('/api/admin/chatbot/disconnect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al desconectar instancia' };
  }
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

export interface ReportsConversationMetricItem {
  id: string;
  channel: string;
  createdAt: string;
  lastMessageAt: string;
  hasReply: boolean;
  isSale: boolean;
}

export interface ReportsClientMessageMetricItem {
  createdAt: string;
  channel: string;
  count?: number;
}

export interface ReportsConversationMetricsResponse {
  success: boolean;
  conversations: ReportsConversationMetricItem[];
  clientMessages: ReportsClientMessageMetricItem[];
  error?: string;
}

export async function fetchReportsConversationMetricsApi(
  storeSlug?: string,
  storeId?: string
): Promise<ReportsConversationMetricsResponse> {
  try {
    const res = await fetchWithAuthRetry(
      `/api/reports/conversations${storeParam(storeSlug, storeId)}`
    );
    const data = await res.json();
    if (!res.ok || !data?.success) {
      return {
        success: false,
        conversations: [],
        clientMessages: [],
        error: data?.error || 'Error obteniendo métricas de conversaciones',
      };
    }
    return {
      success: true,
      conversations: Array.isArray(data.conversations) ? data.conversations : [],
      clientMessages: Array.isArray(data.clientMessages) ? data.clientMessages : [],
    };
  } catch (err: any) {
    return {
      success: false,
      conversations: [],
      clientMessages: [],
      error: err?.message || 'Error obteniendo métricas de conversaciones',
    };
  }
}




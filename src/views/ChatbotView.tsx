import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { playNotificationSound } from '../utils/notificationSound';
import {
  IoLogoWhatsapp,
  IoChatbubbleEllipsesOutline,
  IoHelpCircleOutline,
  IoCheckmarkOutline,
  IoCheckmarkDoneOutline,
  IoArrowBackOutline,
  IoCloseOutline,
  IoAlertCircleOutline,
  IoShieldCheckmarkOutline,
  IoBanOutline,
  IoAddOutline,
  IoTrashOutline,
  IoAttachOutline,
  IoMicOutline,
  IoDocumentOutline,
  IoDownloadOutline,
  IoSend,
  IoPhonePortraitOutline,
  IoAddCircleOutline,
  IoChevronForwardOutline,
  IoBookOutline,
  IoOpenOutline,
  IoCubeOutline,
  IoSettingsOutline,
  IoPricetagOutline,
  IoEllipsisVerticalOutline,
  IoChevronDownOutline,
} from '../components/Icons';
import { Order, Product, StoreCustomer, StoreSettings } from '../types';
import { notifyAction } from '../components/ActionToast';
import { AnchoredPopover } from '../components/AnchoredPopover';
import { ChatbotSplitSkeleton, Skeleton } from '../components/Skeleton';
import { TypingDotsBubble } from '../components/TypingDotsBubble';
import { useLiveSync } from '../hooks/useLiveSync';
import {
  analyzeConversationApi,
  ChatbotAnalysisResult,
  ChatbotConfigDTO,
  ChatbotConversationDTO,
  ChatbotLeadTemperatureType,
  ChatbotMediaType,
  ChatbotMessageDTO,
  ChatbotRealtimeEvent,
  ChatbotTagDTO,
  changeConversationMode,
  completeConversation,
  connectChatbotWhatsapp,
  createChatbotTagApi,
  deleteChatbotTagApi,
  disconnectChatbotWhatsapp,
  fetchChatbotStatus,
  fetchConversationMessages,
  markConversationRead,
  markConversationUnread,
  pollChatbotQr,
  reactivatePausedConversationsApi,
  reopenConversation,
  sendStoreMediaReply,
  sendStoreReply,
  subscribeChatbotEvents,
  updateChatbotExcludedPhones,
  updateChatbotTagApi,
  updateConversationMetadataApi,
  updateConversationTagsApi,
  updateSellerConfigApi,
} from '../services/chatbotService';
import {
  isPrivateMediaUrl,
  triggerPrivateMediaAction,
  usePrivateMediaStatus,
} from '../utils/privateMedia';
import { SellerAdvisorSvg } from './chatbot/SellerAdvisorSvg';
import {
  DateRangeFilter,
  InboxChannelId,
  InboxFiltersBar,
  InboxTagItem,
  PriorityFilterOption,
  resolveTagBadgeClass,
} from './chatbot/InboxFiltersBar';
import {
  DEFAULT_SELLER_CONFIG,
  SellerConfigModal,
  SellerConfigState,
} from './chatbot/SellerConfigModal';
import { AudioWaveformPlayer } from './chatbot/AudioWaveformPlayer';
import { EmojiPickerPopover } from './chatbot/EmojiPickerPopover';
import { ContactDetailsDrawer } from './chatbot/ContactDetailsDrawer';
import { ConversationOrderDrawer } from './chatbot/ConversationOrderDrawer';
import {
  AnalyzeChatModal,
  DesktopThreadMoreMenu,
  MobileThreadMoreSheet,
  PauseStatusSheet,
  Window24hInfoModal,
} from './chatbot/ThreadActionMenus';
import { WhatsAppChannelView } from './chatbot/WhatsAppChannelView';

interface ChatbotViewProps {
  settings: StoreSettings;
  products?: Product[];
  orders?: Order[];
  customers?: StoreCustomer[];
  sellerActive?: boolean;
  onCreateOrder?: (
    order: Order,
    opts?: { silentToast?: boolean }
  ) => Promise<{ success: boolean; order?: Order; error?: string }>;
  onOrderCreated?: () => void;
  viewMode?: 'inbox' | 'canal-whatsapp';
  onViewModeChange?: (mode: 'inbox' | 'canal-whatsapp') => void;
  inboxFilter?: 'all' | 'unattended' | 'sales';
  onInboxFilterChange?: (filter: 'all' | 'unattended' | 'sales') => void;
  onMobileThreadOpenChange?: (isOpen: boolean) => void;
  onNavigateToProducts?: () => void;
  onNavigateToAgentSection?: (subTab: 'agente-personalidad' | 'agente-mensajes' | 'agente-flujos' | 'vendedor-faq') => void;
  initialConversationPhone?: string | null;
  onConsumeInitialConversationPhone?: () => void;
}

function formatTime12h(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  let hours = d.getHours();
  const mins = String(d.getMinutes()).padStart(2, '0');
  const suffix = hours >= 12 ? 'pm' : 'am';
  hours = hours % 12 || 12;
  return `${String(hours).padStart(2, '0')}:${mins} ${suffix}`;
}

function toLocalYmdKey(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDateSeparatorLabel(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const today = new Date();
  const startOfMsg = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfMsg) / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return 'HOY';
  if (diffDays === 1) return 'AYER';
  if (diffDays >= 2 && diffDays < 7) {
    const days = ['DOMINGO', 'LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];
    return days[d.getDay()];
  }
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

function renderChannelGlyph(_channel?: string | null, sizeClass = 'w-4 h-4'): React.ReactNode {
  return <IoLogoWhatsapp className={`${sizeClass} text-[#16a34a] shrink-0`} />;
}

const UnavailableHistoryMediaCard: React.FC<{ isDarkBubble: boolean; hasText?: boolean }> = ({
  isDarkBubble,
  hasText = false,
}) => (
  <div
    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-xs leading-snug max-w-[260px] ${
      hasText ? 'mb-1.5' : ''
    } ${
      isDarkBubble
        ? 'bg-white/95 border-white/60 text-slate-700'
        : 'bg-slate-50 border-slate-200/80 text-slate-500'
    }`}
  >
    <svg
      viewBox="0 0 24 24"
      className="w-5 h-5 text-slate-500 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <path d="M3 3l18 18" strokeLinecap="round" />
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M7 15l3.5-3.5 2.5 2.5 2-2 3 3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    <span>WhatsApp no envió este archivo del historial. Míralo en tu celular.</span>
  </div>
);

const ChatbotMessageMedia: React.FC<{
  msg: ChatbotMessageDTO;
  isDarkBubble: boolean;
  onOpenLightbox: (url: string) => void;
}> = ({ msg, isDarkBubble, onOpenLightbox }) => {
  const { url: resolvedUrl, status: mediaStatus } = usePrivateMediaStatus(msg.mediaUrl);

  if (!msg.mediaType) return null;

  if (!msg.mediaUrl || mediaStatus === 'expired') {
    return (
      <UnavailableHistoryMediaCard
        isDarkBubble={isDarkBubble}
        hasText={Boolean(msg.text && msg.text.trim())}
      />
    );
  }

  if (!resolvedUrl) {
    const fallbackLabel =
      mediaStatus === 'error' ? 'No se pudo cargar el archivo' : 'Cargando archivo...';
    return (
      <div
        className={`text-xs py-2 px-3 rounded-lg ${msg.text ? 'mb-2' : ''} ${
          isDarkBubble ? 'bg-white/10 text-white/80' : 'bg-slate-100 text-slate-500'
        }`}
      >
        {fallbackLabel}
      </div>
    );
  }

  if (msg.mediaType === 'sticker') {
    return (
      <div className={msg.text ? 'mb-1.5' : ''}>
        <img
          src={resolvedUrl}
          alt="Sticker"
          loading="lazy"
          className="max-w-[140px] max-h-[140px] object-contain select-none"
        />
      </div>
    );
  }

  if (msg.mediaType === 'image') {
    return (
      <div className={msg.text ? 'mb-2' : ''}>
        <button
          type="button"
          onClick={() => onOpenLightbox(msg.mediaUrl || '')}
          className="block rounded-lg overflow-hidden cursor-pointer focus:outline-none"
        >
          <img
            src={resolvedUrl}
            alt={msg.mediaFileName || 'Imagen adjunta'}
            loading="lazy"
            className="max-w-[240px] sm:max-w-[280px] max-h-[280px] object-cover rounded-lg"
          />
        </button>
      </div>
    );
  }

  if (msg.mediaType === 'video') {
    return (
      <div className={msg.text ? 'mb-2' : ''}>
        <video
          controls
          preload="metadata"
          src={resolvedUrl}
          className="max-w-[240px] sm:max-w-[300px] max-h-[280px] rounded-lg bg-black"
        />
      </div>
    );
  }

  if (msg.mediaType === 'audio') {
    return (
      <div className={msg.text ? 'mb-1.5' : ''}>
        <AudioWaveformPlayer src={resolvedUrl} isDarkBubble={isDarkBubble} seedKey={msg.id} />
      </div>
    );
  }

  return (
    <a
      href={resolvedUrl}
      download={msg.mediaFileName || 'archivo'}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => {
        if (isPrivateMediaUrl(msg.mediaUrl)) {
          e.preventDefault();
          void triggerPrivateMediaAction(msg.mediaUrl!, {
            downloadFileName: msg.mediaFileName || 'archivo',
          });
        }
      }}
      className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border transition-colors ${
        msg.text ? 'mb-2' : ''
      } ${
        isDarkBubble
          ? 'bg-white/10 border-white/20 text-white hover:bg-white/15'
          : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
      }`}
    >
      <IoDocumentOutline className="w-5 h-5 shrink-0" />
      <span className="text-xs sm:text-sm font-medium truncate flex-1 min-w-0">
        {msg.mediaFileName || 'Documento adjunto'}
      </span>
      <IoDownloadOutline className="w-4 h-4 shrink-0 opacity-80" />
    </a>
  );
};

function formatListDate(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const now = new Date();
  const startOfMsg = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfMsg) / (1000 * 60 * 60 * 24));
  if (diffDays === 0) {
    return formatTime12h(iso);
  }
  if (diffDays >= 1 && diffDays < 7) {
    const days = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    return days[d.getDay()];
  }
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function isLidJid(phoneOrJid: string): boolean {
  const lower = String(phoneOrJid || '').toLowerCase();
  return lower.endsWith('@lid') || lower.endsWith('@hosted.lid');
}

function stripJidSuffix(phoneOrJid: string): string {
  return String(phoneOrJid || '').split('@')[0].split(':')[0].split('.')[0];
}

function formatCustomerDisplayTitle(conv: ChatbotConversationDTO): string {
  if (conv.customerName) return conv.customerName;
  if (conv.realPhone) return `+${conv.realPhone}`;
  return stripJidSuffix(conv.customerPhone);
}

function formatCustomerSubtitle(conv: ChatbotConversationDTO): string {
  if (conv.realPhone) return `+${conv.realPhone}`;
  if (isLidJid(conv.customerPhone)) {
    return `WhatsApp ID: ${stripJidSuffix(conv.customerPhone)}`;
  }
  return `+${stripJidSuffix(conv.customerPhone)}`;
}

function normalizeExcludedPhoneInput(raw: string): string | null {
  const digits = stripJidSuffix(String(raw || '').trim()).replace(/\D/g, '');
  if (digits.length < 6 || digits.length > 20) return null;
  return digits;
}

function getConversationExcludablePhone(conv: ChatbotConversationDTO | null): string | null {
  if (!conv) return null;
  if (conv.realPhone) {
    const clean = normalizeExcludedPhoneInput(conv.realPhone);
    if (clean) return clean;
  }
  return normalizeExcludedPhoneInput(conv.customerPhone);
}

function isConversationPhoneExcluded(
  excludedPhones: string[] | undefined,
  conv: ChatbotConversationDTO | null
): boolean {
  if (!conv || !excludedPhones || excludedPhones.length === 0) return false;
  const candidates = [
    conv.realPhone ? normalizeExcludedPhoneInput(conv.realPhone) : null,
    normalizeExcludedPhoneInput(conv.customerPhone),
  ].filter((v): v is string => Boolean(v));
  if (candidates.length === 0) return false;

  for (const rawExcl of excludedPhones) {
    const excl = normalizeExcludedPhoneInput(rawExcl);
    if (!excl) continue;
    for (const cand of candidates) {
      if (cand === excl) return true;
      if (cand.length >= 8 && excl.length >= 8 && cand.length <= 15 && excl.length <= 15) {
        if (cand.endsWith(excl) || excl.endsWith(cand)) return true;
      }
    }
  }
  return false;
}

function StatusTag({ mode, completed }: { mode: 'IA' | 'PERSONAL'; completed: boolean }) {
  if (completed) {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#bbf7d0] text-[#15803d] text-[10px] font-bold uppercase tracking-wide shrink-0">
        COMPLETADO
      </span>
    );
  }
  if (mode === 'IA') {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#e0f2fe] text-[#0369a1] text-[10px] font-bold uppercase tracking-wide shrink-0">
        IA
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#fef3c7] text-[#b45309] text-[10px] font-bold uppercase tracking-wide shrink-0">
      PERSONAL
    </span>
  );
}

const chatbotViewSwrCache = new Map<
  string,
  {
    evolutionConfigured: boolean;
    config: ChatbotConfigDTO | null;
    conversations: ChatbotConversationDTO[];
    storeTags: ChatbotTagDTO[];
  }
>();

/** Precarga en segundo plano: deja lista la caché para que la primera visita no muestre esqueleto. */
export async function prefetchChatbotInbox(storeSlug: string, storeId: string): Promise<void> {
  const key = storeId || storeSlug || 'default';
  if (chatbotViewSwrCache.has(key)) return;
  const res = await fetchChatbotStatus(storeSlug, storeId, { messagesLimit: 25 });
  if (res && res.success && !chatbotViewSwrCache.has(key)) {
    chatbotViewSwrCache.set(key, {
      evolutionConfigured: Boolean(res.evolutionConfigured),
      config: res.config ?? null,
      conversations: res.conversations || [],
      storeTags: res.tags || [],
    });
  }
}

// Caché persistente (sessionStorage): al recargar la página las conversaciones se pintan al instante
// y se revalidan en segundo plano. Se recortan los mensajes para no exceder la cuota del navegador.
const CHATBOT_PERSIST_PREFIX = 'lidini:chatbot-inbox:v1:';
const CHATBOT_PERSIST_MAX_CONVS = 40;
const CHATBOT_PERSIST_MAX_MSGS = 30;

function readPersistedChatbotCache(key: string) {
  try {
    if (typeof window === 'undefined') return undefined;
    const raw = window.sessionStorage.getItem(CHATBOT_PERSIST_PREFIX + key);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.conversations)) return undefined;
    return parsed as {
      evolutionConfigured: boolean;
      config: ChatbotConfigDTO | null;
      conversations: ChatbotConversationDTO[];
      storeTags: ChatbotTagDTO[];
    };
  } catch {
    return undefined;
  }
}

function writePersistedChatbotCache(
  key: string,
  data: {
    evolutionConfigured: boolean;
    config: ChatbotConfigDTO | null;
    conversations: ChatbotConversationDTO[];
    storeTags: ChatbotTagDTO[];
  }
) {
  try {
    if (typeof window === 'undefined') return;
    const trimmed = {
      ...data,
      conversations: data.conversations.slice(0, CHATBOT_PERSIST_MAX_CONVS).map((c) => ({
        ...c,
        messages: Array.isArray(c.messages) ? c.messages.slice(-CHATBOT_PERSIST_MAX_MSGS) : [],
      })),
    };
    window.sessionStorage.setItem(CHATBOT_PERSIST_PREFIX + key, JSON.stringify(trimmed));
  } catch {
    // cuota llena o storage bloqueado: la caché persistente es solo una mejora
  }
}

export const ChatbotView: React.FC<ChatbotViewProps> = ({
  settings,
  products = [],
  orders = [],
  customers = [],
  sellerActive,
  onCreateOrder,
  onOrderCreated,
  viewMode = 'inbox',
  onViewModeChange,
  inboxFilter = 'all',
  onInboxFilterChange,
  onMobileThreadOpenChange,
  onNavigateToProducts,
  onNavigateToAgentSection,
  initialConversationPhone,
  onConsumeInitialConversationPhone,
}) => {
  const storeSlug = settings.username?.trim() || '';
  const storeId = settings.id || '';
  const chatbotCacheKey = storeId || storeSlug || 'default';
  let cachedChatbot = chatbotViewSwrCache.get(chatbotCacheKey);
  if (!cachedChatbot) {
    cachedChatbot = readPersistedChatbotCache(chatbotCacheKey);
    if (cachedChatbot) chatbotViewSwrCache.set(chatbotCacheKey, cachedChatbot);
  }

  const [loading, setLoading] = useState(() => !cachedChatbot);
  const [evolutionConfigured, setEvolutionConfigured] = useState(
    () => cachedChatbot?.evolutionConfigured ?? false
  );
  const [config, setConfig] = useState<ChatbotConfigDTO | null>(
    () => cachedChatbot?.config ?? null
  );
  const [conversations, setConversations] = useState<ChatbotConversationDTO[]>(
    () => cachedChatbot?.conversations ?? []
  );
  const [localInboxFilter, setLocalInboxFilter] = useState<'all' | 'unattended' | 'sales'>(
    inboxFilter
  );

  // Filtros y vista de la bandeja
  const [selectedChannel, setSelectedChannel] = useState<InboxChannelId>('whatsapp');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [appliedDateRange, setAppliedDateRange] = useState<DateRangeFilter>({ start: null, end: null });
  const [selectedPriorities, setSelectedPriorities] = useState<PriorityFilterOption[]>(['todos']);
  const [showConnectionFlow, setShowConnectionFlow] = useState(false);
  const [storeTags, setStoreTags] = useState<ChatbotTagDTO[]>(
    () => cachedChatbot?.storeTags ?? []
  );

  const inboxTags: InboxTagItem[] = useMemo(
    () => storeTags.map((t) => ({ id: t.id, label: t.name, color: t.color })),
    [storeTags]
  );

  const sellerConfigState: SellerConfigState = useMemo(
    () => ({
      sellerActive: config?.sellerActive ?? DEFAULT_SELLER_CONFIG.sellerActive,
      channels: {
        ...DEFAULT_SELLER_CONFIG.channels,
        ...(config?.channels || {}),
      },
      rules: {
        ...DEFAULT_SELLER_CONFIG.rules,
        ...(config?.rules || {}),
      },
    }),
    [config]
  );

  const sellerConfigRef = useRef<SellerConfigState>(sellerConfigState);
  sellerConfigRef.current = sellerConfigState;

  const lastSyncedSellerActiveRef = useRef<boolean | null>(
    typeof sellerActive === 'boolean' ? sellerActive : null
  );
  const notifyGlobalSellerActive = useCallback((nextVal: boolean) => {
    if (lastSyncedSellerActiveRef.current === nextVal) return;
    lastSyncedSellerActiveRef.current = nextVal;
    window.dispatchEvent(
      new CustomEvent('lidini:team-modules-changed', {
        detail: { sellerActive: nextVal },
      })
    );
  }, []);

  useEffect(() => {
    if (typeof sellerActive !== 'boolean') return;
    lastSyncedSellerActiveRef.current = sellerActive;
    setConfig((prev) =>
      prev && prev.sellerActive !== sellerActive ? { ...prev, sellerActive } : prev
    );
  }, [sellerActive]);

  useEffect(() => {
    const onTeamModulesChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<{ sellerActive?: boolean }>)?.detail;
      if (typeof detail?.sellerActive !== 'boolean') return;
      lastSyncedSellerActiveRef.current = detail.sellerActive;
      setConfig((prev) =>
        prev && prev.sellerActive !== detail.sellerActive
          ? { ...prev, sellerActive: detail.sellerActive }
          : prev
      );
    };
    window.addEventListener('lidini:team-modules-changed', onTeamModulesChanged);
    return () => window.removeEventListener('lidini:team-modules-changed', onTeamModulesChanged);
  }, []);

  useEffect(() => {
    setLocalInboxFilter(inboxFilter);
  }, [inboxFilter]);

  const handleChangeInboxFilter = (next: 'all' | 'unattended' | 'sales') => {
    setLocalInboxFilter(next);
    onInboxFilterChange?.(next);
  };

  const unattendedCount = useMemo(
    () =>
      conversations.filter(
        (c) => !c.completed && ((c.unreadCount || 0) > 0 || c.mode === 'PERSONAL')
      ).length,
    [conversations]
  );

  const orderPhoneSet = useMemo(() => {
    const set = new Set<string>();
    for (const o of orders) {
      const digits = String(o.customerPhone || '').replace(/\D/g, '');
      if (digits.length >= 7) set.add(digits.slice(-9));
    }
    return set;
  }, [orders]);

  const isConvSale = useCallback(
    (conv: ChatbotConversationDTO): boolean => {
      if (conv.isSale) return true;
      const digits = String(conv.realPhone || conv.customerPhone || '')
        .split('@')[0]
        .split(':')[0]
        .replace(/\D/g, '');
      if (digits.length >= 7 && orderPhoneSet.has(digits.slice(-9))) {
        return true;
      }
      return false;
    },
    [orderPhoneSet]
  );

  const displayedConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const activePriorities = selectedPriorities.filter((p) => p !== 'todos');
    const nowMs = Date.now();

    return conversations.filter((conv) => {
      if (selectedChannel !== 'all') {
        const convChannel = conv.channel || 'whatsapp';
        if (convChannel !== selectedChannel) {
          return false;
        }
      }

      if (localInboxFilter === 'unattended') {
        if (conv.completed || (conv.mode !== 'PERSONAL' && (conv.unreadCount || 0) <= 0)) {
          return false;
        }
      } else if (localInboxFilter === 'sales') {
        if (!isConvSale(conv)) {
          return false;
        }
      }

      if (q) {
        const title = formatCustomerDisplayTitle(conv).toLowerCase();
        const phone = String(conv.realPhone || conv.customerPhone || '').toLowerCase();
        const preview = String(conv.lastMessagePreview || '').toLowerCase();
        if (!title.includes(q) && !phone.includes(q) && !preview.includes(q)) {
          return false;
        }
      }

      if (selectedTagIds.length > 0) {
        const assigned = conv.tagIds || [];
        if (!selectedTagIds.some((tagId) => assigned.includes(tagId))) {
          return false;
        }
      }

      if (appliedDateRange.start) {
        const msgDate = new Date(conv.lastMessageAt);
        if (isNaN(msgDate.getTime())) return false;
        const y = msgDate.getFullYear();
        const m = String(msgDate.getMonth() + 1).padStart(2, '0');
        const d = String(msgDate.getDate()).padStart(2, '0');
        const convIso = `${y}-${m}-${d}`;
        const rangeEnd = appliedDateRange.end || appliedDateRange.start;
        if (convIso < appliedDateRange.start || convIso > rangeEnd) {
          return false;
        }
      }

      if (activePriorities.length > 0) {
        const lastTs = new Date(conv.lastMessageAt).getTime();
        const ageHours = Number.isFinite(lastTs) ? (nowMs - lastTs) / (1000 * 60 * 60) : 9999;
        const resolvedTemp: 'caliente' | 'tibio' | 'frio' =
          conv.leadTemperature ||
          (conv.completed || ageHours > 24 * 7
            ? 'frio'
            : ageHours <= 24
              ? 'caliente'
              : 'tibio');

        const matchesAnyPriority = activePriorities.some((prio) => {
          if (prio === 'no_leidos') return !conv.completed && (conv.unreadCount || 0) > 0;
          if (prio === 'pausados') return !conv.completed && conv.mode === 'PERSONAL';
          if (prio === 'vendedor_activo') return !conv.completed && conv.mode === 'IA';
          if (prio === 'calientes') return !conv.completed && resolvedTemp === 'caliente';
          if (prio === 'tibios') return !conv.completed && resolvedTemp === 'tibio';
          if (prio === 'frios') return resolvedTemp === 'frio';
          return true;
        });
        if (!matchesAnyPriority) return false;
      }

      return true;
    });
  }, [
    conversations,
    selectedChannel,
    localInboxFilter,
    isConvSale,
    searchQuery,
    selectedTagIds,
    appliedDateRange,
    selectedPriorities,
  ]);

  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [sseConnected, setSseConnected] = useState(false);
  const [typingByConvId, setTypingByConvId] = useState<Record<string, number>>({});

  const [qrImageUrl, setQrImageUrl] = useState<string>('');
  const [connectingNow, setConnectingNow] = useState(false);

  // Modals, drawers, menus & media viewer
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isDisconnectGuideOpen, setIsDisconnectGuideOpen] = useState(false);
  const [isTermsOpen, setIsTermsOpen] = useState(false);
  const [isExcludedModalOpen, setIsExcludedModalOpen] = useState(false);
  const [isSellerConfigOpen, setIsSellerConfigOpen] = useState(false);
  const [reactivatingPausedAll, setReactivatingPausedAll] = useState(false);
  const [isTagMenuOpen, setIsTagMenuOpen] = useState(false);
  const [isTempMenuOpen, setIsTempMenuOpen] = useState(false);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const { url: resolvedLightboxUrl, status: lightboxStatus } = usePrivateMediaStatus(lightboxImageUrl);
  const [excludedPhoneInput, setExcludedPhoneInput] = useState('');
  const [savingExcludedPhones, setSavingExcludedPhones] = useState(false);
  const [termsReadOnly, setTermsReadOnly] = useState(false);
  const [termsCheckbox, setTermsCheckbox] = useState(false);

  // New conversation view drawers, popovers & sheets
  const [isDesktopMoreOpen, setIsDesktopMoreOpen] = useState(false);
  const [isMobileMoreOpen, setIsMobileMoreOpen] = useState(false);
  const [isContactDrawerOpen, setIsContactDrawerOpen] = useState(false);
  const [isOrderDrawerOpen, setIsOrderDrawerOpen] = useState(false);
  const [isPauseSheetOpen, setIsPauseSheetOpen] = useState(false);
  const [isAttachMenuOpen, setIsAttachMenuOpen] = useState(false);
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState(false);
  const [rowMenuConvId, setRowMenuConvId] = useState<string | null>(null);
  const [rowMenuAnchorEl, setRowMenuAnchorEl] = useState<HTMLElement | null>(null);
  const desktopMoreBtnRef = useRef<HTMLButtonElement | null>(null);
  const attachBtnRef = useRef<HTMLButtonElement | null>(null);
  const emojiBtnRef = useRef<HTMLButtonElement | null>(null);
  const [showScrollDownBtn, setShowScrollDownBtn] = useState(false);
  const [is24hModalOpen, setIs24hModalOpen] = useState(false);
  const [override24hByConv, setOverride24hByConv] = useState<Record<string, boolean>>({});
  const [isAnalyzeModalOpen, setIsAnalyzeModalOpen] = useState(false);
  const [analyzingChat, setAnalyzingChat] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<ChatbotAnalysisResult | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  // Composer media & audio recording state
  const [pendingAttachment, setPendingAttachment] = useState<{
    file: File;
    previewUrl: string | null;
    mediaType: 'image' | 'audio' | 'video' | 'document';
    fileName: string;
  } | null>(null);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const termsStorageKey = useMemo(
    () => `lidini_wa_qr_terms_v1:${storeId || storeSlug || 'store'}`,
    [storeId, storeSlug]
  );

  const hasAcceptedTermsInBrowser = useCallback((): boolean => {
    try {
      return window.localStorage.getItem(termsStorageKey) === 'accepted';
    } catch {
      return false;
    }
  }, [termsStorageKey]);

  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const isPinnedToBottomRef = useRef<boolean>(true);
  const prevScrolledConvIdRef = useRef<string | null>(null);
  const initialPinUntilRef = useRef<number>(0);
  const statusSyncSeqRef = useRef<number>(0);
  const typingStatusSyncSeqRef = useRef<number>(0);
  const sseTypingSetAtRef = useRef<Record<string, number>>({});
  const selectedConvIdRef = useRef<string | null>(null);
  selectedConvIdRef.current = selectedConvId;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const recordingActionRef = useRef<'send' | 'cancel' | null>(null);
  const activeRecordingConvIdRef = useRef<string | null>(null);
  const isStartingRecordingRef = useRef<boolean>(false);

  const showToast = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    notifyAction(text, type);
  }, []);

  const sortConversationsByRecent = useCallback((list: ChatbotConversationDTO[]) => {
    return [...list].sort(
      (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
    );
  }, []);

  const applyConversationPatch = useCallback(
    (convId: string, patch: Partial<ChatbotConversationDTO>) => {
      setConversations((prev) => {
        const idx = prev.findIndex((c) => c.id === convId);
        if (idx === -1) return prev;
        const next = [...prev];
        next[idx] = { ...next[idx], ...patch };
        return patch.lastMessageAt ? sortConversationsByRecent(next) : next;
      });
    },
    [sortConversationsByRecent]
  );

  const appendOrReconcileMessage = useCallback(
    (
      convId: string,
      incomingMsg: ChatbotMessageDTO,
      patch?: Partial<ChatbotConversationDTO>,
      replaceTempId?: string
    ) => {
      setConversations((prev) => {
        const idx = prev.findIndex((c) => c.id === convId);
        if (idx === -1) {
          const newConv: ChatbotConversationDTO = {
            id: convId,
            storeId: storeId,
            channel: patch?.channel || 'whatsapp',
            customerPhone: patch?.customerPhone || '',
            realPhone: patch?.realPhone ?? null,
            customerName: patch?.customerName ?? null,
            mode: patch?.mode || 'IA',
            completed: Boolean(patch?.completed),
            unreadCount: patch?.unreadCount ?? (incomingMsg.sender === 'client' ? 1 : 0),
            leadTemperature: patch?.leadTemperature ?? null,
            autoResumeAt: patch?.autoResumeAt ?? null,
            tagIds: patch?.tagIds || [],
            lastMessageAt: patch?.lastMessageAt || incomingMsg.createdAt,
            lastMessagePreview: patch?.lastMessagePreview || incomingMsg.text.replace(/\n+/g, ' ').slice(0, 140),
            messages: [incomingMsg],
          };
          return sortConversationsByRecent([newConv, ...prev]);
        }

        const existing = prev[idx];
        let nextMessages = [...existing.messages];

        if (replaceTempId) {
          const tempIdx = nextMessages.findIndex((m) => m.id === replaceTempId);
          const alreadyHasReal = nextMessages.some((m) => m.id === incomingMsg.id);
          if (tempIdx !== -1 && alreadyHasReal) {
            // SSE already delivered the persisted message; remove the temp duplicate
            nextMessages = nextMessages.filter((m) => m.id !== replaceTempId);
          } else if (tempIdx !== -1) {
            nextMessages[tempIdx] = incomingMsg;
          } else if (!alreadyHasReal) {
            nextMessages.push(incomingMsg);
          }
        } else {
          const exactIdx = nextMessages.findIndex(
            (m) =>
              m.id === incomingMsg.id ||
              (Boolean(incomingMsg.externalMessageId) &&
                m.externalMessageId === incomingMsg.externalMessageId)
          );
          if (exactIdx !== -1) {
            nextMessages[exactIdx] = incomingMsg;
          } else {
            // If SSE delivers a store message right before our HTTP /reply or /reply-media resolves, match & upgrade matching temp-* bubble
            const incomingTs = new Date(incomingMsg.createdAt).getTime() || Date.now();
            const optimisticIdx =
              incomingMsg.sender === 'store'
                ? nextMessages.findIndex(
                    (m) =>
                      m.id.startsWith('temp-') &&
                      m.sender === 'store' &&
                      m.text === incomingMsg.text &&
                      (m.mediaType || null) === (incomingMsg.mediaType || null) &&
                      Math.abs(incomingTs - (new Date(m.createdAt).getTime() || incomingTs)) < 15000
                  )
                : -1;
            if (optimisticIdx !== -1) {
              nextMessages[optimisticIdx] = incomingMsg;
            } else {
              nextMessages.push(incomingMsg);
            }
          }
        }

        const updatedConv: ChatbotConversationDTO = {
          ...existing,
          ...(patch || {}),
          messages: nextMessages,
        };
        const rest = prev.filter((c) => c.id !== convId);
        return sortConversationsByRecent([updatedConv, ...rest]);
      });
    },
    [sortConversationsByRecent, storeId]
  );

  const loadedFullMessagesRef = useRef<Set<string>>(new Set());

  const ensureConversationMessagesLoaded = useCallback(
    async (conv: ChatbotConversationDTO) => {
      if (!conv?.id) return;
      if (loadedFullMessagesRef.current.has(conv.id)) return;
      if ((conv.messages?.length || 0) < 25) {
        loadedFullMessagesRef.current.add(conv.id);
        return;
      }
      loadedFullMessagesRef.current.add(conv.id);
      const res = await fetchConversationMessages(conv.id, storeSlug, storeId, 120);
      if (res?.success && Array.isArray(res.messages) && res.messages.length > 0) {
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== conv.id) return c;
            const seenIds = new Set(c.messages.map((m) => m.id));
            const extra = res.messages!.filter((m) => !seenIds.has(m.id));
            if (extra.length === 0) return c;
            const merged = [...extra, ...c.messages].sort(
              (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
            );
            return { ...c, messages: merged };
          })
        );
      }
    },
    [storeSlug, storeId]
  );

  const loadStatus = useCallback(
    async (silent = false) => {
      const reqSeq = ++statusSyncSeqRef.current;
      const typingReqSeq = ++typingStatusSyncSeqRef.current;
      if (!silent) setLoading(true);
      const res = await fetchChatbotStatus(storeSlug, storeId, { messagesLimit: 25 });
      if (res && res.success) {
        setEvolutionConfigured(Boolean(res.evolutionConfigured));
        setConversations((prev) => {
          const prevMap = new Map(prev.map((c) => [c.id, c]));
          return (res.conversations || []).map((incoming) => {
            const existing = prevMap.get(incoming.id);
            if (
              existing &&
              loadedFullMessagesRef.current.has(incoming.id) &&
              existing.messages.length > (incoming.messages?.length || 0)
            ) {
              const seenIds = new Set(incoming.messages.map((m) => m.id));
              const older = existing.messages.filter((m) => !seenIds.has(m.id));
              const merged = [...older, ...(incoming.messages || [])].sort(
                (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
              );
              return { ...incoming, messages: merged };
            }
            return incoming;
          });
        });
        setStoreTags(res.tags || []);
        if (typingReqSeq === typingStatusSyncSeqRef.current) {
          const activeFromServer = new Set(res.typingConversationIds || []);
          setTypingByConvId((prev) => {
            const now = Date.now();
            const next: Record<string, number> = {};
            let changed = false;
            for (const id of activeFromServer) {
              const existing = prev[id];
              if (existing && existing > now) {
                next[id] = existing;
              } else {
                next[id] = now + 45_000;
                changed = true;
              }
            }
            for (const [id, exp] of Object.entries(prev)) {
              if (!activeFromServer.has(id)) {
                const sseAt = sseTypingSetAtRef.current[id] || 0;
                if (exp > now && now - sseAt < 5_000) {
                  next[id] = exp;
                } else {
                  delete sseTypingSetAtRef.current[id];
                  changed = true;
                }
              }
            }
            if (!changed && Object.keys(prev).length === Object.keys(next).length) {
              return prev;
            }
            return next;
          });
        }
        if (reqSeq === statusSyncSeqRef.current) {
          setConfig((prev) => {
            if (prev?.connectionStatus === 'connected' && res.config?.connectionStatus === 'qr') {
              return prev;
            }
            return res.config;
          });
          if (typeof res.config?.sellerActive === 'boolean') {
            notifyGlobalSellerActive(res.config.sellerActive);
          }
        }
      }
      if (!silent) setLoading(false);
    },
    [storeSlug, storeId, notifyGlobalSellerActive]
  );

  useEffect(() => {
    const hasCached = chatbotViewSwrCache.has(chatbotCacheKey);
    void loadStatus(hasCached);
  }, [loadStatus, chatbotCacheKey]);

  useEffect(() => {
    if (!loading && (config !== null || conversations.length > 0)) {
      const snapshot = { evolutionConfigured, config, conversations, storeTags };
      chatbotViewSwrCache.set(chatbotCacheKey, snapshot);
      // Persistir con debounce: los eventos en tiempo real cambian `conversations` muy seguido.
      const persistTimer = window.setTimeout(
        () => writePersistedChatbotCache(chatbotCacheKey, snapshot),
        1500
      );
      return () => window.clearTimeout(persistTimer);
    }
  }, [chatbotCacheKey, loading, evolutionConfigured, config, conversations, storeTags]);

  // Deep-link ?chat=<convId> auto-selection
  const deepLinkedChatDoneRef = useRef(false);
  useEffect(() => {
    if (deepLinkedChatDoneRef.current || conversations.length === 0) return;
    if (typeof window === 'undefined') return;
    const chatParam = new URLSearchParams(window.location.search).get('chat');
    if (chatParam) {
      const match = conversations.find((c) => c.id === chatParam);
      if (match) {
        deepLinkedChatDoneRef.current = true;
        setSelectedConvId(match.id);
        void ensureConversationMessagesLoaded(match);
      }
    }
  }, [conversations, ensureConversationMessagesLoaded]);

  useEffect(() => {
    if (!initialConversationPhone || conversations.length === 0) return;
    const targetRaw = String(initialConversationPhone).trim();
    const targetDigits = targetRaw.replace(/\D/g, '');
    const targetTail = targetDigits.length >= 8 ? targetDigits.slice(-9) : targetDigits;
    const match = conversations.find((c) => {
      if (c.id === targetRaw) return true;
      const candRaw = String(c.realPhone || c.customerPhone || '').split('@')[0].split(':')[0];
      const candDigits = candRaw.replace(/\D/g, '');
      const candTail = candDigits.length >= 8 ? candDigits.slice(-9) : candDigits;
      return Boolean(targetTail && candTail && (candTail === targetTail || candDigits === targetDigits));
    });
    if (match) {
      setSelectedConvId(match.id);
      void ensureConversationMessagesLoaded(match);
    } else {
      notifyAction('Aún no existe un chat activo con este contacto en Conversaciones.', 'info');
    }
    onConsumeInitialConversationPhone?.();
  }, [initialConversationPhone, conversations, onConsumeInitialConversationPhone, ensureConversationMessagesLoaded]);

  // Keep relative elapsed timer ("Sin respuesta hace Xmin" & 24h countdown) updated every minute
  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Global click-outside dismissal handled by AnchoredPopover for inline composer / header / row popovers

  // Clear stale typing indicators after safety TTL
  const hasActiveTypingEntries = Object.keys(typingByConvId).length > 0;
  useEffect(() => {
    if (!hasActiveTypingEntries) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setTypingByConvId((prev) => {
        let changed = false;
        const next: Record<string, number> = {};
        for (const [k, exp] of Object.entries(prev)) {
          if (exp > now) {
            next[k] = exp;
          } else {
            delete sseTypingSetAtRef.current[k];
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [hasActiveTypingEntries]);

  // Real-time Server-Sent Events stream for instant incoming/outgoing messages (<10ms)
  useEffect(() => {
    if (!storeId && !storeSlug) return;
    return subscribeChatbotEvents({
      storeSlug,
      storeId,
      onConnectionChange: (connected) => {
        setSseConnected(connected);
      },
      onEvent: (event: ChatbotRealtimeEvent) => {
        if (event.type === 'message:created') {
          const isCurrentlyViewing = selectedConvIdRef.current === event.conversationId;
          const patch: Partial<ChatbotConversationDTO> = {
            ...(event.conversationPatch || {}),
            ...(isCurrentlyViewing && event.message.sender === 'client' ? { unreadCount: 0 } : {}),
          };
          appendOrReconcileMessage(event.conversationId, event.message, patch);
          if (patch.mode === 'PERSONAL' || patch.completed) {
            delete sseTypingSetAtRef.current[event.conversationId];
            setTypingByConvId((prev) => {
              if (!prev[event.conversationId]) return prev;
              const next = { ...prev };
              delete next[event.conversationId];
              return next;
            });
          }
          if (event.message.sender === 'client') {
            playNotificationSound('message');
            if (isCurrentlyViewing) {
              void markConversationRead(event.conversationId, storeSlug, storeId);
            }
          }
        } else if (event.type === 'message:status') {
          setConversations((prev) =>
            prev.map((conv) => {
              if (event.conversationId && conv.id !== event.conversationId) return conv;
              let changed = false;
              const nextMsgs = conv.messages.map((m) => {
                const matchById = event.messageId && m.id === event.messageId;
                const matchByExt =
                  event.externalMessageId && m.externalMessageId === event.externalMessageId;
                if (matchById || matchByExt) {
                  changed = true;
                  return { ...m, deliveryStatus: event.deliveryStatus };
                }
                return m;
              });
              return changed ? { ...conv, messages: nextMsgs } : conv;
            })
          );
        } else if (event.type === 'conversation:updated') {
          applyConversationPatch(event.conversationId, event.patch);
          if (event.patch.mode === 'PERSONAL' || event.patch.completed) {
            delete sseTypingSetAtRef.current[event.conversationId];
            setTypingByConvId((prev) => {
              if (!prev[event.conversationId]) return prev;
              const next = { ...prev };
              delete next[event.conversationId];
              return next;
            });
          }
        } else if (event.type === 'conversation:typing') {
          if (event.isTyping) {
            sseTypingSetAtRef.current[event.conversationId] = Date.now();
          } else {
            delete sseTypingSetAtRef.current[event.conversationId];
          }
          setTypingByConvId((prev) => {
            if (event.isTyping) {
              return { ...prev, [event.conversationId]: Date.now() + 45_000 };
            }
            if (!prev[event.conversationId]) return prev;
            const next = { ...prev };
            delete next[event.conversationId];
            return next;
          });
        } else if (event.type === 'config:updated') {
          statusSyncSeqRef.current += 1;
          if (event.config?.connectionStatus === 'connected') {
            setShowConnectionFlow(false);
          }
          setConfig((prev) => {
            if (prev?.connectionStatus === 'connected' && event.config?.connectionStatus === 'qr') {
              return prev;
            }
            return prev ? { ...prev, ...event.config } : event.config;
          });
          if (typeof event.config?.sellerActive === 'boolean') {
            notifyGlobalSellerActive(event.config.sellerActive);
          }
          if (
            event.config?.sellerActive === false ||
            event.config?.channels?.whatsapp === false
          ) {
            sseTypingSetAtRef.current = {};
            setTypingByConvId({});
          }
        } else if (event.type === 'tags:updated') {
          setStoreTags(event.tags || []);
        }
      },
    });
  }, [storeId, storeSlug, appendOrReconcileMessage, applyConversationPatch, notifyGlobalSellerActive]);

  // Safety background sync fallback (paused while multiplexed SSE is live, 12s fallback only if SSE drops)
  useLiveSync({
    enabled: Boolean(storeId),
    channelName: `chatbot-sync-${storeId || storeSlug || 'default'}`,
    tables: [],
    onSync: () => loadStatus(true),
    syncOnMount: false,
    paused: sseConnected,
    pollMs: 12000,
    safetyPollMs: 60000,
    debounceMs: 300,
  });

  useEffect(() => {
    if (
      !isGuideOpen &&
      !isDisconnectGuideOpen &&
      !isTermsOpen &&
      !isExcludedModalOpen &&
      !isSellerConfigOpen &&
      !lightboxImageUrl
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsGuideOpen(false);
        setIsDisconnectGuideOpen(false);
        setIsTermsOpen(false);
        setIsExcludedModalOpen(false);
        setIsSellerConfigOpen(false);
        setLightboxImageUrl(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isGuideOpen,
    isDisconnectGuideOpen,
    isTermsOpen,
    isExcludedModalOpen,
    isSellerConfigOpen,
    lightboxImageUrl,
  ]);

  // Render QR from base64 or QR string whenever config.lastQrCode updates
  useEffect(() => {
    const raw = config?.lastQrCode;
    if (!raw) {
      setQrImageUrl('');
      return;
    }
    if (raw.startsWith('data:image')) {
      setQrImageUrl(raw);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(raw, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrImageUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [config?.lastQrCode]);

  // Poll Evolution API for QR refresh & scan detection while status === 'qr'
  const lastQrAtRef = useRef<string | null | undefined>(null);
  const hasLastQrRef = useRef<boolean>(false);
  lastQrAtRef.current = config?.lastQrAt;
  hasLastQrRef.current = Boolean(config?.lastQrCode);

  useEffect(() => {
    if (config?.connectionStatus !== 'qr' || !evolutionConfigured) return;

    let cancelled = false;
    let inFlight = false;

    const runPoll = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        const res = await pollChatbotQr(storeSlug, storeId);
        if (cancelled || !res?.success) return;

        if (res.connected || res.config?.connectionStatus === 'connected') {
          statusSyncSeqRef.current += 1;
          setShowConnectionFlow(false);
          setConfig((prev) =>
            res.config
              ? { ...res.config, connectionStatus: 'connected', lastQrCode: null }
              : prev
                ? { ...prev, connectionStatus: 'connected', lastQrCode: null }
                : prev
          );
          showToast('WhatsApp vinculado correctamente');
          void loadStatus(true);
          return;
        }

        if (res.config?.connectionStatus === 'disconnected') {
          statusSyncSeqRef.current += 1;
          setConfig(res.config);
          return;
        }

        const nextQr = res.qrBase64 || res.qrCode || res.config?.lastQrCode || null;
        statusSyncSeqRef.current += 1;
        setConfig((prev) => {
          if (prev?.connectionStatus === 'connected') {
            return prev;
          }
          if (res.config) {
            return { ...res.config, lastQrCode: nextQr };
          }
          return prev ? { ...prev, lastQrCode: nextQr } : prev;
        });
      } finally {
        inFlight = false;
      }
    };

    const lastQrAtMs = lastQrAtRef.current ? new Date(lastQrAtRef.current).getTime() : 0;
    const isMissingOrStale =
      !hasLastQrRef.current || !Number.isFinite(lastQrAtMs) || Date.now() - lastQrAtMs > 15_000;
    if (isMissingOrStale) {
      void runPoll();
    }

    const timer = window.setInterval(() => {
      void runPoll();
    }, 3500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [config?.connectionStatus, evolutionConfigured, storeSlug, storeId, loadStatus, showToast]);

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.id === selectedConvId) || null,
    [conversations, selectedConvId]
  );

  const selectedConvIdCurrent = selectedConversation?.id || null;
  const isSelectedBotTyping = Boolean(
    selectedConversation &&
      !selectedConversation.completed &&
      selectedConversation.mode === 'IA' &&
      sellerConfigState.sellerActive &&
      sellerConfigState.channels.whatsapp &&
      typingByConvId[selectedConversation.id] &&
      typingByConvId[selectedConversation.id] > Date.now()
  );
  const selectedMsgCount = selectedConversation?.messages.length || 0;
  const lastConvMessage = selectedMsgCount > 0 ? selectedConversation!.messages[selectedMsgCount - 1] : null;
  const lastConvMessageKey = lastConvMessage ? `${lastConvMessage.id}:${lastConvMessage.createdAt}` : '';

  const scrollContainerToBottom = useCallback((smooth = false) => {
    const el = messagesContainerRef.current;
    if (!el) return;
    if (smooth) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    } else {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  const handleMessagesScroll = useCallback(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isPinnedToBottomRef.current = distanceFromBottom <= 100;
    setShowScrollDownBtn(distanceFromBottom > 140);
    if (distanceFromBottom > 120) {
      initialPinUntilRef.current = 0;
    }
  }, []);

  useLayoutEffect(() => {
    if (!selectedConvIdCurrent) {
      prevScrolledConvIdRef.current = null;
      return;
    }

    const isOpeningConversation = prevScrolledConvIdRef.current !== selectedConvIdCurrent;
    prevScrolledConvIdRef.current = selectedConvIdCurrent;

    if (isOpeningConversation) {
      isPinnedToBottomRef.current = true;
      initialPinUntilRef.current = Date.now() + 1200;
      scrollContainerToBottom(false);
      const raf1 = window.requestAnimationFrame(() => {
        scrollContainerToBottom(false);
      });
      const raf2 = window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          if (isPinnedToBottomRef.current || Date.now() < initialPinUntilRef.current) {
            scrollContainerToBottom(false);
          }
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        window.cancelAnimationFrame(raf2);
      };
    }

    const isOwnOutgoing = lastConvMessage?.sender === 'store';
    if (
      isOwnOutgoing ||
      isSelectedBotTyping ||
      isPinnedToBottomRef.current ||
      Date.now() < initialPinUntilRef.current
    ) {
      if (isOwnOutgoing) isPinnedToBottomRef.current = true;
      scrollContainerToBottom(isOwnOutgoing || isSelectedBotTyping || Date.now() >= initialPinUntilRef.current);
    }
  }, [
    selectedConvIdCurrent,
    selectedMsgCount,
    lastConvMessageKey,
    lastConvMessage?.sender,
    isSelectedBotTyping,
    scrollContainerToBottom,
  ]);

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (isPinnedToBottomRef.current || Date.now() < initialPinUntilRef.current) {
        scrollContainerToBottom(false);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [selectedConvIdCurrent, scrollContainerToBottom]);

  const upsertConversationInState = (updated: ChatbotConversationDTO) => {
    setConversations((prev) => {
      const others = prev.filter((c) => c.id !== updated.id);
      return [updated, ...others].sort(
        (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
      );
    });
  };

  const handleConnectWhatsapp = async () => {
    setConnectingNow(true);
    const res = await connectChatbotWhatsapp(storeSlug, storeId);
    setConnectingNow(false);
    if (res.success && res.config) {
      statusSyncSeqRef.current += 1;
      const mergedConfig = {
        ...res.config,
        lastQrCode: res.config.lastQrCode || res.qrBase64 || res.qrCode || null,
      };
      setConfig(mergedConfig);
      if (mergedConfig.connectionStatus === 'connected') {
        setShowConnectionFlow(false);
        showToast('WhatsApp conectado');
      }
    } else {
      showToast(res.error || 'No se pudo iniciar la vinculación con WhatsApp', 'error');
    }
  };

  const handleRequestLinkWhatsapp = () => {
    if (!hasAcceptedTermsInBrowser()) {
      setTermsReadOnly(false);
      setTermsCheckbox(false);
      setIsTermsOpen(true);
      return;
    }
    void handleConnectWhatsapp();
  };

  const handleAcceptTermsAndConnect = () => {
    if (!termsCheckbox) return;
    try {
      window.localStorage.setItem(termsStorageKey, 'accepted');
    } catch {
      /* ignore storage restrictions */
    }
    setIsTermsOpen(false);
    void handleConnectWhatsapp();
  };

  const handleDisconnectWhatsapp = async (): Promise<boolean> => {
    try {
      const res = await disconnectChatbotWhatsapp(storeSlug, storeId);
      if (res.success && res.config) {
        statusSyncSeqRef.current += 1;
        setConfig(res.config);
        setShowConnectionFlow(false);
        showToast('WhatsApp desconectado');
        return true;
      }
      if (res.success) {
        statusSyncSeqRef.current += 1;
        setConfig((prev) =>
          prev
            ? {
                ...prev,
                connectionStatus: 'disconnected',
                connectedPhone: null,
                lastQrCode: null,
              }
            : prev
        );
        setShowConnectionFlow(false);
        showToast('WhatsApp desconectado');
        return true;
      }
      showToast(res.error || 'No se pudo desconectar WhatsApp', 'error');
      return false;
    } catch {
      showToast('No se pudo desconectar WhatsApp', 'error');
      return false;
    }
  };

  const handleCancelQrFlow = () => {
    if (config?.connectionStatus === 'connected') {
      setShowConnectionFlow(false);
      return;
    }
    void handleDisconnectWhatsapp();
  };

  const handleSelectConversation = async (conv: ChatbotConversationDTO) => {
    setSelectedConvId(conv.id);
    void ensureConversationMessagesLoaded(conv);
    if (conv.unreadCount > 0) {
      setConversations((prev) =>
        prev.map((c) => (c.id === conv.id ? { ...c, unreadCount: 0 } : c))
      );
      await markConversationRead(conv.id, storeSlug, storeId);
    }
  };

  const handleSwitchMode = async (conv: ChatbotConversationDTO, nextMode: 'IA' | 'PERSONAL') => {
    const prevMode = conv.mode;
    const prevExcluded = config?.excludedPhones || [];
    const wasExcluded = nextMode === 'IA' && isConversationPhoneExcluded(prevExcluded, conv);
    const nextExcludedOptimistic = wasExcluded
      ? prevExcluded.filter((entry) => !isConversationPhoneExcluded([entry], conv))
      : prevExcluded;

    applyConversationPatch(conv.id, { mode: nextMode, unreadCount: 0 });
    if (wasExcluded) {
      setConfig((prev) => (prev ? { ...prev, excludedPhones: nextExcludedOptimistic } : prev));
    }

    const res = await changeConversationMode(conv.id, nextMode, storeSlug, storeId);
    if (res.success) {
      if (res.config) {
        setConfig(res.config);
      }
      if (res.conversation) {
        upsertConversationInState(res.conversation);
      } else if (res.conversationPatch) {
        applyConversationPatch(conv.id, res.conversationPatch);
      }
      showToast(
        nextMode === 'PERSONAL'
          ? 'Conversación tomada por la tienda'
          : 'Conversación devuelta a la IA'
      );
    } else {
      applyConversationPatch(conv.id, { mode: prevMode });
      if (wasExcluded) {
        setConfig((prev) => (prev ? { ...prev, excludedPhones: prevExcluded } : prev));
      }
      showToast(res.error || 'No se pudo cambiar el estado', 'error');
    }
  };

  const handleComplete = async (conv: ChatbotConversationDTO) => {
    applyConversationPatch(conv.id, { completed: true, unreadCount: 0 });
    const res = await completeConversation(conv.id, storeSlug, storeId);
    if (res.success) {
      if (res.conversation) {
        upsertConversationInState(res.conversation);
      } else if (res.conversationPatch) {
        applyConversationPatch(conv.id, res.conversationPatch);
      }
      showToast('Conversación marcada como completada');
    } else {
      applyConversationPatch(conv.id, { completed: false });
      showToast(res.error || 'No se pudo completar la conversación', 'error');
    }
  };

  const handleReopen = async (conv: ChatbotConversationDTO) => {
    applyConversationPatch(conv.id, { completed: false, mode: 'PERSONAL', unreadCount: 0 });
    const res = await reopenConversation(conv.id, storeSlug, storeId);
    if (res.success) {
      if (res.conversation) {
        upsertConversationInState(res.conversation);
      } else if (res.conversationPatch) {
        applyConversationPatch(conv.id, res.conversationPatch);
      }
      showToast('Conversación reabierta en modo Personal');
    } else {
      applyConversationPatch(conv.id, { completed: true, mode: conv.mode });
      showToast(res.error || 'No se pudo reabrir la conversación', 'error');
    }
  };

  const formatPreviewLabel = (
    text: string,
    mediaType?: ChatbotMediaType | null,
    fileName?: string | null
  ): string => {
    const clean = String(text || '').replace(/\n+/g, ' ').trim();
    if (!mediaType) return clean.slice(0, 140);
    const icon =
      mediaType === 'image'
        ? '📷'
        : mediaType === 'audio'
          ? '🎤'
          : mediaType === 'video'
            ? '🎥'
            : mediaType === 'sticker'
              ? '🩷'
              : '📄';
    if (clean) return `${icon} ${clean}`.slice(0, 140);
    const label =
      mediaType === 'image'
        ? 'Foto'
        : mediaType === 'audio'
          ? 'Nota de voz'
          : mediaType === 'video'
            ? 'Video'
            : mediaType === 'sticker'
              ? 'Sticker'
              : fileName || 'Documento';
    return `${icon} ${label}`.slice(0, 140);
  };

  const cleanupActiveRecording = useCallback(() => {
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
    setIsRecordingAudio(false);
    setRecordingSeconds(0);
  }, []);

  useEffect(() => {
    return () => {
      recordingActionRef.current = 'cancel';
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      cleanupActiveRecording();
    };
  }, [cleanupActiveRecording]);

  const clearPendingAttachment = useCallback(() => {
    setPendingAttachment((prev) => {
      if (prev?.previewUrl) {
        URL.revokeObjectURL(prev.previewUrl);
      }
      return null;
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  // Limpiar borrador de adjunto / grabación al cambiar de chat
  useEffect(() => {
    clearPendingAttachment();
    if (isRecordingAudio) {
      recordingActionRef.current = 'cancel';
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      cleanupActiveRecording();
    }
  }, [selectedConvId]); // eslint-disable-line react-hooks/exhaustive-deps

  const dispatchMediaReply = useCallback(
    (
      convId: string,
      file: File,
      mediaType: 'image' | 'audio' | 'video' | 'document',
      caption: string,
      previewUrl: string | null
    ) => {
      const nowIso = new Date().toISOString();
      const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const localUrl = previewUrl || URL.createObjectURL(file);

      const optimisticMessage: ChatbotMessageDTO = {
        id: tempId,
        conversationId: convId,
        sender: 'store',
        text: caption,
        mediaUrl: localUrl,
        mediaType,
        mediaMimeType: file.type || null,
        mediaFileName: file.name,
        externalMessageId: null,
        deliveryStatus: 'sent',
        createdAt: nowIso,
      };

      appendOrReconcileMessage(convId, optimisticMessage, {
        mode: 'PERSONAL',
        unreadCount: 0,
        lastMessageAt: nowIso,
        lastMessagePreview: formatPreviewLabel(caption, mediaType, file.name),
      });

      void sendStoreMediaReply(
        convId,
        { file, caption, mediaType, fileName: file.name },
        storeSlug,
        storeId
      )
        .then((res) => {
          if (res.success && res.message) {
            appendOrReconcileMessage(convId, res.message, res.conversationPatch, tempId);
            URL.revokeObjectURL(localUrl);
          } else if (res.success && res.conversation) {
            upsertConversationInState(res.conversation);
            URL.revokeObjectURL(localUrl);
          } else {
            setConversations((prev) =>
              prev.map((c) =>
                c.id === convId
                  ? {
                      ...c,
                      messages: c.messages.map((m) =>
                        m.id === tempId ? { ...m, deliveryStatus: 'failed' } : m
                      ),
                    }
                  : c
              )
            );
            showToast(res.error || 'No se pudo enviar el archivo', 'error');
          }
        })
        .catch(() => {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === convId
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === tempId ? { ...m, deliveryStatus: 'failed' } : m
                    ),
                  }
                : c
            )
          );
          showToast('No se pudo enviar el archivo', 'error');
        });
    },
    [appendOrReconcileMessage, showToast, storeId, storeSlug]
  );

  const handleSelectAttachment = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      showToast('El archivo supera el máximo permitido de 25 MB', 'error');
      e.target.value = '';
      return;
    }

    const mime = String(file.type || '').toLowerCase();
    let mediaType: 'image' | 'audio' | 'video' | 'document' = 'document';
    if (mime.startsWith('image/')) mediaType = 'image';
    else if (mime.startsWith('video/')) mediaType = 'video';
    else if (mime.startsWith('audio/')) mediaType = 'audio';

    const previewUrl =
      mediaType === 'image' || mediaType === 'video' || mediaType === 'audio'
        ? URL.createObjectURL(file)
        : null;

    setPendingAttachment((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return {
        file,
        previewUrl,
        mediaType,
        fileName: file.name || 'archivo',
      };
    });
    e.target.value = '';
  };

  const handleStartVoiceRecording = async () => {
    if (
      !selectedConversation ||
      selectedConversation.completed ||
      isRecordingAudio ||
      isStartingRecordingRef.current
    ) {
      return;
    }

    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      showToast('El micrófono requiere una conexión segura (HTTPS).', 'error');
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      showToast('Tu navegador no permite grabar notas de voz', 'error');
      return;
    }

    const targetConvId = selectedConversation.id;
    isStartingRecordingRef.current = true;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      // Si el usuario cambió de chat o salió mientras aceptaba el permiso, liberar el stream de inmediato
      if (selectedConvIdRef.current !== targetConvId) {
        stream.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {}
        });
        return;
      }

      mediaStreamRef.current = stream;

      const candidates = [
        'audio/ogg;codecs=opus',
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
      ];
      const chosenMime =
        candidates.find((c) => {
          try {
            return MediaRecorder.isTypeSupported(c);
          } catch {
            return false;
          }
        }) || '';

      let recorder: MediaRecorder;
      try {
        recorder = chosenMime
          ? new MediaRecorder(stream, { mimeType: chosenMime })
          : new MediaRecorder(stream);
      } catch {
        recorder = new MediaRecorder(stream);
      }

      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      recordingActionRef.current = null;
      activeRecordingConvIdRef.current = targetConvId;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const action = recordingActionRef.current;
        const convId = activeRecordingConvIdRef.current;
        const chunks = [...audioChunksRef.current];
        const mimeType = (recorder.mimeType || chosenMime || 'audio/webm').split(';')[0];
        cleanupActiveRecording();

        if (action !== 'send' || !convId || chunks.length === 0) {
          return;
        }
        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size < 256) {
          showToast('La nota de voz es demasiado corta', 'error');
          return;
        }
        const ext = mimeType.includes('ogg')
          ? 'ogg'
          : mimeType.includes('mp4')
            ? 'm4a'
            : 'webm';
        const audioFile = new File([blob], `nota-voz.${ext}`, { type: mimeType });
        dispatchMediaReply(convId, audioFile, 'audio', '', null);
      };

      try {
        recorder.start(250);
      } catch {
        recorder.start();
      }
      setIsRecordingAudio(true);
      setRecordingSeconds(0);
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err: any) {
      console.warn('[Chatbot Mic]', err?.name || 'Error', err?.message || err);
      cleanupActiveRecording();
      const errName = String(err?.name || '');
      const errMsg = String(err?.message || '').toLowerCase();
      if (
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errName === 'SecurityError'
      ) {
        showToast(
          errMsg.includes('policy')
            ? 'El permiso del micrófono está bloqueado en este marco/navegador.'
            : 'Permiso de micrófono denegado. Habilítalo en tu navegador.',
          'error'
        );
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        showToast('No se encontró ningún micrófono disponible.', 'error');
      } else if (
        errName === 'NotReadableError' ||
        errName === 'TrackStartError' ||
        errName === 'AbortError'
      ) {
        showToast('El micrófono está ocupado por otra aplicación.', 'error');
      } else {
        showToast('No se pudo acceder al micrófono', 'error');
      }
    } finally {
      isStartingRecordingRef.current = false;
    }
  };

  const handleStopVoiceRecording = (shouldSend: boolean) => {
    recordingActionRef.current = shouldSend ? 'send' : 'cancel';
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        cleanupActiveRecording();
      }
    } else {
      cleanupActiveRecording();
    }
  };

  const handleSendReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConversation || selectedConversation.completed) return;

    const caption = replyDraft.trim();
    if (pendingAttachment) {
      const att = pendingAttachment;
      setPendingAttachment(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setReplyDraft('');
      dispatchMediaReply(selectedConversation.id, att.file, att.mediaType, caption, att.previewUrl);
      return;
    }

    if (!caption) {
      return;
    }

    const convId = selectedConversation.id;
    const text = caption;
    const nowIso = new Date().toISOString();
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const optimisticMessage: ChatbotMessageDTO = {
      id: tempId,
      conversationId: convId,
      sender: 'store',
      text,
      externalMessageId: null,
      deliveryStatus: 'sent',
      createdAt: nowIso,
    };

    // 0ms optimistic render & immediately unlock input for rapid consecutive replies
    setReplyDraft('');
    appendOrReconcileMessage(convId, optimisticMessage, {
      mode: 'PERSONAL',
      unreadCount: 0,
      lastMessageAt: nowIso,
      lastMessagePreview: text.replace(/\n+/g, ' ').slice(0, 140),
    });

    void sendStoreReply(convId, text, storeSlug, storeId)
      .then((res) => {
        if (res.success && res.message) {
          appendOrReconcileMessage(convId, res.message, res.conversationPatch, tempId);
        } else if (res.success && res.conversation) {
          upsertConversationInState(res.conversation);
        } else {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === convId
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === tempId ? { ...m, deliveryStatus: 'failed' } : m
                    ),
                  }
                : c
            )
          );
          showToast(res.error || 'No se pudo enviar el mensaje', 'error');
        }
      })
      .catch(() => {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === tempId ? { ...m, deliveryStatus: 'failed' } : m
                  ),
                }
              : c
          )
        );
        showToast('No se pudo enviar el mensaje', 'error');
      });
  };

  const excludedPhones = useMemo(() => config?.excludedPhones || [], [config?.excludedPhones]);
  const selectedConvExcludablePhone = useMemo(
    () => getConversationExcludablePhone(selectedConversation),
    [selectedConversation]
  );
  const isSelectedConvExcluded = useMemo(
    () => isConversationPhoneExcluded(excludedPhones, selectedConversation),
    [excludedPhones, selectedConversation]
  );

  const persistExcludedPhones = async (nextList: string[], successMsg: string) => {
    const prevList = config?.excludedPhones || [];
    setSavingExcludedPhones(true);
    setConfig((prev) => (prev ? { ...prev, excludedPhones: nextList } : prev));
    if (nextList.length > 0) {
      setConversations((prev) =>
        prev.map((c) =>
          !c.completed && c.mode !== 'PERSONAL' && isConversationPhoneExcluded(nextList, c)
            ? { ...c, mode: 'PERSONAL' }
            : c
        )
      );
    }
    try {
      const res = await updateChatbotExcludedPhones(nextList, storeSlug, storeId);
      if (res.success && res.config) {
        setConfig(res.config);
        showToast(successMsg);
      } else {
        setConfig((prev) => (prev ? { ...prev, excludedPhones: prevList } : prev));
        showToast(res.error || 'No se pudo actualizar la lista', 'error');
      }
    } catch {
      setConfig((prev) => (prev ? { ...prev, excludedPhones: prevList } : prev));
      showToast('No se pudo guardar el cambio', 'error');
    } finally {
      setSavingExcludedPhones(false);
    }
  };

  const handleAddExcludedPhone = async (rawValue?: string) => {
    const isFromInput = rawValue === undefined;
    const cleanDigits = normalizeExcludedPhoneInput(isFromInput ? excludedPhoneInput : rawValue);
    if (!cleanDigits) {
      showToast('Ingresa un número válido (mínimo 6 dígitos)', 'error');
      return;
    }
    if (excludedPhones.includes(cleanDigits)) {
      showToast('Ese número ya está en la lista de excluidos', 'error');
      if (isFromInput) setExcludedPhoneInput('');
      return;
    }
    if (isFromInput) setExcludedPhoneInput('');
    await persistExcludedPhones(
      [cleanDigits, ...excludedPhones],
      `Número +${cleanDigits} excluido del bot`
    );
  };

  const handleRemoveExcludedPhone = async (phoneDigits: string) => {
    const nextList = excludedPhones.filter((p) => p !== phoneDigits);
    await persistExcludedPhones(nextList, 'Número eliminado de excluidos');
  };

  const renderDeliveryTick = (status: string) => {
    if (status === 'read') {
      return <IoCheckmarkDoneOutline className="w-3.5 h-3.5 text-[#38bdf8]" title="Leído" />;
    }
    if (status === 'delivered') {
      return <IoCheckmarkDoneOutline className="w-3.5 h-3.5 text-slate-400" title="Entregado" />;
    }
    if (status === 'failed') {
      return <IoAlertCircleOutline className="w-3.5 h-3.5 text-rose-500" title="Error de envío" />;
    }
    return <IoCheckmarkOutline className="w-3.5 h-3.5 text-slate-400" title="Enviado" />;
  };

  const renderMessageMedia = (msg: ChatbotMessageDTO, isDarkBubble: boolean) => {
    if (!msg.mediaUrl || !msg.mediaType) return null;
    return (
      <ChatbotMessageMedia
        msg={msg}
        isDarkBubble={isDarkBubble}
        onOpenLightbox={(url) => setLightboxImageUrl(url || null)}
      />
    );
  };

  const formatRecordingTime = (secs: number): string => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${mins}:${String(rem).padStart(2, '0')}`;
  };

  const effectiveConnectionStatus = connectingNow
    ? 'connecting'
    : config?.connectionStatus || 'disconnected';

  const isLinkingScreen = effectiveConnectionStatus !== 'connected';
  const showInbox = effectiveConnectionStatus === 'connected';
  const isQrMode = effectiveConnectionStatus === 'qr';
  const isSelectedChannelInboxActive = showInbox;
  const showRightConnectionView = isLinkingScreen && (showConnectionFlow || isQrMode);
  const mobileShowRightPane =
    !loading &&
    viewMode !== 'canal-whatsapp' &&
    (Boolean(selectedConversation) || showRightConnectionView);

  useEffect(() => {
    onMobileThreadOpenChange?.(mobileShowRightPane);
    return () => {
      onMobileThreadOpenChange?.(false);
    };
  }, [mobileShowRightPane, onMobileThreadOpenChange]);

  if (loading) {
    return <ChatbotSplitSkeleton />;
  }

  const pausedConversations = conversations.filter((c) => !c.completed && c.mode === 'PERSONAL');

  const handleSelectChannel = (ch: InboxChannelId) => {
    setSelectedChannel(ch);
  };

  const handleUpdateSellerConfig = async (
    updater: (prev: SellerConfigState) => SellerConfigState
  ) => {
    const prevState = sellerConfigRef.current;
    const nextState = updater(prevState);
    sellerConfigRef.current = nextState;

    setConfig((prev) =>
      prev
        ? {
            ...prev,
            sellerActive: nextState.sellerActive,
            channels: nextState.channels,
            rules: nextState.rules,
          }
        : prev
    );
    notifyGlobalSellerActive(nextState.sellerActive);

    try {
      const res = await updateSellerConfigApi(
        {
          sellerActive: nextState.sellerActive,
          channels: nextState.channels,
          rules: nextState.rules,
        },
        storeSlug,
        storeId
      );
      if (res.success && res.config) {
        setConfig(res.config);
        if (typeof res.config.sellerActive === 'boolean') {
          notifyGlobalSellerActive(res.config.sellerActive);
        }
      } else if (!res.success) {
        sellerConfigRef.current = prevState;
        setConfig((prev) =>
          prev
            ? {
                ...prev,
                sellerActive: prevState.sellerActive,
                channels: prevState.channels,
                rules: prevState.rules,
              }
            : prev
        );
        notifyGlobalSellerActive(prevState.sellerActive);
        showToast(res.error || 'No se pudo guardar la configuración del vendedor', 'error');
      }
    } catch {
      sellerConfigRef.current = prevState;
      setConfig((prev) =>
        prev
          ? {
              ...prev,
              sellerActive: prevState.sellerActive,
              channels: prevState.channels,
              rules: prevState.rules,
            }
          : prev
      );
      notifyGlobalSellerActive(prevState.sellerActive);
      showToast('No se pudo guardar la configuración del vendedor', 'error');
    }
  };

  const handleCreateTag = async (label: string, color = '#e0e7ff') => {
    const clean = label.trim();
    if (!clean) return;
    const exists = storeTags.some((t) => t.name.toLowerCase() === clean.toLowerCase());
    if (exists) {
      showToast('Ya existe una etiqueta con ese nombre', 'error');
      return;
    }
    const tempId = `temp-tag-${Date.now()}`;
    const optimisticTag: ChatbotTagDTO = { id: tempId, storeId, name: clean, color };
    setStoreTags((prev) => [...prev, optimisticTag]);
    try {
      const res = await createChatbotTagApi(clean, color, storeSlug, storeId);
      if (res.success && res.tags) {
        setStoreTags(res.tags);
        showToast(`Etiqueta "${clean}" creada`);
      } else if (res.success && res.tag) {
        setStoreTags((prev) => prev.map((t) => (t.id === tempId ? res.tag! : t)));
        showToast(`Etiqueta "${clean}" creada`);
      } else {
        setStoreTags((prev) => prev.filter((t) => t.id !== tempId));
        showToast(res.error || 'No se pudo crear la etiqueta', 'error');
      }
    } catch {
      setStoreTags((prev) => prev.filter((t) => t.id !== tempId));
      showToast('No se pudo crear la etiqueta', 'error');
    }
  };

  const handleUpdateTag = async (tagId: string, label: string, color: string) => {
    const clean = label.trim();
    if (!clean) return;
    const duplicate = storeTags.some(
      (t) => t.id !== tagId && t.name.toLowerCase() === clean.toLowerCase()
    );
    if (duplicate) {
      showToast('Ya existe una etiqueta con ese nombre', 'error');
      return;
    }
    const prevTags = storeTags;
    setStoreTags((prev) =>
      prev.map((t) => (t.id === tagId ? { ...t, name: clean, color } : t))
    );
    try {
      const res = await updateChatbotTagApi(tagId, { name: clean, color }, storeSlug, storeId);
      if (res.success) {
        if (res.tags) {
          setStoreTags(res.tags);
        } else if (res.tag) {
          setStoreTags((prev) => prev.map((t) => (t.id === tagId ? res.tag! : t)));
        }
        showToast('Etiqueta actualizada');
      } else {
        setStoreTags(prevTags);
        showToast(res.error || 'No se pudo actualizar la etiqueta', 'error');
      }
    } catch {
      setStoreTags(prevTags);
      showToast('No se pudo actualizar la etiqueta', 'error');
    }
  };

  const handleDeleteTag = async (tagId: string) => {
    const prevTags = storeTags;
    const prevConversations = conversations;
    setStoreTags((prev) => prev.filter((t) => t.id !== tagId));
    setSelectedTagIds((prev) => prev.filter((id) => id !== tagId));
    setConversations((prev) =>
      prev.map((c) =>
        c.tagIds?.includes(tagId) ? { ...c, tagIds: c.tagIds.filter((id) => id !== tagId) } : c
      )
    );
    try {
      const res = await deleteChatbotTagApi(tagId, storeSlug, storeId);
      if (res.success) {
        if (res.tags) setStoreTags(res.tags);
        showToast('Etiqueta eliminada');
      } else {
        setStoreTags(prevTags);
        setConversations(prevConversations);
        showToast(res.error || 'No se pudo eliminar la etiqueta', 'error');
      }
    } catch {
      setStoreTags(prevTags);
      setConversations(prevConversations);
      showToast('No se pudo eliminar la etiqueta', 'error');
    }
  };

  const handleToggleTagFilter = (tagId: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    );
  };

  const handleToggleConversationTag = async (convId: string, tagId: string) => {
    const conv = conversations.find((c) => c.id === convId);
    if (!conv) return;
    const prevTagIds = conv.tagIds || [];
    const nextTagIds = prevTagIds.includes(tagId)
      ? prevTagIds.filter((id) => id !== tagId)
      : [...prevTagIds, tagId];

    applyConversationPatch(convId, { tagIds: nextTagIds });
    try {
      const res = await updateConversationTagsApi(convId, nextTagIds, storeSlug, storeId);
      if (res.success) {
        if (res.tagIds) {
          applyConversationPatch(convId, { tagIds: res.tagIds });
        }
      } else {
        applyConversationPatch(convId, { tagIds: prevTagIds });
        showToast(res.error || 'No se pudieron actualizar las etiquetas', 'error');
      }
    } catch {
      applyConversationPatch(convId, { tagIds: prevTagIds });
      showToast('No se pudieron actualizar las etiquetas', 'error');
    }
  };

  const handleSetConversationTemperature = async (
    convId: string,
    leadTemperature: ChatbotLeadTemperatureType | null
  ) => {
    const conv = conversations.find((c) => c.id === convId);
    if (!conv) return;
    const prevTemp = conv.leadTemperature ?? null;
    applyConversationPatch(convId, { leadTemperature });
    setIsTempMenuOpen(false);
    try {
      const res = await updateConversationMetadataApi(
        convId,
        { leadTemperature },
        storeSlug,
        storeId
      );
      if (!res.success) {
        applyConversationPatch(convId, { leadTemperature: prevTemp });
        showToast(res.error || 'No se pudo actualizar la prioridad', 'error');
      }
    } catch {
      applyConversationPatch(convId, { leadTemperature: prevTemp });
      showToast('No se pudo actualizar la prioridad', 'error');
    }
  };

  const handleTogglePriority = (prio: PriorityFilterOption) => {
    if (prio === 'todos') {
      setSelectedPriorities(['todos']);
      return;
    }
    setSelectedPriorities((prev) => {
      const withoutAll = prev.filter((p) => p !== 'todos');
      const next = withoutAll.includes(prio)
        ? withoutAll.filter((p) => p !== prio)
        : [...withoutAll, prio];
      return next.length === 0 ? ['todos'] : next;
    });
  };

  const handleResetAllFilters = () => {
    setSelectedTagIds([]);
    setAppliedDateRange({ start: null, end: null });
    setSelectedPriorities(['todos']);
    setSearchQuery('');
    if (localInboxFilter !== 'all') {
      handleChangeInboxFilter('all');
    }
  };

  const handleReactivatePausedConversations = async () => {
    const prevConfig = config;
    const pausedIds = pausedConversations.map((c) => c.id);
    setReactivatingPausedAll(true);
    setConfig((prev) => (prev ? { ...prev, sellerActive: true } : prev));
    notifyGlobalSellerActive(true);
    if (pausedIds.length > 0) {
      setConversations((prev) =>
        prev.map((c) =>
          pausedIds.includes(c.id) ? { ...c, mode: 'IA', autoResumeAt: null } : c
        )
      );
    }
    try {
      const res = await reactivatePausedConversationsApi(storeSlug, storeId);
      if (res.success) {
        if (res.config) {
          setConfig(res.config);
          if (typeof res.config.sellerActive === 'boolean') {
            notifyGlobalSellerActive(res.config.sellerActive);
          }
        }
        const count = res.reactivatedIds?.length ?? 0;
        showToast(
          count > 0
            ? `${count} conversación(es) reactivada(s) con el vendedor`
            : 'Vendedor activado'
        );
      } else {
        if (prevConfig) {
          setConfig(prevConfig);
          if (typeof prevConfig.sellerActive === 'boolean') {
            notifyGlobalSellerActive(prevConfig.sellerActive);
          }
        }
        void loadStatus(true);
        showToast(res.error || 'No se pudieron reactivar las conversaciones', 'error');
      }
    } catch {
      if (prevConfig) {
        setConfig(prevConfig);
        if (typeof prevConfig.sellerActive === 'boolean') {
          notifyGlobalSellerActive(prevConfig.sellerActive);
        }
      }
      void loadStatus(true);
      showToast('No se pudieron reactivar las conversaciones', 'error');
    } finally {
      setReactivatingPausedAll(false);
    }
  };

  const handleToggleSale = async (conv: ChatbotConversationDTO) => {
    const nextSale = !conv.isSale;
    applyConversationPatch(conv.id, { isSale: nextSale });
    try {
      const res = await updateConversationMetadataApi(
        conv.id,
        { isSale: nextSale },
        storeSlug,
        storeId
      );
      if (res.success) {
        if (res.conversationPatch) applyConversationPatch(conv.id, res.conversationPatch);
        showToast(nextSale ? 'Conversación marcada como venta' : 'Marca de venta quitada');
      } else {
        applyConversationPatch(conv.id, { isSale: conv.isSale });
        showToast(res.error || 'No se pudo actualizar el estado de venta', 'error');
      }
    } catch {
      applyConversationPatch(conv.id, { isSale: conv.isSale });
      showToast('No se pudo actualizar el estado de venta', 'error');
    }
  };

  const handleMarkAsUnattended = async (conv: ChatbotConversationDTO) => {
    const prevUnread = conv.unreadCount || 0;
    applyConversationPatch(conv.id, { unreadCount: Math.max(1, prevUnread) });
    if (selectedConvId === conv.id) {
      setSelectedConvId(null);
    }
    try {
      const res = await markConversationUnread(conv.id, storeSlug, storeId);
      if (res.success) {
        if (res.conversationPatch) applyConversationPatch(conv.id, res.conversationPatch);
        showToast('Conversación marcada como no atendida');
      } else {
        applyConversationPatch(conv.id, { unreadCount: prevUnread });
        showToast(res.error || 'No se pudo marcar como no atendida', 'error');
      }
    } catch {
      applyConversationPatch(conv.id, { unreadCount: prevUnread });
      showToast('No se pudo marcar como no atendida', 'error');
    }
  };

  const handleCopyConversationLink = async (conv: ChatbotConversationDTO) => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('chat', conv.id);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url.toString());
      }
      showToast('Enlace de la conversación copiado');
    } catch {
      showToast('No se pudo copiar el enlace', 'error');
    }
  };

  const handleAnalyzeWithMaya = async (conv: ChatbotConversationDTO) => {
    setIsAnalyzeModalOpen(true);
    setAnalyzingChat(true);
    setAnalysisResult(null);
    setAnalysisError(null);
    const res = await analyzeConversationApi(conv.id, storeSlug, storeId);
    setAnalyzingChat(false);
    if (res.success && res.analysis) {
      setAnalysisResult(res.analysis);
    } else {
      setAnalysisError(res.error || 'No se pudo analizar la conversación.');
    }
  };

  const handleSaveContactFields = async (
    convId: string,
    patch: {
      customerName?: string | null;
      contactEmail?: string | null;
      contactCountry?: string | null;
      contactLanguage?: string | null;
      contactPermission?: boolean;
      unsubscribed?: boolean;
      leadTemperature?: ChatbotLeadTemperatureType | null;
    }
  ): Promise<boolean> => {
    const res = await updateConversationMetadataApi(convId, patch, storeSlug, storeId);
    if (res.success) {
      if (res.conversationPatch) applyConversationPatch(convId, res.conversationPatch);
      else applyConversationPatch(convId, patch);
      showToast('Ficha del contacto actualizada');
      return true;
    }
    showToast(res.error || 'No se pudo actualizar la ficha', 'error');
    return false;
  };

  const handleCreateAndAttachTag = async (convId: string, label: string) => {
    const clean = label.trim();
    if (!clean) return;
    const existing = storeTags.find((t) => t.name.toLowerCase() === clean.toLowerCase());
    if (existing) {
      await handleToggleConversationTag(convId, existing.id);
      return;
    }
    const res = await createChatbotTagApi(clean, '#d1fae5', storeSlug, storeId);
    if (res.success) {
      const nextTags = res.tags || (res.tag ? [...storeTags, res.tag] : storeTags);
      setStoreTags(nextTags);
      const created =
        res.tag || nextTags.find((t) => t.name.toLowerCase() === clean.toLowerCase());
      if (created) {
        const conv = conversations.find((c) => c.id === convId);
        const currentIds = conv?.tagIds || [];
        if (!currentIds.includes(created.id)) {
          await updateConversationTagsApi(convId, [...currentIds, created.id], storeSlug, storeId);
          applyConversationPatch(convId, { tagIds: [...currentIds, created.id] });
        }
      }
      showToast(`Etiqueta "${clean}" agregada`);
    } else {
      showToast(res.error || 'No se pudo crear la etiqueta', 'error');
    }
  };

  return (
    <div className="w-full animate-fade-in px-0 md:px-3 pt-0 md:pt-2 pb-0 md:pb-3 flex-1 flex flex-col min-h-0 overflow-visible">
      {viewMode === 'canal-whatsapp' ? (
        <WhatsAppChannelView
          connectionStatus={effectiveConnectionStatus}
          connectedPhone={config?.connectedPhone}
          sellerActive={sellerConfigState.sellerActive}
          connectingNow={connectingNow}
          qrImageUrl={qrImageUrl}
          onStartCoexistence={handleRequestLinkWhatsapp}
          onCancelQr={handleCancelQrFlow}
          onOpenConversations={() => onViewModeChange?.('inbox')}
          onToggleSellerActive={() =>
            void handleUpdateSellerConfig((prev) => ({
              ...prev,
              sellerActive: !prev.sellerActive,
            }))
          }
          onDisconnectWhatsapp={handleDisconnectWhatsapp}
          onOpenDisconnectGuide={() => setIsDisconnectGuideOpen(true)}
          onOpenChatbotGuide={() => setIsGuideOpen(true)}
          onOpenTerms={() => {
            setTermsReadOnly(true);
            setIsTermsOpen(true);
          }}
        />
      ) : (
      /* =================================================================
          WORKSPACE SPLIT DE CONVERSACIONES (2 COLUMNAS)
         ================================================================= */
      <div className="flex-1 min-h-0 bg-white border-t-0 md:border border-slate-200/90 rounded-none md:rounded-2xl md:overflow-hidden flex flex-col md:flex-row relative shadow-2xs">
        {/* COLUMNA IZQUIERDA: Filtros + Buscador + Estado WhatsApp / Lista */}
        <aside
          className={`w-full md:w-[325px] lg:w-[350px] border-b md:border-b-0 md:border-r border-slate-200/80 flex-col bg-white shrink-0 min-h-0 md:rounded-l-2xl md:overflow-hidden relative ${
            mobileShowRightPane ? 'hidden md:flex' : 'flex flex-1 md:flex-none'
          }`}
        >
          <InboxFiltersBar
            totalCount={isSelectedChannelInboxActive ? displayedConversations.length : 0}
            selectedChannel={selectedChannel}
            onSelectChannel={handleSelectChannel}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            inboxFilter={localInboxFilter}
            onInboxFilterChange={handleChangeInboxFilter}
            unattendedCount={unattendedCount}
            tags={inboxTags}
            selectedTagIds={selectedTagIds}
            onToggleTagFilter={handleToggleTagFilter}
            onCreateTag={(label, color) => void handleCreateTag(label, color)}
            onUpdateTag={(tagId, label, color) => void handleUpdateTag(tagId, label, color)}
            onDeleteTag={(tagId) => void handleDeleteTag(tagId)}
            onResetTagFilters={() => setSelectedTagIds([])}
            onSyncTags={() => {
              void loadStatus(true);
              showToast('Etiquetas sincronizadas');
            }}
            appliedDateRange={appliedDateRange}
            onApplyDateRange={setAppliedDateRange}
            selectedPriorities={selectedPriorities}
            onTogglePriority={handleTogglePriority}
            onSetPriorities={(next) => setSelectedPriorities(next)}
            onResetAllFilters={handleResetAllFilters}
            onOpenSellerConfig={() => setIsSellerConfigOpen(true)}
            onToggleListCompact={() => setSelectedConvId(null)}
          />

          {(localInboxFilter === 'unattended' || localInboxFilter === 'sales') && (
            <div className="hidden md:flex px-3.5 py-1.5 bg-[#f0fdf4] border-b border-emerald-100 items-center justify-between gap-2 shrink-0">
              <span className="text-[11px] font-semibold text-[#164e43]">
                Filtro activo: {localInboxFilter === 'sales' ? 'Ventas' : 'No atendidas'}
              </span>
              <button
                type="button"
                onClick={() => handleChangeInboxFilter('all')}
                className="text-[11px] font-semibold text-[#164e43] hover:underline cursor-pointer"
              >
                Ver todas
              </button>
            </div>
          )}

          {(!sellerConfigState.sellerActive || !sellerConfigState.channels.whatsapp) && (
            <div className="px-3.5 py-2 bg-amber-50 border-b border-amber-200/80 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <p className="text-[11.5px] font-semibold text-amber-900 truncate">
                  {!sellerConfigState.sellerActive
                    ? 'Vendedor IA pausado globalmente'
                    : 'Canal WhatsApp pausado'}
                </p>
                <p className="text-[10.5px] text-amber-700 truncate">
                  No enviará respuestas automáticas hasta reactivarlo.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  void handleUpdateSellerConfig((prev) =>
                    !prev.sellerActive
                      ? { ...prev, sellerActive: true }
                      : { ...prev, channels: { ...prev.channels, whatsapp: true } }
                  )
                }
                className="px-2.5 py-1 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-[11px] font-semibold shrink-0 cursor-pointer transition-colors"
              >
                Activar
              </button>
            </div>
          )}

          {/* Cuerpo de la columna izquierda */}
          <div className="flex-1 min-h-0 overflow-y-auto md:rounded-bl-2xl pb-20 md:pb-0">
            {isLinkingScreen ? (
              isQrMode ? (
                <div className="h-full flex flex-col items-center justify-center p-6 text-center min-h-[260px]">
                  <div className="w-11 h-11 rounded-full bg-[#ecfdf5] text-[#10b981] flex items-center justify-center mb-3">
                    <IoLogoWhatsapp className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-bold text-slate-900">
                    Escanea tu código QR
                  </p>
                  <p className="text-xs text-slate-500 mt-1 max-w-[230px] leading-relaxed">
                    Completa la vinculación en la pantalla derecha para ver aquí tus chats de WhatsApp.
                  </p>
                </div>
              ) : (
                <div className="h-full flex flex-col items-center justify-center p-6 text-center min-h-[260px]">
                  <div className="w-11 h-11 rounded-full bg-[#ecfdf5] text-[#10b981] flex items-center justify-center mb-3">
                    <IoLogoWhatsapp className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Aún no conectaste WhatsApp
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 max-w-[230px] leading-relaxed">
                    Conéctalo para recibir y responder aquí los mensajes de tus clientes.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowConnectionFlow(true)}
                    className="w-full max-w-[250px] mt-4 py-2.5 px-4 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs sm:text-[13px] font-semibold shadow-2xs transition-colors cursor-pointer"
                  >
                    Conectar WhatsApp
                  </button>
                </div>
              )
            ) : displayedConversations.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center p-6 text-center min-h-[240px]">
                <p className="text-xs text-slate-400 max-w-[230px] leading-relaxed">
                  {conversations.length > 0
                    ? 'No hay conversaciones que coincidan con tus filtros actuales.'
                    : 'Aún no hay conversaciones. Cuando un cliente escriba a tu WhatsApp aparecerá aquí.'}
                </p>
                {conversations.length > 0 && (
                  <button
                    type="button"
                    onClick={handleResetAllFilters}
                    className="mt-3 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Reiniciar filtros
                  </button>
                )}
              </div>
            ) : (
              displayedConversations.map((conv) => {
                const isSelected = selectedConversation?.id === conv.id;
                const unreadCount = !conv.completed ? conv.unreadCount || 0 : 0;
                const isPaused = !conv.completed && conv.mode === 'PERSONAL';
                const isRowBotTyping = Boolean(
                  !conv.completed &&
                    conv.mode === 'IA' &&
                    sellerConfigState.sellerActive &&
                    sellerConfigState.channels.whatsapp &&
                    typingByConvId[conv.id] &&
                    typingByConvId[conv.id] > Date.now()
                );
                const assignedTags = (conv.tagIds || [])
                  .map((tid) => inboxTags.find((t) => t.id === tid))
                  .filter((t): t is InboxTagItem => Boolean(t));
                const isRowMenuOpen = rowMenuConvId === conv.id;

                return (
                  <div
                    key={conv.id}
                    className={`relative border-b border-slate-100 transition-colors ${
                      isSelected ? 'bg-[#f0fdf4]' : 'bg-white hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-stretch">
                      <button
                        type="button"
                        onClick={() => {
                          setIsTagMenuOpen(false);
                          setIsTempMenuOpen(false);
                          setRowMenuConvId(null);
                          void handleSelectConversation(conv);
                        }}
                        className="flex-1 min-w-0 text-left px-4 py-3 cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <span className="md:hidden shrink-0">
                              {renderChannelGlyph(conv.channel, 'w-4 h-4')}
                            </span>
                            <span className="text-sm font-semibold text-slate-900 tabular-nums truncate">
                              {formatCustomerDisplayTitle(conv)}
                            </span>
                          </div>
                          <span
                            className={`text-xs tabular-nums shrink-0 ${
                              unreadCount > 0 || isSelected
                                ? 'text-[#164e43] font-semibold'
                                : 'text-slate-400'
                            }`}
                          >
                            {formatListDate(conv.lastMessageAt)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs truncate flex-1">
                            {isRowBotTyping ? (
                              <span className="text-[#164e43] font-semibold">
                                Escribiendo...
                              </span>
                            ) : (
                              <span className="text-slate-500">
                                {conv.lastMessagePreview || 'Sin mensajes'}
                              </span>
                            )}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {unreadCount > 0 && (
                              <span className="min-w-[20px] h-[20px] px-1 rounded-full bg-[#164e43] text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                                {unreadCount}
                              </span>
                            )}
                            {isPaused && (
                              <span
                                title="Vendedor IA pausado"
                                className="w-[20px] h-[20px] rounded-full bg-[#164e43] text-white inline-flex items-center justify-center shrink-0"
                              >
                                <svg viewBox="0 0 24 24" className="w-2.5 h-2.5 fill-current">
                                  <rect x="7" y="6" width="3.5" height="12" rx="1" />
                                  <rect x="13.5" y="6" width="3.5" height="12" rx="1" />
                                </svg>
                              </span>
                            )}
                            <span className="hidden md:inline-flex">
                              {renderChannelGlyph(conv.channel, 'w-[18px] h-[18px]')}
                            </span>
                          </div>
                        </div>

                        {assignedTags.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {assignedTags.map((t) => (
                              <span
                                key={t.id}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${resolveTagBadgeClass(t.color)}`}
                              >
                                {t.label}
                              </span>
                            ))}
                          </div>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const btn = e.currentTarget;
                          setRowMenuAnchorEl(btn);
                          setRowMenuConvId((curr) => (curr === conv.id ? null : conv.id));
                        }}
                        aria-label="Opciones de conversación"
                        className="px-2.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100/70 flex items-center justify-center cursor-pointer transition-colors shrink-0"
                      >
                        <IoEllipsisVerticalOutline className="w-4 h-4" />
                      </button>
                    </div>

                    <AnchoredPopover
                      open={isRowMenuOpen}
                      anchorEl={rowMenuAnchorEl}
                      onClose={() => setRowMenuConvId(null)}
                      placement="bottom-end"
                      zIndex={130}
                      className="w-52 bg-white rounded-2xl border border-slate-200/90 shadow-xl py-1.5 animate-scale-in"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setRowMenuConvId(null);
                          setSelectedConvId(conv.id);
                          setIsContactDrawerOpen(true);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                      >
                        Ver ficha del contacto
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRowMenuConvId(null);
                          void handleMarkAsUnattended(conv);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                      >
                        Marcar como no atendido
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRowMenuConvId(null);
                          void handleToggleSale(conv);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                      >
                        {isConvSale(conv) ? 'Quitar marca de venta' : 'Marcar como venta'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRowMenuConvId(null);
                          void handleSwitchMode(conv, conv.mode === 'IA' ? 'PERSONAL' : 'IA');
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                      >
                        {conv.mode === 'IA' ? 'Pausar vendedor IA' : 'Activar vendedor IA'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRowMenuConvId(null);
                          void handleCopyConversationLink(conv);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                      >
                        Copiar enlace
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRowMenuConvId(null);
                          if (conv.completed) void handleReopen(conv);
                          else void handleComplete(conv);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer border-t border-slate-100 mt-1 pt-2"
                      >
                        {conv.completed ? 'Reabrir chat' : 'Marcar como completado'}
                      </button>
                    </AnchoredPopover>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* COLUMNA DERECHA: Estado vacío / Flujo conexión / Hilo de conversación */}
        <section
          className={`flex-1 flex flex-col bg-white min-w-0 min-h-0 md:h-full overflow-hidden md:rounded-r-2xl relative ${
            !mobileShowRightPane ? 'hidden md:flex' : 'flex'
          }`}
        >
          {selectedConversation ? (
            (() => {
              const titleText = formatCustomerDisplayTitle(selectedConversation);
              const initialChar = titleText.trim().charAt(0).toUpperCase() || '#';
              const rawPhoneDigits = String(
                selectedConversation.realPhone || selectedConversation.customerPhone || ''
              )
                .split('@')[0]
                .split(':')[0]
                .replace(/\D/g, '');
              const subtitleHandle = selectedConversation.customerName
                ? `@${selectedConversation.customerName.toLowerCase().replace(/\s+/g, '')}...`
                : formatCustomerSubtitle(selectedConversation);
              const isGlobalSellerPaused = !sellerConfigState.sellerActive;
              const isWhatsappPaused = !sellerConfigState.channels.whatsapp;
              const isGloballyPaused = isGlobalSellerPaused || isWhatsappPaused;
              const isChatAiMode = !selectedConversation.completed && selectedConversation.mode === 'IA';
              const isAiActive = isChatAiMode && !isGloballyPaused;
              const isPaused = !selectedConversation.completed && selectedConversation.mode === 'PERSONAL';
              const isSaleActive = isConvSale(selectedConversation);
              const matchedOrdersCount = orders.filter((o) => {
                const od = String(o.customerPhone || '').replace(/\D/g, '');
                return od.length >= 7 && rawPhoneDigits.length >= 7 && od.slice(-9) === rawPhoneDigits.slice(-9);
              }).length;

              const clientMsgs = selectedConversation.messages.filter((m) => m.sender === 'client');
              const lastClientMsg = clientMsgs.length > 0 ? clientMsgs[clientMsgs.length - 1] : null;
              const lastMsg =
                selectedConversation.messages.length > 0
                  ? selectedConversation.messages[selectedConversation.messages.length - 1]
                  : null;
              const lastClientMs = lastClientMsg
                ? new Date(lastClientMsg.createdAt).getTime()
                : NaN;
              const hoursSinceClient = Number.isFinite(lastClientMs)
                ? (nowTick - lastClientMs) / (1000 * 60 * 60)
                : 0;
              const hoursLeft24 = Number.isFinite(lastClientMs)
                ? Math.max(0, Math.ceil(24 - hoursSinceClient))
                : 24;
              const isOutside24hWindow =
                Boolean(lastClientMsg) &&
                hoursSinceClient > 24 &&
                !override24hByConv[selectedConversation.id];

              const lastUnansweredMs = lastMsg
                ? new Date(lastMsg.createdAt).getTime()
                : new Date(selectedConversation.lastMessageAt).getTime();
              const minsSinceLast = Number.isFinite(lastUnansweredMs)
                ? Math.max(1, Math.floor((nowTick - lastUnansweredMs) / 60000))
                : 1;
              const unansweredElapsedLabel =
                minsSinceLast < 60
                  ? `${minsSinceLast}min`
                  : minsSinceLast < 1440
                    ? `${Math.floor(minsSinceLast / 60)}h`
                    : `${Math.floor(minsSinceLast / 1440)}d`;

              return (
                <>
                  {/* CABECERA MÓVIL (< md) — Referencia image_a6251d2f / image_22e34d94 */}
                  <div className="md:hidden sticky top-0 z-10 px-3 py-2.5 border-b border-slate-200 bg-white flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => setSelectedConvId(null)}
                        className="p-1.5 -ml-1 rounded-full text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                        title="Volver a conversaciones"
                      >
                        <IoArrowBackOutline className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsContactDrawerOpen(true)}
                        className="w-9 h-9 rounded-full bg-slate-100 text-slate-700 text-sm font-bold flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        {initialChar}
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => setIsContactDrawerOpen(true)}
                          className="flex items-center gap-1 text-left max-w-full cursor-pointer"
                        >
                          <span className="text-sm font-bold text-slate-900 truncate">
                            {titleText}
                          </span>
                          <IoChevronForwardOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (isPaused) setIsPauseSheetOpen(true);
                            else setIsContactDrawerOpen(true);
                          }}
                          className="flex items-center gap-1.5 text-[11px] font-medium cursor-pointer"
                        >
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              selectedConversation.completed
                                ? 'bg-slate-400'
                                : isAiActive
                                  ? 'bg-[#10b981]'
                                  : 'bg-amber-600'
                            }`}
                          />
                          <span className={isAiActive ? 'text-[#164e43]' : 'text-amber-700'}>
                            {selectedConversation.completed
                              ? 'Completado'
                              : isSelectedBotTyping
                                ? 'Escribiendo...'
                                : isGlobalSellerPaused && isChatAiMode
                                  ? 'Pausado globalmente'
                                  : isWhatsappPaused && isChatAiMode
                                    ? 'WhatsApp pausado'
                                    : isChatAiMode
                                      ? 'Vendedor IA activo'
                                      : 'Vendedor IA pausado'}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {rawPhoneDigits && (
                        <a
                          href={`https://wa.me/${rawPhoneDigits}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Abrir chat en WhatsApp"
                          className="relative w-8 h-8 rounded-full bg-[#ecfdf5] text-[#16a34a] flex items-center justify-center shrink-0"
                        >
                          <IoLogoWhatsapp className="w-5 h-5" />
                        </a>
                      )}
                      {selectedConversation.completed ? (
                        <button
                          type="button"
                          onClick={() => void handleReopen(selectedConversation)}
                          className="px-2.5 py-1 rounded-full bg-[#164e43] text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Reabrir
                        </button>
                      ) : (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isChatAiMode}
                          aria-label={isChatAiMode ? 'Pausar vendedor IA' : 'Activar vendedor IA'}
                          onClick={() =>
                            void handleSwitchMode(
                              selectedConversation,
                              isChatAiMode ? 'PERSONAL' : 'IA'
                            )
                          }
                          className={`w-10 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 flex items-center ${
                            isAiActive
                              ? 'bg-[#164e43] justify-end'
                              : isChatAiMode
                                ? 'bg-amber-400 justify-end'
                                : 'bg-slate-200 justify-start'
                          }`}
                        >
                          <span className="w-5 h-5 rounded-full bg-white shadow-2xs block" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setIsMobileMoreOpen(true)}
                        aria-label="Más opciones"
                        className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-full cursor-pointer"
                      >
                        <IoEllipsisVerticalOutline className="w-5 h-5" />
                      </button>
                    </div>
                  </div>

                  {/* CABECERA DESKTOP (>= md) — Referencia image_55b79d9d */}
                  <div className="hidden md:flex flex-wrap sticky top-0 z-10 px-4 py-2.5 border-b border-slate-200 bg-white items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2.5 min-w-[140px] flex-1">
                      <button
                        type="button"
                        onClick={() => setIsContactDrawerOpen(true)}
                        className="w-9 h-9 rounded-full bg-slate-100 hover:bg-[#ecfdf5] text-slate-700 hover:text-[#164e43] text-sm font-bold flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                      >
                        {initialChar}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => setIsContactDrawerOpen(true)}
                            className="text-sm font-bold text-slate-900 hover:text-[#164e43] truncate cursor-pointer text-left"
                          >
                            {titleText}
                          </button>
                          {isPaused && (
                            <button
                              type="button"
                              onClick={() => setIsPauseSheetOpen(true)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-rose-200 bg-rose-50/80 text-rose-700 text-[11px] font-semibold cursor-pointer hover:bg-rose-100/80 transition-colors"
                            >
                              <span>⏸ Pausado</span>
                            </button>
                          )}
                          {selectedConversation.completed && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 text-[#164e43] border border-emerald-200 text-[11px] font-semibold">
                              Completado
                            </span>
                          )}
                        </div>
                        <p className="text-[11.5px] text-slate-400 truncate tabular-nums">
                          {isSelectedBotTyping ? (
                            <span className="text-[#164e43] font-semibold">Escribiendo...</span>
                          ) : (
                            subtitleHandle
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center flex-wrap gap-1.5 max-w-full relative">
                      {rawPhoneDigits && (
                        <a
                          href={`https://wa.me/${rawPhoneDigits}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Abrir en WhatsApp"
                          className="w-8 h-8 rounded-full bg-[#ecfdf5] hover:bg-[#d1fae5] text-[#16a34a] inline-flex items-center justify-center transition-colors shrink-0"
                        >
                          <IoLogoWhatsapp className="w-4 h-4" />
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleToggleSale(selectedConversation)}
                        className={`h-8 px-3 rounded-lg border text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                          isSaleActive
                            ? 'bg-[#ecfdf5] border-[#164e43] text-[#164e43]'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Venta
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleMarkAsUnattended(selectedConversation)}
                        className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        No atendido
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsOrderDrawerOpen(true)}
                        title="Crear pedido desde esta conversación"
                        aria-label="Crear pedido"
                        className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-[#f0fdf4] hover:border-emerald-300 text-slate-700 hover:text-[#164e43] inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
                      >
                        <IoAddOutline className="w-4 h-4" />
                      </button>

                      {selectedConversation.completed ? (
                        <button
                          type="button"
                          onClick={() => void handleReopen(selectedConversation)}
                          className="h-8 px-3 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
                        >
                          Reabrir
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            void handleSwitchMode(
                              selectedConversation,
                              isChatAiMode ? 'PERSONAL' : 'IA'
                            )
                          }
                          className={`h-8 pl-2.5 pr-2 rounded-lg border inline-flex items-center gap-2 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                            isAiActive
                              ? 'bg-[#ecfdf5] border-emerald-300 text-[#164e43]'
                              : 'bg-amber-50/70 border-amber-200 text-amber-800'
                          }`}
                        >
                          <span>
                            {isGlobalSellerPaused && isChatAiMode
                              ? 'Pausado globalmente'
                              : isWhatsappPaused && isChatAiMode
                                ? 'WhatsApp pausado'
                                : isChatAiMode
                                  ? 'Vendedor IA activo'
                                  : 'Vendedor IA pausado'}
                          </span>
                          <span
                            className={`w-8 h-[18px] rounded-full p-0.5 flex items-center transition-colors ${
                              isAiActive
                                ? 'bg-[#164e43] justify-end'
                                : isChatAiMode
                                  ? 'bg-amber-400 justify-end'
                                  : 'bg-slate-300 justify-start'
                            }`}
                          >
                            <span className="w-3.5 h-3.5 rounded-full bg-white block shadow-2xs" />
                          </span>
                        </button>
                      )}

                      <div className="relative">
                        <button
                          ref={desktopMoreBtnRef}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsDesktopMoreOpen((v) => !v);
                          }}
                          aria-label="Más opciones"
                          className="w-8 h-8 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <IoEllipsisVerticalOutline className="w-4 h-4" />
                        </button>

                        <DesktopThreadMoreMenu
                          isOpen={isDesktopMoreOpen}
                          anchorRef={desktopMoreBtnRef}
                          onClose={() => setIsDesktopMoreOpen(false)}
                          conversation={selectedConversation}
                          allTags={inboxTags}
                          isExcluded={isSelectedConvExcluded}
                          onToggleTag={(convId, tagId) =>
                            void handleToggleConversationTag(convId, tagId)
                          }
                          onCopyLink={() =>
                            void handleCopyConversationLink(selectedConversation)
                          }
                          onAnalyzeWithMaya={() =>
                            void handleAnalyzeWithMaya(selectedConversation)
                          }
                          onOpenContactDrawer={() => setIsContactDrawerOpen(true)}
                          onToggleNeverReply={() => {
                            if (isSelectedConvExcluded && selectedConvExcludablePhone) {
                              void handleRemoveExcludedPhone(selectedConvExcludablePhone);
                            } else if (selectedConvExcludablePhone) {
                              void handleAddExcludedPhone(selectedConvExcludablePhone);
                            } else {
                              setIsExcludedModalOpen(true);
                            }
                          }}
                          onToggleComplete={() => {
                            if (selectedConversation.completed) {
                              void handleReopen(selectedConversation);
                            } else {
                              void handleComplete(selectedConversation);
                            }
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* MENSAJES (Canvas beige cálido #f5f4f1) */}
                  <div className="flex-1 min-h-0 relative bg-[#f5f4f1] flex flex-col">
                    <div
                      ref={messagesContainerRef}
                      onScroll={handleMessagesScroll}
                      onLoadCapture={() => {
                        if (isPinnedToBottomRef.current || Date.now() < initialPinUntilRef.current) {
                          scrollContainerToBottom(false);
                        }
                      }}
                      className="flex-1 min-h-0 w-full overflow-y-auto px-3 sm:px-5 py-3 sm:py-4 space-y-2.5"
                    >
                      {selectedConversation.messages.map((msg, idx) => {
                        const prevMsg = idx > 0 ? selectedConversation.messages[idx - 1] : null;
                        const currDay = toLocalYmdKey(msg.createdAt);
                        const prevDay = prevMsg ? toLocalYmdKey(prevMsg.createdAt) : '';
                        const showDateSep = Boolean(currDay && currDay !== prevDay);
                        const hasText = Boolean(msg.text && msg.text.trim());

                        return (
                          <React.Fragment key={msg.id}>
                            {showDateSep && (
                              <div className="flex justify-center py-1.5">
                                <span className="px-3 py-0.5 rounded-full bg-slate-200/80 text-slate-600 text-[11px] font-semibold uppercase tracking-wide">
                                  {formatDateSeparatorLabel(msg.createdAt)}
                                </span>
                              </div>
                            )}

                            {msg.sender === 'client' ? (
                              <div className="flex justify-start">
                                <div className="bg-white border border-slate-200/80 rounded-2xl px-3.5 py-2 shadow-2xs max-w-[85%] sm:max-w-[72%]">
                                  {renderMessageMedia(msg, false)}
                                  {hasText && (
                                    <p
                                      className={`whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed ${
                                        msg.mediaType === 'audio' && msg.mediaUrl
                                          ? 'text-xs text-slate-500 italic'
                                          : 'text-sm text-slate-900'
                                      }`}
                                    >
                                      {msg.text}
                                    </p>
                                  )}
                                  <div className="text-[10.5px] text-slate-400 text-right mt-0.5 tabular-nums">
                                    {formatTime12h(msg.createdAt)}
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-col items-end">
                                <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1 mb-0.5 px-1">
                                  <span aria-hidden="true">
                                    {msg.sender === 'bot' ? '🤖' : '🏪'}
                                  </span>
                                  <span>{msg.sender === 'bot' ? 'Bot' : 'Tú'}</span>
                                </div>
                                <div className="bg-[#164e43] text-white rounded-2xl px-3.5 py-2 shadow-2xs max-w-[85%] sm:max-w-[72%]">
                                  {renderMessageMedia(msg, true)}
                                  {hasText && (
                                    <p className="text-sm text-white whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                                      {msg.text}
                                    </p>
                                  )}
                                  <div className="text-[10.5px] text-emerald-100/80 text-right mt-0.5 flex items-center justify-end gap-1 tabular-nums">
                                    <span>{formatTime12h(msg.createdAt)}</span>
                                    {renderDeliveryTick(msg.deliveryStatus)}
                                  </div>
                                </div>
                              </div>
                            )}
                          </React.Fragment>
                        );
                      })}
                      {isSelectedBotTyping && (
                        <div className="flex flex-col items-end">
                          <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1 mb-0.5 px-1">
                            <span aria-hidden="true">🤖</span>
                            <span>Bot</span>
                          </div>
                          <TypingDotsBubble
                            variant="pill"
                            ariaLabel="El vendedor IA está escribiendo"
                          />
                        </div>
                      )}
                      <div ref={messagesEndRef} />
                    </div>

                    {showScrollDownBtn && (
                      <button
                        type="button"
                        onClick={() => {
                          isPinnedToBottomRef.current = true;
                          setShowScrollDownBtn(false);
                          scrollContainerToBottom(true);
                        }}
                        aria-label="Ir al final del chat"
                        className="absolute right-4 bottom-4 z-20 w-10 h-10 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white shadow-lg flex items-center justify-center cursor-pointer transition-all"
                      >
                        <IoChevronDownOutline className="w-5 h-5" />
                      </button>
                    )}
                  </div>

                  {/* BARRA INFERIOR: Aviso sin respuesta + Composer */}
                  {selectedConversation.completed ? (
                    <div className="px-4 py-3.5 border-t border-slate-200 bg-white flex items-center justify-between gap-2 text-xs sm:text-sm text-slate-500 shrink-0">
                      <span>Este chat está completado. Reábrelo para volver a responder.</span>
                      <button
                        type="button"
                        onClick={() => void handleReopen(selectedConversation)}
                        className="px-3 py-1.5 rounded-lg bg-[#164e43] text-white text-xs font-semibold cursor-pointer shrink-0"
                      >
                        Reabrir
                      </button>
                    </div>
                  ) : (
                    <div className="bg-white border-t border-slate-200 shrink-0 relative">
                      {/* Barra "Sin respuesta hace Xmin" + "Activar IA y responder" (matching image_55b79d9d) */}
                      {isPaused && (
                        <div className="px-3.5 py-2 bg-[#f5f4f1]/90 border-b border-slate-200/80 flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-slate-600 truncate">
                            Sin respuesta hace {unansweredElapsedLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleSwitchMode(selectedConversation, 'IA')}
                            className="px-3.5 py-1.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold cursor-pointer transition-colors shrink-0 shadow-2xs"
                          >
                            Activar IA y responder
                          </button>
                        </div>
                      )}

                      {pendingAttachment && (
                        <div className="px-3 pt-2.5 pb-1.5 flex items-center justify-between gap-2.5 border-b border-slate-100 bg-slate-50/70">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            {pendingAttachment.mediaType === 'image' && pendingAttachment.previewUrl ? (
                              <img
                                src={pendingAttachment.previewUrl}
                                alt={pendingAttachment.fileName}
                                className="w-10 h-10 rounded-md object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <span className="w-9 h-9 rounded-md bg-[#edf7f1] text-[#1e5144] flex items-center justify-center shrink-0">
                                {pendingAttachment.mediaType === 'audio' ? (
                                  <IoMicOutline className="w-4 h-4" />
                                ) : (
                                  <IoDocumentOutline className="w-4 h-4" />
                                )}
                              </span>
                            )}
                            <span className="text-xs sm:text-sm text-slate-700 font-medium truncate">
                              {pendingAttachment.fileName}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={clearPendingAttachment}
                            aria-label="Quitar archivo"
                            className="p-1 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-200/70 cursor-pointer shrink-0"
                          >
                            <IoCloseOutline className="w-5 h-5" />
                          </button>
                        </div>
                      )}

                      {isOutside24hWindow ? (
                        <div className="px-4 py-3.5 text-center space-y-0.5 bg-white">
                          <div className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-900">
                            <span aria-hidden="true">🕒</span>
                            <span>No puedes escribirle aún</span>
                          </div>
                          <p className="text-xs text-slate-500">
                            Podrás cuando el cliente te vuelva a escribir.{' '}
                            <button
                              type="button"
                              onClick={() => setIs24hModalOpen(true)}
                              className="text-[#164e43] font-semibold hover:underline cursor-pointer"
                            >
                              ¿Por qué?
                            </button>
                          </p>
                        </div>
                      ) : isRecordingAudio ? (
                        <div className="p-2.5 sm:p-3 flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 px-2 min-w-0">
                            <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse shrink-0" />
                            <span className="text-sm font-semibold text-slate-800 tabular-nums">
                              {formatRecordingTime(recordingSeconds)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStopVoiceRecording(false)}
                              aria-label="Cancelar grabación"
                              className="p-2 rounded-md border border-slate-200 text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors"
                            >
                              <IoTrashOutline className="w-5 h-5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStopVoiceRecording(true)}
                              className="px-3.5 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                            >
                              <IoSend className="w-3.5 h-3.5" />
                              <span>Enviar audio</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <form onSubmit={handleSendReply} className="p-1.5 sm:p-2.5 relative">
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.txt"
                            onChange={handleSelectAttachment}
                            className="hidden"
                          />

                          {/* Popover "+" ("Fotos y videos" / "Documentos") */}
                          <AnchoredPopover
                            open={isAttachMenuOpen}
                            anchorRef={attachBtnRef}
                            onClose={() => setIsAttachMenuOpen(false)}
                            placement="top-start"
                            zIndex={130}
                            className="w-52 bg-white rounded-2xl border border-slate-200/90 shadow-xl py-1.5 animate-scale-in"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setIsAttachMenuOpen(false);
                                if (fileInputRef.current) {
                                  fileInputRef.current.accept = 'image/*,video/*';
                                  fileInputRef.current.click();
                                }
                              }}
                              className="w-full px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                            >
                              <span aria-hidden="true">🖼️</span>
                              <span>Fotos y videos</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setIsAttachMenuOpen(false);
                                if (fileInputRef.current) {
                                  fileInputRef.current.accept =
                                    '.pdf,.doc,.docx,.xls,.xlsx,.txt,application/pdf';
                                  fileInputRef.current.click();
                                }
                              }}
                              className="w-full px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                            >
                              <IoDocumentOutline className="w-4 h-4 text-slate-600" />
                              <span>Documentos</span>
                            </button>
                          </AnchoredPopover>

                          {/* Popover Emoji Picker */}
                          <AnchoredPopover
                            open={isEmojiPickerOpen}
                            anchorRef={emojiBtnRef}
                            onClose={() => setIsEmojiPickerOpen(false)}
                            placement="top-start"
                            zIndex={130}
                          >
                            <EmojiPickerPopover
                              onSelectEmoji={(emoji) =>
                                setReplyDraft((prev) => `${prev}${emoji}`)
                              }
                            />
                          </AnchoredPopover>

                          <div className="flex items-center gap-1 sm:gap-2 md:border-2 md:border-[#164e43]/25 md:focus-within:border-[#164e43] md:rounded-2xl md:px-2.5 md:py-1.5 bg-white transition-colors">
                            <button
                              ref={attachBtnRef}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setIsEmojiPickerOpen(false);
                                setIsAttachMenuOpen((v) => !v);
                              }}
                              title="Adjuntar"
                              aria-label="Adjuntar archivo"
                              className="w-7 h-7 sm:w-8 sm:h-8 rounded-full text-slate-500 hover:text-[#164e43] hover:bg-[#ecfdf5] flex items-center justify-center cursor-pointer transition-colors shrink-0"
                            >
                              <IoAddOutline className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
                            </button>

                            <button
                              ref={emojiBtnRef}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setIsAttachMenuOpen(false);
                                setIsEmojiPickerOpen((v) => !v);
                              }}
                              title="Emojis"
                              aria-label="Insertar emoji"
                              className="w-7 h-7 sm:w-8 sm:h-8 rounded-full text-slate-500 hover:text-[#164e43] hover:bg-[#ecfdf5] flex items-center justify-center cursor-pointer transition-colors shrink-0"
                            >
                              <svg
                                viewBox="0 0 24 24"
                                className="w-[17px] h-[17px] sm:w-[18px] sm:h-[18px]"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.8"
                              >
                                <circle cx="12" cy="12" r="9" />
                                <path d="M8.5 14.5a4 4 0 0 0 7 0" strokeLinecap="round" />
                                <circle cx="9.2" cy="10" r="1" fill="currentColor" stroke="none" />
                                <circle cx="14.8" cy="10" r="1" fill="currentColor" stroke="none" />
                              </svg>
                            </button>

                            <input
                              type="text"
                              value={replyDraft}
                              onChange={(e) => setReplyDraft(e.target.value)}
                              placeholder={
                                pendingAttachment
                                  ? 'Agrega un texto opcional...'
                                  : 'Escribe un mensaje...'
                              }
                              className="flex-1 min-w-0 h-9 px-2.5 sm:px-3 md:px-1.5 rounded-full md:rounded-none bg-slate-100/80 md:bg-transparent text-sm text-slate-900 placeholder-slate-400 outline-none"
                            />

                            {lastClientMsg && (
                              <button
                                type="button"
                                onClick={() => setIs24hModalOpen(true)}
                                title={`Quedan ${hoursLeft24} horas de ventana activa`}
                                className="inline-flex items-center gap-0.5 sm:gap-1 px-1 sm:px-1.5 py-1 rounded-md text-[11px] sm:text-xs font-semibold text-[#164e43] hover:bg-[#ecfdf5] tabular-nums shrink-0 cursor-pointer"
                              >
                                <span aria-hidden="true">🕒</span>
                                <span>{hoursLeft24}h</span>
                              </button>
                            )}

                            {!pendingAttachment && (
                              <button
                                type="button"
                                onClick={() => void handleStartVoiceRecording()}
                                title="Grabar nota de voz"
                                aria-label="Grabar nota de voz"
                                className="w-7 h-7 sm:w-8 sm:h-8 rounded-full text-slate-500 hover:text-[#164e43] hover:bg-[#ecfdf5] flex items-center justify-center cursor-pointer transition-colors shrink-0"
                              >
                                <IoMicOutline className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
                              </button>
                            )}

                            <button
                              type="submit"
                              disabled={!replyDraft.trim() && !pendingAttachment}
                              aria-label="Enviar mensaje"
                              className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full text-white flex items-center justify-center transition-colors shrink-0 ${
                                replyDraft.trim() || pendingAttachment
                                  ? 'bg-[#164e43] hover:bg-[#123e35] cursor-pointer shadow-2xs'
                                  : 'bg-[#9db2ac] cursor-not-allowed'
                              }`}
                            >
                              <IoSend className="w-4 h-4 ml-0.5" />
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}
                </>
              );
            })()
          ) : showRightConnectionView ? (
            <div className="flex-1 flex flex-col items-center justify-center px-4 py-8 sm:px-8 overflow-y-auto">
              {isQrMode ? (
                <div className="flex flex-col items-center text-center w-full max-w-md mx-auto">
                  <h2 className="text-xl sm:text-2xl font-bold text-slate-950 tracking-tight mb-2">
                    Escanea el código QR
                  </h2>

                  <p className="text-xs sm:text-sm text-slate-500 max-w-sm leading-relaxed mb-5">
                    Abre WhatsApp Business en el teléfono de tu tienda para vincularlo.
                  </p>

                  <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 inline-flex items-center justify-center mb-5 shadow-2xs">
                    {qrImageUrl ? (
                      <img
                        src={qrImageUrl}
                        alt="Código QR para vincular WhatsApp"
                        className="w-52 h-52 sm:w-56 sm:h-56 object-contain select-none"
                      />
                    ) : (
                      <div className="w-52 h-52 sm:w-56 sm:h-56 p-3 flex flex-col justify-between">
                        <div className="flex justify-between">
                          <Skeleton className="w-14 h-14 rounded-lg" />
                          <Skeleton className="w-12 h-12 rounded-md" />
                          <Skeleton className="w-14 h-14 rounded-lg" />
                        </div>
                        <div className="grid grid-cols-4 gap-2 my-auto">
                          <Skeleton className="h-6 rounded" />
                          <Skeleton className="h-6 rounded" />
                          <Skeleton className="h-6 rounded" />
                          <Skeleton className="h-6 rounded" />
                          <Skeleton className="h-6 rounded" />
                          <Skeleton className="h-6 rounded" />
                          <Skeleton className="h-6 rounded" />
                          <Skeleton className="h-6 rounded" />
                        </div>
                        <div className="flex justify-between items-end">
                          <Skeleton className="w-14 h-14 rounded-lg" />
                          <Skeleton className="w-24 h-10 rounded-md" />
                        </div>
                      </div>
                    )}
                  </div>

                  <ol className="text-left text-xs sm:text-sm text-slate-700 space-y-1.5 mb-5 w-full max-w-sm">
                    <li>1. Abre WhatsApp en el teléfono de la tienda.</li>
                    <li>2. Toca Menú o Configuración → Dispositivos vinculados → Vincular un dispositivo.</li>
                    <li>3. Apunta la cámara a este código.</li>
                  </ol>

                  <p className="text-xs text-slate-400 mb-4">
                    Esperando el escaneo... el código se renueva solo.
                  </p>

                  <button
                    type="button"
                    onClick={() => setIsGuideOpen(true)}
                    className="text-xs sm:text-sm font-medium text-[#164e43] hover:underline inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <IoHelpCircleOutline className="w-4 h-4" />
                    <span>Ver guía del chatbot</span>
                  </button>
                </div>
              ) : (
                <div className="w-full max-w-[540px] mx-auto flex flex-col items-center">
                  <div className="w-full mb-3 flex justify-start">
                    <button
                      type="button"
                      onClick={() => setShowConnectionFlow(false)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer transition-colors"
                    >
                      <IoArrowBackOutline className="w-4 h-4" />
                      <span>Volver</span>
                    </button>
                  </div>

                  <h2 className="text-[22px] sm:text-[26px] font-bold text-slate-950 tracking-tight text-center leading-tight">
                    ¿Qué tipo de conexión harás?
                  </h2>

                  <p className="hidden sm:block text-[13.5px] text-slate-500 text-center mt-2 leading-relaxed">
                    Elige cómo quieres conectar tu WhatsApp para empezar a automatizar tus ventas.
                  </p>

                  <div className="w-full mt-5 sm:mt-7 space-y-3">
                    {/* Opción 1: WhatsApp Business actual (Coexistence / QR) */}
                    <button
                      type="button"
                      disabled={connectingNow}
                      onClick={handleRequestLinkWhatsapp}
                      className={`w-full text-left rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 sm:py-4 flex items-center gap-3.5 transition-all cursor-pointer disabled:cursor-wait ${
                        connectingNow
                          ? 'opacity-75'
                          : 'hover:border-[#164e43]/35 hover:bg-[#f0fdf4]/25 active:scale-[0.995]'
                      }`}
                    >
                      <span className="w-10 h-10 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                        <IoPhonePortraitOutline className="w-[19px] h-[19px]" />
                      </span>

                      <span className="flex-1 min-w-0">
                        <span className="block text-[13.5px] sm:text-[14.5px] font-bold text-slate-900 leading-snug">
                          Conectar mi WhatsApp Business actual (Coexistence)
                        </span>
                        <span className="block text-[12px] sm:text-[12.5px] text-slate-500 mt-0.5 leading-snug">
                          {connectingNow
                            ? 'Abriendo conexión...'
                            : 'Usa el número que ya tienes en tu app de WhatsApp Business.'}
                        </span>
                      </span>

                      <span className="shrink-0 ml-1 flex items-center justify-center">
                        {connectingNow ? (
                          <span
                            className="w-5 h-5 border-2 border-slate-200 border-t-[#164e43] rounded-full animate-spin block"
                            aria-hidden="true"
                          />
                        ) : (
                          <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                        )}
                      </span>
                    </button>

                    {/* Opción 2: Nuevo número (Conexión API) — Pronto */}
                    <button
                      type="button"
                      disabled={connectingNow}
                      aria-disabled="true"
                      onClick={() =>
                        notifyAction(
                          '"Activar WhatsApp con un nuevo número (Conexión API)" estará disponible pronto',
                          'pronto'
                        )
                      }
                      className={`w-full text-left rounded-2xl border border-dashed border-slate-200 bg-slate-50/40 hover:bg-slate-50 px-4 py-3.5 sm:py-4 flex items-center gap-3.5 transition-colors cursor-pointer disabled:cursor-not-allowed ${
                        connectingNow ? 'opacity-65' : ''
                      }`}
                    >
                      <span className="w-10 h-10 rounded-xl bg-[#f0fdf4]/80 text-[#164e43]/70 flex items-center justify-center shrink-0">
                        <IoAddCircleOutline className="w-5 h-5" />
                      </span>

                      <span className="flex-1 min-w-0">
                        <span className="block text-[13.5px] sm:text-[14.5px] font-bold text-slate-500 leading-snug">
                          Activar WhatsApp con un nuevo número (Conexión API)
                        </span>
                        <span className="block text-[12px] sm:text-[12.5px] text-slate-400 mt-0.5 leading-snug">
                          Para un número tuyo que aún no tiene WhatsApp activado.
                        </span>
                      </span>

                      <span className="shrink-0 ml-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#f0fdf4] text-[#164e43] border border-emerald-200/80 leading-none">
                        Pronto
                      </span>
                    </button>

                    {/* Bloque informativo de desconexión previa */}
                    <div
                      className={`w-full rounded-2xl border border-slate-200/80 bg-white p-4 text-left space-y-2.5 ${
                        connectingNow ? 'opacity-80' : ''
                      }`}
                    >
                      <p className="text-[12px] sm:text-[12.5px] text-slate-500 leading-relaxed">
                        ¿Tu número ya estaba conectado a otra plataforma? Desconéctalo allá para que la conexión no falle.
                      </p>

                      <button
                        type="button"
                        onClick={() => setIsDisconnectGuideOpen(true)}
                        className="inline-flex items-center gap-1.5 text-[12px] sm:text-[12.5px] font-semibold text-[#164e43] hover:text-[#123e35] hover:underline cursor-pointer transition-colors"
                      >
                        <IoBookOutline className="w-4 h-4 shrink-0" />
                        <span>Guía: cómo desconectar tu WhatsApp</span>
                        <IoOpenOutline className="w-3.5 h-3.5 shrink-0 opacity-85" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-center gap-2.5 text-[11.5px] text-slate-400">
                    <button
                      type="button"
                      onClick={() => {
                        setTermsReadOnly(true);
                        setIsTermsOpen(true);
                      }}
                      className="hover:text-slate-600 underline underline-offset-2 cursor-pointer transition-colors"
                    >
                      Términos de vinculación
                    </button>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => setIsGuideOpen(true)}
                      className="hover:text-slate-600 underline underline-offset-2 cursor-pointer transition-colors"
                    >
                      ¿Cómo funciona?
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : showInbox ? (
            /* Estado vacío derecho conectado: Ilustración verde + "Seleccionar una conversación" (matching image_e4b7c74c) */
            <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-10 text-center overflow-y-auto">
              <SellerAdvisorSvg className="w-44 h-44 sm:w-48 sm:h-48 mb-1" />

              <h1 className="text-xl sm:text-[23px] font-bold text-slate-950 tracking-tight">
                Seleccionar una conversación
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1.5 max-w-[340px] leading-relaxed">
                Elige un chat de la lista para ver los mensajes y responder a tus clientes
              </p>

              <div className="mt-7 inline-flex items-center gap-2 text-xs text-slate-500">
                <IoChatbubbleEllipsesOutline className="w-4 h-4 text-[#164e43]" />
                <span>Los mensajes del chat aparecerán aquí</span>
              </div>

              {conversations.length === 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 mt-7">
                  <button
                    type="button"
                    onClick={() => onNavigateToProducts?.()}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-[#f0fdf4] hover:border-emerald-200 text-slate-800 text-xs sm:text-[13px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer shadow-2xs"
                  >
                    <IoCubeOutline className="w-4 h-4 text-slate-700" />
                    <span>Añadir productos</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsSellerConfigOpen(true)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-[#f0fdf4] hover:border-emerald-200 text-slate-800 text-xs sm:text-[13px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer shadow-2xs"
                  >
                    <IoSettingsOutline className="w-4 h-4 text-slate-700" />
                    <span>Configurar vendedor</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* Estado vacío derecho sin conectar: Ilustración verde + Conversaciones + 2 botones */
            <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-10 text-center overflow-y-auto">
              <SellerAdvisorSvg className="w-44 h-44 sm:w-48 sm:h-48 mb-1" />

              <h1 className="text-xl sm:text-[24px] font-bold text-slate-950 tracking-tight">
                Conversaciones
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1.5 max-w-[330px] leading-relaxed">
                En este apartado verás las conversaciones que tienes con tus clientes
              </p>

              <p className="text-xs font-medium text-slate-400 mt-7 mb-3">
                Termina de configurar tu vendedor
              </p>

              <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={() => onNavigateToProducts?.()}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-[#f0fdf4] hover:border-emerald-200 text-slate-800 text-xs sm:text-[13px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer shadow-2xs"
                >
                  <IoCubeOutline className="w-4 h-4 text-slate-700" />
                  <span>Añadir productos</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsSellerConfigOpen(true)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-[#f0fdf4] hover:border-emerald-200 text-slate-800 text-xs sm:text-[13px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer shadow-2xs"
                >
                  <IoSettingsOutline className="w-4 h-4 text-slate-700" />
                  <span>Configurar vendedor</span>
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
      )}

      {/* =================================================================
          MODAL: CONFIGURACIÓN DEL VENDEDOR
         ================================================================= */}
      <SellerConfigModal
        isOpen={isSellerConfigOpen}
        onClose={() => setIsSellerConfigOpen(false)}
        configState={sellerConfigState}
        onUpdateConfigState={(updater) => void handleUpdateSellerConfig(updater)}
        pausedConversationsCount={pausedConversations.length}
        reactivatingAll={reactivatingPausedAll}
        onReactivatePausedConversations={() => void handleReactivatePausedConversations()}
        excludedPhones={excludedPhones}
        onOpenExcludedModal={() => setIsExcludedModalOpen(true)}
        onRemoveExcludedPhone={(phone) => void handleRemoveExcludedPhone(phone)}
        onNavigateToAgentSection={onNavigateToAgentSection}
      />

      {/* =================================================================
          MODAL GUÍA DEL CHATBOT (Portal en document.body por encima de todo)
         ================================================================= */}
      {isGuideOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="chatbot-guide-title"
            onClick={() => setIsGuideOpen(false)}
            className="fixed inset-0 z-[125] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl max-w-[480px] w-full max-h-[90dvh] overflow-y-auto shadow-2xl border border-slate-200 text-slate-700 my-auto"
            >
              {/* Cabecera */}
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-[#edf7f1] text-[#1e5144] flex items-center justify-center shrink-0">
                    <IoLogoWhatsapp className="w-5 h-5" />
                  </span>
                  <h3 id="chatbot-guide-title" className="text-lg font-bold text-slate-900 leading-tight">
                    ¿Cómo funciona?
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsGuideOpen(false)}
                  aria-label="Cerrar guía"
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors"
                >
                  <IoCloseOutline className="w-6 h-6" />
                </button>
              </div>

              <div className="p-4 sm:p-5 space-y-3.5">
                {/* 1. Info real */}
                <div className="rounded-xl border border-slate-200 bg-[#f8fafc] p-3.5 flex items-start gap-3.5">
                  <svg viewBox="0 0 44 44" className="w-10 h-10 shrink-0 mt-0.5" fill="none" aria-hidden="true">
                    <rect width="44" height="44" rx="11" fill="#EDF7F1" />
                    <path
                      d="M12 18.5L14 13H30L32 18.5H12Z"
                      fill="#1E5144"
                      fillOpacity="0.16"
                      stroke="#1E5144"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                    />
                    <path d="M14 18.5V31C14 31.8 14.7 32.5 15.5 32.5H28.5C29.3 32.5 30 31.8 30 31V18.5" stroke="#1E5144" strokeWidth="1.8" strokeLinecap="round" />
                    <rect x="19" y="24" width="6" height="8.5" rx="1.2" fill="#1E5144" fillOpacity="0.22" stroke="#1E5144" strokeWidth="1.6" />
                    <circle cx="33" cy="13" r="5" fill="#1E5144" />
                    <path d="M31 13L32.4 14.4L35 11.8" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm sm:text-[15px] font-bold text-slate-900">Usa tu catálogo real</p>
                    <p className="text-sm text-slate-600 leading-relaxed mt-1">
                      Responde con tus productos, opciones, horarios y campos del checkout. Entiende texto, audios e imágenes y guarda pedidos en curso por 24 h.
                    </p>
                  </div>
                </div>

                {/* 2. Estados */}
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
                  <p className="text-sm sm:text-[15px] font-bold text-slate-900 px-0.5">¿Quién responde?</p>
                  <div className="space-y-2">
                    <div className="flex items-start sm:items-center gap-2.5 rounded-lg bg-sky-50/70 px-3 py-2">
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#e0f2fe] text-[#0369a1] text-xs font-bold uppercase shrink-0 mt-0.5 sm:mt-0">
                        IA
                      </span>
                      <p className="text-sm text-slate-700 leading-snug">
                        El bot atiende, arma el pedido y lo crea tras confirmar con "sí".
                      </p>
                    </div>
                    <div className="flex items-start sm:items-center gap-2.5 rounded-lg bg-amber-50/70 px-3 py-2">
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#fef3c7] text-[#b45309] text-xs font-bold uppercase shrink-0 mt-0.5 sm:mt-0">
                        PERSONAL
                      </span>
                      <p className="text-sm text-slate-700 leading-snug">
                        Respondes tú (al escribir, tocar <strong>Atender yo</strong> o si el bot deriva).
                      </p>
                    </div>
                    <div className="flex items-start sm:items-center gap-2.5 rounded-lg bg-emerald-50/70 px-3 py-2">
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#bbf7d0] text-[#15803d] text-xs font-bold uppercase shrink-0 mt-0.5 sm:mt-0">
                        COMPLETADO
                      </span>
                      <p className="text-sm text-slate-700 leading-snug">
                        Chat cerrado. Vuelve a IA si el cliente escribe de nuevo.
                      </p>
                    </div>
                  </div>
                </div>

                {/* 3. Avisos */}
                <div className="rounded-xl border border-slate-200 bg-[#f8fafc] p-3.5 flex items-start gap-3.5">
                  <svg viewBox="0 0 44 44" className="w-10 h-10 shrink-0 mt-0.5" fill="none" aria-hidden="true">
                    <rect width="44" height="44" rx="11" fill="#E0F2FE" />
                    <path
                      d="M22 12C18.1 12 15 15.1 15 19V24.5L12.5 27.5H31.5L29 24.5V19C29 15.1 25.9 12 22 12Z"
                      fill="#0369A1"
                      fillOpacity="0.16"
                      stroke="#0369A1"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                    />
                    <path d="M19.3 27.5C19.6 29.1 20.7 30.2 22 30.2C23.3 30.2 24.4 29.1 24.7 27.5" stroke="#0369A1" strokeWidth="1.8" strokeLinecap="round" />
                    <circle cx="30" cy="14" r="4" fill="#15803D" />
                  </svg>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm sm:text-[15px] font-bold text-slate-900">Avisos automáticos</p>
                    <p className="text-sm text-slate-600 leading-relaxed mt-1">
                      Notifica por WhatsApp al confirmar, cobrar, enviar, entregar o cancelar un pedido.
                    </p>
                  </div>
                </div>
              </div>

              <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 rounded-b-2xl flex justify-end">
                <button
                  type="button"
                  onClick={() => setIsGuideOpen(false)}
                  className="w-full sm:w-auto px-6 py-2.5 bg-[#1e5144] hover:bg-[#163d33] text-white text-sm font-semibold rounded-lg cursor-pointer transition-colors"
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* =================================================================
          MODAL TÉRMINOS Y CONDICIONES DE VINCULACIÓN QR (NO OFICIAL DE META)
         ================================================================= */}
      {isTermsOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="chatbot-terms-title"
            onClick={() => setIsTermsOpen(false)}
            className="fixed inset-0 z-[125] bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl max-w-[390px] w-full max-h-[90dvh] overflow-y-auto shadow-2xl border border-slate-200 text-slate-700 my-auto"
            >
              {/* Cabecera */}
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                    <IoShieldCheckmarkOutline className="w-4 h-4" />
                  </span>
                  <h3 id="chatbot-terms-title" className="text-[13px] font-bold text-slate-900 leading-tight">
                    Términos de vinculación por QR
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsTermsOpen(false)}
                  aria-label="Cerrar términos y condiciones"
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>

              {/* Contenido */}
              <div className="px-4 py-3 space-y-2.5">
                <p className="text-[11px] text-slate-500 leading-snug">
                  Antes de vincular tu WhatsApp, ten en cuenta:
                </p>

                <ol className="divide-y divide-slate-100 text-[11px] text-slate-600 leading-snug">
                  <li className="pb-1.5">
                    <strong className="text-slate-800 font-semibold">1. Conexión por QR (no oficial de Meta):</strong>{' '}
                    Vincula tu número como dispositivo conectado y no usa la API oficial de WhatsApp Business.
                  </li>
                  <li className="py-1.5">
                    <strong className="text-slate-800 font-semibold">2. Riesgo de bloqueo:</strong>{' '}
                    WhatsApp puede restringir líneas si detecta spam, envíos masivos o reportes. Úsalo solo para atender clientes.
                  </li>
                  <li className="py-1.5">
                    <strong className="text-slate-800 font-semibold">3. Continuidad:</strong>{' '}
                    Si cierras sesión en tu teléfono, el bot dejará de responder hasta volver a escanear el QR.
                  </li>
                  <li className="pt-1.5">
                    <strong className="text-slate-800 font-semibold">4. Responsabilidad:</strong>{' '}
                    Precios, stock y pedidos son responsabilidad de tu tienda; LIDINI ofrece la herramienta gratuita sin garantía frente a cambios de WhatsApp/Meta.
                  </li>
                </ol>

                {!termsReadOnly && (
                  <label className="flex items-center gap-2 pt-2 border-t border-slate-100 cursor-pointer select-none min-h-[40px]">
                    <input
                      type="checkbox"
                      checked={termsCheckbox}
                      onChange={(e) => setTermsCheckbox(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-[#1d4e3e] focus:ring-[#1d4e3e] accent-[#1d4e3e] cursor-pointer shrink-0"
                    />
                    <span className="text-[11px] text-slate-800 leading-tight">
                      Acepto los términos de vinculación por código QR.
                    </span>
                  </label>
                )}
              </div>

              {/* Acciones */}
              <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/70 rounded-b-2xl flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                {termsReadOnly ? (
                  <button
                    type="button"
                    onClick={() => setIsTermsOpen(false)}
                    className="w-full sm:w-auto px-4 py-1.5 bg-[#1e5144] hover:bg-[#163d33] text-white text-xs font-semibold rounded-lg cursor-pointer transition-colors whitespace-nowrap"
                  >
                    Entendido
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setIsTermsOpen(false)}
                      className="w-full sm:w-auto px-3.5 py-1.5 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer transition-colors whitespace-nowrap"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={!termsCheckbox}
                      onClick={handleAcceptTermsAndConnect}
                      className="w-full sm:w-auto px-4 py-1.5 bg-[#1d4e3e] hover:bg-[#163d33] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg cursor-pointer transition-colors whitespace-nowrap"
                    >
                      Aceptar y vincular
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* =================================================================
          PANEL LATERAL NÚMEROS EXCLUIDOS DEL BOT
         ================================================================= */}
      {isExcludedModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="chatbot-excluded-title"
            onClick={() => setIsExcludedModalOpen(false)}
            className="fixed inset-0 z-[125] overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end animate-fade-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col justify-between overflow-y-auto overflow-x-hidden text-slate-700"
            >
              {/* Header */}
              <div className="p-4 sm:p-6 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-20 shrink-0">
                <h2 id="chatbot-excluded-title" className="text-lg md:text-xl font-bold text-slate-900">
                  Números sin bot
                </h2>
                <button
                  type="button"
                  onClick={() => setIsExcludedModalOpen(false)}
                  aria-label="Cerrar"
                  className="text-slate-400 hover:text-slate-700 cursor-pointer p-1 rounded-md hover:bg-slate-100 transition-colors"
                >
                  <IoCloseOutline className="w-6 h-6" />
                </button>
              </div>

              {/* Body */}
              <div className="p-4 sm:p-6 space-y-5 flex-1">
                {/* Agregar número */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleAddExcludedPhone();
                  }}
                  className="flex items-center gap-2.5"
                >
                  <input
                    type="tel"
                    value={excludedPhoneInput}
                    onChange={(e) => setExcludedPhoneInput(e.target.value)}
                    placeholder="+51 987 654 321"
                    className="flex-1 min-w-0 px-3.5 py-2.5 bg-white rounded-md border border-slate-300 focus:border-[#1b4d3e] text-sm text-slate-900 placeholder-slate-400 outline-none shadow-2xs transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={savingExcludedPhones || !excludedPhoneInput.trim()}
                    className="px-4 py-2.5 bg-[#1b4d3e] hover:bg-[#164034] disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold text-sm rounded-md inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap"
                  >
                    <IoAddOutline className="w-4 h-4 stroke-[2.5]" />
                    <span>Agregar</span>
                  </button>
                </form>

                {/* Acceso rápido al chat actual */}
                {selectedConversation && selectedConvExcludablePhone && !isSelectedConvExcluded && (
                  <button
                    type="button"
                    disabled={savingExcludedPhones}
                    onClick={() => void handleAddExcludedPhone(selectedConvExcludablePhone)}
                    className="w-full text-left px-3.5 py-2.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-sm text-slate-800 flex items-center justify-between gap-3 cursor-pointer transition-colors disabled:opacity-50"
                  >
                    <span className="truncate font-medium tabular-nums">+{selectedConvExcludablePhone}</span>
                    <span className="text-[#1b4d3e] font-bold shrink-0">+ Excluir</span>
                  </button>
                )}

                {/* Lista */}
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  {excludedPhones.length === 0 ? (
                    <div className="py-10 px-4 text-center text-sm text-slate-400">
                      Sin números excluidos
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {excludedPhones.map((phone) => (
                        <li
                          key={phone}
                          className="px-4 py-3 flex items-center justify-between gap-3 bg-white hover:bg-slate-50/70 transition-colors"
                        >
                          <span className="text-sm sm:text-base font-medium text-slate-800 tabular-nums">
                            +{phone}
                          </span>
                          <button
                            type="button"
                            disabled={savingExcludedPhones}
                            onClick={() => void handleRemoveExcludedPhone(phone)}
                            aria-label={`Quitar +${phone}`}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 cursor-pointer transition-colors disabled:opacity-45"
                          >
                            <IoTrashOutline className="w-5 h-5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Footer */}
              <div className="p-4 sm:p-6 border-t border-slate-100 bg-white sticky bottom-0 z-20 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsExcludedModalOpen(false)}
                  className="w-full py-3 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold text-sm rounded-md transition-colors shadow-sm cursor-pointer"
                >
                  Listo
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* =================================================================
          VISOR DE IMÁGENES EN PANTALLA COMPLETA
         ================================================================= */}
      {lightboxImageUrl &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => setLightboxImageUrl(null)}
            className="fixed inset-0 z-[150] bg-black/85 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => setLightboxImageUrl(null)}
              aria-label="Cerrar imagen"
              className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer transition-colors"
            >
              <IoCloseOutline className="w-6 h-6" />
            </button>
            {resolvedLightboxUrl || !isPrivateMediaUrl(lightboxImageUrl) ? (
              <img
                src={resolvedLightboxUrl || lightboxImageUrl}
                alt="Vista ampliada"
                onClick={(e) => e.stopPropagation()}
                className="max-w-full max-h-[90dvh] object-contain rounded-lg shadow-2xl"
              />
            ) : (
              <div className="text-sm text-white/80">
                {lightboxStatus === 'expired'
                  ? 'Archivo expirado, consúltalo en tu WhatsApp'
                  : lightboxStatus === 'error'
                    ? 'No se pudo cargar la imagen'
                    : 'Cargando imagen...'}
              </div>
            )}
          </div>,
          document.body
        )}

      {/* =================================================================
          MODAL GUÍA: CÓMO DESCONECTAR TU WHATSAPP
         ================================================================= */}
      {isDisconnectGuideOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="disconnect-guide-title"
            onClick={() => setIsDisconnectGuideOpen(false)}
            className="fixed inset-0 z-[125] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl max-w-[460px] w-full max-h-[90dvh] overflow-y-auto shadow-2xl border border-slate-200 text-slate-700 my-auto"
            >
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                    <IoBookOutline className="w-4 h-4" />
                  </span>
                  <h3 id="disconnect-guide-title" className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
                    Cómo desconectar tu WhatsApp
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsDisconnectGuideOpen(false)}
                  aria-label="Cerrar guía de desconexión"
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors"
                >
                  <IoCloseOutline className="w-6 h-6" />
                </button>
              </div>

              <div className="p-4 sm:p-5 space-y-3.5">
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Si tu número estuvo conectado anteriormente a otra herramienta o sesión web, cierra esa vinculación primero para evitar errores:
                </p>

                <ol className="space-y-2.5 text-xs sm:text-sm text-slate-700">
                  <li className="rounded-xl border border-slate-200/80 bg-[#f8fafc] p-3 leading-relaxed">
                    <span className="font-bold text-slate-900">1. Dispositivos vinculados:</span>{' '}
                    Abre WhatsApp o WhatsApp Business en tu celular, entra a <strong>Ajustes / Menú → Dispositivos vinculados</strong> y cierra cualquier sesión anterior que no reconozcas.
                  </li>
                  <li className="rounded-xl border border-slate-200/80 bg-[#f8fafc] p-3 leading-relaxed">
                    <span className="font-bold text-slate-900">2. Si usabas otra plataforma API:</span>{' '}
                    Desvincula el número desde el panel de ese proveedor o desde Meta Business Manager antes de iniciar aquí.
                  </li>
                  <li className="rounded-xl border border-slate-200/80 bg-[#f8fafc] p-3 leading-relaxed">
                    <span className="font-bold text-slate-900">3. Vuelve a conectar:</span>{' '}
                    Regresa a esta pantalla y toca <strong>Conectar mi WhatsApp Business actual</strong> para escanear el código QR.
                  </li>
                </ol>
              </div>

              <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 rounded-b-2xl flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsDisconnectGuideOpen(false)}
                  className="w-full sm:w-auto px-5 py-2 bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-semibold rounded-lg cursor-pointer transition-colors"
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* =================================================================
          DRAWERS, SHEETS & MODALES DE CONVERSACIÓN
         ================================================================= */}
      <ContactDetailsDrawer
        isOpen={isContactDrawerOpen}
        onClose={() => setIsContactDrawerOpen(false)}
        conversation={selectedConversation}
        orders={orders}
        customers={customers}
        allTags={inboxTags}
        onToggleTag={(convId, tagId) => handleToggleConversationTag(convId, tagId)}
        onCreateAndAttachTag={(convId, label) => handleCreateAndAttachTag(convId, label)}
        onSaveContactFields={handleSaveContactFields}
      />

      <ConversationOrderDrawer
        isOpen={isOrderDrawerOpen}
        onClose={() => setIsOrderDrawerOpen(false)}
        conversation={selectedConversation}
        settings={settings}
        products={products}
        onCreateOrder={onCreateOrder}
        onOrderCreatedSuccess={async () => {
          if (selectedConversation) {
            applyConversationPatch(selectedConversation.id, { isSale: true });
            await updateConversationMetadataApi(
              selectedConversation.id,
              { isSale: true },
              storeSlug,
              storeId
            );
          }
          onOrderCreated?.();
        }}
      />

      {selectedConversation && (
        <>
          <MobileThreadMoreSheet
            isOpen={isMobileMoreOpen}
            onClose={() => setIsMobileMoreOpen(false)}
            conversation={selectedConversation}
            title={formatCustomerDisplayTitle(selectedConversation)}
            subtitle={
              selectedConversation.customerName
                ? `@${selectedConversation.customerName.toLowerCase().replace(/\s+/g, '')}`
                : formatCustomerSubtitle(selectedConversation)
            }
            allTags={inboxTags}
            isExcluded={isSelectedConvExcluded}
            onToggleSale={() => void handleToggleSale(selectedConversation)}
            onMarkUnattended={() => void handleMarkAsUnattended(selectedConversation)}
            onToggleNeverReply={() => {
              if (isSelectedConvExcluded && selectedConvExcludablePhone) {
                void handleRemoveExcludedPhone(selectedConvExcludablePhone);
              } else if (selectedConvExcludablePhone) {
                void handleAddExcludedPhone(selectedConvExcludablePhone);
              } else {
                setIsExcludedModalOpen(true);
              }
            }}
            onOpenNewOrder={() => setIsOrderDrawerOpen(true)}
            onToggleTag={(convId, tagId) => void handleToggleConversationTag(convId, tagId)}
            onCopyLink={() => void handleCopyConversationLink(selectedConversation)}
            onAnalyzeWithMaya={() => void handleAnalyzeWithMaya(selectedConversation)}
            onOpenContactDrawer={() => setIsContactDrawerOpen(true)}
            onToggleComplete={() => {
              if (selectedConversation.completed) void handleReopen(selectedConversation);
              else void handleComplete(selectedConversation);
            }}
          />

          <PauseStatusSheet
            isOpen={isPauseSheetOpen}
            onClose={() => setIsPauseSheetOpen(false)}
            conversation={selectedConversation}
            title={formatCustomerDisplayTitle(selectedConversation)}
            subtitle={
              selectedConversation.customerName
                ? `@${selectedConversation.customerName.toLowerCase().replace(/\s+/g, '')}`
                : formatCustomerSubtitle(selectedConversation)
            }
            phoneDigits={String(
              selectedConversation.realPhone || selectedConversation.customerPhone || ''
            )
              .split('@')[0]
              .split(':')[0]
              .replace(/\D/g, '')}
            ordersCount={
              orders.filter((o) => {
                const od = String(o.customerPhone || '').replace(/\D/g, '');
                const cd = String(
                  selectedConversation.realPhone || selectedConversation.customerPhone || ''
                )
                  .split('@')[0]
                  .split(':')[0]
                  .replace(/\D/g, '');
                return od.length >= 7 && cd.length >= 7 && od.slice(-9) === cd.slice(-9);
              }).length
            }
            onReactivate={() => void handleSwitchMode(selectedConversation, 'IA')}
            onOpenContactDrawer={() => setIsContactDrawerOpen(true)}
          />
        </>
      )}

      <AnalyzeChatModal
        isOpen={isAnalyzeModalOpen}
        onClose={() => setIsAnalyzeModalOpen(false)}
        loading={analyzingChat}
        result={analysisResult}
        error={analysisError}
        onUseSuggestedReply={(reply) => setReplyDraft(reply)}
      />

      <Window24hInfoModal
        isOpen={is24hModalOpen}
        onClose={() => setIs24hModalOpen(false)}
        onEnableQrOverride={() => {
          if (selectedConversation) {
            setOverride24hByConv((prev) => ({ ...prev, [selectedConversation.id]: true }));
          }
        }}
      />
    </div>
  );
};

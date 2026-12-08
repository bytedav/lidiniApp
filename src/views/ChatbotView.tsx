import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import QRCode from 'qrcode';
import { playNotificationSound } from '../utils/notificationSound';
import { runMetaEmbeddedSignupFlow } from '../utils/metaEmbeddedSignup';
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
import { ChatbotSplitSkeleton, Skeleton } from '../components/Skeleton';
import { TypingDotsBubble } from '../components/TypingDotsBubble';
import { VideoPlayerBox } from '../components/MediaPlayers';
import { useLiveSync } from '../hooks/useLiveSync';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Checkbox } from '../components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import { Input } from '../components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover';
import { Spinner } from '../components/ui/spinner';
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '../components/ui/sheet';
import { Switch } from '../components/ui/switch';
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
  completeMetaEmbeddedSignupApi,
  connectChatbotWhatsapp,
  createChatbotTagApi,
  deleteChatbotTagApi,
  disconnectChatbotWhatsapp,
  fetchChatbotStatus,
  fetchConversationMessages,
  fetchMetaCloudStatusApi,
  markConversationRead,
  markConversationUnread,
  type MetaCloudStatusDTO,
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
import { resolveStorePermissions } from '../utils/rolePermissions';
import {
  type ConversationRoutePanel,
  pathFromState,
} from '../routing/dashboardRoutes';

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
  routeConversationId?: string | null;
  routeConversationPanel?: ConversationRoutePanel | null;
  onRouteConversationChange?: (
    convId: string | null,
    panel?: ConversationRoutePanel | null,
    mode?: 'push' | 'replace'
  ) => void;
  channelSection?: string | null;
  onChannelSectionChange?: (section: string | null, mode?: 'push' | 'replace') => void;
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
    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-xs leading-snug max-w-[16.25rem] ${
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
          className="max-w-[8.75rem] max-h-[8.75rem] object-contain select-none"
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
            className="max-w-60 sm:max-w-[17.5rem] max-h-[17.5rem] object-cover rounded-lg"
          />
        </button>
      </div>
    );
  }

  if (msg.mediaType === 'video') {
    return (
      <div className={msg.text ? 'mb-2' : ''}>
        <VideoPlayerBox
          src={resolvedUrl}
          preload="metadata"
          className="max-w-60 sm:max-w-[18.75rem]"
          mediaClassName="max-h-[17.5rem]"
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

const renderDeliveryTickStatic = (status: string) => {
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

const ChatbotMessageRow = React.memo<{
  msg: ChatbotMessageDTO;
  showDateSep: boolean;
  onOpenLightbox: (url: string) => void;
}>(({ msg, showDateSep, onOpenLightbox }) => {
  const hasText = Boolean(msg.text && msg.text.trim());
  const isClient = msg.sender === 'client';

  return (
    <>
      {showDateSep && (
        <div className="flex justify-center py-1">
          <span className="px-2.5 py-0.5 rounded-full bg-slate-200/80 text-slate-600 text-xs md:text-[0.6875rem] font-semibold uppercase tracking-wide">
            {formatDateSeparatorLabel(msg.createdAt)}
          </span>
        </div>
      )}

      {isClient ? (
        <div className="flex justify-start">
          <div className="bg-white border border-slate-200/80 rounded-2xl px-3 py-1.5 shadow-2xs max-w-[85%] sm:max-w-[72%]">
            {msg.mediaUrl && msg.mediaType && (
              <ChatbotMessageMedia msg={msg} isDarkBubble={false} onOpenLightbox={onOpenLightbox} />
            )}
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
            <div className="text-xs md:text-[0.65625rem] text-slate-400 text-right mt-0.5 tabular-nums">
              {formatTime12h(msg.createdAt)}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-end">
          <div className="text-xs md:text-[0.6875rem] font-medium text-slate-500 flex items-center gap-1 mb-0.5 px-1">
            <span aria-hidden="true">{msg.sender === 'bot' ? '🤖' : '🏪'}</span>
            <span>{msg.sender === 'bot' ? 'Bot' : 'Tú'}</span>
          </div>
          <div className="bg-[#164e43] text-white rounded-2xl px-3 py-1.5 shadow-2xs max-w-[85%] sm:max-w-[72%]">
            {msg.mediaUrl && msg.mediaType && (
              <ChatbotMessageMedia msg={msg} isDarkBubble={true} onOpenLightbox={onOpenLightbox} />
            )}
            {hasText && (
              <p className="text-sm text-white whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                {msg.text}
              </p>
            )}
            <div className="text-xs md:text-[0.65625rem] text-emerald-100/80 text-right mt-0.5 flex items-center justify-end gap-1 tabular-nums">
              <span>{formatTime12h(msg.createdAt)}</span>
              {renderDeliveryTickStatic(msg.deliveryStatus)}
            </div>
          </div>
        </div>
      )}
    </>
  );
});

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
      <Badge variant="success" appearance="light" size="xs" className="uppercase tracking-wide shrink-0">
        COMPLETADO
      </Badge>
    );
  }
  if (mode === 'IA') {
    return (
      <Badge variant="info" appearance="light" size="xs" className="uppercase tracking-wide shrink-0">
        IA
      </Badge>
    );
  }
  return (
    <Badge variant="warning" appearance="light" size="xs" className="uppercase tracking-wide shrink-0">
      PERSONAL
    </Badge>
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
  const res = await fetchChatbotStatus(storeSlug, storeId, { messagesLimit: 1 });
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
  routeConversationId,
  routeConversationPanel,
  onRouteConversationChange,
  channelSection,
  onChannelSectionChange,
}) => {
  const {
    canManageWhatsappChannel,
    canConfigureSellerAgent,
    canManageGlobalTags,
    canManageCatalog,
  } = resolveStorePermissions(settings);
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
  const [metaCloudStatus, setMetaCloudStatus] = useState<MetaCloudStatusDTO | null>(null);
  const pendingConnectModeRef = useRef<'auto' | 'evolution'>('auto');
  const [storeTags, setStoreTags] = useState<ChatbotTagDTO[]>(
    () => cachedChatbot?.storeTags ?? []
  );

  const inboxTags: InboxTagItem[] = useMemo(
    () => storeTags.map((t) => ({ id: t.id, label: t.name, color: t.color })),
    [storeTags]
  );

  const inboxTagMap = useMemo(() => {
    const map = new Map<string, InboxTagItem>();
    for (const t of inboxTags) map.set(t.id, t);
    return map;
  }, [inboxTags]);

  const normalizeClientResumeMode = useCallback((raw?: string | null, fallback = DEFAULT_SELLER_CONFIG.rules.manualResumeMode) => {
    const clean = String(raw || '').trim();
    if (!clean) return fallback;
    const lower = clean.toLowerCase();
    if (lower.includes('15 min')) return 'Después de 15 minutos';
    if (lower.includes('30 min')) return 'Después de 30 minutos';
    if (lower.includes('1 hora') || lower.includes('2 horas') || lower.includes('24 horas')) {
      return 'Después de 1 hora';
    }
    if (lower.includes('manual')) return 'Cuando quites la pausa manualmente';
    return fallback;
  }, []);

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
        manualResumeMode: normalizeClientResumeMode(
          config?.rules?.manualResumeMode,
          DEFAULT_SELLER_CONFIG.rules.manualResumeMode
        ),
        handoffResumeMode: normalizeClientResumeMode(
          config?.rules?.handoffResumeMode,
          DEFAULT_SELLER_CONFIG.rules.handoffResumeMode
        ),
        cellReplyResumeMode: normalizeClientResumeMode(
          config?.rules?.cellReplyResumeMode,
          DEFAULT_SELLER_CONFIG.rules.cellReplyResumeMode
        ),
        historyResumeMode: normalizeClientResumeMode(
          config?.rules?.historyResumeMode,
          DEFAULT_SELLER_CONFIG.rules.historyResumeMode
        ),
      },
    }),
    [config, normalizeClientResumeMode]
  );

  const sellerConfigRef = useRef<SellerConfigState>(sellerConfigState);
  sellerConfigRef.current = sellerConfigState;
  const sellerConfigQueueRef = useRef<Promise<void>>(Promise.resolve());
  const sellerConfigWriteSeqRef = useRef<number>(0);
  const sellerConfigPendingWritesRef = useRef<number>(0);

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

  const { orderPhoneSet, orderCountByPhone } = useMemo(() => {
    const set = new Set<string>();
    const counts = new Map<string, number>();
    for (const o of orders) {
      const digits = String(o.customerPhone || '').replace(/\D/g, '');
      if (digits.length >= 7) {
        const tail = digits.slice(-9);
        set.add(tail);
        counts.set(tail, (counts.get(tail) || 0) + 1);
      }
    }
    return { orderPhoneSet: set, orderCountByPhone: counts };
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

  const [selectedConvId, setSelectedConvId] = useState<string | null>(routeConversationId ?? null);
  const [replyDraft, setReplyDraft] = useState('');
  const [sseConnected, setSseConnected] = useState(false);
  const [typingByConvId, setTypingByConvId] = useState<Record<string, number>>({});

  const [qrImageUrl, setQrImageUrl] = useState<string>('');
  const [connectingNow, setConnectingNow] = useState(false);

  // Modals, drawers, menus & media viewer
  const normalizedChannelSection = (channelSection || '').trim().toLowerCase() || null;
  const [isGuideOpen, setIsGuideOpen] = useState(
    () => viewMode === 'canal-whatsapp' && normalizedChannelSection === 'guia'
  );
  const [isDisconnectGuideOpen, setIsDisconnectGuideOpen] = useState(
    () => viewMode === 'canal-whatsapp' && normalizedChannelSection === 'guia-desconexion'
  );
  const [isTermsOpen, setIsTermsOpen] = useState(
    () => viewMode === 'canal-whatsapp' && normalizedChannelSection === 'terminos'
  );
  const [isExcludedModalOpen, setIsExcludedModalOpen] = useState(false);
  const [isSellerConfigOpen, setIsSellerConfigOpen] = useState(false);
  const [reactivatingPausedAll, setReactivatingPausedAll] = useState(false);
  const [isTagMenuOpen, setIsTagMenuOpen] = useState(false);
  const [isTempMenuOpen, setIsTempMenuOpen] = useState(false);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const { url: resolvedLightboxUrl, status: lightboxStatus } = usePrivateMediaStatus(lightboxImageUrl);
  const [excludedPhoneInput, setExcludedPhoneInput] = useState('');
  const [savingExcludedPhones, setSavingExcludedPhones] = useState(false);
  const [termsReadOnly, setTermsReadOnly] = useState(
    () => viewMode === 'canal-whatsapp' && normalizedChannelSection === 'terminos'
  );
  const [termsCheckbox, setTermsCheckbox] = useState(false);

  const onChannelSectionChangeRef = useRef(onChannelSectionChange);
  onChannelSectionChangeRef.current = onChannelSectionChange;

  useEffect(() => {
    if (viewMode !== 'canal-whatsapp') return;
    if (normalizedChannelSection === 'guia') {
      setIsGuideOpen(true);
      setIsDisconnectGuideOpen(false);
      setIsTermsOpen(false);
    } else if (normalizedChannelSection === 'guia-desconexion') {
      setIsDisconnectGuideOpen(true);
      setIsGuideOpen(false);
      setIsTermsOpen(false);
    } else if (normalizedChannelSection === 'terminos') {
      setTermsReadOnly(true);
      setIsTermsOpen(true);
      setIsGuideOpen(false);
      setIsDisconnectGuideOpen(false);
    } else if (normalizedChannelSection === null) {
      setIsGuideOpen(false);
      setIsDisconnectGuideOpen(false);
      setIsTermsOpen(false);
    }
  }, [viewMode, normalizedChannelSection]);

  // New conversation view drawers, popovers & sheets
  const [isDesktopMoreOpen, setIsDesktopMoreOpen] = useState(false);
  const [isMobileMoreOpen, setIsMobileMoreOpen] = useState(false);
  const [isContactDrawerOpen, setIsContactDrawerOpen] = useState(
    routeConversationPanel === 'contacto'
  );
  const [isOrderDrawerOpen, setIsOrderDrawerOpen] = useState(
    routeConversationPanel === 'pedido'
  );
  const [isPauseSheetOpen, setIsPauseSheetOpen] = useState(false);
  const [isAttachMenuOpen, setIsAttachMenuOpen] = useState(false);
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState(false);
  const desktopMoreBtnRef = useRef<HTMLButtonElement | null>(null);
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

  const convListParentRef = useRef<HTMLDivElement | null>(null);
  const convRowVirtualizer = useVirtualizer({
    count: displayedConversations.length,
    getScrollElement: () => convListParentRef.current,
    estimateSize: () => 62,
    overscan: 8,
    getItemKey: (index) => displayedConversations[index]?.id ?? index,
  });

  const handleOpenLightbox = useCallback((url: string) => {
    setLightboxImageUrl(url || null);
  }, []);

  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesInnerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const scrollRafRef = useRef<number | null>(null);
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
      if ((conv.messages?.length || 0) === 0 && !conv.lastMessagePreview) {
        loadedFullMessagesRef.current.add(conv.id);
        return;
      }
      loadedFullMessagesRef.current.add(conv.id);
      const res = await fetchConversationMessages(conv.id, storeSlug, storeId, 120);
      if (!res?.success) {
        loadedFullMessagesRef.current.delete(conv.id);
        return;
      }
      if (Array.isArray(res.messages) && res.messages.length > 0) {
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== conv.id) return c;
            const seenIds = new Set(res.messages!.map((m) => m.id));
            const extraFromLive = c.messages.filter((m) => !seenIds.has(m.id));
            const merged = [...res.messages!, ...extraFromLive].sort(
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
      const res = await fetchChatbotStatus(storeSlug, storeId, { messagesLimit: 1 });
      if (res && res.success) {
        setEvolutionConfigured(Boolean(res.evolutionConfigured));
        setConversations((prev) => {
          const prevMap = new Map(prev.map((c) => [c.id, c]));
          return (res.conversations || []).map((incoming) => {
            const existing = prevMap.get(incoming.id);
            if (
              existing &&
              loadedFullMessagesRef.current.has(incoming.id) &&
              existing.messages.length >= (incoming.messages?.length || 0)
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
            if (sellerConfigPendingWritesRef.current > 0 && prev) {
              return {
                ...res.config,
                sellerActive: sellerConfigRef.current.sellerActive,
                channels: sellerConfigRef.current.channels,
                rules: sellerConfigRef.current.rules,
              };
            }
            return res.config;
          });
          if (sellerConfigPendingWritesRef.current === 0 && typeof res.config?.sellerActive === 'boolean') {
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
    if (viewMode !== 'canal-whatsapp' && !showConnectionFlow) return;
    let active = true;
    void fetchMetaCloudStatusApi(storeSlug, storeId).then((res) => {
      if (active && res.success && res.status) {
        setMetaCloudStatus(res.status);
      }
    });
    return () => {
      active = false;
    };
  }, [viewMode, showConnectionFlow, storeSlug, storeId]);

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

  const openConversationRoute = useCallback(
    (
      convId: string | null,
      panel: ConversationRoutePanel | null = null,
      mode: 'push' | 'replace' = 'push'
    ) => {
      setSelectedConvId(convId);
      setIsContactDrawerOpen(panel === 'contacto');
      setIsOrderDrawerOpen(panel === 'pedido');
      onRouteConversationChange?.(convId, panel, mode);
    },
    [onRouteConversationChange]
  );

  const openContactDrawer = useCallback(
    (open: boolean) => {
      setIsContactDrawerOpen(open);
      if (open) setIsOrderDrawerOpen(false);
      if (selectedConvIdRef.current) {
        onRouteConversationChange?.(selectedConvIdRef.current, open ? 'contacto' : null, 'replace');
      }
    },
    [onRouteConversationChange]
  );

  const openOrderDrawer = useCallback(
    (open: boolean) => {
      setIsOrderDrawerOpen(open);
      if (open) setIsContactDrawerOpen(false);
      if (selectedConvIdRef.current) {
        onRouteConversationChange?.(selectedConvIdRef.current, open ? 'pedido' : null, 'replace');
      }
    },
    [onRouteConversationChange]
  );

  useEffect(() => {
    if (routeConversationId === undefined) return;
    setSelectedConvId(routeConversationId);
    if (routeConversationId) {
      const match = conversations.find((c) => c.id === routeConversationId);
      if (match) {
        void ensureConversationMessagesLoaded(match);
      }
    }
  }, [routeConversationId, conversations, ensureConversationMessagesLoaded]);

  useEffect(() => {
    if (routeConversationPanel === undefined) return;
    setIsContactDrawerOpen(routeConversationPanel === 'contacto');
    setIsOrderDrawerOpen(routeConversationPanel === 'pedido');
  }, [routeConversationPanel]);

  // Deep-link ?chat=<convId> auto-selection (backwards compatible)
  const deepLinkedChatDoneRef = useRef(false);
  useEffect(() => {
    if (deepLinkedChatDoneRef.current || conversations.length === 0) return;
    if (typeof window === 'undefined') return;
    const chatParam = new URLSearchParams(window.location.search).get('chat');
    if (chatParam) {
      const match = conversations.find((c) => c.id === chatParam);
      if (match) {
        deepLinkedChatDoneRef.current = true;
        openConversationRoute(match.id, null, 'replace');
        void ensureConversationMessagesLoaded(match);
      }
    }
  }, [conversations, ensureConversationMessagesLoaded, openConversationRoute]);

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
      openConversationRoute(match.id, null, 'replace');
      void ensureConversationMessagesLoaded(match);
    } else {
      notifyAction('Aún no existe un chat activo con este contacto en Conversaciones.', 'info');
    }
    onConsumeInitialConversationPhone?.();
  }, [initialConversationPhone, conversations, onConsumeInitialConversationPhone, ensureConversationMessagesLoaded, openConversationRoute]);

  // Keep relative elapsed timer ("Sin respuesta hace Xmin" & 24h countdown) updated every minute
  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Global click-outside dismissal handled by shadcn Popover / DropdownMenu for inline composer / header / row popovers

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
    const onSseReconnected = (ev: Event) => {
      const detail = (ev as CustomEvent<{ storeId?: string; storeSlug?: string }>)?.detail;
      if (detail?.storeId && storeId && detail.storeId !== storeId) return;
      if (detail?.storeSlug && storeSlug && detail.storeSlug !== storeSlug) return;
      void loadStatus(true);
    };
    window.addEventListener('lidini:sse-reconnected', onSseReconnected);
    const unsubscribe = subscribeChatbotEvents({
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
            if (sellerConfigPendingWritesRef.current > 0 && prev) {
              return {
                ...prev,
                ...event.config,
                sellerActive: sellerConfigRef.current.sellerActive,
                channels: sellerConfigRef.current.channels,
                rules: sellerConfigRef.current.rules,
              };
            }
            return prev ? { ...prev, ...event.config } : event.config;
          });
          if (sellerConfigPendingWritesRef.current === 0 && typeof event.config?.sellerActive === 'boolean') {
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
    return () => {
      window.removeEventListener('lidini:sse-reconnected', onSseReconnected);
      unsubscribe();
    };
  }, [storeId, storeSlug, appendOrReconcileMessage, applyConversationPatch, notifyGlobalSellerActive, loadStatus]);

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

  // Escape handling is managed natively by Radix Dialog/Sheet primitives.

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
  const selectedMessages = selectedConversation?.messages || [];
  const selectedMsgCount = selectedMessages.length;
  const lastConvMessage = selectedMsgCount > 0 ? selectedMessages[selectedMsgCount - 1] : null;
  const lastConvMessageKey = lastConvMessage ? `${lastConvMessage.id}:${lastConvMessage.createdAt}` : '';

  const msgVirtualizer = useVirtualizer({
    count: selectedMsgCount,
    getScrollElement: () => messagesContainerRef.current,
    estimateSize: () => 88,
    overscan: 10,
    getItemKey: (index) => selectedMessages[index]?.id ?? index,
  });

  const scrollContainerToBottom = useCallback(
    (smooth = false) => {
      const el = messagesContainerRef.current;
      if (!el) return;
      if (selectedMsgCount > 0 && !smooth) {
        try {
          msgVirtualizer.scrollToIndex(selectedMsgCount - 1, { align: 'end' });
        } catch {
          // ignore if container not yet mounted
        }
      }
      if (smooth) {
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      } else {
        el.scrollTop = el.scrollHeight;
      }
    },
    [msgVirtualizer, selectedMsgCount]
  );

  const handleMessagesScroll = useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const el = messagesContainerRef.current;
      if (!el) return;
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      isPinnedToBottomRef.current = distanceFromBottom <= 100;
      const shouldShowBtn = distanceFromBottom > 140;
      setShowScrollDownBtn((prev) => (prev === shouldShowBtn ? prev : shouldShowBtn));
      if (distanceFromBottom > 120) {
        initialPinUntilRef.current = 0;
      }
    });
  }, []);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }
    };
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
    const innerEl = messagesInnerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (isPinnedToBottomRef.current || Date.now() < initialPinUntilRef.current) {
        scrollContainerToBottom(false);
      }
    });
    observer.observe(el);
    if (innerEl) observer.observe(innerEl);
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
    if (!canManageWhatsappChannel) return;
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
        if (viewMode === 'canal-whatsapp') onChannelSectionChangeRef.current?.(null, 'replace');
        showToast('WhatsApp conectado');
      } else if (mergedConfig.connectionStatus === 'qr' && viewMode === 'canal-whatsapp') {
        onChannelSectionChangeRef.current?.('qr', 'replace');
      }
    } else {
      showToast(res.error || 'No se pudo iniciar la vinculación con WhatsApp', 'error');
    }
  };

  const handleConnectMetaCoexistence = async () => {
    if (!canManageWhatsappChannel) return;
    let status = metaCloudStatus;
    if (!status) {
      const fetched = await fetchMetaCloudStatusApi(storeSlug, storeId);
      if (fetched.success && fetched.status) {
        status = fetched.status;
        setMetaCloudStatus(status);
      }
    }
    if (!status?.embeddedSignupReady || !status.appId || !status.embeddedSignupConfigId) {
      await handleConnectWhatsapp();
      return;
    }

    setConnectingNow(true);
    try {
      const flowRes = await runMetaEmbeddedSignupFlow({
        appId: status.appId,
        configId: status.embeddedSignupConfigId,
        apiVersion: status.apiVersion || 'v25.0',
        connectionMode: 'coexistence',
      });

      if (!flowRes.ok || !flowRes.code) {
        if (!flowRes.cancelled) {
          showToast(
            flowRes.error || 'No se pudo completar el registro insertado con Meta.',
            'error'
          );
        }
        return;
      }

      const apiRes = await completeMetaEmbeddedSignupApi(
        {
          code: flowRes.code,
          wabaId: flowRes.wabaId,
          phoneNumberId: flowRes.phoneNumberId,
          connectionMode: 'coexistence',
        },
        storeSlug,
        storeId
      );

      if (apiRes.success && apiRes.config) {
        statusSyncSeqRef.current += 1;
        setConfig(apiRes.config);
        setShowConnectionFlow(false);
        if (viewMode === 'canal-whatsapp') onChannelSectionChangeRef.current?.(null, 'replace');
        showToast('WhatsApp Business oficial (Coexistence) conectado');
      } else {
        showToast(
          apiRes.error || 'No se pudo finalizar la conexión oficial de WhatsApp Business.',
          'error'
        );
      }
    } catch (err: any) {
      showToast(err?.message || 'Error conectando WhatsApp Business oficial.', 'error');
    } finally {
      setConnectingNow(false);
    }
  };

  const executePendingConnect = (mode: 'auto' | 'evolution') => {
    if (
      mode === 'auto' &&
      metaCloudStatus?.embeddedSignupReady &&
      metaCloudStatus.appId &&
      metaCloudStatus.embeddedSignupConfigId
    ) {
      void handleConnectMetaCoexistence();
      return;
    }
    void handleConnectWhatsapp();
  };

  const handleRequestLinkWhatsapp = (mode: 'auto' | 'evolution' = 'auto') => {
    if (!canManageWhatsappChannel) return;
    pendingConnectModeRef.current = mode;
    if (!hasAcceptedTermsInBrowser()) {
      setTermsReadOnly(false);
      setTermsCheckbox(false);
      setIsTermsOpen(true);
      if (viewMode === 'canal-whatsapp') onChannelSectionChangeRef.current?.('terminos', 'push');
      return;
    }
    executePendingConnect(mode);
  };

  const handleAcceptTermsAndConnect = () => {
    if (!canManageWhatsappChannel || !termsCheckbox) return;
    try {
      window.localStorage.setItem(termsStorageKey, 'accepted');
    } catch {
      /* ignore storage restrictions */
    }
    setIsTermsOpen(false);
    if (viewMode === 'canal-whatsapp') onChannelSectionChangeRef.current?.(null, 'replace');
    executePendingConnect(pendingConnectModeRef.current);
  };

  const handleDisconnectWhatsapp = async (): Promise<boolean> => {
    if (!canManageWhatsappChannel) return false;
    try {
      const res = await disconnectChatbotWhatsapp(storeSlug, storeId);
      if (res.success && res.config) {
        statusSyncSeqRef.current += 1;
        setConfig(res.config);
        setShowConnectionFlow(false);
        if (viewMode === 'canal-whatsapp') onChannelSectionChangeRef.current?.(null, 'replace');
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
        if (viewMode === 'canal-whatsapp') onChannelSectionChangeRef.current?.(null, 'replace');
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
    if (viewMode === 'canal-whatsapp') {
      onChannelSectionChangeRef.current?.(null, 'replace');
    }
    if (config?.connectionStatus === 'connected') {
      setShowConnectionFlow(false);
      return;
    }
    if (!canManageWhatsappChannel) {
      setShowConnectionFlow(false);
      return;
    }
    void handleDisconnectWhatsapp();
  };

  const handleSelectConversation = async (conv: ChatbotConversationDTO) => {
    openConversationRoute(conv.id, null, 'push');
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

    applyConversationPatch(conv.id, {
      mode: nextMode,
      unreadCount: 0,
      pauseReason: nextMode === 'IA' ? null : 'manual',
      ...(nextMode === 'IA' ? { autoResumeAt: null } : {}),
    });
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
    if (mime.startsWith('image/') || (!mime && /\.(png|jpe?g|webp|gif|avif)$/i.test(file.name))) mediaType = 'image';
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
    if (!canConfigureSellerAgent) return;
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
    if (!canConfigureSellerAgent) return;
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
    if (!canConfigureSellerAgent) return;
    const nextList = excludedPhones.filter((p) => p !== phoneDigits);
    await persistExcludedPhones(nextList, 'Número eliminado de excluidos');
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

  const handleUpdateSellerConfig = (
    updater: (prev: SellerConfigState) => SellerConfigState
  ) => {
    if (!canConfigureSellerAgent) return;
    const prevState = sellerConfigRef.current;
    const nextState = updater(prevState);
    sellerConfigRef.current = nextState;

    const mySeq = ++sellerConfigWriteSeqRef.current;
    sellerConfigPendingWritesRef.current += 1;
    statusSyncSeqRef.current += 1;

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

    sellerConfigQueueRef.current = sellerConfigQueueRef.current
      .catch(() => {})
      .then(async () => {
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
          const isLatestWrite = mySeq === sellerConfigWriteSeqRef.current;
          if (res.success && res.config) {
            if (isLatestWrite) {
              setConfig(res.config);
              if (typeof res.config.sellerActive === 'boolean') {
                notifyGlobalSellerActive(res.config.sellerActive);
              }
            }
          } else if (!res.success) {
            if (isLatestWrite) {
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
            }
            showToast(res.error || 'No se pudo guardar la configuración del vendedor', 'error');
          }
        } catch {
          if (mySeq === sellerConfigWriteSeqRef.current) {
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
          }
          showToast('No se pudo guardar la configuración del vendedor', 'error');
        } finally {
          sellerConfigPendingWritesRef.current = Math.max(
            0,
            sellerConfigPendingWritesRef.current - 1
          );
        }
      });
  };

  const handleCreateTag = async (label: string, color = '#e0e7ff') => {
    if (!canManageGlobalTags) return;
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
    if (!canManageGlobalTags) return;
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
    if (!canManageGlobalTags) return;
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
    if (!canConfigureSellerAgent) return;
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
      openConversationRoute(null, null, 'push');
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
      const canonicalPath = pathFromState({
        tab: 'chatbot',
        subtab: 'inbox',
        chatbotFilter: inboxFilter,
        conversationId: conv.id,
      });
      const fullUrl = `${window.location.origin}${canonicalPath}`;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullUrl);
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
    if (!canManageGlobalTags) return;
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
    <div className="w-full animate-fade-in px-0 md:px-2.5 pt-0 md:pt-1.5 pb-0 md:pb-2 flex-1 flex flex-col min-h-0 overflow-visible">
      {viewMode === 'canal-whatsapp' ? (
        <WhatsAppChannelView
          connectionStatus={effectiveConnectionStatus}
          connectedPhone={config?.connectedPhone}
          sellerActive={sellerConfigState.sellerActive}
          connectingNow={connectingNow}
          qrImageUrl={qrImageUrl}
          metaEmbeddedReady={Boolean(metaCloudStatus?.embeddedSignupReady)}
          evolutionConfigured={evolutionConfigured}
          onStartCoexistence={() => handleRequestLinkWhatsapp('auto')}
          onStartEvolutionQr={() => handleRequestLinkWhatsapp('evolution')}
          onMetaConnected={(nextCfg) => {
            if (nextCfg) {
              statusSyncSeqRef.current += 1;
              setConfig(nextCfg);
            }
            setShowConnectionFlow(false);
            onChannelSectionChangeRef.current?.(null, 'replace');
            showToast('WhatsApp Cloud API conectado');
          }}
          onCancelQr={handleCancelQrFlow}
          onOpenConversations={() => onViewModeChange?.('inbox')}
          onToggleSellerActive={() =>
            void handleUpdateSellerConfig((prev) => ({
              ...prev,
              sellerActive: !prev.sellerActive,
            }))
          }
          onDisconnectWhatsapp={handleDisconnectWhatsapp}
          onOpenDisconnectGuide={() => {
            setIsDisconnectGuideOpen(true);
            onChannelSectionChangeRef.current?.('guia-desconexion', 'push');
          }}
          onOpenChatbotGuide={() => {
            setIsGuideOpen(true);
            onChannelSectionChangeRef.current?.('guia', 'push');
          }}
          onOpenTerms={() => {
            setTermsReadOnly(true);
            setIsTermsOpen(true);
            onChannelSectionChangeRef.current?.('terminos', 'push');
          }}
          canManageWhatsappChannel={canManageWhatsappChannel}
          canConfigureSellerAgent={canConfigureSellerAgent}
          storeSlug={settings?.username}
          storeId={settings?.id}
        />
      ) : (
      /* =================================================================
          WORKSPACE SPLIT DE CONVERSACIONES (2 COLUMNAS)
         ================================================================= */
      <div className="flex-1 min-h-0 bg-white border-t-0 md:border border-slate-200/90 rounded-none md:rounded-2xl md:overflow-hidden flex flex-col md:flex-row relative shadow-2xs">
        {/* COLUMNA IZQUIERDA: Filtros + Buscador + Estado WhatsApp / Lista */}
        <aside
          className={`w-full md:w-[20.3125rem] lg:w-[21.875rem] border-b md:border-b-0 md:border-r border-slate-200/80 flex-col bg-white shrink-0 min-h-0 md:rounded-l-2xl md:overflow-hidden relative ${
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
            onToggleListCompact={() => openConversationRoute(null, null, 'push')}
            canManageGlobalTags={canManageGlobalTags}
          />

          {(localInboxFilter === 'unattended' || localInboxFilter === 'sales') && (
            <div className="hidden md:flex px-3.5 py-1.5 bg-[#f0fdf4] border-b border-emerald-100 items-center justify-between gap-2 shrink-0">
              <span className="text-[0.6875rem] font-semibold text-[#164e43]">
                Filtro activo: {localInboxFilter === 'sales' ? 'Ventas' : 'No atendidas'}
              </span>
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={() => handleChangeInboxFilter('all')}
                className="h-auto p-0 text-[0.6875rem]"
              >
                Ver todas
              </Button>
            </div>
          )}

          {(!sellerConfigState.sellerActive || !sellerConfigState.channels.whatsapp) && (
            <div className="px-3 py-2 md:py-1.5 bg-amber-50 border-b border-amber-200/80 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <p className="text-xs md:text-[0.71875rem] font-semibold text-amber-900 truncate">
                  {!sellerConfigState.sellerActive
                    ? 'Vendedor IA pausado globalmente'
                    : 'Canal WhatsApp pausado'}
                </p>
                <p className="text-xs md:text-[0.65625rem] text-amber-700 truncate">
                  No enviará respuestas automáticas hasta reactivarlo.
                </p>
              </div>
              {canConfigureSellerAgent && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    void handleUpdateSellerConfig((prev) =>
                      !prev.sellerActive
                        ? { ...prev, sellerActive: true }
                        : { ...prev, channels: { ...prev.channels, whatsapp: true } }
                    )
                  }
                  className="shrink-0 md:h-7 md:px-2.5 md:text-xs"
                >
                  Activar
                </Button>
              )}
            </div>
          )}

          {/* Cuerpo de la columna izquierda */}
          <div ref={convListParentRef} className="flex-1 min-h-0 overflow-y-auto md:rounded-bl-2xl pb-[max(3.5rem,env(safe-area-inset-bottom))] md:pb-0">
            {isLinkingScreen ? (
              isQrMode ? (
                <div className="h-full flex flex-col items-center justify-center p-4 text-center min-h-[12.5rem]">
                  <div className="w-10 h-10 rounded-full bg-[#ecfdf5] text-[#10b981] flex items-center justify-center mb-2.5">
                    <IoLogoWhatsapp className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-bold text-slate-900">
                    Escanea tu código QR
                  </p>
                  <p className="text-xs text-slate-500 mt-1 max-w-[14.375rem] leading-relaxed">
                    Completa la vinculación en la pantalla derecha para ver aquí tus chats de WhatsApp.
                  </p>
                </div>
              ) : (
                <div className="h-full flex flex-col items-center justify-center p-4 text-center min-h-[12.5rem]">
                  <div className="w-10 h-10 rounded-full bg-[#ecfdf5] text-[#10b981] flex items-center justify-center mb-2.5">
                    <IoLogoWhatsapp className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Aún no conectaste WhatsApp
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 max-w-[14.375rem] leading-relaxed">
                    {canManageWhatsappChannel
                      ? 'Conéctalo para recibir y responder aquí los mensajes de tus clientes.'
                      : 'Solo el propietario o un administrador pueden vincular el número de WhatsApp.'}
                  </p>
                  {canManageWhatsappChannel && (
                    <Button
                      type="button"
                      onClick={() => setShowConnectionFlow(true)}
                      className="w-full max-w-[15.625rem] mt-3 rounded-xl text-sm md:text-[0.8125rem]"
                    >
                      Conectar WhatsApp
                    </Button>
                  )}
                </div>
              )
            ) : displayedConversations.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center p-4 text-center min-h-[11.875rem]">
                <p className="text-xs text-slate-400 max-w-[14.375rem] leading-relaxed">
                  {conversations.length > 0
                    ? 'No hay conversaciones que coincidan con tus filtros actuales.'
                    : 'Aún no hay conversaciones. Cuando un cliente escriba a tu WhatsApp aparecerá aquí.'}
                </p>
                {conversations.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleResetAllFilters}
                    className="mt-3 md:h-9 md:px-3"
                  >
                    Reiniciar filtros
                  </Button>
                )}
              </div>
            ) : (
              <div
                style={{
                  height: `${convRowVirtualizer.getTotalSize()}px`,
                  width: '100%',
                  position: 'relative',
                }}
              >
                {convRowVirtualizer.getVirtualItems().map((virtualRow) => {
                  const conv = displayedConversations[virtualRow.index];
                  if (!conv) return null;
                  const isSelected = selectedConversation?.id === conv.id;
                  const unreadCount = !conv.completed ? conv.unreadCount || 0 : 0;
                  const isPaused = !conv.completed && conv.mode === 'PERSONAL';
                  const isRowBotTyping = Boolean(
                    !conv.completed &&
                      conv.mode === 'IA' &&
                      sellerConfigState.sellerActive &&
                      sellerConfigState.channels.whatsapp &&
                      typingByConvId[conv.id] &&
                      typingByConvId[conv.id] > nowTick
                  );
                  const assignedTags = (conv.tagIds || [])
                    .map((tid) => inboxTagMap.get(tid))
                    .filter((t): t is InboxTagItem => Boolean(t));

                  return (
                    <div
                      key={conv.id}
                      data-index={virtualRow.index}
                      ref={convRowVirtualizer.measureElement}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        transform: `translateY(${virtualRow.start}px)`,
                      }}
                      className={`border-b border-slate-100 transition-colors ${
                        isSelected ? 'bg-[#f0fdf4]' : 'bg-white hover:bg-slate-50/70'
                      }`}
                    >
                      <div className="flex items-stretch">
                        <button
                          type="button"
                          onClick={() => {
                            setIsTagMenuOpen(false);
                            setIsTempMenuOpen(false);
                            void handleSelectConversation(conv);
                          }}
                          className="flex-1 min-w-0 min-h-14 md:min-h-0 text-left px-3 py-3 md:py-2 cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2 mb-0.5">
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
                                <Badge
                                  variant="primary"
                                  size="xs"
                                  className="min-w-5 h-5 px-1 rounded-full tabular-nums justify-center"
                                >
                                  {unreadCount}
                                </Badge>
                              )}
                              {isPaused && (
                                <span
                                  title="Vendedor IA pausado"
                                  className="w-5 h-5 rounded-full bg-[#164e43] text-white inline-flex items-center justify-center shrink-0"
                                >
                                  <svg viewBox="0 0 24 24" className="w-2.5 h-2.5 fill-current">
                                    <rect x="7" y="6" width="3.5" height="12" rx="1" />
                                    <rect x="13.5" y="6" width="3.5" height="12" rx="1" />
                                  </svg>
                                </span>
                              )}
                              <span className="hidden md:inline-flex">
                                {renderChannelGlyph(conv.channel, 'w-[1.125rem] h-[1.125rem]')}
                              </span>
                            </div>
                          </div>

                          {assignedTags.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1.5">
                              {assignedTags.map((t) => (
                                <span
                                  key={t.id}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs md:text-[0.625rem] font-semibold ${resolveTagBadgeClass(t.color)}`}
                                >
                                  {t.label}
                                </span>
                              ))}
                            </div>
                          )}
                        </button>

                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              onClick={(e) => e.stopPropagation()}
                              aria-label="Opciones de conversación"
                              className="min-w-11 min-h-11 md:min-w-0 md:min-h-0 px-3 md:px-2.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100/70 flex items-center justify-center cursor-pointer transition-colors shrink-0 select-none"
                            >
                              <IoEllipsisVerticalOutline className="w-4 h-4" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52">
                            <DropdownMenuItem
                              onSelect={() => {
                                openConversationRoute(conv.id, 'contacto', 'push');
                                void ensureConversationMessagesLoaded(conv);
                              }}
                            >
                              Ver ficha del contacto
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => void handleMarkAsUnattended(conv)}
                            >
                              Marcar como no atendido
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => void handleToggleSale(conv)}
                            >
                              {isConvSale(conv) ? 'Quitar marca de venta' : 'Marcar como venta'}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() =>
                                void handleSwitchMode(conv, conv.mode === 'IA' ? 'PERSONAL' : 'IA')
                              }
                            >
                              {conv.mode === 'IA' ? 'Pausar vendedor IA' : 'Activar vendedor IA'}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => void handleCopyConversationLink(conv)}
                            >
                              Copiar enlace
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onSelect={() => {
                                if (conv.completed) void handleReopen(conv);
                                else void handleComplete(conv);
                              }}
                            >
                              {conv.completed ? 'Reabrir chat' : 'Marcar como completado'}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  );
                })}
              </div>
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
              const matchedOrdersCount =
                rawPhoneDigits.length >= 7
                  ? orderCountByPhone.get(rawPhoneDigits.slice(-9)) || 0
                  : 0;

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
                  {/* CABECERA MÓVIL (< md) */}
                  <div className="md:hidden sticky top-0 z-10 px-2.5 pt-[max(0.375rem,env(safe-area-inset-top))] pb-1.5 border-b border-slate-200 bg-white flex items-center justify-between gap-1.5 shrink-0">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => openConversationRoute(null, null, 'push')}
                        className="-ml-1 rounded-full shrink-0 text-slate-700"
                        title="Volver a conversaciones"
                      >
                        <IoArrowBackOutline className="w-5 h-5" />
                      </Button>
                      <button
                        type="button"
                        onClick={() => openContactDrawer(true)}
                        className="w-9 h-9 rounded-full bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center shrink-0 cursor-pointer select-none"
                      >
                        {initialChar}
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => openContactDrawer(true)}
                          className="flex items-center gap-1 text-left max-w-full cursor-pointer min-h-6"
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
                            else openContactDrawer(true);
                          }}
                          className="flex items-center gap-1.5 text-xs font-medium cursor-pointer min-h-5"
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

                    <div className="flex items-center gap-1.5 shrink-0">
                      {rawPhoneDigits && (
                        <Button
                          asChild
                          variant="soft"
                          size="icon"
                          className="rounded-full text-[#16a34a] shrink-0"
                        >
                          <a
                            href={`https://wa.me/${rawPhoneDigits}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Abrir chat en WhatsApp"
                          >
                            <IoLogoWhatsapp className="w-5 h-5" />
                          </a>
                        </Button>
                      )}
                      {selectedConversation.completed ? (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void handleReopen(selectedConversation)}
                          className="rounded-full px-3"
                        >
                          Reabrir
                        </Button>
                      ) : (
                        <Switch
                          checked={isChatAiMode}
                          aria-label={isChatAiMode ? 'Pausar vendedor IA' : 'Activar vendedor IA'}
                          onCheckedChange={(checked) =>
                            void handleSwitchMode(
                              selectedConversation,
                              checked ? 'IA' : 'PERSONAL'
                            )
                          }
                          className={
                            isChatAiMode && !isAiActive
                              ? 'data-[state=checked]:bg-amber-400'
                              : undefined
                          }
                        />
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setIsMobileMoreOpen(true)}
                        aria-label="Más opciones"
                        className="rounded-full text-slate-600"
                      >
                        <IoEllipsisVerticalOutline className="w-5 h-5" />
                      </Button>
                    </div>
                  </div>

                  {/* CABECERA DESKTOP (>= md) */}
                  <div className="hidden md:flex flex-wrap sticky top-0 z-10 px-3 py-2 border-b border-slate-200 bg-white items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2 min-w-[8.75rem] flex-1">
                      <button
                        type="button"
                        onClick={() => openContactDrawer(true)}
                        className="w-8 h-8 rounded-full bg-slate-100 hover:bg-[#ecfdf5] text-slate-700 hover:text-[#164e43] text-xs font-bold flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                      >
                        {initialChar}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => openContactDrawer(true)}
                            className="text-sm font-bold text-slate-900 hover:text-[#164e43] truncate cursor-pointer text-left"
                          >
                            {titleText}
                          </button>
                          {isPaused && (
                            <button
                              type="button"
                              onClick={() => setIsPauseSheetOpen(true)}
                              className="cursor-pointer"
                            >
                              <Badge variant="destructive" appearance="light" size="xs" className="hover:bg-rose-100/80">
                                ⏸ Pausado
                              </Badge>
                            </button>
                          )}
                          {selectedConversation.completed && (
                            <Badge variant="success" appearance="light" size="xs">
                              Completado
                            </Badge>
                          )}
                        </div>
                        <p className="text-[0.71875rem] text-slate-400 truncate tabular-nums">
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
                        <Button
                          asChild
                          variant="soft"
                          size="icon-sm"
                          className="rounded-full text-[#16a34a] shrink-0"
                        >
                          <a
                            href={`https://wa.me/${rawPhoneDigits}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Abrir en WhatsApp"
                          >
                            <IoLogoWhatsapp className="w-4 h-4" />
                          </a>
                        </Button>
                      )}

                      <Button
                        type="button"
                        variant={isSaleActive ? 'soft' : 'outline'}
                        size="sm"
                        onClick={() => void handleToggleSale(selectedConversation)}
                        className={isSaleActive ? 'border border-[#164e43]' : undefined}
                      >
                        Venta
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleMarkAsUnattended(selectedConversation)}
                      >
                        No atendido
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        onClick={() => openOrderDrawer(true)}
                        title="Crear pedido desde esta conversación"
                        aria-label="Crear pedido"
                        className="hover:bg-[#f0fdf4] hover:border-emerald-300 hover:text-[#164e43] shrink-0"
                      >
                        <IoAddOutline className="w-4 h-4" />
                      </Button>

                      {selectedConversation.completed ? (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void handleReopen(selectedConversation)}
                        >
                          Reabrir
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            void handleSwitchMode(
                              selectedConversation,
                              isChatAiMode ? 'PERSONAL' : 'IA'
                            )
                          }
                          className={`pl-2.5 pr-2 gap-2 ${
                            isAiActive
                              ? 'bg-[#ecfdf5] border-emerald-300 text-[#164e43] hover:bg-[#d1fae5]/70'
                              : 'bg-amber-50/70 border-amber-200 text-amber-800 hover:bg-amber-100/70'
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
                            className={`w-8 h-[1.125rem] rounded-full p-0.5 flex items-center transition-colors ${
                              isAiActive
                                ? 'bg-[#164e43] justify-end'
                                : isChatAiMode
                                  ? 'bg-amber-400 justify-end'
                                  : 'bg-slate-300 justify-start'
                            }`}
                          >
                            <span className="w-3.5 h-3.5 rounded-full bg-white block shadow-2xs" />
                          </span>
                        </Button>
                      )}

                      <div className="relative">
                        <Button
                          ref={desktopMoreBtnRef}
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsDesktopMoreOpen((v) => !v);
                          }}
                          aria-label="Más opciones"
                          className="text-slate-500 hover:text-slate-800"
                        >
                          <IoEllipsisVerticalOutline className="w-4 h-4" />
                        </Button>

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
                          onOpenContactDrawer={() => openContactDrawer(true)}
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
                          canConfigureSellerAgent={canConfigureSellerAgent}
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
                      className="flex-1 min-h-0 w-full overflow-y-auto px-2.5 sm:px-4 py-2"
                    >
                      <div
                        ref={messagesInnerRef}
                        style={{
                          height: `${msgVirtualizer.getTotalSize()}px`,
                          width: '100%',
                          position: 'relative',
                        }}
                      >
                        {msgVirtualizer.getVirtualItems().map((virtualMsg) => {
                          const idx = virtualMsg.index;
                          const msg = selectedMessages[idx];
                          if (!msg) return null;
                          const prevMsg = idx > 0 ? selectedMessages[idx - 1] : null;
                          const currDay = toLocalYmdKey(msg.createdAt);
                          const prevDay = prevMsg ? toLocalYmdKey(prevMsg.createdAt) : '';
                          const showDateSep = Boolean(currDay && currDay !== prevDay);

                          return (
                            <div
                              key={msg.id}
                              data-index={idx}
                              ref={msgVirtualizer.measureElement}
                              style={{
                                position: 'absolute',
                                top: 0,
                                left: 0,
                                width: '100%',
                                transform: `translateY(${virtualMsg.start}px)`,
                              }}
                              className="pb-1.5"
                            >
                              <ChatbotMessageRow
                                msg={msg}
                                showDateSep={showDateSep}
                                onOpenLightbox={handleOpenLightbox}
                              />
                            </div>
                          );
                        })}
                      </div>
                      {isSelectedBotTyping && (
                        <div className="flex flex-col items-end pt-1">
                          <div className="text-xs md:text-[0.6875rem] font-medium text-slate-500 flex items-center gap-1 mb-0.5 px-1">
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
                      <Button
                        type="button"
                        size="icon"
                        onClick={() => {
                          isPinnedToBottomRef.current = true;
                          setShowScrollDownBtn(false);
                          scrollContainerToBottom(true);
                        }}
                        aria-label="Ir al final del chat"
                        className="absolute right-4 bottom-4 z-20 w-11 h-11 md:w-10 md:h-10 rounded-full shadow-lg"
                      >
                        <IoChevronDownOutline className="w-5 h-5" />
                      </Button>
                    )}
                  </div>

                  {/* BARRA INFERIOR: Aviso sin respuesta + Composer */}
                  {selectedConversation.completed ? (
                    <div className="px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] md:py-2 border-t border-slate-200 bg-white flex items-center justify-between gap-2 text-xs sm:text-sm text-slate-500 shrink-0">
                      <span>Este chat está completado. Reábrelo para volver a responder.</span>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void handleReopen(selectedConversation)}
                        className="shrink-0"
                      >
                        Reabrir
                      </Button>
                    </div>
                  ) : (
                    <div className="bg-white border-t border-slate-200 shrink-0 relative pb-[env(safe-area-inset-bottom)] md:pb-0">
                      {/* Barra "Sin respuesta hace Xmin" + "Activar IA y responder" (matching image_55b79d9d) */}
                      {isPaused && (
                        <div className="px-3 py-1.5 bg-[#f5f4f1]/90 border-b border-slate-200/80 flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-slate-600 truncate">
                            Sin respuesta hace {unansweredElapsedLabel}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => void handleSwitchMode(selectedConversation, 'IA')}
                            className="rounded-xl shrink-0"
                          >
                            Activar IA y responder
                          </Button>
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
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={clearPendingAttachment}
                            aria-label="Quitar archivo"
                            className="text-slate-400 hover:text-slate-700 shrink-0"
                          >
                            <IoCloseOutline className="w-5 h-5" />
                          </Button>
                        </div>
                      )}

                      {isOutside24hWindow ? (
                        <div className="px-3 py-2 text-center space-y-0.5 bg-white">
                          <div className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-900">
                            <span aria-hidden="true">🕒</span>
                            <span>No puedes escribirle aún</span>
                          </div>
                          <p className="text-xs text-slate-500">
                            Podrás cuando el cliente te vuelva a escribir.{' '}
                            <Button
                              type="button"
                              variant="link"
                              size="xs"
                              onClick={() => setIs24hModalOpen(true)}
                              className="h-auto p-0 text-xs"
                            >
                              ¿Por qué?
                            </Button>
                          </p>
                        </div>
                      ) : isRecordingAudio ? (
                        <div className="p-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 px-2 min-w-0">
                            <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse shrink-0" />
                            <span className="text-sm font-semibold text-slate-800 tabular-nums">
                              {formatRecordingTime(recordingSeconds)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              onClick={() => handleStopVoiceRecording(false)}
                              aria-label="Cancelar grabación"
                              className="text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                            >
                              <IoTrashOutline className="w-5 h-5" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => handleStopVoiceRecording(true)}
                              className="rounded-xl"
                            >
                              <IoSend className="w-3.5 h-3.5" />
                              <span>Enviar audio</span>
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <form onSubmit={handleSendReply} className="p-1.5 sm:p-2 relative">
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.txt"
                            onChange={handleSelectAttachment}
                            className="hidden"
                          />

                          <div className="flex items-center gap-1 sm:gap-2 md:border-2 md:border-[#164e43]/25 md:focus-within:border-[#164e43] md:rounded-2xl md:px-2.5 md:py-1.5 bg-white transition-colors">
                            <DropdownMenu open={isAttachMenuOpen} onOpenChange={setIsAttachMenuOpen}>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  title="Adjuntar"
                                  aria-label="Adjuntar archivo"
                                  className="w-10 h-11 md:w-8 md:h-8 rounded-full text-slate-500 hover:text-[#164e43] hover:bg-[#ecfdf5] shrink-0"
                                >
                                  <IoAddOutline className="w-5 h-5" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent side="top" align="start" className="w-52">
                                <DropdownMenuItem
                                  onSelect={() => {
                                    if (fileInputRef.current) {
                                      fileInputRef.current.accept = 'image/*,video/*';
                                      fileInputRef.current.click();
                                    }
                                  }}
                                  className="text-sm py-2.5 gap-2.5"
                                >
                                  <span aria-hidden="true">🖼️</span>
                                  <span>Fotos y videos</span>
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onSelect={() => {
                                    if (fileInputRef.current) {
                                      fileInputRef.current.accept =
                                        '.pdf,.doc,.docx,.xls,.xlsx,.txt,application/pdf';
                                      fileInputRef.current.click();
                                    }
                                  }}
                                  className="text-sm py-2.5 gap-2.5"
                                >
                                  <IoDocumentOutline className="w-4 h-4 text-slate-600" />
                                  <span>Documentos</span>
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>

                            <Popover open={isEmojiPickerOpen} onOpenChange={setIsEmojiPickerOpen}>
                              <PopoverTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  title="Emojis"
                                  aria-label="Insertar emoji"
                                  className="w-10 h-11 md:w-8 md:h-8 rounded-full text-slate-500 hover:text-[#164e43] hover:bg-[#ecfdf5] shrink-0"
                                >
                                  <svg
                                    viewBox="0 0 24 24"
                                    className="w-5 h-5 md:w-[1.125rem] md:h-[1.125rem]"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="1.8"
                                  >
                                    <circle cx="12" cy="12" r="9" />
                                    <path d="M8.5 14.5a4 4 0 0 0 7 0" strokeLinecap="round" />
                                    <circle cx="9.2" cy="10" r="1" fill="currentColor" stroke="none" />
                                    <circle cx="14.8" cy="10" r="1" fill="currentColor" stroke="none" />
                                  </svg>
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent
                                side="top"
                                align="start"
                                className="w-auto p-0 border-0 bg-transparent shadow-none"
                              >
                                <EmojiPickerPopover
                                  onSelectEmoji={(emoji) =>
                                    setReplyDraft((prev) => `${prev}${emoji}`)
                                  }
                                />
                              </PopoverContent>
                            </Popover>

                            <Input
                              type="text"
                              value={replyDraft}
                              onChange={(e) => setReplyDraft(e.target.value)}
                              placeholder={
                                pendingAttachment
                                  ? 'Agrega un texto opcional...'
                                  : 'Escribe un mensaje...'
                              }
                              className="flex-1 min-w-0 h-11 md:h-9 border-0 shadow-none px-3 md:px-1.5 rounded-full md:rounded-none bg-slate-100/80 md:bg-transparent text-base md:text-sm text-slate-900 placeholder:text-slate-400 focus-visible:ring-0"
                            />

                            {lastClientMsg && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="xs"
                                onClick={() => setIs24hModalOpen(true)}
                                title={`Quedan ${hoursLeft24} horas de ventana activa`}
                                className="h-11 md:h-7 px-1.5 text-xs font-semibold text-[#164e43] hover:bg-[#ecfdf5] tabular-nums shrink-0"
                              >
                                <span aria-hidden="true">🕒</span>
                                <span>{hoursLeft24}h</span>
                              </Button>
                            )}

                            {!pendingAttachment && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => void handleStartVoiceRecording()}
                                title="Grabar nota de voz"
                                aria-label="Grabar nota de voz"
                                className="w-10 h-11 md:w-8 md:h-8 rounded-full text-slate-500 hover:text-[#164e43] hover:bg-[#ecfdf5] shrink-0"
                              >
                                <IoMicOutline className="w-5 h-5" />
                              </Button>
                            )}

                            <Button
                              type="submit"
                              size="icon"
                              disabled={!replyDraft.trim() && !pendingAttachment}
                              aria-label="Enviar mensaje"
                              className="w-11 h-11 md:w-9 md:h-9 rounded-full shrink-0"
                            >
                              <IoSend className="w-4 h-4 ml-0.5" />
                            </Button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}
                </>
              );
            })()
          ) : showRightConnectionView ? (
            <div className="flex-1 flex flex-col items-center justify-center px-3 py-3.5 sm:px-6 overflow-y-auto">
              {isQrMode ? (
                <div className="flex flex-col items-center text-center w-full max-w-md mx-auto">
                  <h2 className="text-lg sm:text-xl font-bold text-slate-950 tracking-tight mb-1">
                    Escanea el código QR
                  </h2>

                  <p className="text-xs sm:text-sm text-slate-500 max-w-sm leading-normal mb-3">
                    Abre WhatsApp Business en el teléfono de tu tienda para vincularlo.
                  </p>

                  <div className="bg-white border border-slate-200 rounded-2xl p-3 inline-flex items-center justify-center mb-3 shadow-2xs">
                    {qrImageUrl ? (
                      <img
                        src={qrImageUrl}
                        alt="Código QR para vincular WhatsApp"
                        className="w-48 h-48 sm:w-52 sm:h-52 object-contain select-none"
                      />
                    ) : (
                      <div className="w-48 h-48 sm:w-52 sm:h-52 p-2.5 flex flex-col justify-between">
                        <div className="flex justify-between">
                          <Skeleton className="w-12 h-12 rounded-lg" />
                          <Skeleton className="w-10 h-10 rounded-md" />
                          <Skeleton className="w-12 h-12 rounded-lg" />
                        </div>
                        <div className="grid grid-cols-4 gap-1.5 my-auto">
                          <Skeleton className="h-5 rounded" />
                          <Skeleton className="h-5 rounded" />
                          <Skeleton className="h-5 rounded" />
                          <Skeleton className="h-5 rounded" />
                          <Skeleton className="h-5 rounded" />
                          <Skeleton className="h-5 rounded" />
                          <Skeleton className="h-5 rounded" />
                          <Skeleton className="h-5 rounded" />
                        </div>
                        <div className="flex justify-between items-end">
                          <Skeleton className="w-12 h-12 rounded-lg" />
                          <Skeleton className="w-20 h-9 rounded-md" />
                        </div>
                      </div>
                    )}
                  </div>

                  <ol className="text-left text-xs sm:text-sm text-slate-700 space-y-1 mb-3.5 w-full max-w-sm">
                    <li>1. Abre WhatsApp en el teléfono de la tienda.</li>
                    <li>2. Toca Menú o Configuración → Dispositivos vinculados → Vincular un dispositivo.</li>
                    <li>3. Apunta la cámara a este código.</li>
                  </ol>

                  <p className="text-xs text-slate-400 mb-3">
                    Esperando el escaneo... el código se renueva solo.
                  </p>

                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    onClick={() => setIsGuideOpen(true)}
                    className="whitespace-nowrap"
                  >
                    <IoHelpCircleOutline className="w-4 h-4" />
                    <span>Ver guía del chatbot</span>
                  </Button>
                </div>
              ) : (
                <div className="w-full max-w-[33.75rem] mx-auto flex flex-col items-center">
                  <div className="w-full mb-2 flex justify-start">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowConnectionFlow(false)}
                      className="text-slate-500 hover:text-slate-800 px-2 md:h-8 md:px-1.5"
                    >
                      <IoArrowBackOutline className="w-4 h-4" />
                      <span>Volver</span>
                    </Button>
                  </div>

                  <h2 className="text-xl sm:text-2xl font-bold text-slate-950 tracking-tight text-center leading-tight">
                    ¿Qué tipo de conexión harás?
                  </h2>

                  <p className="hidden md:block text-[0.8125rem] text-slate-500 text-center mt-1 leading-normal">
                    Elige cómo quieres conectar tu WhatsApp para empezar a automatizar tus ventas.
                  </p>

                  <div className="w-full mt-3 space-y-2">
                    {/* Opción 1: WhatsApp Business actual (Coexistence / QR) */}
                    <button
                      type="button"
                      disabled={connectingNow}
                      onClick={() => handleRequestLinkWhatsapp('auto')}
                      className={`w-full text-left rounded-2xl border border-slate-200/90 bg-white px-3.5 py-3 flex items-center gap-3 transition-all cursor-pointer disabled:cursor-wait select-none ${
                        connectingNow
                          ? 'opacity-75'
                          : 'hover:border-[#164e43]/35 hover:bg-[#f0fdf4]/25 active:scale-[0.995]'
                      }`}
                    >
                      <span className="w-9 h-9 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                        <IoPhonePortraitOutline className="w-[1.125rem] h-[1.125rem]" />
                      </span>

                      <span className="flex-1 min-w-0">
                        <span className="block text-[0.84375rem] sm:text-sm font-bold text-slate-900 leading-snug">
                          Conectar mi WhatsApp Business actual (Coexistence)
                        </span>
                        <span className="block text-xs text-slate-500 mt-0.5 leading-snug">
                          {connectingNow
                            ? 'Abriendo conexión...'
                            : metaCloudStatus?.embeddedSignupReady
                              ? 'Conecta tu número actual vía Meta oficial sin perder la app en tu celular.'
                              : 'Usa el número que ya tienes en tu app de WhatsApp Business.'}
                        </span>
                      </span>

                      <span className="shrink-0 ml-1 flex items-center justify-center">
                        {connectingNow ? (
                          <Spinner className="size-5 text-[#164e43]" />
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
                      className={`w-full text-left rounded-2xl border border-dashed border-slate-200 bg-slate-50/40 hover:bg-slate-50 px-3.5 py-3 flex items-center gap-3 transition-colors cursor-pointer disabled:cursor-not-allowed select-none ${
                        connectingNow ? 'opacity-65' : ''
                      }`}
                    >
                      <span className="w-9 h-9 rounded-xl bg-[#f0fdf4]/80 text-[#164e43]/70 flex items-center justify-center shrink-0">
                        <IoAddCircleOutline className="w-[1.125rem] h-[1.125rem]" />
                      </span>

                      <span className="flex-1 min-w-0">
                        <span className="block text-[0.84375rem] sm:text-sm font-bold text-slate-500 leading-snug">
                          Activar WhatsApp con un nuevo número (Conexión API)
                        </span>
                        <span className="block text-xs text-slate-400 mt-0.5 leading-snug">
                          Para un número tuyo que aún no tiene WhatsApp activado.
                        </span>
                      </span>

                      <Badge variant="primary" appearance="light" size="xs" className="shrink-0 ml-1">
                        Pronto
                      </Badge>
                    </button>

                    {/* Bloque informativo de desconexión previa */}
                    <Card
                      className={`w-full rounded-2xl p-3 text-left space-y-2 shadow-none ${
                        connectingNow ? 'opacity-80' : ''
                      }`}
                    >
                      <p className="hidden md:block text-[0.78125rem] text-slate-500 leading-snug">
                        ¿Tu número ya estaba conectado a otra plataforma? Desconéctalo allá para que la conexión no falle.
                      </p>

                      <Button
                        type="button"
                        variant="link"
                        size="xs"
                        onClick={() => setIsDisconnectGuideOpen(true)}
                        className="h-auto p-0 text-xs sm:text-[0.78125rem]"
                      >
                        <IoBookOutline className="w-4 h-4 shrink-0" />
                        <span>Guía: cómo desconectar tu WhatsApp</span>
                        <IoOpenOutline className="w-3.5 h-3.5 shrink-0 opacity-85" />
                      </Button>
                    </Card>
                  </div>

                  <div className="mt-3.5 flex items-center justify-center gap-2 text-xs md:text-[0.71875rem] text-slate-400">
                    <button
                      type="button"
                      onClick={() => {
                        setTermsReadOnly(true);
                        setIsTermsOpen(true);
                      }}
                      className="min-h-11 md:min-h-0 px-1 hover:text-slate-600 underline underline-offset-2 cursor-pointer transition-colors"
                    >
                      Términos de vinculación
                    </button>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => setIsGuideOpen(true)}
                      className="min-h-11 md:min-h-0 px-1 hover:text-slate-600 underline underline-offset-2 cursor-pointer transition-colors"
                    >
                      ¿Cómo funciona?
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : showInbox ? (
            /* Estado vacío derecho conectado: Ilustración verde + "Seleccionar una conversación" */
            <div className="flex-1 flex flex-col items-center justify-center p-4 text-center overflow-y-auto">
              <SellerAdvisorSvg className="w-32 h-32 sm:w-40 sm:h-40 mb-1" />

              <h1 className="text-[1.375rem] md:text-2xl font-bold text-slate-950 tracking-tight">
                Seleccionar una conversación
              </h1>
              <p className="text-sm text-slate-500 mt-1 max-w-[21.25rem] leading-snug">
                Elige un chat de la lista para ver los mensajes y responder a tus clientes
              </p>

              <div className="mt-3 inline-flex items-center gap-2 text-xs text-slate-500">
                <IoChatbubbleEllipsesOutline className="w-4 h-4 text-[#164e43]" />
                <span>Los mensajes del chat aparecerán aquí</span>
              </div>

              {conversations.length === 0 && (canManageCatalog || canConfigureSellerAgent) && (
                <div className="flex flex-wrap items-center justify-center gap-2 mt-3">
                  {canManageCatalog && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => onNavigateToProducts?.()}
                      className="rounded-xl text-sm md:text-[0.8125rem] hover:bg-[#f0fdf4] hover:border-emerald-200"
                    >
                      <IoCubeOutline className="w-4 h-4 text-slate-700" />
                      <span>Añadir productos</span>
                    </Button>
                  )}

                  {canConfigureSellerAgent && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setIsSellerConfigOpen(true)}
                      className="rounded-xl text-sm md:text-[0.8125rem] hover:bg-[#f0fdf4] hover:border-emerald-200"
                    >
                      <IoSettingsOutline className="w-4 h-4 text-slate-700" />
                      <span>Configurar vendedor</span>
                    </Button>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* Estado vacío derecho sin conectar: Ilustración verde + Conversaciones + 2 botones */
            <div className="flex-1 flex flex-col items-center justify-center p-4 text-center overflow-y-auto">
              <SellerAdvisorSvg className="w-32 h-32 sm:w-40 sm:h-40 mb-1" />

              <h1 className="text-[1.375rem] md:text-2xl font-bold text-slate-950 tracking-tight">
                Conversaciones
              </h1>
              <p className="text-sm text-slate-500 mt-1 max-w-[20.625rem] leading-snug">
                En este apartado verás las conversaciones que tienes con tus clientes
              </p>

              {(canManageCatalog || canConfigureSellerAgent) && (
                <>
                  <p className="text-xs font-medium text-slate-400 mt-4 mb-2.5">
                    Termina de configurar tu vendedor
                  </p>

                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {canManageCatalog && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => onNavigateToProducts?.()}
                        className="rounded-xl text-sm md:text-[0.8125rem] hover:bg-[#f0fdf4] hover:border-emerald-200"
                      >
                        <IoCubeOutline className="w-4 h-4 text-slate-700" />
                        <span>Añadir productos</span>
                      </Button>
                    )}

                    {canConfigureSellerAgent && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setIsSellerConfigOpen(true)}
                        className="rounded-xl text-sm md:text-[0.8125rem] hover:bg-[#f0fdf4] hover:border-emerald-200"
                      >
                        <IoSettingsOutline className="w-4 h-4 text-slate-700" />
                        <span>Configurar vendedor</span>
                      </Button>
                    )}
                  </div>
                </>
              )}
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
        onOpenExcludedModal={() => {
          if (canConfigureSellerAgent) setIsExcludedModalOpen(true);
        }}
        onRemoveExcludedPhone={(phone) => void handleRemoveExcludedPhone(phone)}
        onNavigateToAgentSection={onNavigateToAgentSection}
        canConfigureSellerAgent={canConfigureSellerAgent}
      />

      {/* =================================================================
          MODAL GUÍA DEL CHATBOT
         ================================================================= */}
      <Dialog
        open={isGuideOpen}
        onOpenChange={(open) => {
          setIsGuideOpen(open);
          if (viewMode === 'canal-whatsapp') {
            onChannelSectionChangeRef.current?.(open ? 'guia' : null, 'push');
          }
        }}
      >
        <DialogContent className="z-[125] md:max-w-[28.75rem] max-h-[90dvh] overflow-y-auto p-0 gap-0 text-slate-700">
          <DialogHeader className="flex-row items-center gap-2 space-y-0 px-4 py-3 border-b border-slate-100 pr-12">
            <span className="w-7 h-7 rounded-lg bg-[#edf7f1] text-[#1e5144] flex items-center justify-center shrink-0">
              <IoLogoWhatsapp className="w-4 h-4" />
            </span>
            <DialogTitle className="text-base font-bold text-slate-900 leading-tight">
              ¿Cómo funciona?
            </DialogTitle>
          </DialogHeader>

          <div className="p-4 space-y-2.5">
            <Card className="rounded-xl bg-slate-50/75 p-3 flex-row items-start gap-3 shadow-none">
              <svg viewBox="0 0 44 44" className="w-9 h-9 shrink-0 mt-0.5" fill="none" aria-hidden="true">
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
                <p className="text-sm font-bold text-slate-900">Usa tu catálogo real</p>
                <p className="text-xs sm:text-sm text-slate-600 leading-snug mt-0.5">
                  Responde con tus productos, opciones, horarios y campos del checkout. Entiende texto, audios e imágenes y guarda pedidos en curso por 24 h.
                </p>
              </div>
            </Card>

            <Card className="rounded-xl bg-white p-3 space-y-2 shadow-none">
              <p className="text-sm font-bold text-slate-900 px-0.5">¿Quién responde?</p>
              <div className="space-y-1.5">
                <div className="flex items-start sm:items-center gap-2 rounded-lg bg-sky-50/70 px-2.5 py-1.5">
                  <Badge variant="info" appearance="light" size="xs" className="uppercase shrink-0 mt-0.5 sm:mt-0">
                    IA
                  </Badge>
                  <p className="text-xs sm:text-sm text-slate-700 leading-snug">
                    El bot atiende, arma el pedido y lo crea tras confirmar con "sí".
                  </p>
                </div>
                <div className="flex items-start sm:items-center gap-2 rounded-lg bg-amber-50/70 px-2.5 py-1.5">
                  <Badge variant="warning" appearance="light" size="xs" className="uppercase shrink-0 mt-0.5 sm:mt-0">
                    PERSONAL
                  </Badge>
                  <p className="text-xs sm:text-sm text-slate-700 leading-snug">
                    Respondes tú (al escribir, tocar <strong>Atender yo</strong> o si el bot deriva).
                  </p>
                </div>
                <div className="flex items-start sm:items-center gap-2 rounded-lg bg-emerald-50/70 px-2.5 py-1.5">
                  <Badge variant="success" appearance="light" size="xs" className="uppercase shrink-0 mt-0.5 sm:mt-0">
                    COMPLETADO
                  </Badge>
                  <p className="text-xs sm:text-sm text-slate-700 leading-snug">
                    Chat cerrado. Vuelve a IA si el cliente escribe de nuevo.
                  </p>
                </div>
              </div>
            </Card>

            <Card className="rounded-xl bg-slate-50/75 p-3 flex-row items-start gap-3 shadow-none">
              <svg viewBox="0 0 44 44" className="w-9 h-9 shrink-0 mt-0.5" fill="none" aria-hidden="true">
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
                <p className="text-sm font-bold text-slate-900">Avisos automáticos</p>
                <p className="text-xs sm:text-sm text-slate-600 leading-snug mt-0.5">
                  Notifica por WhatsApp al confirmar, cobrar, enviar, entregar o cancelar un pedido.
                </p>
              </div>
            </Card>
          </div>

          <DialogFooter className="px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:py-2.5 border-t border-slate-100 bg-slate-50/70 rounded-b-2xl">
            <Button
              type="button"
              onClick={() => setIsGuideOpen(false)}
              className="w-full h-12 md:h-9 md:w-auto px-6"
            >
              Entendido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* =================================================================
          MODAL TÉRMINOS Y CONDICIONES DE VINCULACIÓN QR (NO OFICIAL DE META)
         ================================================================= */}
      <Dialog
        open={isTermsOpen}
        onOpenChange={(open) => {
          setIsTermsOpen(open);
          if (viewMode === 'canal-whatsapp') {
            onChannelSectionChangeRef.current?.(open ? 'terminos' : null, 'push');
          }
        }}
      >
        <DialogContent className="z-[125] md:max-w-[24.375rem] max-h-[90dvh] overflow-y-auto p-0 gap-0 text-slate-700">
          <DialogHeader className="flex-row items-center gap-2 space-y-0 px-4 py-3 border-b border-slate-100 pr-12">
            <span className="w-7 h-7 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <IoShieldCheckmarkOutline className="w-4 h-4" />
            </span>
            <DialogTitle className="text-sm md:text-[0.8125rem] font-bold text-slate-900 leading-tight">
              Términos de vinculación por QR
            </DialogTitle>
          </DialogHeader>

          <div className="px-4 py-3 space-y-2.5">
            <p className="text-xs text-slate-500 leading-snug">
              Antes de vincular tu WhatsApp, ten en cuenta:
            </p>

            <ol className="divide-y divide-slate-100 text-xs text-slate-600 leading-snug">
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
              <label className="flex items-center gap-2.5 pt-2 border-t border-slate-100 cursor-pointer select-none min-h-11">
                <Checkbox
                  checked={termsCheckbox}
                  onCheckedChange={(checked) => setTermsCheckbox(Boolean(checked))}
                />
                <span className="text-xs text-slate-800 leading-tight">
                  Acepto los términos de vinculación por código QR.
                </span>
              </label>
            )}
          </div>

          <DialogFooter className="px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:py-2.5 border-t border-slate-100 bg-slate-50/70 rounded-b-2xl gap-2">
            {termsReadOnly ? (
              <Button
                type="button"
                onClick={() => setIsTermsOpen(false)}
                className="w-full h-12 md:h-8 md:w-auto md:px-4 md:text-xs"
              >
                Entendido
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsTermsOpen(false)}
                  className="w-full h-12 md:h-8 md:w-auto md:px-3 md:text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  disabled={!termsCheckbox}
                  onClick={handleAcceptTermsAndConnect}
                  className="w-full h-12 md:h-8 md:w-auto md:px-3 md:text-xs"
                >
                  Aceptar y vincular
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* =================================================================
          PANEL LATERAL NÚMEROS EXCLUIDOS DEL BOT
         ================================================================= */}
      <Sheet
        open={canConfigureSellerAgent && isExcludedModalOpen}
        onOpenChange={setIsExcludedModalOpen}
      >
        <SheetContent side="right" className="z-[125] w-full sm:max-w-[30rem] p-0 gap-0 overflow-y-auto overflow-x-hidden text-slate-700">
          <SheetHeader className="px-4 pt-[max(0.875rem,env(safe-area-inset-top))] pb-3.5 pr-12 border-b border-slate-200 sticky top-0 bg-white z-20 shrink-0">
            <SheetTitle className="text-base md:text-lg font-bold text-slate-900">
              Números sin bot
            </SheetTitle>
          </SheetHeader>

          <div className="p-4 space-y-3 flex-1">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAddExcludedPhone();
              }}
              className="flex items-center gap-2"
            >
              <Input
                type="tel"
                value={excludedPhoneInput}
                onChange={(e) => setExcludedPhoneInput(e.target.value)}
                placeholder="+51 987 654 321"
                className="flex-1 min-w-0 h-11 md:h-9 text-base md:text-sm"
              />
              <Button
                type="submit"
                disabled={savingExcludedPhones || !excludedPhoneInput.trim()}
                className="h-11 md:h-9 px-3.5 font-bold shrink-0"
              >
                <IoAddOutline className="w-4 h-4 stroke-[2.5]" />
                <span>Agregar</span>
              </Button>
            </form>

            {selectedConversation && selectedConvExcludablePhone && !isSelectedConvExcluded && (
              <Button
                type="button"
                variant="outline"
                disabled={savingExcludedPhones}
                onClick={() => void handleAddExcludedPhone(selectedConvExcludablePhone)}
                className="w-full justify-between bg-slate-50 hover:bg-slate-100 min-h-11 md:min-h-0 h-auto py-2 px-3 font-normal"
              >
                <span className="truncate font-medium tabular-nums text-slate-800">+{selectedConvExcludablePhone}</span>
                <span className="text-[#1b4d3e] font-bold shrink-0">+ Excluir</span>
              </Button>
            )}

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              {excludedPhones.length === 0 ? (
                <div className="py-7 px-3 text-center text-sm text-slate-400">
                  Sin números excluidos
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {excludedPhones.map((phone) => (
                    <li
                      key={phone}
                      className="px-3 py-2 flex items-center justify-between gap-2.5 bg-white hover:bg-slate-50/70 transition-colors"
                    >
                      <span className="text-sm font-medium text-slate-800 tabular-nums">
                        +{phone}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={savingExcludedPhones}
                        onClick={() => void handleRemoveExcludedPhone(phone)}
                        aria-label={`Quitar +${phone}`}
                        className="md:size-8 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      >
                        <IoTrashOutline className="w-4 h-4" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <SheetFooter className="px-4 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-slate-100 bg-white sticky bottom-0 z-20 shrink-0">
            <Button
              type="button"
              onClick={() => setIsExcludedModalOpen(false)}
              className="w-full h-12 md:h-10 font-bold"
            >
              Listo
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* =================================================================
          VISOR DE IMÁGENES EN PANTALLA COMPLETA
         ================================================================= */}
      <Dialog
        open={Boolean(lightboxImageUrl)}
        onOpenChange={(open) => {
          if (!open) setLightboxImageUrl(null);
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="z-[150] max-w-[95vw] w-auto bg-transparent border-0 shadow-none p-0 flex items-center justify-center"
        >
          <DialogTitle className="sr-only">Vista ampliada de imagen</DialogTitle>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setLightboxImageUrl(null)}
            aria-label="Cerrar imagen"
            className="fixed top-[max(1rem,env(safe-area-inset-top))] right-4 rounded-full bg-white/15 hover:bg-white/25 text-white hover:text-white"
          >
            <IoCloseOutline className="w-6 h-6" />
          </Button>
          {resolvedLightboxUrl || (lightboxImageUrl && !isPrivateMediaUrl(lightboxImageUrl)) ? (
            <img
              src={resolvedLightboxUrl || lightboxImageUrl || ''}
              alt="Vista ampliada"
              className="max-w-full max-h-[90dvh] object-contain rounded-lg shadow-2xl"
            />
          ) : (
            <div className="text-sm text-white/90 bg-slate-900/80 px-4 py-2 rounded-lg">
              {lightboxStatus === 'expired'
                ? 'Archivo expirado, consúltalo en tu WhatsApp'
                : lightboxStatus === 'error'
                  ? 'No se pudo cargar la imagen'
                  : 'Cargando imagen...'}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* =================================================================
          MODAL GUÍA: CÓMO DESCONECTAR TU WHATSAPP
         ================================================================= */}
      <Dialog
        open={isDisconnectGuideOpen}
        onOpenChange={(open) => {
          setIsDisconnectGuideOpen(open);
          if (viewMode === 'canal-whatsapp') {
            onChannelSectionChangeRef.current?.(open ? 'guia-desconexion' : null, 'push');
          }
        }}
      >
        <DialogContent className="z-[125] md:max-w-[27.5rem] max-h-[90dvh] overflow-y-auto p-0 gap-0 text-slate-700">
          <DialogHeader className="flex-row items-center gap-2 space-y-0 px-4 py-3 border-b border-slate-100 pr-12">
            <span className="w-7 h-7 rounded-lg bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
              <IoBookOutline className="w-4 h-4" />
            </span>
            <DialogTitle className="text-base font-bold text-slate-900 leading-tight">
              Cómo desconectar tu WhatsApp
            </DialogTitle>
          </DialogHeader>

          <div className="p-4 space-y-2.5">
            <p className="text-xs sm:text-sm text-slate-600 leading-snug">
              Si tu número estuvo conectado anteriormente a otra herramienta o sesión web, cierra esa vinculación primero para evitar errores:
            </p>

            <ol className="space-y-2 text-xs sm:text-sm text-slate-700">
              <li className="rounded-xl border border-slate-200/80 bg-slate-50/75 p-2.5 leading-snug">
                <span className="font-bold text-slate-900">1. Dispositivos vinculados:</span>{' '}
                Abre WhatsApp o WhatsApp Business en tu celular, entra a <strong>Ajustes / Menú → Dispositivos vinculados</strong> y cierra cualquier sesión anterior que no reconozcas.
              </li>
              <li className="rounded-xl border border-slate-200/80 bg-slate-50/75 p-2.5 leading-snug">
                <span className="font-bold text-slate-900">2. Si usabas otra plataforma API:</span>{' '}
                Desvincula el número desde el panel de ese proveedor o desde Meta Business Manager antes de iniciar aquí.
              </li>
              <li className="rounded-xl border border-slate-200/80 bg-slate-50/75 p-2.5 leading-snug">
                <span className="font-bold text-slate-900">3. Vuelve a conectar:</span>{' '}
                Regresa a esta pantalla y toca <strong>Conectar mi WhatsApp Business actual</strong> para escanear el código QR.
              </li>
            </ol>
          </div>

          <DialogFooter className="px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:py-2.5 border-t border-slate-100 bg-slate-50/70 rounded-b-2xl">
            <Button
              type="button"
              onClick={() => setIsDisconnectGuideOpen(false)}
              className="w-full h-12 md:h-9 md:w-auto px-5"
            >
              Entendido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* =================================================================
          DRAWERS, SHEETS & MODALES DE CONVERSACIÓN
         ================================================================= */}
      <ContactDetailsDrawer
        isOpen={isContactDrawerOpen}
        onClose={() => openContactDrawer(false)}
        conversation={selectedConversation}
        orders={orders}
        customers={customers}
        allTags={inboxTags}
        onToggleTag={(convId, tagId) => handleToggleConversationTag(convId, tagId)}
        onCreateAndAttachTag={(convId, label) => handleCreateAndAttachTag(convId, label)}
        onSaveContactFields={handleSaveContactFields}
        canManageGlobalTags={canManageGlobalTags}
      />

      <ConversationOrderDrawer
        isOpen={isOrderDrawerOpen}
        onClose={() => openOrderDrawer(false)}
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
            onOpenNewOrder={() => openOrderDrawer(true)}
            onToggleTag={(convId, tagId) => void handleToggleConversationTag(convId, tagId)}
            onCopyLink={() => void handleCopyConversationLink(selectedConversation)}
            onAnalyzeWithMaya={() => void handleAnalyzeWithMaya(selectedConversation)}
            onOpenContactDrawer={() => openContactDrawer(true)}
            onToggleComplete={() => {
              if (selectedConversation.completed) void handleReopen(selectedConversation);
              else void handleComplete(selectedConversation);
            }}
            canConfigureSellerAgent={canConfigureSellerAgent}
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
            onOpenContactDrawer={() => openContactDrawer(true)}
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

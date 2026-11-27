import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MainTab, Product, StoreSettings } from '../types';
import {
  IoAddOutline,
  IoAttachOutline,
  IoChevronBackOutline,
  IoCloseOutline,
  IoCopyOutline,
  IoEllipsisHorizontal,
  IoHappyOutline,
  IoInformationCircleOutline,
  IoLocationOutline,
  IoMicOutline,
  IoSend,
  IoSparklesOutline,
  IoStarOutline,
  IoTimeOutline,
  MenuVendedorIcon,
} from './Icons';
import { notifyAction } from './ActionToast';
import { TypingDotsBubble } from './TypingDotsBubble';
import {
  loadWorkspaceConfig,
  MayaAssistantMessage,
  MayaAssistantSession,
  openGlobalFeedbackModal,
  publishAgentSnapshot,
  saveWorkspaceConfigSection,
  serializeAgentBundleForBackend,
  SimulatorChatMessage,
  SimulatorTestSession,
} from '../services/workspaceConfigService';
import {
  AgentConversationState,
  chatPlatformAgentApi,
  confirmPlatformAgentApi,
  simulateChatbotApi,
} from '../services/chatbotService';
import { Avatar, AvatarFallback } from './ui/avatar';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Input } from './ui/input';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import { AudioPlayerBox, VideoPlayerBox } from './MediaPlayers';
import { resolveStorePermissions } from '../utils/rolePermissions';

interface TestSellerMayaWidgetProps {
  settings: StoreSettings;
  products: Product[];
  sellerActive?: boolean;
  onToggleSellerActive?: (next: boolean) => void;
  onPublishSettings?: () => Promise<void> | void;
  onNavigate?: (tab: MainTab, subTab?: string) => void;
  hideMobileLauncher?: boolean;
}

const MayaAvatarBadge: React.FC<{ size?: 'sm' | 'md' }> = ({ size = 'md' }) => (
  <span
    className={`rounded-full bg-gradient-to-br from-[#164e43] to-[#0f362e] border border-emerald-400/40 text-emerald-100 flex items-center justify-center shrink-0 shadow-2xs ${
      size === 'sm' ? 'w-5 h-5' : 'w-8 h-8'
    }`}
  >
    <IoSparklesOutline className={size === 'sm' ? 'w-3 h-3' : 'w-4 h-4'} />
  </span>
);

const nowHHMM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

const QUICK_TEST_PROMPTS = [
  '¿Qué producto tienes disponible?',
  '¿Haces entregas a mi región?',
  'No sé qué elegir, ¿puedes ayudarme?',
];

export const TestSellerMayaWidget: React.FC<TestSellerMayaWidgetProps> = ({
  settings,
  products,
  sellerActive = true,
  onToggleSellerActive,
  onPublishSettings,
  onNavigate,
  hideMobileLauncher = false,
}) => {
  const perms = resolveStorePermissions(settings);
  const canUseMaya = perms.canUseAdminAgent;
  const canConfigureSeller = perms.canConfigureSellerAgent;
  const slug = settings.username;
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'test' | 'maya'>('test');
  const effectiveTab = canUseMaya ? activeTab : 'test';
  const [wsBundle, setWsBundle] = useState(() => loadWorkspaceConfig(slug));
  const [testInput, setTestInput] = useState('');
  const [mayaInput, setMayaInput] = useState('');
  const [isTestTyping, setIsTestTyping] = useState(false);
  const [isMayaTyping, setIsMayaTyping] = useState(false);
  const [showModeInfo, setShowModeInfo] = useState(false);
  const [showTestHistory, setShowTestHistory] = useState(false);
  const [showMayaMenu, setShowMayaMenu] = useState(false);
  const [agentConvState, setAgentConvState] = useState<AgentConversationState>({
    currentNodeId: 'saludo',
    turnCount: 0,
    collectedData: {},
  });

  // Draggable launcher position (bottom-right default)
  const [launcherPos, setLauncherPos] = useState<{ x: number; y: number } | null>(null);
  const dragStateRef = useRef<{
    dragging: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ dragging: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const launcherRef = useRef<HTMLDivElement>(null);
  const mayaHistoryBtnRef = useRef<HTMLButtonElement>(null);
  const testScrollRef = useRef<HTMLDivElement>(null);
  const mayaScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sync = () => setWsBundle(loadWorkspaceConfig(slug));
    sync();
    window.addEventListener('lidini:workspace-cfg-changed', sync);
    return () => window.removeEventListener('lidini:workspace-cfg-changed', sync);
  }, [slug]);

  const simulator = wsBundle.simulator;
  const activeTestSession: SimulatorTestSession = useMemo(() => {
    return (
      simulator.testSessions.find((s) => s.id === simulator.activeTestSessionId) ||
      simulator.testSessions[0]
    );
  }, [simulator]);

  const activeMayaSession: MayaAssistantSession = useMemo(() => {
    return (
      simulator.mayaSessions.find((s) => s.id === simulator.activeMayaSessionId) ||
      simulator.mayaSessions[0]
    );
  }, [simulator]);

  useEffect(() => {
    testScrollRef.current?.scrollTo({
      top: testScrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [activeTestSession.messages.length, isTestTyping, isOpen, effectiveTab]);

  useEffect(() => {
    mayaScrollRef.current?.scrollTo({
      top: mayaScrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [activeMayaSession.messages.length, isMayaTyping, isOpen, effectiveTab]);

  const updateSimulator = (nextSim: typeof simulator) => {
    setWsBundle((prev) => ({ ...prev, simulator: nextSim }));
    saveWorkspaceConfigSection(slug, 'simulator', nextSim);
  };

  // Drag handlers for floating launcher
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const ds = dragStateRef.current;
      if (!ds.dragging) return;
      const dx = e.clientX - ds.startX;
      const dy = e.clientY - ds.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) ds.moved = true;
      const el = launcherRef.current;
      const w = el?.offsetWidth || 252;
      const h = el?.offsetHeight || 52;
      const clampedX = Math.max(10, Math.min(window.innerWidth - w - 10, ds.origX + dx));
      const clampedY = Math.max(10, Math.min(window.innerHeight - h - 10, ds.origY + dy));
      setLauncherPos({ x: clampedX, y: clampedY });
    };
    const onPointerUp = () => {
      dragStateRef.current.dragging = false;
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  const sendTestMessage = async (rawText?: string, locationLabel?: string) => {
    const text = (rawText ?? testInput).trim();
    if ((!text && !locationLabel) || isTestTyping) return;
    const customerMsg: SimulatorChatMessage = {
      id: `sim-u-${Date.now()}`,
      sender: 'customer',
      text: text || 'Ubicación compartida',
      time: nowHHMM(),
      locationLabel,
    };

    const nextTitle =
      activeTestSession.messages.length === 0 ? (text || 'Ubicación simulada').slice(0, 42) : activeTestSession.title;

    const recentHistory = activeTestSession.messages.slice(-8).map((m) => ({
      sender: m.sender === 'customer' ? 'client' : 'ai',
      text: m.text,
    }));

    const updatedSessions = simulator.testSessions.map((s) =>
      s.id === activeTestSession.id
        ? { ...s, title: nextTitle, updatedAt: 'Ahora', messages: [...s.messages, customerMsg] }
        : s
    );
    updateSimulator({ ...simulator, testSessions: updatedSessions });
    if (!rawText) setTestInput('');
    setIsTestTyping(true);

    const latestBundle = loadWorkspaceConfig(slug);
    const promptForBot = locationLabel
      ? `${text || 'Envío mi ubicación'} (${locationLabel})`
      : text || 'envio ubicación';

    const apiRes = await simulateChatbotApi(
      {
        message: promptForBot,
        mode: simulator.testMode,
        draftOverride:
          simulator.testMode === 'borrador' ? serializeAgentBundleForBackend(latestBundle) : undefined,
        conversationState: agentConvState,
        recentHistory,
        customerName: 'Cliente de prueba',
      },
      slug,
      settings.id
    );

    let replyText: string;
    let attachmentLabel: string | undefined;

    let sellerBubbles: SimulatorChatMessage[] = [];
    const baseTs = Date.now();
    const nowTime = nowHHMM();

    if (apiRes.success) {
      if (typeof apiRes.sellerActive === 'boolean' && apiRes.sellerActive !== sellerActive) {
        window.dispatchEvent(
          new CustomEvent('lidini:team-modules-changed', {
            detail: { sellerActive: apiRes.sellerActive },
          })
        );
      }
      if (apiRes.nextState) setAgentConvState(apiRes.nextState);
      if (apiRes.pausedBlocked && apiRes.replyText) {
        attachmentLabel = 'Vendedor pausado';
        sellerBubbles = [
          {
            id: `sim-s-${baseTs}`,
            sender: 'seller',
            text: apiRes.replyText,
            time: nowTime,
            attachmentLabel,
          },
        ];
      } else if (apiRes.outboundMessages && apiRes.outboundMessages.length > 0) {
        if (apiRes.activeNodeTitle) {
          const sourcesText =
            apiRes.matchedSources && apiRes.matchedSources.length > 0
              ? ` · ${apiRes.matchedSources.join(', ')}`
              : '';
          attachmentLabel = `${apiRes.activeNodeTitle}${sourcesText}`;
        }
        sellerBubbles = apiRes.outboundMessages.map((om, idx) => ({
          id: `sim-s-${baseTs}-${idx}`,
          sender: 'seller',
          text: (om.text || '').trim() || om.media?.title || '',
          time: nowTime,
          attachmentLabel: idx === apiRes.outboundMessages!.length - 1 ? attachmentLabel : undefined,
          ...(om.media ? { mediaAttachments: [om.media] } : {}),
        }));
      } else if (apiRes.replyMessages && apiRes.replyMessages.length > 0) {
        if (apiRes.activeNodeTitle) {
          const sourcesText =
            apiRes.matchedSources && apiRes.matchedSources.length > 0
              ? ` · ${apiRes.matchedSources.join(', ')}`
              : '';
          attachmentLabel = `${apiRes.activeNodeTitle}${sourcesText}`;
        }
        sellerBubbles = apiRes.replyMessages.map((msgText, idx) => ({
          id: `sim-s-${baseTs}-${idx}`,
          sender: 'seller',
          text: msgText,
          time: nowTime,
          attachmentLabel: idx === apiRes.replyMessages!.length - 1 ? attachmentLabel : undefined,
          ...(idx === apiRes.replyMessages!.length - 1 && apiRes.mediaAttachments?.length
            ? { mediaAttachments: apiRes.mediaAttachments }
            : {}),
        }));
      } else if (apiRes.replyText) {
        replyText = apiRes.replyText;
        if (apiRes.activeNodeTitle) {
          const sourcesText =
            apiRes.matchedSources && apiRes.matchedSources.length > 0
              ? ` · ${apiRes.matchedSources.join(', ')}`
              : '';
          attachmentLabel = `${apiRes.activeNodeTitle}${sourcesText}`;
        }
        sellerBubbles = [
          {
            id: `sim-s-${baseTs}`,
            sender: 'seller',
            text: replyText,
            time: nowTime,
            attachmentLabel,
            ...(apiRes.mediaAttachments?.length
              ? { mediaAttachments: apiRes.mediaAttachments }
              : {}),
          },
        ];
      } else if (apiRes.skippedAsPersonal) {
        replyText = '(Sin respuesta automática: el mensaje parece conversación personal, no de compra.)';
        attachmentLabel = 'Filtro anti-spam';
        sellerBubbles = [
          {
            id: `sim-s-${baseTs}`,
            sender: 'seller',
            text: replyText,
            time: nowTime,
            attachmentLabel,
          },
        ];
      } else {
        replyText = 'No se generó respuesta para este turno.';
        sellerBubbles = [
          {
            id: `sim-s-${baseTs}`,
            sender: 'seller',
            text: replyText,
            time: nowTime,
            attachmentLabel,
          },
        ];
      }
    } else {
      replyText = `⚠️ ${apiRes.error || 'No se pudo obtener respuesta de la IA en este momento.'}`;
      attachmentLabel = 'Error de IA';
      notifyAction(apiRes.error || 'IA no disponible en el servidor', 'info');
      sellerBubbles = [
        {
          id: `sim-s-${baseTs}`,
          sender: 'seller',
          text: replyText,
          time: nowTime,
          attachmentLabel,
        },
      ];
    }

    const cur = loadWorkspaceConfig(slug).simulator;
    const afterSessions = cur.testSessions.map((s) =>
      s.id === cur.activeTestSessionId
        ? { ...s, updatedAt: 'Ahora', messages: [...s.messages, ...sellerBubbles] }
        : s
    );
    updateSimulator({ ...cur, testSessions: afterSessions });
    setIsTestTyping(false);
  };

  const startNewTestSession = () => {
    const newId = `sim-${Date.now()}`;
    const newSess: SimulatorTestSession = {
      id: newId,
      title: 'Nueva prueba',
      updatedAt: 'Ahora',
      messages: [],
    };
    setAgentConvState({ currentNodeId: 'saludo', turnCount: 0, collectedData: {} });
    updateSimulator({
      ...simulator,
      activeTestSessionId: newId,
      testSessions: [newSess, ...simulator.testSessions].slice(0, 12),
    });
    setShowTestHistory(false);
  };

  const sendMayaMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canUseMaya) return;
    const text = mayaInput.trim();
    if (!text || isMayaTyping) return;

    const historyForApi = activeMayaSession.messages.slice(-10).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    const userMsg: MayaAssistantMessage = {
      id: `maya-u-${Date.now()}`,
      role: 'user',
      text,
      time: nowHHMM(),
    };
    const nextTitle =
      activeMayaSession.messages.length <= 1 ? text.slice(0, 38) : activeMayaSession.title;
    const updatedSessions = simulator.mayaSessions.map((s) =>
      s.id === activeMayaSession.id
        ? { ...s, title: nextTitle, messages: [...s.messages, userMsg] }
        : s
    );
    updateSimulator({ ...simulator, mayaSessions: updatedSessions });
    setMayaInput('');
    setIsMayaTyping(true);

    const apiRes = await chatPlatformAgentApi({
      mode: 'administracion',
      message: text,
      storeId: settings.id,
      history: historyForApi,
    });

    const replyMsg: MayaAssistantMessage = apiRes.ok
      ? {
          id: `maya-a-${Date.now()}`,
          role: 'assistant',
          text: apiRes.replyText || 'Listo.',
          time: nowHHMM(),
          pendingConfirmation: apiRes.pendingConfirmation || null,
        }
      : {
          id: `maya-a-${Date.now()}`,
          role: 'assistant',
          text:
            apiRes.error === 'AI_NOT_CONFIGURED'
              ? 'La IA no está configurada en el servidor (falta AI_API_KEY o AI_MODEL). Configúrala para conversar con Maya.'
              : apiRes.error || 'No se pudo obtener respuesta de Maya IA.',
          time: nowHHMM(),
          isError: true,
        };

    const cur = loadWorkspaceConfig(slug).simulator;
    const afterSessions = cur.mayaSessions.map((s) =>
      s.id === cur.activeMayaSessionId
        ? { ...s, messages: [...s.messages, replyMsg] }
        : s
    );
    updateSimulator({ ...cur, mayaSessions: afterSessions });
    setIsMayaTyping(false);
  };

  const handleConfirmMayaAction = async (
    messageId: string,
    confirmationId: string,
    approve: boolean
  ) => {
    if (!canUseMaya) return;
    setIsMayaTyping(true);
    const res = await confirmPlatformAgentApi({
      confirmationId,
      approve,
      storeId: settings.id,
    });
    const cur = loadWorkspaceConfig(slug).simulator;
    const followUp: MayaAssistantMessage = {
      id: `maya-c-${Date.now()}`,
      role: 'assistant',
      text: res.ok
        ? res.message || (approve ? 'Acción ejecutada correctamente.' : 'Acción cancelada.')
        : res.error || 'No se pudo procesar la confirmación.',
      time: nowHHMM(),
      isError: !res.ok,
    };
    const afterSessions = cur.mayaSessions.map((s) =>
      s.id === cur.activeMayaSessionId
        ? {
            ...s,
            messages: [
              ...s.messages.map((m) =>
                m.id === messageId
                  ? {
                      ...m,
                      confirmationStatus: approve ? ('approved' as const) : ('rejected' as const),
                    }
                  : m
              ),
              followUp,
            ],
          }
        : s
    );
    updateSimulator({ ...cur, mayaSessions: afterSessions });
    setIsMayaTyping(false);
  };

  const startNewMayaSession = () => {
    const newId = `maya-${Date.now()}`;
    const d = new Date();
    const dateLabel = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(-2)}, ${nowHHMM()}`;
    const newSess: MayaAssistantSession = {
      id: newId,
      title: 'Nueva conversación',
      dateLabel,
      messages: [],
    };
    updateSimulator({
      ...simulator,
      activeMayaSessionId: newId,
      mayaSessions: [newSess, ...simulator.mayaSessions].slice(0, 12),
    });
    setShowMayaMenu(false);
  };

  const hasDraftPending = wsBundle.sellerOverview.hasUnpublishedDraft;

  const handlePublishFromDrawer = async () => {
    if (!canConfigureSeller) return;
    const ts = new Date().toISOString();
    const ok = await publishAgentSnapshot(slug, ts, settings.id);
    await Promise.resolve(onPublishSettings?.());
    notifyAction(
      ok ? 'Cambios publicados para tu vendedor IA' : 'Publicación guardada localmente',
      ok ? 'success' : 'info'
    );
  };

  return (
    <>
      {/* Draggable Floating Launcher (AI icon collapsed on mobile, dual-action dock on desktop) */}
      {!isOpen && (
        <div
          ref={launcherRef}
          role="button"
          tabIndex={0}
          aria-label="Prueba tu vendedor · Maya"
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsOpen(true);
            }
          }}
          onPointerDown={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            dragStateRef.current = {
              dragging: true,
              moved: false,
              startX: e.clientX,
              startY: e.clientY,
              origX: rect.left,
              origY: rect.top,
            };
          }}
          onClick={() => {
            if (dragStateRef.current.moved) return;
            setIsOpen(true);
          }}
          style={
            launcherPos
              ? { left: `${launcherPos.x}px`, top: `${launcherPos.y}px` }
              : undefined
          }
          className={`${hideMobileLauncher ? 'hidden md:flex' : 'flex'} fixed z-[85] items-center justify-center md:justify-start md:gap-1.5 w-12 h-12 md:w-auto md:h-auto p-1 md:p-1.5 rounded-full bg-gradient-to-r from-[#0d2b25]/95 via-[#113730]/95 to-[#164e43]/95 hover:from-[#0b2520] hover:to-[#14473d] backdrop-blur-xl text-white shadow-[0_12px_30px_-8px_rgba(12,39,34,0.6),0_2px_8px_rgba(0,0,0,0.22)] border border-emerald-400/25 hover:border-emerald-300/45 cursor-grab active:cursor-grabbing select-none touch-none transition-all duration-200 ${
            launcherPos ? '' : 'right-4 bottom-[86px] md:right-5 md:bottom-5'
          }`}
        >
          {/* Mobile compact launcher */}
          <span
            title={sellerActive ? 'Vendedor IA activo' : 'Vendedor IA pausado'}
            className="md:hidden relative w-9 h-9 rounded-full bg-gradient-to-br from-[#1a6153] to-[#0f362e] border border-emerald-300/35 text-emerald-100 flex items-center justify-center shrink-0 shadow-inner"
          >
            <IoSparklesOutline className="w-[18px] h-[18px]" />
            <span
              className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#0e2d27] ${
                sellerActive ? 'bg-[#34d399]' : 'bg-amber-400'
              }`}
            />
          </span>

          {/* Desktop left action: Test Seller */}
          <button
            type="button"
            title={
              sellerActive
                ? 'Probar vendedor IA (Activo)'
                : 'Probar vendedor IA (Pausado)'
            }
            onClick={(e) => {
              e.stopPropagation();
              if (dragStateRef.current.moved) return;
              setActiveTab('test');
              setIsOpen(true);
            }}
            className="hidden md:inline-flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-full hover:bg-white/10 active:scale-[0.98] transition-all cursor-pointer"
          >
            <span className="relative w-7 h-7 rounded-full bg-gradient-to-br from-[#1b6355] to-[#103830] border border-emerald-300/35 text-emerald-100 flex items-center justify-center shrink-0">
              <MenuVendedorIcon className="w-3.5 h-3.5" />
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#0f302a] ${
                  sellerActive ? 'bg-[#34d399]' : 'bg-amber-400'
                }`}
              />
            </span>
            <span className="text-[12.5px] font-semibold tracking-tight text-white/95 whitespace-nowrap">
              Prueba tu vendedor
            </span>
          </button>

          {/* Desktop right action: Maya AI Copilot */}
          {canUseMaya && (
            <button
              type="button"
              title="Abrir asistente Maya"
              onClick={(e) => {
                e.stopPropagation();
                if (dragStateRef.current.moved) return;
                setActiveTab('maya');
                setIsOpen(true);
              }}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-gradient-to-r from-[#10b981] to-[#059669] hover:from-[#34d399] hover:to-[#10b981] active:scale-[0.97] text-[#052e24] text-[12px] font-bold tracking-tight shadow-sm shadow-black/25 cursor-pointer transition-all"
            >
              <IoSparklesOutline className="w-3.5 h-3.5 shrink-0" />
              <span>Maya</span>
            </button>
          )}
        </div>
      )}

      {/* Expandable Dual-Tab Phone Simulator Drawer (full screen on mobile, phone card on md+) */}
      {isOpen && (
        <div className="fixed inset-0 md:inset-auto md:right-5 md:bottom-5 z-[95] w-full h-[100dvh] md:w-[372px] md:max-w-[calc(100vw-40px)] md:h-[650px] md:max-h-[calc(100dvh-28px)] rounded-none md:rounded-[30px] border-0 md:border-[4px] md:border-slate-900 bg-white md:shadow-2xl flex flex-col overflow-hidden overscroll-contain animate-scale-in">
          {/* Top Switcher Bar */}
          <div className="px-3 pt-[max(0.625rem,env(safe-area-inset-top))] pb-2.5 md:py-2.5 bg-white border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
            {effectiveTab === 'maya' ? (
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={() => setActiveTab('test')}
                aria-label="Volver"
                className="w-8 h-8 rounded-full border-slate-200 text-slate-600 hover:bg-slate-50 shrink-0"
              >
                <IoChevronBackOutline className="w-4 h-4" />
              </Button>
            ) : (
              <div className="w-1 shrink-0" />
            )}

            <Tabs
              value={effectiveTab}
              onValueChange={(v) => {
                if (v === 'maya' && !canUseMaya) return;
                setActiveTab(v as 'test' | 'maya');
              }}
            >
              <TabsList className="inline-flex h-auto items-center p-1 rounded-full bg-slate-100 border border-slate-200/70">
                <TabsTrigger
                  value="test"
                  className="px-3 py-1 rounded-full text-[12.5px] font-semibold data-[state=active]:bg-white data-[state=active]:text-[#164e43]"
                >
                  Prueba tu vendedor
                </TabsTrigger>
                {canUseMaya && (
                  <TabsTrigger
                    value="maya"
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12.5px] font-semibold data-[state=active]:bg-white data-[state=active]:text-slate-900"
                  >
                    <MayaAvatarBadge size="sm" />
                    <span>Maya</span>
                  </TabsTrigger>
                )}
              </TabsList>
            </Tabs>

            {effectiveTab === 'maya' ? (
              <div className="flex items-center gap-1 relative">
                <Popover open={showMayaMenu} onOpenChange={setShowMayaMenu}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label="Opciones de Maya"
                      className="w-8 h-8 rounded-full border-slate-200 text-slate-600 hover:bg-slate-50"
                    >
                      <IoEllipsisHorizontal className="w-4 h-4" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="end"
                    sideOffset={8}
                    onPointerDownOutside={(e) => {
                      if (mayaHistoryBtnRef.current?.contains(e.target as Node)) {
                        e.preventDefault();
                      }
                    }}
                    className="z-[110] w-64 rounded-2xl border-slate-200 shadow-2xl p-2 text-[13px]"
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={startNewMayaSession}
                      className="w-full h-auto justify-start gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-50 text-slate-800 font-medium text-left"
                    >
                      <IoAddOutline className="w-4 h-4 text-slate-500" />
                      <span>Nueva conversación</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        setShowMayaMenu(false);
                        openGlobalFeedbackModal();
                      }}
                      className="w-full h-auto justify-start gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-50 text-slate-800 font-medium text-left"
                    >
                      <IoStarOutline className="w-4 h-4 text-slate-500" />
                      <span>Dar mi opinión</span>
                    </Button>

                    <div className="my-1.5 border-t border-slate-100" />
                    <div className="px-3 py-1 text-[11px] font-semibold text-slate-400">
                      Conversaciones en este navegador
                    </div>

                    <div className="max-h-48 overflow-y-auto space-y-0.5">
                      {simulator.mayaSessions.map((sess) => {
                        const isActive = sess.id === activeMayaSession.id;
                        return (
                          <Button
                            key={sess.id}
                            type="button"
                            variant="ghost"
                            onClick={() => {
                              updateSimulator({ ...simulator, activeMayaSessionId: sess.id });
                              setShowMayaMenu(false);
                            }}
                            className="w-full h-auto items-start justify-start gap-2 px-3 py-2 rounded-xl hover:bg-slate-50 text-left font-normal"
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${
                                isActive ? 'bg-slate-900' : 'bg-transparent'
                              }`}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-[12.5px] font-semibold text-slate-900 truncate">
                                {sess.title}
                              </div>
                              <div className="text-[11px] text-slate-400">{sess.dateLabel}</div>
                            </div>
                          </Button>
                        );
                      })}
                    </div>
                  </PopoverContent>
                </Popover>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setIsOpen(false)}
                  aria-label="Cerrar simulador"
                  className="w-8 h-8 rounded-full hover:bg-slate-100 text-slate-500"
                >
                  <IoCloseOutline className="w-4.5 h-4.5" />
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setIsOpen(false)}
                aria-label="Cerrar simulador"
                className="w-8 h-8 rounded-full hover:bg-slate-100 text-slate-500 shrink-0"
              >
                <IoCloseOutline className="w-4.5 h-4.5" />
              </Button>
            )}
          </div>

          {/* ==============================================================
              TAB 1: PRUEBA TU VENDEDOR (WhatsApp Live Store Simulator)
             ============================================================== */}
          {effectiveTab === 'test' && (
            <>
              {/* Emerald WhatsApp Header */}
              <div className="bg-[#164e43] text-white px-3.5 py-2.5 space-y-2 shrink-0 relative">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar className="size-8 border border-white/20">
                      <AvatarFallback className="bg-white/15 text-white text-xs font-bold uppercase">
                        {(slug?.[0] || settings.businessName?.[0] || 'L').toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <span className="text-[14px] font-bold truncate">
                      {slug || settings.businessName || 'Mi tienda'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Popover open={showTestHistory} onOpenChange={setShowTestHistory}>
                      <PopoverTrigger asChild>
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          className="px-2.5 py-1 h-auto rounded-full bg-white/10 hover:bg-white/20 hover:text-white border border-white/20 text-white text-[11.5px] font-semibold"
                        >
                          Historial
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        align="end"
                        sideOffset={8}
                        className="z-[110] w-72 bg-white text-slate-800 rounded-2xl border-slate-200 shadow-2xl py-1.5 px-0 max-h-64 overflow-y-auto"
                      >
                        {simulator.testSessions.map((sess) => (
                          <Button
                            key={sess.id}
                            type="button"
                            variant="ghost"
                            onClick={() => {
                              updateSimulator({ ...simulator, activeTestSessionId: sess.id });
                              setShowTestHistory(false);
                            }}
                            className={`w-full h-auto flex-col items-start gap-0.5 px-4 py-2.5 rounded-none text-left hover:bg-slate-50 font-normal ${
                              sess.id === activeTestSession.id ? 'bg-[#ecfdf5]/70' : ''
                            }`}
                          >
                            <div className="text-[13px] font-semibold text-slate-900 truncate w-full">
                              {sess.title}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {sess.updatedAt} · {sess.messages.length}{' '}
                              {sess.messages.length === 1 ? 'msg' : 'msgs'}
                            </div>
                          </Button>
                        ))}
                      </PopoverContent>
                    </Popover>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={startNewTestSession}
                      className="px-2.5 py-1 h-auto rounded-full bg-white/10 hover:bg-white/20 hover:text-white border border-white/20 text-white text-[11.5px] font-semibold"
                    >
                      Nueva prueba
                    </Button>
                  </div>
                </div>

                {/* Publicado | Borrador Switcher + Info */}
                <div className="flex items-center gap-2 relative">
                  <Tabs
                    value={simulator.testMode}
                    onValueChange={(mode) => {
                      setAgentConvState({ currentNodeId: 'saludo', turnCount: 0, collectedData: {} });
                      updateSimulator({ ...simulator, testMode: mode as 'publicado' | 'borrador' });
                    }}
                  >
                    <TabsList className="inline-flex h-auto items-center p-0.5 rounded-full bg-black/20">
                      <TabsTrigger
                        value="publicado"
                        className="px-3 py-0.5 rounded-full text-[11.5px] font-semibold text-white/80 hover:text-white data-[state=active]:bg-white data-[state=active]:text-[#164e43]"
                      >
                        Publicado
                      </TabsTrigger>
                      <TabsTrigger
                        value="borrador"
                        className="px-3 py-0.5 rounded-full text-[11.5px] font-semibold text-white/80 hover:text-white data-[state=active]:bg-white data-[state=active]:text-[#164e43]"
                      >
                        Borrador
                      </TabsTrigger>
                    </TabsList>
                  </Tabs>

                  <Popover open={showModeInfo} onOpenChange={setShowModeInfo}>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Explicación Publicado y Borrador"
                        className="size-6 rounded-full text-white/80 hover:text-white hover:bg-white/10"
                      >
                        <IoInformationCircleOutline className="w-4 h-4" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      sideOffset={8}
                      className="z-[110] w-72 text-slate-700 rounded-2xl border-slate-200 shadow-2xl p-4 space-y-2.5 text-[12px]"
                    >
                      <div>
                        <p className="font-bold text-slate-900">Publicado</p>
                        <p className="text-slate-500 mt-0.5">
                          Tu vendedor responde igual que a tus clientes ahora mismo.
                        </p>
                      </div>
                      <div>
                        <p className="font-bold text-slate-900">Borrador</p>
                        <p className="text-slate-500 mt-0.5">
                          Responde con los cambios que todavía no publicas, para que los pruebes antes de activarlos.
                        </p>
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
              </div>

              {!sellerActive && (
                <div className="px-3.5 py-2 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-2 shrink-0">
                  <span className="text-[11.5px] font-semibold text-amber-900 truncate">
                    Vendedor IA pausado · No responde en vivo
                  </span>
                  {canConfigureSeller && onToggleSellerActive && (
                    <Button
                      type="button"
                      size="xs"
                      onClick={() => onToggleSellerActive(true)}
                      className="px-2.5 py-1 h-auto rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-[11px] font-semibold shrink-0"
                    >
                      Activar
                    </Button>
                  )}
                </div>
              )}

              {/* Chat Canvas */}
              <div
                ref={testScrollRef}
                className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-[#f2f6f3]"
                style={{
                  backgroundImage:
                    'radial-gradient(rgba(22, 78, 67, 0.06) 1px, transparent 1px)',
                  backgroundSize: '18px 18px',
                }}
              >
                {activeTestSession.messages.length === 0 ? (
                  <div className="pt-4 flex flex-col items-center gap-2.5">
                    {QUICK_TEST_PROMPTS.map((prompt) => (
                      <Button
                        key={prompt}
                        type="button"
                        variant="outline"
                        onClick={() => sendTestMessage(prompt)}
                        className="h-auto px-4 py-2.5 rounded-2xl bg-white hover:bg-[#ecfdf5] border-slate-200/80 text-[13px] font-medium text-slate-800 shadow-2xs text-center whitespace-normal"
                      >
                        {prompt}
                      </Button>
                    ))}
                  </div>
                ) : (
                  <>
                    {activeTestSession.messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex ${
                          msg.sender === 'customer' ? 'justify-end' : 'justify-start'
                        }`}
                      >
                        <div
                          className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-[13px] leading-relaxed shadow-2xs whitespace-pre-line ${
                            msg.sender === 'customer'
                              ? 'bg-[#dcfce7] text-slate-900 rounded-tr-sm'
                              : 'bg-white text-slate-800 border border-slate-200/70 rounded-tl-sm'
                          }`}
                        >
                          {msg.locationLabel && (
                            <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#164e43] mb-1">
                              <IoLocationOutline className="w-3.5 h-3.5" />
                              <span>{msg.locationLabel}</span>
                            </div>
                          )}
                          <div>{msg.text}</div>
                          {msg.mediaAttachments && msg.mediaAttachments.length > 0 && (
                            <div className="mt-2 space-y-1.5">
                              {msg.mediaAttachments.map((media, mIdx) => {
                                if (media.type === 'image') {
                                  return (
                                    <a
                                      key={`${media.url}-${mIdx}`}
                                      href={media.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="block rounded-xl overflow-hidden border border-slate-200 bg-slate-50"
                                    >
                                      <img
                                        src={media.url}
                                        alt={media.title}
                                        className="w-full max-h-40 object-cover"
                                      />
                                      <div className="px-2.5 py-1 text-[11px] font-medium text-slate-700 truncate">
                                        {media.title}
                                      </div>
                                    </a>
                                  );
                                }
                                if (media.type === 'audio') {
                                  return (
                                    <div
                                      key={`${media.url}-${mIdx}`}
                                      className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-2 space-y-1.5"
                                    >
                                      <div className="text-[11px] font-semibold text-[#164e43] truncate">
                                        {media.title || 'Audio'}
                                      </div>
                                      <AudioPlayerBox src={media.url} />
                                    </div>
                                  );
                                }
                                if (media.type === 'video') {
                                  return (
                                    <div
                                      key={`${media.url}-${mIdx}`}
                                      className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50"
                                    >
                                      <VideoPlayerBox
                                        src={media.url}
                                        title={media.title || 'Video'}
                                        className="rounded-none"
                                        mediaClassName="max-h-44"
                                      />
                                      <div className="px-2.5 py-1 text-[11px] font-medium text-slate-700 truncate">
                                        {media.title || 'Video'}
                                      </div>
                                    </div>
                                  );
                                }
                                return (
                                  <a
                                    key={`${media.url}-${mIdx}`}
                                    href={media.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-[11.5px] font-semibold text-[#164e43] hover:bg-emerald-50 transition-colors"
                                  >
                                    <span className="truncate">
                                      {media.type === 'pdf' ? '📄 ' : '🔗 '}
                                      {media.title}
                                    </span>
                                    <span className="text-[10px] uppercase tracking-wide shrink-0 opacity-75">
                                      {media.type === 'pdf' ? 'PDF' : 'Abrir'}
                                    </span>
                                  </a>
                                );
                              })}
                            </div>
                          )}
                          {msg.attachmentLabel && (
                            <div className="mt-2 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-[11.5px] font-semibold text-[#164e43]">
                              📎 {msg.attachmentLabel}
                            </div>
                          )}
                          <div className="text-[10px] text-slate-400 text-right mt-1 tabular-nums">
                            {msg.time}
                          </div>
                        </div>
                      </div>
                    ))}
                    {isTestTyping && (
                      <div className="flex justify-start">
                        <TypingDotsBubble variant="left-tail" ariaLabel="El vendedor está escribiendo" />
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Bottom Input Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendTestMessage();
                }}
                className="px-2.5 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] md:p-2.5 bg-white border-t border-slate-100 flex items-center gap-2 shrink-0"
              >
                <div className="flex-1 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-50 border border-slate-200 focus-within:border-[#164e43] focus-within:bg-white">
                  <IoHappyOutline className="w-4.5 h-4.5 text-slate-400 shrink-0" />
                  <Input
                    type="text"
                    value={testInput}
                    onChange={(e) => setTestInput(e.target.value)}
                    placeholder="Mensaje"
                    className="flex-1 min-w-0 h-auto border-0 shadow-none bg-transparent px-0 py-0 text-[13px] text-slate-900 placeholder:text-slate-400 focus-visible:ring-0"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    title="Simular ubicación"
                    onClick={() =>
                      sendTestMessage(
                        '¿Haces envíos a esta ubicación?',
                        'Lima, Miraflores (simulada)'
                      )
                    }
                    className="size-6 p-1 rounded-full text-[#164e43] hover:bg-[#ecfdf5] hover:text-[#164e43] shrink-0"
                  >
                    <IoLocationOutline className="w-4 h-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    title="Adjuntar imagen de prueba"
                    onClick={() =>
                      sendTestMessage('Te envío una captura de referencia del producto que busco')
                    }
                    className="size-6 p-1 rounded-full text-slate-400 hover:text-slate-700 shrink-0"
                  >
                    <IoAttachOutline className="w-4 h-4" />
                  </Button>
                </div>

                <Button
                  type="submit"
                  size="icon"
                  aria-label="Enviar mensaje de prueba"
                  className="w-9 h-9 rounded-full bg-[#10b981] hover:bg-[#059669] text-white shrink-0 shadow-2xs"
                >
                  <IoSend className="w-4 h-4" />
                </Button>
              </form>
            </>
          )}

          {/* ==============================================================
              TAB 2: MAYA COPILOT ASSISTANT
             ============================================================== */}
          {effectiveTab === 'maya' && canUseMaya && (
            <>
              {/* Action Subbar */}
              <div className="px-3.5 py-2 border-b border-slate-100 flex items-center justify-between gap-2 text-[12px] font-medium text-slate-600 shrink-0">
                <button
                  type="button"
                  onClick={startNewMayaSession}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                >
                  <IoAddOutline className="w-3.5 h-3.5" />
                  <span>Nueva conversación</span>
                </button>
                <button
                  ref={mayaHistoryBtnRef}
                  type="button"
                  onClick={() => setShowMayaMenu((v) => !v)}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                >
                  <IoTimeOutline className="w-3.5 h-3.5" />
                  <span>Historial</span>
                </button>
                <button
                  type="button"
                  onClick={() => openGlobalFeedbackModal()}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                >
                  <IoStarOutline className="w-3.5 h-3.5" />
                  <span>Dar mi opinión</span>
                </button>
              </div>

              {/* Draft Unpublished Banner */}
              {hasDraftPending && (
                <div className="px-3.5 py-2 bg-amber-50/90 border-b border-amber-200/70 flex items-center justify-between gap-2 shrink-0">
                  <span className="text-[11.5px] font-medium text-amber-900 leading-tight">
                    Cambios en borrador · tu vendedor aún no los usa
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => void handlePublishFromDrawer()}
                    className="px-3 py-1 h-auto rounded-full bg-white border-amber-300 hover:bg-amber-100/70 text-[11.5px] font-semibold text-amber-950 shrink-0"
                  >
                    Publicar
                  </Button>
                </div>
              )}

              {/* Copilot Chat Thread */}
              <div ref={mayaScrollRef} className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-white">
                {activeMayaSession.messages.length === 0 ? (
                  <div className="py-10 text-center space-y-3">
                    <div className="flex justify-center">
                      <MayaAvatarBadge size="md" />
                    </div>
                    <p className="text-[13px] font-semibold text-slate-800">
                      ¿En qué te ayudo hoy con tu tienda?
                    </p>
                    <div className="flex flex-wrap justify-center gap-1.5">
                      {[
                        'Resumen de mi stock actual',
                        '¿Cómo están mis zonas de envío?',
                        'Revisar mi catálogo visual',
                      ].map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          onClick={() => {
                            setMayaInput(suggestion);
                          }}
                          className="px-3 py-1.5 rounded-full bg-slate-50 hover:bg-[#ecfdf5] border border-slate-200 text-[12px] text-slate-700 cursor-pointer"
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  activeMayaSession.messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                          msg.role === 'user'
                            ? 'bg-slate-100 text-slate-900 rounded-tr-sm'
                            : msg.isError
                              ? 'bg-red-50 border border-red-200 text-red-800 rounded-tl-sm shadow-2xs'
                              : 'bg-white border border-slate-200/80 text-slate-800 rounded-tl-sm shadow-2xs'
                        }`}
                      >
                        <div className="whitespace-pre-line">{msg.text}</div>
                        {msg.pendingConfirmation && !msg.confirmationStatus && (
                          <Card className="mt-2.5 p-2.5 rounded-xl bg-amber-50 border-amber-200 space-y-2 shadow-none">
                            <p className="text-[11.5px] font-semibold text-amber-950">
                              {msg.pendingConfirmation.previewSummary}
                            </p>
                            <div className="flex items-center gap-2">
                              <Button
                                type="button"
                                size="xs"
                                disabled={isMayaTyping}
                                onClick={() =>
                                  void handleConfirmMayaAction(
                                    msg.id,
                                    msg.pendingConfirmation!.confirmationId,
                                    true
                                  )
                                }
                                className="px-2.5 py-1 h-auto rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-[11px] font-semibold"
                              >
                                Confirmar acción
                              </Button>
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                disabled={isMayaTyping}
                                onClick={() =>
                                  void handleConfirmMayaAction(
                                    msg.id,
                                    msg.pendingConfirmation!.confirmationId,
                                    false
                                  )
                                }
                                className="px-2.5 py-1 h-auto rounded-lg bg-white border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-semibold"
                              >
                                Cancelar
                              </Button>
                            </div>
                          </Card>
                        )}
                        {msg.confirmationStatus && (
                          <p className="mt-1.5 text-[11px] font-semibold text-[#164e43]">
                            {msg.confirmationStatus === 'approved' ? '✓ Acción aprobada' : '✕ Acción cancelada'}
                          </p>
                        )}
                        <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(msg.text);
                              notifyAction('Texto copiado', 'info');
                            }}
                            title="Copiar"
                            className="hover:text-slate-600 cursor-pointer"
                          >
                            <IoCopyOutline className="w-3 h-3" />
                          </button>
                          <span className="tabular-nums">{msg.time}</span>
                        </div>
                      </div>
                    </div>
                  ))
                )}

                {isMayaTyping && (
                  <div className="flex justify-start">
                    <TypingDotsBubble variant="left-tail" ariaLabel="Maya está escribiendo" />
                  </div>
                )}
              </div>

              {/* Bottom Copilot Input */}
              <form
                onSubmit={sendMayaMessage}
                className="px-2.5 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] md:p-2.5 bg-white border-t border-slate-100 flex items-center gap-2 shrink-0"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (onNavigate) {
                      onNavigate('configuracion', 'vendedor-resumen');
                      setIsOpen(false);
                    }
                  }}
                  title="Ir al resumen de Vendedor"
                  className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
                >
                  <IoEllipsisHorizontal className="w-4 h-4" />
                </button>

                <div className="flex-1 flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-50 border border-slate-200 focus-within:border-[#164e43] focus-within:bg-white">
                  <IoSparklesOutline className="w-4 h-4 text-[#164e43] shrink-0" />
                  <Input
                    type="text"
                    value={mayaInput}
                    onChange={(e) => setMayaInput(e.target.value)}
                    placeholder="¡Pregúntale algo a Maya!"
                    className="flex-1 min-w-0 h-auto border-0 shadow-none bg-transparent px-0 py-0 text-[13px] text-slate-900 placeholder:text-slate-400 focus-visible:ring-0"
                  />
                </div>

                <Button
                  type="submit"
                  size="icon"
                  aria-label={mayaInput.trim() ? 'Enviar pregunta a Maya' : 'Hablar con Maya'}
                  className="w-9 h-9 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white shrink-0"
                >
                  {mayaInput.trim() ? (
                    <IoSend className="w-4 h-4" />
                  ) : (
                    <IoMicOutline className="w-4 h-4" />
                  )}
                </Button>
              </form>
            </>
          )}
        </div>
      )}
    </>
  );
};

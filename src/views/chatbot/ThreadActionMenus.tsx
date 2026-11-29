import React, { useEffect, useRef, useState } from 'react';
import {
  ChatbotAnalysisResult,
  ChatbotConversationDTO,
  ChatbotPauseReasonType,
} from '../../services/chatbotService';
import {
  IoBanOutline,
  IoCallOutline,
  IoChevronBackOutline,
  IoChevronForwardOutline,
  IoPricetagOutline,
  IoSparklesOutline,
} from '../../components/Icons';
import { InboxTagItem } from './InboxFiltersBar';
import { Skeleton } from '../../components/Skeleton';
import { Button } from '@/src/components/ui/button';
import { Badge } from '@/src/components/ui/badge';
import { Card } from '@/src/components/ui/card';
import { Checkbox } from '@/src/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@/src/components/ui/popover';
import { Sheet, SheetContent, SheetTitle } from '@/src/components/ui/sheet';

function getPauseHeadline(reason?: ChatbotPauseReasonType | null): string {
  switch (reason) {
    case 'history':
      return 'Pausado por historial de WhatsApp';
    case 'handoff':
      return 'Pausado por derivación';
    case 'cell_reply':
      return 'Pausado por respuesta del celular';
    case 'sale':
      return 'Pausado por venta';
    default:
      return 'Pausado manualmente';
  }
}

function getPauseResumeSubtext(autoResumeAt?: string | null, nowMs: number = Date.now()): string {
  if (!autoResumeAt) {
    return 'Se reactiva solo manualmente';
  }
  const targetMs = new Date(autoResumeAt).getTime();
  if (!Number.isFinite(targetMs)) {
    return 'Se reactiva solo manualmente';
  }
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) {
    return 'Reactivación automática programada';
  }
  const diffMin = Math.max(1, Math.ceil(diffMs / 60_000));
  const timeStr = new Date(targetMs).toLocaleTimeString('es-PE', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `Se reactiva automáticamente en ${diffMin} min (${timeStr})`;
}

/* ============================================================================
   1. DESKTOP THREE-DOTS POPOVER + SUBMENU ("Etiquetar conversación")
   ============================================================================ */
interface DesktopThreadMoreMenuProps {
  isOpen: boolean;
  anchorRef?: React.RefObject<HTMLElement | null>;
  anchorEl?: HTMLElement | null;
  onClose: () => void;
  conversation: ChatbotConversationDTO;
  allTags: InboxTagItem[];
  isExcluded: boolean;
  onToggleTag: (convId: string, tagId: string) => void;
  onCopyLink: () => void;
  onAnalyzeWithMaya: () => void;
  onOpenContactDrawer: () => void;
  onToggleNeverReply: () => void;
  onToggleComplete: () => void;
  canConfigureSellerAgent?: boolean;
}

export const DesktopThreadMoreMenu: React.FC<DesktopThreadMoreMenuProps> = ({
  isOpen,
  anchorRef,
  anchorEl,
  onClose,
  conversation,
  allTags,
  isExcluded,
  onToggleTag,
  onCopyLink,
  onAnalyzeWithMaya,
  onOpenContactDrawer,
  onToggleNeverReply,
  onToggleComplete,
  canConfigureSellerAgent = true,
}) => {
  const [view, setView] = useState<'main' | 'tags'>('main');
  const fallbackAnchorRef = useRef<HTMLElement | null>(anchorEl ?? null);
  fallbackAnchorRef.current = anchorEl ?? null;
  const resolvedAnchorRef = anchorRef ?? fallbackAnchorRef;

  useEffect(() => {
    if (isOpen) setView('main');
  }, [isOpen]);

  return (
    <Popover
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <PopoverAnchor virtualRef={resolvedAnchorRef as React.RefObject<HTMLElement>} />
      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={6}
        onPointerDownOutside={(e) => {
          if (resolvedAnchorRef.current?.contains(e.target as Node)) {
            e.preventDefault();
          }
        }}
        className="w-60 rounded-2xl border-slate-200/90 p-0 py-1.5 shadow-xl z-[130]"
      >
        {view === 'main' ? (
          <div className="divide-y divide-slate-100/80">
            <div className="py-1">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setView('tags')}
                className="w-full h-auto justify-between rounded-none px-3.5 py-2.5 text-left text-[0.8125rem] font-medium text-slate-800 hover:bg-slate-50"
              >
                <span>Etiquetar conversación</span>
                <IoChevronForwardOutline className="w-3.5 h-3.5 text-slate-400" />
              </Button>
            </div>
            <div className="py-1">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  onClose();
                  onCopyLink();
                }}
                className="w-full h-auto justify-start rounded-none px-3.5 py-2.5 text-left text-[0.8125rem] font-medium text-slate-800 hover:bg-slate-50 leading-snug whitespace-normal"
              >
                Copiar enlace de la conversación
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  onClose();
                  onAnalyzeWithMaya();
                }}
                className="w-full h-auto justify-start rounded-none px-3 py-2 text-left text-[0.8125rem] font-medium text-slate-800 hover:bg-slate-50"
              >
                Analizar este chat con Maya
              </Button>
            </div>
            <div className="py-1">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  onClose();
                  onOpenContactDrawer();
                }}
                className="w-full h-auto justify-start rounded-none px-3 py-2 text-left text-[0.8125rem] font-medium text-slate-800 hover:bg-slate-50"
              >
                Ver ficha del contacto
              </Button>
              {canConfigureSellerAgent && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    onClose();
                    onToggleNeverReply();
                  }}
                  className="w-full h-auto justify-start rounded-none px-3 py-2 text-left text-[0.8125rem] font-medium text-slate-800 hover:bg-slate-50"
                >
                  {isExcluded ? 'Permitir respuestas de IA' : 'Nunca responderle'}
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  onClose();
                  onToggleComplete();
                }}
                className="w-full h-auto justify-start rounded-none px-3.5 py-2.5 text-left text-[0.8125rem] font-medium text-slate-700 hover:bg-slate-50"
              >
                {conversation.completed ? 'Reabrir chat' : 'Marcar como completado'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="py-1">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setView('main')}
              className="w-full h-auto justify-start gap-2 rounded-none px-3 py-2 text-left text-[0.8125rem] font-bold text-slate-900 hover:bg-slate-50 border-b border-slate-100"
            >
              <IoChevronBackOutline className="w-3.5 h-3.5 text-slate-500" />
              <span>Etiquetas disponibles</span>
            </Button>
            <div className="py-1.5 max-h-52 overflow-y-auto">
              {allTags.length === 0 ? (
                <p className="px-3.5 py-3 text-xs text-slate-400">
                  Crea etiquetas desde la barra lateral de filtros.
                </p>
              ) : (
                allTags.map((t) => {
                  const checked = (conversation.tagIds || []).includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className="w-full px-3.5 py-2 text-left text-[0.8125rem] text-slate-800 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => onToggleTag(conversation.id, t.id)}
                      />
                      <span className="truncate font-medium">{t.label}</span>
                    </label>
                  );
                })
              )}
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
};

/* ============================================================================
   2. MOBILE THREE-DOTS BOTTOM SHEET + SUBSHEET ("Etiquetas disponibles")
   ============================================================================ */
interface MobileThreadMoreSheetProps {
  isOpen: boolean;
  onClose: () => void;
  conversation: ChatbotConversationDTO;
  title: string;
  subtitle: string;
  allTags: InboxTagItem[];
  isExcluded: boolean;
  onToggleSale: () => void;
  onMarkUnattended: () => void;
  onToggleNeverReply: () => void;
  onOpenNewOrder: () => void;
  onToggleTag: (convId: string, tagId: string) => void;
  onCopyLink: () => void;
  onAnalyzeWithMaya: () => void;
  onOpenContactDrawer: () => void;
  onToggleComplete: () => void;
  canConfigureSellerAgent?: boolean;
}

export const MobileThreadMoreSheet: React.FC<MobileThreadMoreSheetProps> = ({
  isOpen,
  onClose,
  conversation,
  title,
  subtitle,
  allTags,
  isExcluded,
  onToggleSale,
  onMarkUnattended,
  onToggleNeverReply,
  onOpenNewOrder,
  onToggleTag,
  onCopyLink,
  onAnalyzeWithMaya,
  onOpenContactDrawer,
  onToggleComplete,
  canConfigureSellerAgent = true,
}) => {
  const [view, setView] = useState<'main' | 'tags'>('main');
  const [showNeverReplyInfo, setShowNeverReplyInfo] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setView('main');
      setShowNeverReplyInfo(false);
    }
  }, [isOpen]);

  const assignedCount = (conversation.tagIds || []).length;

  return (
    <Sheet open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] max-h-[88dvh] overflow-y-auto gap-0"
      >
        <SheetTitle className="sr-only">Acciones de conversación</SheetTitle>
        <div className="w-9 h-1 rounded-full bg-slate-200 mx-auto mb-2.5 shrink-0" />

        {view === 'main' ? (
          <>
            {/* Header identity */}
            <div className="flex items-center gap-2.5 pb-2.5">
              <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-700 font-bold text-sm flex items-center justify-center shrink-0">
                {title.charAt(0).toUpperCase() || '#'}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">{title}</p>
                <p className="text-xs text-slate-500 truncate">{subtitle}</p>
              </div>
            </div>

            <Card className="rounded-2xl border-slate-100 divide-y divide-slate-100 overflow-hidden shadow-none">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onToggleSale();
                }}
                className="w-full min-h-12 px-3.5 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 active:bg-slate-100 select-none flex items-center gap-3 cursor-pointer"
              >
                <span className="w-5 h-5 rounded-full border border-slate-400 text-slate-600 text-xs font-bold flex items-center justify-center shrink-0">
                  S
                </span>
                <span>{conversation.isSale ? 'Quitar marca de venta' : 'Marcar como venta'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onMarkUnattended();
                }}
                className="w-full min-h-12 px-3.5 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 active:bg-slate-100 select-none flex items-center gap-3 cursor-pointer"
              >
                <span className="w-5 h-5 rounded-full border border-slate-400 text-slate-600 text-xs font-bold flex items-center justify-center shrink-0">
                  !
                </span>
                <span>Marcar como no atendido</span>
              </button>

              {canConfigureSellerAgent && (
                <>
                  <div className="px-3.5 py-2 flex items-center justify-between gap-2 min-h-12">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onToggleNeverReply();
                      }}
                      className="flex-1 min-h-11 text-left text-sm font-medium text-slate-800 flex items-center gap-3 cursor-pointer select-none"
                    >
                      <IoBanOutline className="w-5 h-5 text-slate-600 shrink-0" />
                      <span>{isExcluded ? 'Permitir respuestas de IA' : 'Nunca responderle'}</span>
                    </button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => setShowNeverReplyInfo((v) => !v)}
                      aria-label="Información sobre Nunca responderle"
                      className="w-11 h-11 md:w-7 md:h-7 rounded-full text-xs font-bold"
                    >
                      i
                    </Button>
                  </div>
                  {showNeverReplyInfo && (
                    <p className="px-3.5 py-2 text-xs text-slate-500 bg-slate-50">
                      Agrega este contacto a la lista de números sin bot para que la IA nunca le responda automáticamente.
                    </p>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenNewOrder();
                }}
                className="w-full min-h-12 px-3.5 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 active:bg-slate-100 select-none flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <span className="w-5 text-center text-lg leading-none text-slate-600">+</span>
                  <span>Crear pedido</span>
                </span>
                <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => setView('tags')}
                className="w-full min-h-12 px-3.5 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 active:bg-slate-100 select-none flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <IoPricetagOutline className="w-5 h-5 text-slate-600 shrink-0" />
                  <span>Etiquetas</span>
                </span>
                <span className="flex items-center gap-1.5 text-xs text-slate-500">
                  <span>{assignedCount}</span>
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCopyLink();
                }}
                className="w-full min-h-12 px-3.5 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 active:bg-slate-100 select-none flex items-center gap-3 cursor-pointer"
              >
                <span className="w-5 text-center text-slate-600">🔗</span>
                <span>Copiar enlace de la conversación</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAnalyzeWithMaya();
                }}
                className="w-full min-h-12 px-3.5 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 active:bg-slate-100 select-none flex items-center gap-3 cursor-pointer"
              >
                <IoSparklesOutline className="w-5 h-5 text-[#164e43] shrink-0" />
                <span>Analizar este chat con Maya</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenContactDrawer();
                }}
                className="w-full min-h-12 px-3.5 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 active:bg-slate-100 select-none flex items-center justify-between cursor-pointer"
              >
                <span>Ver ficha del contacto</span>
                <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onToggleComplete();
                }}
                className="w-full min-h-12 px-3.5 py-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 active:bg-slate-100 select-none flex items-center justify-between cursor-pointer"
              >
                <span>{conversation.completed ? 'Reabrir chat' : 'Marcar como completado'}</span>
              </button>
            </Card>

            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={onClose}
              className="mt-3 w-full rounded-2xl"
            >
              Cerrar
            </Button>
          </>
        ) : (
          <>
            <h3 className="text-base font-bold text-slate-900 mb-3 px-1">Etiquetas disponibles</h3>
            <div className="space-y-1 max-h-[45dvh] overflow-y-auto pb-4">
              {allTags.length === 0 ? (
                <p className="text-xs text-slate-400 px-1 py-4">
                  Aún no hay etiquetas creadas.
                </p>
              ) : (
                allTags.map((t) => {
                  const checked = (conversation.tagIds || []).includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className="w-full px-2 py-2.5 rounded-xl hover:bg-slate-50 flex items-center gap-3 text-left cursor-pointer"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => onToggleTag(conversation.id, t.id)}
                        className="size-5 rounded-md"
                      />
                      <span className="text-sm font-medium text-slate-800">{t.label}</span>
                    </label>
                  );
                })
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => setView('main')}
              className="mt-3 w-full rounded-2xl"
            >
              Volver
            </Button>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
};

/* ============================================================================
   3. PAUSE STATUS SHEET / MODAL
   ============================================================================ */
interface PauseStatusSheetProps {
  isOpen: boolean;
  onClose: () => void;
  conversation: ChatbotConversationDTO | null;
  title: string;
  subtitle: string;
  phoneDigits: string;
  ordersCount: number;
  onReactivate: () => void;
  onOpenContactDrawer: () => void;
}

export const PauseStatusSheet: React.FC<PauseStatusSheetProps> = ({
  isOpen,
  onClose,
  conversation,
  title,
  subtitle,
  phoneDigits,
  ordersCount,
  onReactivate,
  onOpenContactDrawer,
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!isOpen || !conversation?.autoResumeAt) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [isOpen, conversation?.autoResumeAt]);

  if (!conversation) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="md:max-w-[25rem] max-h-[90dvh] overflow-y-auto px-4 py-4 gap-0">
        <DialogTitle className="sr-only">Estado de pausa del vendedor</DialogTitle>
        <div className="flex items-center justify-between gap-2 pb-3 pr-8">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-700 font-bold text-sm flex items-center justify-center shrink-0">
              {title.charAt(0).toUpperCase() || '#'}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">{title}</p>
              <p className="text-xs text-slate-500 truncate">{subtitle}</p>
            </div>
          </div>
          {phoneDigits && (
            <Button asChild variant="ghost" size="icon" className="rounded-full text-[#164e43] hover:bg-[#ecfdf5] shrink-0">
              <a href={`tel:+${phoneDigits}`} title="Llamar">
                <IoCallOutline className="w-5 h-5 md:w-4 md:h-4" />
              </a>
            </Button>
          )}
        </div>

        <Card className="p-3 space-y-2.5 shadow-none">
          <div>
            <p className="text-sm font-bold text-slate-900">
              {getPauseHeadline(conversation.pauseReason)}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {getPauseResumeSubtext(conversation.autoResumeAt, nowMs)}
            </p>
          </div>

          <Button
            type="button"
            size="lg"
            onClick={() => {
              onClose();
              onReactivate();
            }}
            className="w-full"
          >
            Reactivar
          </Button>
        </Card>

        <p className="text-xs text-slate-500 mt-4 px-1">
          {ordersCount === 0
            ? 'Sin pedidos'
            : `${ordersCount} ${ordersCount === 1 ? 'pedido registrado' : 'pedidos registrados'}`}
        </p>

        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => {
            onClose();
            onOpenContactDrawer();
          }}
          className="mt-2.5 w-full rounded-2xl justify-between px-4"
        >
          <span className="flex items-center gap-2.5">
            <span className="w-5 h-5 rounded-full bg-[#ecfdf5] text-[#164e43] text-xs font-bold flex items-center justify-center">
              👤
            </span>
            <span>Ver ficha del contacto</span>
          </span>
          <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
        </Button>
      </DialogContent>
    </Dialog>
  );
};

/* ============================================================================
   4. ANALYZE CHAT WITH MAYA MODAL
   ============================================================================ */
interface AnalyzeChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  loading: boolean;
  result: ChatbotAnalysisResult | null;
  error: string | null;
  onUseSuggestedReply: (reply: string) => void;
}

export const AnalyzeChatModal: React.FC<AnalyzeChatModalProps> = ({
  isOpen,
  onClose,
  loading,
  result,
  error,
  onUseSuggestedReply,
}) => {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="md:max-w-[28.75rem] max-h-[90dvh] flex flex-col p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-4 py-2.5 pr-12 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
              <IoSparklesOutline className="w-4 h-4" />
            </span>
            <div>
              <DialogTitle className="text-base">
                Análisis del chat con Maya
              </DialogTitle>
              <DialogDescription className="text-xs">
                Resumen e intención de compra
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="p-4 space-y-2.5 text-sm flex-1 min-h-0 overflow-y-auto">
          {loading ? (
            <div className="space-y-3 py-1">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="w-32 h-3.5 rounded" />
                <Skeleton className="w-20 h-6 rounded-full" />
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-2">
                <Skeleton className="w-16 h-3 rounded" />
                <Skeleton className="w-full h-3.5 rounded" />
                <Skeleton className="w-5/6 h-3.5 rounded" />
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-2">
                <Skeleton className="w-28 h-3 rounded" />
                <Skeleton className="w-3/4 h-3.5 rounded" />
              </div>
            </div>
          ) : error ? (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {error}
            </div>
          ) : result ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500">Temperatura sugerida</span>
                <Badge variant="primary" appearance="light" size="md" className="capitalize font-bold">
                  {result.recommendedTemp}
                </Badge>
              </div>
              <Card className="rounded-xl bg-slate-50 p-3 space-y-1 shadow-none">
                <p className="text-xs font-bold uppercase text-slate-500">Resumen</p>
                <p className="text-sm text-slate-800 leading-relaxed">{result.summary}</p>
              </Card>
              <Card className="rounded-xl bg-slate-50 p-3 space-y-1 shadow-none">
                <p className="text-xs font-bold uppercase text-slate-500">Intención del cliente</p>
                <p className="text-sm text-slate-800">{result.intent}</p>
              </Card>
              {result.suggestedReply && (
                <Card className="rounded-xl bg-[#f0fdf4] border-emerald-200 p-3 space-y-2 shadow-none">
                  <p className="text-xs font-bold uppercase text-[#164e43]">
                    Respuesta sugerida
                  </p>
                  <p className="text-sm text-slate-800 leading-relaxed">
                    {result.suggestedReply}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      onUseSuggestedReply(result.suggestedReply);
                      onClose();
                    }}
                  >
                    Insertar en el chat
                  </Button>
                </Card>
              )}
              {result.nextSteps?.length > 0 && (
                <div>
                  <p className="text-xs font-bold uppercase text-slate-500 mb-1.5">
                    Próximos pasos
                  </p>
                  <ul className="space-y-1">
                    {result.nextSteps.map((step, i) => (
                      <li key={i} className="text-xs text-slate-700 flex items-start gap-2">
                        <span className="text-[#164e43] font-bold">•</span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
};

/* ============================================================================
   5. 24-HOUR WINDOW INFO MODAL (with Evolution QR Reply Override)
   ============================================================================ */
interface Window24hInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onEnableQrOverride: () => void;
}

export const Window24hInfoModal: React.FC<Window24hInfoModalProps> = ({
  isOpen,
  onClose,
  onEnableQrOverride,
}) => {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="md:max-w-[25rem] max-h-[90dvh] overflow-y-auto p-4 gap-3">
        <DialogHeader className="pr-6">
          <DialogTitle className="text-base">
            ¿Por qué aparece esta ventana de 24 h?
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-600 pt-1">
            Pasaron más de 24 horas desde el último mensaje del cliente. En conexiones oficiales de WhatsApp API solo puedes volver a escribir cuando el cliente responde primero.
          </DialogDescription>
        </DialogHeader>

        <p className="text-xs text-slate-500 leading-relaxed">
          Si estás vinculado por código QR con tu WhatsApp Business, puedes habilitar el envío directo igualmente.
        </p>

        <DialogFooter>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Entendido
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              onEnableQrOverride();
              onClose();
            }}
          >
            Responder igual (WhatsApp QR)
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChatbotAnalysisResult,
  ChatbotConversationDTO,
  ChatbotPauseReasonType,
} from '../../services/chatbotService';
import {
  IoBanOutline,
  IoCallOutline,
  IoCheckmarkOutline,
  IoChevronBackOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoPricetagOutline,
  IoSparklesOutline,
} from '../../components/Icons';
import { InboxTagItem } from './InboxFiltersBar';
import { AnchoredPopover } from '../../components/AnchoredPopover';
import { Skeleton } from '../../components/Skeleton';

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
}) => {
  const [view, setView] = useState<'main' | 'tags'>('main');

  useEffect(() => {
    if (isOpen) setView('main');
  }, [isOpen]);

  return (
    <AnchoredPopover
      open={isOpen}
      anchorRef={anchorRef}
      anchorEl={anchorEl}
      onClose={onClose}
      placement="bottom-end"
      zIndex={130}
      className="w-60 bg-white rounded-2xl border border-slate-200/90 shadow-xl py-1.5 animate-scale-in"
    >
      {view === 'main' ? (
        <div className="divide-y divide-slate-100/80">
          <div className="py-1">
            <button
              type="button"
              onClick={() => setView('tags')}
              className="w-full px-3.5 py-2.5 text-left text-[13px] font-medium text-slate-800 hover:bg-slate-50 flex items-center justify-between cursor-pointer transition-colors"
            >
              <span>Etiquetar conversación</span>
              <IoChevronForwardOutline className="w-3.5 h-3.5 text-slate-400" />
            </button>
          </div>
          <div className="py-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onCopyLink();
              }}
              className="w-full px-3.5 py-2.5 text-left text-[13px] font-medium text-slate-800 hover:bg-slate-50 cursor-pointer transition-colors leading-snug"
            >
              Copiar enlace de la conversación
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onAnalyzeWithMaya();
              }}
              className="w-full px-3.5 py-2.5 text-left text-[13px] font-medium text-slate-800 hover:bg-slate-50 cursor-pointer transition-colors"
            >
              Analizar este chat con Maya
            </button>
          </div>
          <div className="py-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenContactDrawer();
              }}
              className="w-full px-3.5 py-2.5 text-left text-[13px] font-medium text-slate-800 hover:bg-slate-50 cursor-pointer transition-colors"
            >
              Ver ficha del contacto
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onToggleNeverReply();
              }}
              className="w-full px-3.5 py-2.5 text-left text-[13px] font-medium text-slate-800 hover:bg-slate-50 cursor-pointer transition-colors"
            >
              {isExcluded ? 'Permitir respuestas de IA' : 'Nunca responderle'}
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onToggleComplete();
              }}
              className="w-full px-3.5 py-2.5 text-left text-[13px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer transition-colors"
            >
              {conversation.completed ? 'Reabrir chat' : 'Marcar como completado'}
            </button>
          </div>
        </div>
      ) : (
        <div className="py-1">
          <button
            type="button"
            onClick={() => setView('main')}
            className="w-full px-3 py-2 text-left text-[13px] font-bold text-slate-900 hover:bg-slate-50 flex items-center gap-2 border-b border-slate-100 cursor-pointer"
          >
            <IoChevronBackOutline className="w-3.5 h-3.5 text-slate-500" />
            <span>Etiquetas disponibles</span>
          </button>
          <div className="py-1.5 max-h-52 overflow-y-auto">
            {allTags.length === 0 ? (
              <p className="px-3.5 py-3 text-xs text-slate-400">
                Crea etiquetas desde la barra lateral de filtros.
              </p>
            ) : (
              allTags.map((t) => {
                const checked = (conversation.tagIds || []).includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onToggleTag(conversation.id, t.id)}
                    className="w-full px-3.5 py-2 text-left text-[13px] text-slate-800 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                        checked
                          ? 'bg-[#164e43] border-[#164e43] text-white'
                          : 'border-emerald-300 bg-white'
                      }`}
                    >
                      {checked && <IoCheckmarkOutline className="w-3 h-3" />}
                    </span>
                    <span className="truncate font-medium">{t.label}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </AnchoredPopover>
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
}) => {
  const [view, setView] = useState<'main' | 'tags'>('main');
  const [showNeverReplyInfo, setShowNeverReplyInfo] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setView('main');
      setShowNeverReplyInfo(false);
    }
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  const assignedCount = (conversation.tagIds || []).length;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[115] bg-black/45 flex items-end animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full bg-white rounded-t-3xl px-4 pt-2.5 pb-5 shadow-2xl max-h-[88dvh] overflow-y-auto"
      >
        <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mb-3" />

        {view === 'main' ? (
          <>
            {/* Header identity */}
            <div className="flex items-center gap-3 pb-3">
              <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-700 font-bold text-sm flex items-center justify-center shrink-0">
                {title.charAt(0).toUpperCase() || '#'}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">{title}</p>
                <p className="text-xs text-slate-500 truncate">{subtitle}</p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-100 divide-y divide-slate-100 overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onToggleSale();
                }}
                className="w-full px-3.5 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-3 cursor-pointer"
              >
                <span className="w-5 h-5 rounded-full border border-slate-400 text-slate-600 text-[11px] font-bold flex items-center justify-center shrink-0">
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
                className="w-full px-3.5 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-3 cursor-pointer"
              >
                <span className="w-5 h-5 rounded-full border border-slate-400 text-slate-600 text-[11px] font-bold flex items-center justify-center shrink-0">
                  !
                </span>
                <span>Marcar como no atendido</span>
              </button>

              <div className="px-3.5 py-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onToggleNeverReply();
                  }}
                  className="flex-1 text-left text-sm font-medium text-slate-800 flex items-center gap-3 cursor-pointer"
                >
                  <IoBanOutline className="w-5 h-5 text-slate-600 shrink-0" />
                  <span>{isExcluded ? 'Permitir respuestas de IA' : 'Nunca responderle'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowNeverReplyInfo((v) => !v)}
                  aria-label="Información sobre Nunca responderle"
                  className="w-6 h-6 rounded-full border border-slate-300 text-slate-500 text-xs font-bold flex items-center justify-center cursor-pointer"
                >
                  i
                </button>
              </div>
              {showNeverReplyInfo && (
                <p className="px-3.5 py-2 text-xs text-slate-500 bg-slate-50">
                  Agrega este contacto a la lista de números sin bot para que la IA nunca le responda automáticamente.
                </p>
              )}

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenNewOrder();
                }}
                className="w-full px-3.5 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center justify-between cursor-pointer"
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
                className="w-full px-3.5 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center justify-between cursor-pointer"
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
                className="w-full px-3.5 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-3 cursor-pointer"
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
                className="w-full px-3.5 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-3 cursor-pointer"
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
                className="w-full px-3.5 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 flex items-center justify-between cursor-pointer"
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
                className="w-full px-3.5 py-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center justify-between cursor-pointer"
              >
                <span>{conversation.completed ? 'Reabrir chat' : 'Marcar como completado'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="mt-3 w-full py-3 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 cursor-pointer"
            >
              Cerrar
            </button>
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
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onToggleTag(conversation.id, t.id)}
                      className="w-full px-2 py-2.5 rounded-xl hover:bg-slate-50 flex items-center gap-3 text-left cursor-pointer"
                    >
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                          checked
                            ? 'bg-[#164e43] border-[#164e43] text-white'
                            : 'border-emerald-300 bg-white'
                        }`}
                      >
                        {checked && <IoCheckmarkOutline className="w-3.5 h-3.5" />}
                      </span>
                      <span className="text-sm font-medium text-slate-800">{t.label}</span>
                    </button>
                  );
                })
              )}
            </div>
            <button
              type="button"
              onClick={() => setView('main')}
              className="mt-3 w-full py-3 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 cursor-pointer"
            >
              Volver
            </button>
          </>
        )}
      </div>
    </div>,
    document.body
  );
};

/* ============================================================================
   3. PAUSE STATUS SHEET / MODAL (matching image_ed82f286.png in emerald)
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
  if (!isOpen || !conversation || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[115] bg-black/45 flex items-end md:items-center justify-center p-0 md:p-4 animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-[400px] max-h-[90dvh] overflow-y-auto bg-white rounded-t-3xl md:rounded-2xl px-5 pt-3 pb-6 shadow-2xl"
      >
        <div className="md:hidden w-10 h-1 rounded-full bg-slate-200 mx-auto mb-3" />

        <div className="flex items-center justify-between gap-2 pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-700 font-bold text-sm flex items-center justify-center shrink-0">
              {title.charAt(0).toUpperCase() || '#'}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">{title}</p>
              <p className="text-xs text-slate-500 truncate">{subtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {phoneDigits && (
              <a
                href={`tel:+${phoneDigits}`}
                title="Llamar"
                className="w-8 h-8 rounded-full text-[#164e43] hover:bg-[#ecfdf5] flex items-center justify-center transition-colors"
              >
                <IoCallOutline className="w-4 h-4" />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="w-8 h-8 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 p-4 space-y-3 bg-white">
          <div>
            <p className="text-sm font-bold text-slate-900">
              {getPauseHeadline(conversation.pauseReason)}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">Se reactiva solo manualmente</p>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onReactivate();
            }}
            className="w-full py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-semibold cursor-pointer transition-colors shadow-2xs"
          >
            Reactivar
          </button>
        </div>

        <p className="text-xs text-slate-500 mt-4 px-1">
          {ordersCount === 0
            ? 'Sin pedidos'
            : `${ordersCount} ${ordersCount === 1 ? 'pedido registrado' : 'pedidos registrados'}`}
        </p>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenContactDrawer();
          }}
          className="mt-2.5 w-full px-4 py-3 rounded-2xl border border-slate-200/90 bg-white hover:bg-slate-50 flex items-center justify-between text-sm font-semibold text-slate-900 cursor-pointer transition-colors"
        >
          <span className="flex items-center gap-2.5">
            <span className="w-5 h-5 rounded-full bg-[#ecfdf5] text-[#164e43] text-xs font-bold flex items-center justify-center">
              👤
            </span>
            <span>Ver ficha del contacto</span>
          </span>
          <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
        </button>
      </div>
    </div>,
    document.body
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
  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[125] bg-slate-900/50 backdrop-blur-[1px] flex items-end md:items-center justify-center p-0 md:p-4 animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-[460px] max-h-[90dvh] flex flex-col bg-white rounded-t-3xl md:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center">
              <IoSparklesOutline className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Análisis del chat con Maya
              </h3>
              <p className="text-[11px] text-slate-500">Resumen e intención de compra</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar análisis"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <IoCloseOutline className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-3.5 text-sm flex-1 min-h-0 overflow-y-auto">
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
                <span className="px-2.5 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] border border-emerald-200 text-xs font-bold capitalize">
                  {result.recommendedTemp}
                </span>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-1">
                <p className="text-[11px] font-bold uppercase text-slate-500">Resumen</p>
                <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">{result.summary}</p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-1">
                <p className="text-[11px] font-bold uppercase text-slate-500">Intención del cliente</p>
                <p className="text-xs sm:text-sm text-slate-800">{result.intent}</p>
              </div>
              {result.suggestedReply && (
                <div className="rounded-xl bg-[#f0fdf4] border border-emerald-200 p-3 space-y-2">
                  <p className="text-[11px] font-bold uppercase text-[#164e43]">
                    Respuesta sugerida
                  </p>
                  <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">
                    {result.suggestedReply}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onUseSuggestedReply(result.suggestedReply);
                      onClose();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Insertar en el chat
                  </button>
                </div>
              )}
              {result.nextSteps?.length > 0 && (
                <div>
                  <p className="text-[11px] font-bold uppercase text-slate-500 mb-1.5">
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
      </div>
    </div>,
    document.body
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
  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[125] bg-slate-900/50 backdrop-blur-[1px] flex items-end md:items-center justify-center p-0 md:p-4 animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-[420px] max-h-[90dvh] overflow-y-auto bg-white rounded-t-3xl md:rounded-2xl shadow-2xl border border-slate-200 p-5 space-y-4"
      >
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900">
            ¿Por qué aparece esta ventana de 24 h?
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <IoCloseOutline className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
          Pasaron más de 24 horas desde el último mensaje del cliente. En conexiones oficiales de WhatsApp API solo puedes volver a escribir cuando el cliente responde primero.
        </p>

        <p className="text-xs text-slate-500 leading-relaxed">
          Si estás vinculado por código QR con tu WhatsApp Business, puedes habilitar el envío directo igualmente.
        </p>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Entendido
          </button>
          <button
            type="button"
            onClick={() => {
              onEnableQrOverride();
              onClose();
            }}
            className="px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold cursor-pointer"
          >
            Responder igual (WhatsApp QR)
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

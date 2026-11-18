import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChatbotConversationDTO,
  ChatbotLeadTemperatureType,
} from '../../services/chatbotService';
import { Order, StoreCustomer } from '../../types';
import {
  formatMoney,
  formatOrderDateShort,
  getEffectiveWorkflowStage,
  STAGE_META,
} from '../orders/orderHelpers';
import {
  IoAddOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoEllipsisVerticalOutline,
} from '../../components/Icons';
import { InboxTagItem, resolveTagBadgeClass } from './InboxFiltersBar';

interface ContactDetailsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  conversation: ChatbotConversationDTO | null;
  orders: Order[];
  customers: StoreCustomer[];
  allTags: InboxTagItem[];
  onToggleTag: (convId: string, tagId: string) => Promise<void> | void;
  onCreateAndAttachTag: (convId: string, label: string) => Promise<void> | void;
  onSaveContactFields: (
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
  ) => Promise<boolean>;
}

const CHANNEL_LABEL: Record<string, string> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  messenger: 'Messenger',
  tiktok: 'TikTok',
  telegram: 'Telegram',
  webchat: 'Chat web',
};

function formatDayMonthEs(iso?: string | null): string {
  if (!iso) return 'Hoy';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return 'Hoy';
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${d.getDate()} ${months[d.getMonth()]}`;
}

function normalizePhoneTail(raw?: string | null): string {
  const digits = String(raw || '').split('@')[0].split(':')[0].replace(/\D/g, '');
  return digits.length >= 7 ? digits.slice(-9) : digits;
}

export const ContactDetailsDrawer: React.FC<ContactDetailsDrawerProps> = ({
  isOpen,
  onClose,
  conversation,
  orders,
  customers,
  allTags,
  onToggleTag,
  onCreateAndAttachTag,
  onSaveContactFields,
}) => {
  const [nameInput, setNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [countryInput, setCountryInput] = useState('');
  const [languageInput, setLanguageInput] = useState('');

  const [newTagInput, setNewTagInput] = useState('');
  const [showMobileTagInput, setShowMobileTagInput] = useState(false);

  const [openDataSection, setOpenDataSection] = useState(false);
  const [openOrdersSection, setOpenOrdersSection] = useState(false);
  const [openHistorySection, setOpenHistorySection] = useState(false);
  const [showActionsSheet, setShowActionsSheet] = useState(false);
  const [saving, setSaving] = useState(false);

  const convPhoneDigits = useMemo(() => {
    if (!conversation) return '';
    return String(conversation.realPhone || conversation.customerPhone || '')
      .split('@')[0]
      .split(':')[0]
      .replace(/\D/g, '');
  }, [conversation]);

  const matchedCustomer = useMemo(() => {
    if (!convPhoneDigits) return null;
    const tail = normalizePhoneTail(convPhoneDigits);
    return (
      customers.find((c) => {
        const cTail = normalizePhoneTail(c.phone);
        return cTail && tail && cTail === tail;
      }) || null
    );
  }, [customers, convPhoneDigits]);

  const matchedOrders = useMemo(() => {
    const tail = normalizePhoneTail(convPhoneDigits);
    if (!tail) return [];
    return orders.filter((o) => normalizePhoneTail(o.customerPhone) === tail);
  }, [orders, convPhoneDigits]);

  useEffect(() => {
    if (!conversation || !isOpen) return;
    setNameInput(conversation.customerName || matchedCustomer?.name || '');
    setEmailInput(conversation.contactEmail || matchedCustomer?.email || '');
    setCountryInput(conversation.contactCountry || '');
    setLanguageInput(conversation.contactLanguage || '');
    setNewTagInput('');
    setShowMobileTagInput(false);
    setShowActionsSheet(false);
  }, [conversation?.id, isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showActionsSheet) setShowActionsSheet(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, showActionsSheet]);

  if (!isOpen || !conversation || typeof document === 'undefined') return null;

  const displayTitle =
    conversation.customerName ||
    matchedCustomer?.name ||
    (convPhoneDigits ? `+${convPhoneDigits}` : 'Contacto');
  const initialChar = displayTitle.trim().charAt(0).toUpperCase() || '#';
  const channelLabel = CHANNEL_LABEL[conversation.channel || 'whatsapp'] || 'WhatsApp';
  const createdLabel = formatDayMonthEs(
    conversation.createdAt || conversation.messages[0]?.createdAt || conversation.lastMessageAt
  );
  const lastActivityLabel = formatDayMonthEs(conversation.lastMessageAt);
  const hasPurchased = Boolean(conversation.isSale || matchedOrders.length > 0);
  const isUnsubscribed = Boolean(conversation.unsubscribed);
  const hasPermission = conversation.contactPermission !== false && !isUnsubscribed;

  const assignedTags = (conversation.tagIds || [])
    .map((tid) => allTags.find((t) => t.id === tid))
    .filter((t): t is InboxTagItem => Boolean(t));

  const persistContactFields = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSaveContactFields(conversation.id, {
        customerName: nameInput.trim() || null,
        contactEmail: emailInput.trim() || null,
        contactCountry: countryInput.trim() || null,
        contactLanguage: languageInput.trim() || null,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTagInput.trim();
    if (!clean) return;
    setNewTagInput('');
    await onCreateAndAttachTag(conversation.id, clean);
  };

  const handleToggleUnsubscribe = async () => {
    const nextUnsub = !isUnsubscribed;
    setShowActionsSheet(false);
    await onSaveContactFields(conversation.id, {
      unsubscribed: nextUnsub,
      contactPermission: !nextUnsub,
    });
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-drawer-title"
      onClick={onClose}
      className="fixed inset-0 z-[115] bg-black/40 backdrop-blur-[1px] flex items-end md:items-stretch md:justify-end animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-[440px] bg-white rounded-t-3xl md:rounded-none md:rounded-l-2xl shadow-2xl flex flex-col max-h-[90dvh] md:max-h-none md:h-full overflow-hidden relative"
      >
        <div className="md:hidden w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />

        {/* Top Bar Actions */}
        <div className="px-5 pt-3.5 pb-1 flex items-center justify-end gap-1 shrink-0 relative">
          <button
            type="button"
            onClick={() => setShowActionsSheet((v) => !v)}
            aria-label="Acciones del contacto"
            className="w-8 h-8 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 inline-flex items-center justify-center transition-colors cursor-pointer"
          >
            <IoEllipsisVerticalOutline className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ficha del contacto"
            className="w-8 h-8 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 inline-flex items-center justify-center transition-colors cursor-pointer"
          >
            <IoCloseOutline className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 pb-6 space-y-4">
          {/* Identity Header */}
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-full bg-[#ecfdf5] text-[#164e43] border border-emerald-200/70 flex items-center justify-center text-lg font-bold shrink-0">
              {initialChar}
            </div>
            <div className="min-w-0 flex-1">
              <h2
                id="contact-drawer-title"
                className="text-lg font-bold text-slate-950 truncate leading-tight"
              >
                {displayTitle}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums truncate">
                {convPhoneDigits ? `+${convPhoneDigits}` : 'Sin número'} · {channelLabel}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                    hasPurchased
                      ? 'bg-[#164e43] text-white'
                      : 'bg-[#ecfdf5] text-[#164e43] border border-emerald-200/80'
                  }`}
                >
                  {hasPurchased ? 'Cliente con compra' : 'Aún no compra'}
                </span>
                {isUnsubscribed && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                    Dado de baja
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Dates Row */}
          <div className="grid grid-cols-2 gap-4 pt-1">
            <div>
              <p className="text-[11.5px] text-slate-500">Contacto creado</p>
              <p className="text-sm font-bold text-slate-900 mt-0.5">{createdLabel}</p>
            </div>
            <div>
              <p className="text-[11.5px] text-slate-500">Última actividad</p>
              <p className="text-sm font-bold text-slate-900 mt-0.5">{lastActivityLabel}</p>
            </div>
          </div>

          {/* Tags Block */}
          <div className="space-y-2.5">
            {assignedTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {assignedTags.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => void onToggleTag(conversation.id, t.id)}
                    title="Clic para quitar etiqueta"
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-semibold cursor-pointer hover:opacity-80 transition-opacity ${resolveTagBadgeClass(t.color)}`}
                  >
                    <span>{t.label}</span>
                    <span className="opacity-65">×</span>
                  </button>
                ))}
              </div>
            )}

            {/* Mobile "+ Etiqueta" pill trigger vs inline input */}
            {!showMobileTagInput && (
              <div className="md:hidden">
                <button
                  type="button"
                  onClick={() => setShowMobileTagInput(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-slate-200 bg-white hover:bg-[#f0fdf4] text-xs font-semibold text-slate-800 cursor-pointer transition-colors"
                >
                  <IoAddOutline className="w-3.5 h-3.5" />
                  <span>Etiqueta</span>
                </button>
              </div>
            )}

            <form
              onSubmit={handleAddTag}
              className={`${showMobileTagInput ? 'flex' : 'hidden md:flex'} items-center gap-2`}
            >
              <input
                type="text"
                value={newTagInput}
                onChange={(e) => setNewTagInput(e.target.value)}
                placeholder="Nueva etiqueta"
                maxLength={40}
                className="flex-1 min-w-0 h-10 px-3 rounded-xl border border-slate-200 focus:border-[#164e43] text-xs sm:text-sm text-slate-900 placeholder-slate-400 outline-none transition-colors"
              />
              <button
                type="submit"
                disabled={!newTagInput.trim()}
                className="h-10 px-4 rounded-xl border border-slate-200 bg-white hover:bg-[#f0fdf4] hover:border-emerald-300 disabled:opacity-50 text-xs sm:text-sm font-semibold text-slate-800 hover:text-[#164e43] cursor-pointer transition-colors shrink-0"
              >
                Agregar
              </button>
            </form>

            {allTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {allTags
                  .filter((t) => !(conversation.tagIds || []).includes(t.id))
                  .slice(0, 6)
                  .map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => void onToggleTag(conversation.id, t.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-dashed border-slate-200 hover:border-emerald-300 bg-slate-50/70 hover:bg-[#ecfdf5] text-[11px] font-medium text-slate-600 hover:text-[#164e43] cursor-pointer transition-colors"
                    >
                      <span>+ {t.label}</span>
                    </button>
                  ))}
              </div>
            )}
          </div>

          {/* Collapsible Card 1: Datos del contacto */}
          <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setOpenDataSection((v) => !v)}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50/60 transition-colors cursor-pointer"
            >
              <div>
                <p className="text-sm font-bold text-slate-900">Datos del contacto</p>
                {!openDataSection && (
                  <p className="text-xs text-slate-400 mt-0.5">Correo, país, idioma</p>
                )}
              </div>
              {openDataSection ? (
                <IoChevronDownOutline className="w-4 h-4 text-slate-500 rotate-180 transition-transform shrink-0" />
              ) : (
                <IoChevronForwardOutline className="w-4 h-4 text-slate-500 shrink-0" />
              )}
            </button>

            {openDataSection && (
              <div className="px-4 pb-4 pt-1 space-y-3 border-t border-slate-100">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Nombre</label>
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    onBlur={() => void persistContactFields()}
                    placeholder="Nombre del cliente"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm text-slate-900 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Correo</label>
                  <input
                    type="email"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    onBlur={() => void persistContactFields()}
                    placeholder="correo@ejemplo.com"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm text-slate-900 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">País</label>
                  <input
                    type="text"
                    value={countryInput}
                    onChange={(e) => setCountryInput(e.target.value)}
                    onBlur={() => void persistContactFields()}
                    placeholder="Perú"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm text-slate-900 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Idioma</label>
                  <input
                    type="text"
                    value={languageInput}
                    onChange={(e) => setLanguageInput(e.target.value)}
                    onBlur={() => void persistContactFields()}
                    placeholder="Español"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 focus:border-[#164e43] text-sm text-slate-900 outline-none"
                  />
                </div>
                <div className="pt-1 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs text-slate-500">Permiso</p>
                    <p className="text-sm font-medium text-slate-900 mt-0.5">
                      {hasPermission ? '✓ conversación' : '✕ dado de baja'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void persistContactFields()}
                    className="px-3 py-1.5 rounded-lg bg-[#ecfdf5] hover:bg-[#d1fae5] text-[#164e43] text-xs font-semibold cursor-pointer transition-colors"
                  >
                    {saving ? 'Guardando...' : 'Guardar cambios'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Collapsible Card 2: Pedidos */}
          <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setOpenOrdersSection((v) => !v)}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50/60 transition-colors cursor-pointer"
            >
              <div>
                <p className="text-sm font-bold text-slate-900">Pedidos</p>
                {!openOrdersSection && (
                  <p className="text-xs text-slate-400 mt-0.5">
                    {matchedOrders.length === 0
                      ? 'Sin pedidos'
                      : `${matchedOrders.length} ${matchedOrders.length === 1 ? 'pedido' : 'pedidos'}`}
                  </p>
                )}
              </div>
              {openOrdersSection ? (
                <IoChevronDownOutline className="w-4 h-4 text-slate-500 rotate-180 transition-transform shrink-0" />
              ) : (
                <IoChevronForwardOutline className="w-4 h-4 text-slate-500 shrink-0" />
              )}
            </button>

            {openOrdersSection && (
              <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-2">
                {matchedOrders.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2">Este contacto aún no tiene pedidos registrados.</p>
                ) : (
                  matchedOrders.slice(0, 8).map((ord) => {
                    const st = STAGE_META[getEffectiveWorkflowStage(ord)];
                    return (
                      <div
                        key={ord.id}
                        className="rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            #{ord.orderNumber || ord.id}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {formatOrderDateShort(ord)} · {(ord.items || []).length} prod.
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs font-bold text-slate-900 tabular-nums">
                            {formatMoney(ord.amount, ord.currency)}
                          </p>
                          <span
                            className={`inline-block mt-0.5 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${st.badgeClass}`}
                          >
                            {st.shortLabel}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Collapsible Card 3: Historial */}
          <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setOpenHistorySection((v) => !v)}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50/60 transition-colors cursor-pointer"
            >
              <div>
                <p className="text-sm font-bold text-slate-900">Historial</p>
                {!openHistorySection && (
                  <p className="text-xs text-slate-400 mt-0.5">
                    Contacto creado: {createdLabel}
                  </p>
                )}
              </div>
              {openHistorySection ? (
                <IoChevronDownOutline className="w-4 h-4 text-slate-500 rotate-180 transition-transform shrink-0" />
              ) : (
                <IoChevronForwardOutline className="w-4 h-4 text-slate-500 shrink-0" />
              )}
            </button>

            {openHistorySection && (
              <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="flex flex-col items-center pt-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#164e43]" />
                    <span className="w-[1.5px] h-6 bg-slate-200 mt-1" />
                  </div>
                  <div>
                    <p className="text-xs sm:text-sm font-semibold text-slate-900">Contacto creado</p>
                    <p className="text-xs text-slate-400">{createdLabel}</p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="flex flex-col items-center pt-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                    <span className="w-[1.5px] h-6 bg-slate-200 mt-1" />
                  </div>
                  <div>
                    <p className="text-xs sm:text-sm font-semibold text-slate-900">Última actividad</p>
                    <p className="text-xs text-slate-400">{lastActivityLabel}</p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="flex flex-col items-center pt-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                  </div>
                  <div>
                    <p className="text-xs sm:text-sm font-semibold text-slate-900">
                      {hasPermission ? 'Permiso otorgado' : 'Dado de baja'}
                    </p>
                    <p className="text-xs text-slate-400">{createdLabel}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Acciones Sub-Sheet ("Dar de baja") matching image_44e48116.png */}
        {showActionsSheet && (
          <div
            onClick={() => setShowActionsSheet(false)}
            className="absolute inset-0 bg-black/35 z-30 flex items-end animate-fade-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full bg-white rounded-t-3xl p-4 pb-6 shadow-2xl border-t border-slate-100"
            >
              <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mb-3" />
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowActionsSheet(false)}
                  aria-label="Cerrar acciones"
                  className="w-9 h-9 rounded-full border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </button>
                <span className="text-base font-bold text-slate-900">Acciones</span>
              </div>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => void handleToggleUnsubscribe()}
                  className="w-full text-left px-3 py-3 rounded-xl text-sm font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors"
                >
                  {isUnsubscribed ? 'Reactivar contacto' : 'Dar de baja'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};

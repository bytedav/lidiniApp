import React, { useEffect, useMemo, useState } from 'react';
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
  IoEllipsisVerticalOutline,
} from '../../components/Icons';
import { InboxTagItem, resolveTagBadgeClass } from './InboxFiltersBar';
import { Sheet, SheetContent, SheetTitle } from '@/src/components/ui/sheet';
import { Button } from '@/src/components/ui/button';
import { Badge } from '@/src/components/ui/badge';
import { Card } from '@/src/components/ui/card';
import { Input } from '@/src/components/ui/input';
import { Label } from '@/src/components/ui/label';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/src/components/ui/dropdown-menu';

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
  canManageGlobalTags?: boolean;
}

const CHANNEL_LABEL: Record<string, string> = {
  whatsapp: 'WhatsApp',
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
  canManageGlobalTags = true,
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
  }, [conversation?.id, isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!conversation) return null;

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
    if (!canManageGlobalTags) return;
    const clean = newTagInput.trim();
    if (!clean) return;
    setNewTagInput('');
    await onCreateAndAttachTag(conversation.id, clean);
  };

  const handleToggleUnsubscribe = async () => {
    const nextUnsub = !isUnsubscribed;
    await onSaveContactFields(conversation.id, {
      unsubscribed: nextUnsub,
      contactPermission: !nextUnsub,
    });
  };

  return (
    <Sheet open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-[30rem] p-0 gap-0 flex flex-col overflow-hidden"
      >
        {/* Top Bar Actions */}
        <div className="px-4 pt-[max(0.625rem,env(safe-area-inset-top))] pb-1 pr-12 flex items-center justify-end gap-1 shrink-0">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Acciones del contacto"
                className="text-slate-500 hover:text-slate-800 md:size-8"
              >
                <IoEllipsisVerticalOutline className="w-5 h-5 md:w-4 md:h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="z-[160] w-48">
              <DropdownMenuItem
                className={
                  isUnsubscribed
                    ? 'text-[#164e43] focus:text-[#164e43] focus:bg-[#ecfdf5] font-semibold'
                    : 'text-rose-600 focus:text-rose-600 focus:bg-rose-50 font-semibold'
                }
                onSelect={() => void handleToggleUnsubscribe()}
              >
                {isUnsubscribed ? 'Reactivar contacto' : 'Dar de baja'}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3">
          {/* Identity Header */}
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-full bg-[#ecfdf5] text-[#164e43] border border-emerald-200/70 flex items-center justify-center text-base font-bold shrink-0">
              {initialChar}
            </div>
            <div className="min-w-0 flex-1">
              <SheetTitle className="text-base font-bold text-slate-950 truncate leading-tight">
                {displayTitle}
              </SheetTitle>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums truncate">
                {convPhoneDigits ? `+${convPhoneDigits}` : 'Sin número'} · {channelLabel}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <Badge
                  variant="primary"
                  appearance={hasPurchased ? 'solid' : 'light'}
                  size="sm"
                >
                  {hasPurchased ? 'Cliente con compra' : 'Aún no compra'}
                </Badge>
                {isUnsubscribed && (
                  <Badge variant="destructive" appearance="light" size="sm">
                    Dado de baja
                  </Badge>
                )}
              </div>
            </div>
          </div>

          {/* Dates Row */}
          <div className="grid grid-cols-2 gap-3 pt-0.5">
            <div>
              <p className="text-xs text-slate-500">Contacto creado</p>
              <p className="text-sm font-bold text-slate-900 mt-0.5">{createdLabel}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Última actividad</p>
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

            {canManageGlobalTags && (
              <>
                {/* Mobile "+ Etiqueta" pill trigger vs inline input */}
                {!showMobileTagInput && (
                  <div className="md:hidden">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowMobileTagInput(true)}
                      className="rounded-full hover:bg-[#f0fdf4]"
                    >
                      <IoAddOutline className="w-3.5 h-3.5" />
                      <span>Etiqueta</span>
                    </Button>
                  </div>
                )}

                <form
                  onSubmit={handleAddTag}
                  className={`${showMobileTagInput ? 'flex' : 'hidden md:flex'} items-center gap-2`}
                >
                  <Input
                    type="text"
                    value={newTagInput}
                    onChange={(e) => setNewTagInput(e.target.value)}
                    placeholder="Nueva etiqueta"
                    maxLength={40}
                    className="flex-1 min-w-0 h-11 md:h-10 text-base md:text-sm"
                  />
                  <Button
                    type="submit"
                    variant="outline"
                    disabled={!newTagInput.trim()}
                    className="h-11 md:h-10 px-4 hover:bg-[#f0fdf4] hover:border-emerald-300 hover:text-[#164e43] shrink-0"
                  >
                    Agregar
                  </Button>
                </form>
              </>
            )}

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
                      className="inline-flex items-center gap-1 px-3 py-1.5 md:px-2.5 md:py-0.5 rounded-full border border-dashed border-slate-200 hover:border-emerald-300 bg-slate-50/70 hover:bg-[#ecfdf5] text-xs md:text-[0.6875rem] font-medium text-slate-600 hover:text-[#164e43] cursor-pointer transition-colors"
                    >
                      <span>+ {t.label}</span>
                    </button>
                  ))}
              </div>
            )}
          </div>

          {/* Collapsible Card 1: Datos del contacto */}
          <Card className="rounded-2xl border-slate-200/90 overflow-hidden shadow-none">
            <button
              type="button"
              onClick={() => setOpenDataSection((v) => !v)}
              className="w-full min-h-12 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50/60 transition-colors cursor-pointer select-none"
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
              <div className="px-3.5 pb-3 pt-2 space-y-2.5 border-t border-slate-100">
                <div className="space-y-1">
                  <Label className="text-xs text-slate-500 font-normal">Nombre</Label>
                  <Input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    onBlur={() => void persistContactFields()}
                    placeholder="Nombre del cliente"
                    className="h-11 md:h-10"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-slate-500 font-normal">Correo</Label>
                  <Input
                    type="email"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    onBlur={() => void persistContactFields()}
                    placeholder="correo@ejemplo.com"
                    className="h-11 md:h-10"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-slate-500 font-normal">País</Label>
                  <Input
                    type="text"
                    value={countryInput}
                    onChange={(e) => setCountryInput(e.target.value)}
                    onBlur={() => void persistContactFields()}
                    placeholder="Perú"
                    className="h-11 md:h-10"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-slate-500 font-normal">Idioma</Label>
                  <Input
                    type="text"
                    value={languageInput}
                    onChange={(e) => setLanguageInput(e.target.value)}
                    onBlur={() => void persistContactFields()}
                    placeholder="Español"
                    className="h-11 md:h-10"
                  />
                </div>
                <div className="pt-1 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs text-slate-500">Permiso</p>
                    <p className="text-sm font-medium text-slate-900 mt-0.5">
                      {hasPermission ? '✓ conversación' : '✕ dado de baja'}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="soft"
                    size="sm"
                    disabled={saving}
                    onClick={() => void persistContactFields()}
                  >
                    {saving ? 'Guardando...' : 'Guardar cambios'}
                  </Button>
                </div>
              </div>
            )}
          </Card>

          {/* Collapsible Card 2: Pedidos */}
          <Card className="rounded-2xl border-slate-200/90 overflow-hidden shadow-none">
            <button
              type="button"
              onClick={() => setOpenOrdersSection((v) => !v)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50/60 transition-colors cursor-pointer"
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
                          <p className="text-xs md:text-[0.6875rem] text-slate-500">
                            {formatOrderDateShort(ord)} · {(ord.items || []).length} prod.
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs font-bold text-slate-900 tabular-nums">
                            {formatMoney(ord.amount, ord.currency)}
                          </p>
                          <span
                            className={`inline-block mt-0.5 px-1.5 py-0.5 rounded border text-xs md:text-[0.625rem] font-semibold ${st.badgeClass}`}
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
          </Card>

          {/* Collapsible Card 3: Historial */}
          <Card className="rounded-2xl border-slate-200/90 overflow-hidden shadow-none">
            <button
              type="button"
              onClick={() => setOpenHistorySection((v) => !v)}
              className="w-full min-h-12 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50/60 transition-colors cursor-pointer select-none"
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
                    <span className="w-[0.09375rem] h-6 bg-slate-200 mt-1" />
                  </div>
                  <div>
                    <p className="text-xs sm:text-sm font-semibold text-slate-900">Contacto creado</p>
                    <p className="text-xs text-slate-400">{createdLabel}</p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="flex flex-col items-center pt-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                    <span className="w-[0.09375rem] h-6 bg-slate-200 mt-1" />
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
          </Card>
        </div>
      </SheetContent>
    </Sheet>
  );
};

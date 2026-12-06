import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ContactCustomFieldDTO,
  ContactOptInStatus,
  ContactRecentOrderDTO,
  ContactTagDTO,
  CrmContact,
} from '../../types';
import {
  IoAddOutline,
  IoChatbubbleEllipsesOutline,
  IoCheckmarkOutline,
  IoChevronBackOutline,
  IoChevronForwardOutline,
  IoChevronUpOutline,
  IoCloseOutline,
  IoEllipsisVerticalOutline,
  IoInformationCircleOutline,
} from '../../components/Icons';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { Card } from '../../components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../../components/ui/collapsible';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '../../components/ui/sheet';
import {
  formatCurrencyPen,
  formatOptInLabel,
  formatShortDateEs,
  getContactInitial,
} from '../../services/contactService';
import { inferContactSegmentLabel } from './segmentEngine';

import type { ContactRouteTab } from '../../routing/dashboardRoutes';

interface ContactDetailViewProps {
  contact: CrmContact;
  availableTags: ContactTagDTO[];
  customFields: ContactCustomFieldDTO[];
  activeTab?: ContactRouteTab | null;
  onActiveTabChange?: (tab: ContactRouteTab) => void;
  onBack: () => void;
  onUpdateContact: (
    customerId: string,
    patch: {
      name?: string;
      email?: string | null;
      country?: string | null;
      language?: string | null;
      optInStatus?: ContactOptInStatus;
      optInSource?: string;
      fieldValues?: Record<string, string>;
    }
  ) => Promise<void>;
  onAddTag: (customerId: string, label: string) => Promise<void>;
  onRemoveTag: (customerId: string, tagId: string) => Promise<void>;
  onDeleteContact: (customerId: string) => Promise<void>;
  onGoToConversation: (contact: CrmContact) => void;
  onSelectOrder?: (order: ContactRecentOrderDTO) => void;
  onJumpToSegment?: (segmentId: string) => void;
  canManageCrmStructure?: boolean;
}

function getOrderBadgeStyle(order: ContactRecentOrderDTO): { label: string; className: string } {
  const stage = (order.workflowStage || '').toLowerCase();
  if (stage === 'entregado') {
    return { label: 'Entregado', className: 'bg-[#ecfdf5] text-[#164e43] border-emerald-200' };
  }
  if (stage === 'finalizado') {
    return { label: 'Finalizado', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
  if (stage === 'listo_para_envio') {
    return { label: 'Listo para envío', className: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  if (stage === 'en_preparacion') {
    return { label: 'En preparación', className: 'bg-sky-50 text-sky-700 border-sky-200' };
  }
  if (stage === 'enviado') {
    return { label: 'Enviado', className: 'bg-teal-50 text-teal-700 border-teal-200' };
  }
  if (stage === 'cancelado' || stage === 'rechazado') {
    return { label: order.status || 'Cancelado', className: 'bg-rose-50 text-rose-700 border-rose-200' };
  }
  return {
    label: order.status || 'En validación',
    className: 'bg-slate-100 text-slate-700 border-slate-200',
  };
}

export const ContactDetailView: React.FC<ContactDetailViewProps> = ({
  contact,
  availableTags,
  customFields,
  activeTab,
  onActiveTabChange,
  onBack,
  onUpdateContact,
  onAddTag,
  onRemoveTag,
  onDeleteContact,
  onGoToConversation,
  onSelectOrder,
  onJumpToSegment,
  canManageCrmStructure = true,
}) => {
  const normalizedActiveTab: 'perfil' | 'pedidos' | 'actividad' =
    activeTab === 'pedidos'
      ? 'pedidos'
      : activeTab === 'actividad' || activeTab === 'notas'
      ? 'actividad'
      : 'perfil';

  const [name, setName] = useState(contact.name || '');
  const [email, setEmail] = useState(contact.email || '');
  const [country, setCountry] = useState(contact.country || '');
  const [language, setLanguage] = useState(contact.language || '');
  const [fieldValues, setFieldValues] = useState<Record<string, string>>(contact.fieldValues || {});
  const [newTagInput, setNewTagInput] = useState('');
  const [addingTag, setAddingTag] = useState(false);

  // Desktop actions dropdown & Mobile sheets
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [mobileTagModalOpen, setMobileTagModalOpen] = useState(false);

  // Accordion expanded states synchronized with URL section when deep-linked
  const [datosExpanded, setDatosExpanded] = useState(() => normalizedActiveTab === 'perfil' && activeTab === 'perfil');
  const [pedidosExpanded, setPedidosExpanded] = useState(() => normalizedActiveTab === 'pedidos');
  const [historialExpanded, setHistorialExpanded] = useState(() => normalizedActiveTab === 'actividad');

  const datosCardRef = React.useRef<HTMLDivElement>(null);
  const pedidosCardRef = React.useRef<HTMLDivElement>(null);
  const historialCardRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!activeTab) return;
    if (activeTab === 'pedidos') {
      setPedidosExpanded(true);
      pedidosCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else if (activeTab === 'actividad' || activeTab === 'notas') {
      setHistorialExpanded(true);
      historialCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else if (activeTab === 'perfil') {
      setDatosExpanded(true);
    }
  }, [activeTab, contact.id]);

  React.useEffect(() => {
    setName(contact.name || '');
    setEmail(contact.email || '');
    setCountry(contact.country || '');
    setLanguage(contact.language || '');
    setFieldValues(contact.fieldValues || {});
  }, [contact.id, contact.name, contact.email, contact.country, contact.language, contact.fieldValues]);

  const segmentBadge = useMemo(() => inferContactSegmentLabel(contact), [contact]);
  const initial = getContactInitial(contact);
  const hasOrders = Number(contact.ordersCount || 0) > 0;

  const timelineEvents = useMemo(() => {
    const items = [...(contact.events || [])];
    if (items.length === 0) {
      if (contact.lastActivityAt) {
        items.push({
          id: 'last_act',
          eventType: 'ultima_actividad',
          title: 'Última actividad',
          occurredAt: new Date(contact.lastActivityAt).toISOString(),
        });
      }
      if (contact.createdAt) {
        items.push({
          id: 'created',
          eventType: 'contacto_creado',
          title: 'Contacto creado',
          occurredAt: new Date(contact.createdAt).toISOString(),
        });
      }
    }
    return items;
  }, [contact.events, contact.lastActivityAt, contact.createdAt]);

  const handleFieldBlur = (patchKey: 'name' | 'email' | 'country' | 'language', val: string) => {
    const cleaned = val.trim();
    const prev = (contact[patchKey] || '').trim();
    if (cleaned === prev) return;
    void onUpdateContact(contact.id, {
      [patchKey]: cleaned || null,
    });
  };

  const handleCustomFieldBlur = (colId: string, val: string) => {
    const cleaned = val.trim();
    const prev = (contact.fieldValues?.[colId] || '').trim();
    if (cleaned === prev) return;
    void onUpdateContact(contact.id, {
      fieldValues: {
        ...fieldValues,
        [colId]: cleaned,
      },
    });
  };

  const handleSubmitTag = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const label = newTagInput.trim();
    if (!label || addingTag) return;
    setAddingTag(true);
    await onAddTag(contact.id, label);
    setNewTagInput('');
    setAddingTag(false);
    setMobileTagModalOpen(false);
  };

  const handleOptInAction = async (status: ContactOptInStatus, source?: string) => {
    setActionsMenuOpen(false);
    await onUpdateContact(contact.id, { optInStatus: status, optInSource: source });
  };

  const handleDelete = async () => {
    setActionsMenuOpen(false);
    if (!canManageCrmStructure) return;
    await onDeleteContact(contact.id);
  };

  const optInLabel = formatOptInLabel(contact.optInStatus);
  const optInBadgeCls =
    contact.optInStatus === 'confirmado'
      ? 'bg-[#ecfdf5] text-[#164e43] border border-emerald-200'
      : 'bg-slate-100 text-slate-600 border border-slate-200/60';

  const favoriteItemsToShow = useMemo(() => {
    if (contact.favoriteProducts && contact.favoriteProducts.length > 0) {
      return contact.favoriteProducts;
    }
    return [];
  }, [contact.favoriteProducts]);

  const shouldVirtualizeOrders = contact.recentOrders.length > 12;
  const desktopOrdersScrollRef = useRef<HTMLDivElement | null>(null);
  const desktopOrdersVirtualizer = useVirtualizer({
    count: shouldVirtualizeOrders ? contact.recentOrders.length : 0,
    getScrollElement: () => desktopOrdersScrollRef.current,
    estimateSize: () => 74,
    overscan: 6,
    getItemKey: (idx) => contact.recentOrders[idx]?.id ?? idx,
  });
  const desktopOrderVirtualItems = shouldVirtualizeOrders
    ? desktopOrdersVirtualizer.getVirtualItems()
    : [];

  const mobileOrdersScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileOrdersVirtualizer = useVirtualizer({
    count: shouldVirtualizeOrders && pedidosExpanded ? contact.recentOrders.length : 0,
    getScrollElement: () => mobileOrdersScrollRef.current,
    estimateSize: () => 78,
    overscan: 6,
    getItemKey: (idx) => contact.recentOrders[idx]?.id ?? idx,
  });
  const mobileOrderVirtualItems =
    shouldVirtualizeOrders && pedidosExpanded ? mobileOrdersVirtualizer.getVirtualItems() : [];

  useEffect(() => {
    if (!shouldVirtualizeOrders || !pedidosExpanded) return;
    const raf = window.requestAnimationFrame(() => mobileOrdersVirtualizer.measure());
    return () => window.cancelAnimationFrame(raf);
  }, [shouldVirtualizeOrders, pedidosExpanded, mobileOrdersVirtualizer]);

  const shouldVirtualizeTimeline = timelineEvents.length > 12;
  const desktopTimelineScrollRef = useRef<HTMLDivElement | null>(null);
  const desktopTimelineVirtualizer = useVirtualizer({
    count: shouldVirtualizeTimeline && historialExpanded ? timelineEvents.length : 0,
    getScrollElement: () => desktopTimelineScrollRef.current,
    estimateSize: () => 50,
    overscan: 6,
    getItemKey: (idx) => timelineEvents[idx]?.id ?? idx,
  });
  const desktopTimelineVirtualItems =
    shouldVirtualizeTimeline && historialExpanded ? desktopTimelineVirtualizer.getVirtualItems() : [];

  const mobileTimelineScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileTimelineVirtualizer = useVirtualizer({
    count: shouldVirtualizeTimeline && historialExpanded ? timelineEvents.length : 0,
    getScrollElement: () => mobileTimelineScrollRef.current,
    estimateSize: () => 48,
    overscan: 6,
    getItemKey: (idx) => timelineEvents[idx]?.id ?? idx,
  });
  const mobileTimelineVirtualItems =
    shouldVirtualizeTimeline && historialExpanded ? mobileTimelineVirtualizer.getVirtualItems() : [];

  useEffect(() => {
    if (!shouldVirtualizeTimeline || !historialExpanded) return;
    const raf = window.requestAnimationFrame(() => {
      desktopTimelineVirtualizer.measure();
      mobileTimelineVirtualizer.measure();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [shouldVirtualizeTimeline, historialExpanded, desktopTimelineVirtualizer, mobileTimelineVirtualizer]);

  return (
    <div className="min-h-full md:flex-1 md:min-h-0 md:overflow-y-auto">
      {/* =====================================================================
          DESKTOP / LAPTOP VIEW (2-Column Contact Profile matching screenshots)
         ===================================================================== */}
      <div className="hidden md:block w-full max-w-[92.5rem] mx-auto px-3.5 sm:px-5 pt-2 pb-6 space-y-3">
        {/* Top Action Row */}
        <div className="flex items-center justify-between gap-4">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onBack}
            className="gap-1.5 text-[0.84375rem] font-medium text-slate-600 hover:text-slate-900 px-2"
          >
            <IoChevronBackOutline className="w-4 h-4" />
            <span>Contactos</span>
          </Button>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              onClick={() => onGoToConversation(contact)}
              className="gap-2 px-4 py-2.5 h-auto rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[0.8125rem] font-semibold shadow-2xs whitespace-nowrap"
            >
              <IoChatbubbleEllipsesOutline className="w-4 h-4" />
              <span>Ir a la conversación</span>
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Más acciones"
                  className="w-9 h-9 rounded-xl border-slate-200 text-slate-600"
                >
                  <IoEllipsisVerticalOutline className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 rounded-2xl p-1.5">
                {contact.optInStatus !== 'confirmado' ? (
                  <DropdownMenuItem
                    onClick={() => void handleOptInAction('confirmado', 'formulario')}
                    className="rounded-xl text-[0.8125rem] font-medium cursor-pointer"
                  >
                    Marcar con permiso (opt-in)
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    onClick={() => void handleOptInAction('sin_confirmar')}
                    className="rounded-xl text-[0.8125rem] font-medium cursor-pointer"
                  >
                    Marcar como sin confirmar
                  </DropdownMenuItem>
                )}
                {contact.optInStatus !== 'de_baja' && (
                  <DropdownMenuItem
                    onClick={() => void handleOptInAction('de_baja')}
                    className="rounded-xl text-[0.8125rem] font-medium cursor-pointer"
                  >
                    Dar de baja
                  </DropdownMenuItem>
                )}
                {canManageCrmStructure && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => void handleDelete()}
                      className="rounded-xl text-[0.8125rem] font-semibold text-rose-600 focus:text-rose-600 focus:bg-rose-50 cursor-pointer"
                    >
                      Eliminar contacto
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
          {/* LEFT COLUMN: Identity, KPI Metrics, Favorite Products, Tags */}
          <Card className="lg:col-span-7 rounded-2xl border-slate-200/85 bg-white p-3.5 sm:p-4 space-y-3.5 shadow-none">
            {/* Avatar & Header */}
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-full bg-[#ecfdf5] text-[#164e43] border border-emerald-200/80 flex items-center justify-center text-base font-bold shrink-0">
                {initial}
              </div>
              <div className="min-w-0 space-y-1">
                <h1 className="text-[1.375rem] font-bold text-slate-900 leading-tight truncate">
                  {contact.name || contact.phone || 'Sin nombre'}
                </h1>
                <p className="text-[0.8125rem] text-slate-500 tabular-nums">
                  {contact.phone} · WhatsApp
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onJumpToSegment?.(segmentBadge.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#ecfdf5] border border-emerald-200 text-[#164e43] text-xs font-semibold hover:bg-emerald-100/80 transition-colors cursor-pointer"
                  >
                    <span>{segmentBadge.label}</span>
                    <IoChevronForwardOutline className="w-3 h-3" />
                  </button>
                  <Badge
                    variant={contact.optInStatus === 'confirmado' ? 'primary' : 'secondary'}
                    appearance="light"
                    className={optInBadgeCls}
                  >
                    {optInLabel}
                  </Badge>
                </div>
              </div>
            </div>

            {/* Summary KPI Metrics: With orders vs Without orders */}
            {hasOrders ? (
              <div className="space-y-3 pt-0.5">
                <div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <span>Total en compras</span>
                    <span title="Suma de pedidos confirmados/entregados no cancelados">
                      <IoInformationCircleOutline className="w-3.5 h-3.5 text-slate-400" />
                    </span>
                  </div>
                  <p className="text-[1.375rem] font-bold text-slate-900 tabular-nums leading-tight mt-0.5">
                    {formatCurrencyPen(contact.totalSpent)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-6">
                  <div>
                    <p className="text-xs text-slate-500">Compras</p>
                    <p className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                      {contact.ordersCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Ticket promedio</p>
                    <p className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                      {formatCurrencyPen(contact.avgTicket)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Última compra</p>
                    <p className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                      {formatShortDateEs(contact.lastOrderAt)}
                    </p>
                  </div>
                </div>

                {favoriteItemsToShow.length > 0 && (
                  <div className="pt-1.5 space-y-1.5 max-w-md">
                    <h3 className="text-[0.8125rem] font-bold text-slate-900">Productos favoritos</h3>
                    <div className="space-y-1">
                      {favoriteItemsToShow.map((prod) => (
                        <div
                          key={prod.name}
                          className="flex items-center justify-between text-[0.8125rem]"
                        >
                          <span className="text-slate-700 truncate pr-4">{prod.name}</span>
                          <span className="text-slate-500 tabular-nums shrink-0">
                            {prod.count} {prod.count === 1 ? 'compra' : 'compras'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-8 pt-0.5">
                <div>
                  <p className="text-xs text-slate-500">Contacto creado</p>
                  <p className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                    {formatShortDateEs(contact.createdAt)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Última actividad</p>
                  <p className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                    {formatShortDateEs(contact.lastActivityAt)}
                  </p>
                </div>
              </div>
            )}

            {/* Tags Section */}
            <div className="space-y-2 pt-1">
              {contact.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {contact.tags.map((t) => (
                    <span
                      key={t.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 text-xs font-medium"
                    >
                      <span>{t.name}</span>
                      <button
                        type="button"
                        onClick={() => void onRemoveTag(contact.id, t.id)}
                        aria-label={`Quitar ${t.name}`}
                        className="relative text-slate-400 hover:text-rose-600 cursor-pointer after:content-[''] after:absolute after:-inset-2 md:after:hidden"
                      >
                        <IoCloseOutline className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <form onSubmit={handleSubmitTag} className="flex items-center gap-2 max-w-[21.25rem]">
                <Input
                  type="text"
                  list="crm-available-tags"
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                  placeholder="Nueva etiqueta"
                  className="flex-1 h-11 md:h-8.5 rounded-xl border-slate-200 focus-visible:border-[#164e43] bg-slate-50/70 text-base md:text-[0.8125rem]"
                />
                <datalist id="crm-available-tags">
                  {availableTags.map((t) => (
                    <option key={t.id} value={t.name} />
                  ))}
                </datalist>
                <Button
                  type="submit"
                  variant="outline"
                  disabled={!newTagInput.trim() || addingTag}
                  className={`h-11 md:h-8.5 px-3 rounded-xl text-sm md:text-[0.8125rem] font-semibold whitespace-nowrap ${
                    newTagInput.trim() && !addingTag
                      ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43] hover:bg-emerald-100'
                      : 'border-slate-200 bg-slate-50 text-slate-400'
                  }`}
                >
                  Agregar
                </Button>
              </form>
            </div>
          </Card>

          {/* RIGHT COLUMN: Datos del contacto, Pedidos, Historial */}
          <div className="lg:col-span-5 space-y-3">
            {/* Section Tabs (/contactos/:id/:contactTab) */}
            <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200/85 bg-white p-1">
              {(
                [
                  { id: 'perfil', label: 'Perfil' },
                  { id: 'pedidos', label: 'Pedidos' },
                  { id: 'actividad', label: 'Actividad' },
                ] as const
              ).map((t) => {
                const isActive = normalizedActiveTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      onActiveTabChange?.(t.id);
                      if (t.id === 'pedidos') {
                        setPedidosExpanded(true);
                        pedidosCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                      } else if (t.id === 'actividad') {
                        setHistorialExpanded(true);
                        historialCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                      } else {
                        datosCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#ecfdf5] text-[#164e43]'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* Datos del contacto */}
            <div ref={datosCardRef}>
              <Card
                className={`rounded-2xl bg-white p-3.5 sm:p-4 space-y-2.5 shadow-none transition-colors ${
                  activeTab === 'perfil' ? 'border-[#164e43]/40' : 'border-slate-200/85'
                }`}
              >
              <h2 className="text-sm font-bold text-slate-900">Datos del contacto</h2>

              <div className="space-y-1">
                <Label htmlFor="crm-detail-name" className="text-xs font-normal text-slate-500">Nombre</Label>
                <Input
                  id="crm-detail-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onBlur={() => handleFieldBlur('name', name)}
                  className="h-11 md:h-9 rounded-xl border-slate-200 focus-visible:border-[#164e43] bg-slate-50/70 text-base md:text-[0.84375rem]"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="crm-detail-email" className="text-xs font-normal text-slate-500">Correo</Label>
                <Input
                  id="crm-detail-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onBlur={() => handleFieldBlur('email', email)}
                  className="h-9 rounded-xl border-slate-200 focus-visible:border-[#164e43] bg-slate-50/70 text-[0.84375rem]"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="crm-detail-country" className="text-xs font-normal text-slate-500">País</Label>
                <Input
                  id="crm-detail-country"
                  type="text"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  onBlur={() => handleFieldBlur('country', country)}
                  className="h-9 rounded-xl border-slate-200 focus-visible:border-[#164e43] bg-slate-50/70 text-[0.84375rem]"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="crm-detail-language" className="text-xs font-normal text-slate-500">Idioma</Label>
                <Input
                  id="crm-detail-language"
                  type="text"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  onBlur={() => handleFieldBlur('language', language)}
                  className="h-9 rounded-xl border-slate-200 focus-visible:border-[#164e43] bg-slate-50/70 text-[0.84375rem]"
                />
              </div>

              {customFields.map((cf) => (
                <div key={cf.id} className="space-y-1">
                  <Label htmlFor={`crm-detail-cf-${cf.id}`} className="text-xs font-normal text-slate-500">{cf.label}</Label>
                  <Input
                    id={`crm-detail-cf-${cf.id}`}
                    type={cf.fieldType === 'number' ? 'number' : cf.fieldType === 'date' ? 'date' : 'text'}
                    value={fieldValues[cf.id] || ''}
                    onChange={(e) =>
                      setFieldValues((prev) => ({ ...prev, [cf.id]: e.target.value }))
                    }
                    onBlur={(e) => handleCustomFieldBlur(cf.id, e.target.value)}
                    className="h-9 rounded-xl border-slate-200 focus-visible:border-[#164e43] bg-slate-50/70 text-[0.84375rem]"
                  />
                </div>
              ))}

              {contact.optInStatus === 'confirmado' && (
                <div className="pt-1 space-y-0.5">
                  <p className="text-xs text-slate-500">Permiso</p>
                  <p className="text-[0.8125rem] font-medium text-[#164e43] flex items-center gap-1">
                    <IoCheckmarkOutline className="w-3.5 h-3.5" />
                    <span>{contact.optInSource || 'formulario'}</span>
                  </p>
                </div>
              )}
              </Card>
            </div>

            {/* Pedidos */}
            <div ref={pedidosCardRef}>
              <Card
                className={`rounded-2xl bg-white p-3.5 sm:p-4 space-y-2.5 shadow-none transition-colors ${
                  normalizedActiveTab === 'pedidos' ? 'border-[#164e43]/40' : 'border-slate-200/85'
                }`}
              >
              <h2 className="text-sm font-bold text-slate-900">Pedidos</h2>
              {contact.recentOrders.length === 0 ? (
                <p className="text-[0.8125rem] text-slate-400">Sin pedidos</p>
              ) : shouldVirtualizeOrders ? (
                <div
                  ref={desktopOrdersScrollRef}
                  className="rounded-xl border border-slate-200/80 max-h-80 overflow-y-auto"
                >
                  <div
                    style={{
                      height: `${desktopOrdersVirtualizer.getTotalSize()}px`,
                      width: '100%',
                      position: 'relative',
                    }}
                  >
                    {(desktopOrderVirtualItems.length > 0
                      ? desktopOrderVirtualItems
                      : contact.recentOrders.slice(0, 12).map((_, index) => ({
                          index,
                          start: index * 74,
                        }))
                    ).map((vi) => {
                      const ord = contact.recentOrders[vi.index];
                      if (!ord) return null;
                      const badge = getOrderBadgeStyle(ord);
                      const firstItemName = ord.items?.[0]?.name || 'Pedido';
                      return (
                        <button
                          key={ord.id}
                          type="button"
                          data-index={vi.index}
                          ref={
                            desktopOrderVirtualItems.length > 0
                              ? desktopOrdersVirtualizer.measureElement
                              : undefined
                          }
                          style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            width: '100%',
                            transform: `translateY(${vi.start}px)`,
                          }}
                          onClick={() => onSelectOrder?.(ord)}
                          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2.5 bg-white hover:bg-slate-50 text-left transition-colors cursor-pointer border-b border-slate-100"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-[0.8125rem] font-bold text-slate-900 tabular-nums">
                              #{ord.orderNumber}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {firstItemName} · {formatShortDateEs(ord.createdAt)}
                            </p>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs md:text-[0.6875rem] font-semibold ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[0.8125rem] font-bold text-slate-900 tabular-nums">
                              {formatCurrencyPen(ord.amount)}
                            </span>
                            <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden">
                  {contact.recentOrders.map((ord) => {
                    const badge = getOrderBadgeStyle(ord);
                    const firstItemName = ord.items?.[0]?.name || 'Pedido';
                    return (
                      <button
                        key={ord.id}
                        type="button"
                        onClick={() => onSelectOrder?.(ord)}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2.5 bg-white hover:bg-slate-50 text-left transition-colors cursor-pointer"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-[0.8125rem] font-bold text-slate-900 tabular-nums">
                            #{ord.orderNumber}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {firstItemName} · {formatShortDateEs(ord.createdAt)}
                          </p>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs md:text-[0.6875rem] font-semibold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[0.8125rem] font-bold text-slate-900 tabular-nums">
                            {formatCurrencyPen(ord.amount)}
                          </span>
                          <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
              </Card>
            </div>

            {/* Historial (Collapsible to reduce visual clutter) */}
            <div ref={historialCardRef}>
              <Card
                className={`rounded-2xl bg-white p-3.5 sm:p-4 shadow-none transition-colors ${
                  normalizedActiveTab === 'actividad' ? 'border-[#164e43]/40' : 'border-slate-200/85'
                }`}
              >
              <Collapsible
                open={historialExpanded}
                onOpenChange={(open) => {
                  setHistorialExpanded(open);
                  if (open) {
                    onActiveTabChange?.('actividad');
                  } else if (normalizedActiveTab === 'actividad') {
                    onActiveTabChange?.('perfil');
                  }
                }}
              >
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <h2 className="text-sm font-bold text-slate-900">Historial</h2>
                      <Badge variant="secondary" appearance="light" size="xs" className="tabular-nums">
                        {timelineEvents.length}
                      </Badge>
                    </div>
                    {historialExpanded ? (
                      <IoChevronUpOutline className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                  </button>
                </CollapsibleTrigger>
                {!historialExpanded && timelineEvents[0] && (
                  <p className="text-xs text-slate-400 mt-1 tabular-nums truncate">
                    {timelineEvents[0].title}: {formatShortDateEs(timelineEvents[0].occurredAt)}
                  </p>
                )}
                <CollapsibleContent className="pt-2.5 animate-fade-in">
                  {shouldVirtualizeTimeline ? (
                    <div ref={desktopTimelineScrollRef} className="max-h-80 overflow-y-auto pr-1">
                      <div
                        style={{
                          height: `${desktopTimelineVirtualizer.getTotalSize()}px`,
                          width: '100%',
                          position: 'relative',
                        }}
                      >
                        {(desktopTimelineVirtualItems.length > 0
                          ? desktopTimelineVirtualItems
                          : timelineEvents.slice(0, 12).map((_, index) => ({
                              index,
                              start: index * 50,
                            }))
                        ).map((vi) => {
                          const ev = timelineEvents[vi.index];
                          if (!ev) return null;
                          return (
                            <div
                              key={ev.id}
                              data-index={vi.index}
                              ref={
                                desktopTimelineVirtualItems.length > 0
                                  ? desktopTimelineVirtualizer.measureElement
                                  : undefined
                              }
                              style={{
                                position: 'absolute',
                                top: 0,
                                left: 0,
                                width: '100%',
                                transform: `translateY(${vi.start}px)`,
                              }}
                              className="flex items-start gap-3 pb-2.5"
                            >
                              <div className="flex flex-col items-center pt-1.5">
                                <span
                                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                    vi.index === 0 ? 'bg-[#164e43]' : 'bg-slate-200'
                                  }`}
                                />
                                {vi.index < timelineEvents.length - 1 && (
                                  <span className="w-px h-6 bg-slate-200 mt-1" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-[0.8125rem] font-semibold text-slate-900 leading-snug">
                                  {ev.title}
                                </p>
                                <p className="text-xs text-slate-400 tabular-nums mt-0.5">
                                  {formatShortDateEs(ev.occurredAt)}
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {timelineEvents.map((ev, idx) => (
                        <div key={ev.id} className="flex items-start gap-3 relative">
                          <div className="flex flex-col items-center pt-1.5">
                            <span
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                idx === 0 ? 'bg-[#164e43]' : 'bg-slate-200'
                              }`}
                            />
                            {idx < timelineEvents.length - 1 && (
                              <span className="w-px h-6 bg-slate-200 mt-1" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-[0.8125rem] font-semibold text-slate-900 leading-snug">
                              {ev.title}
                            </p>
                            <p className="text-xs text-slate-400 tabular-nums mt-0.5">
                              {formatShortDateEs(ev.occurredAt)}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CollapsibleContent>
              </Collapsible>
              </Card>
            </div>
          </div>
        </div>
      </div>

      {/* =====================================================================
          MOBILE VIEW (Level 3 Detail matching mobile screenshots - zero purple)
         ===================================================================== */}
      <div className="md:hidden pb-[max(5.5rem,calc(5rem+env(safe-area-inset-bottom)))] px-3 pt-2 space-y-2.5">
        {/* Top Row: < Contactos   ⋮ */}
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onBack}
            className="gap-1 text-sm font-medium text-slate-700 px-2 h-11 select-none active:scale-[0.98]"
          >
            <IoChevronBackOutline className="w-4 h-4" />
            <span>Contactos</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setActionsMenuOpen(true)}
            aria-label="Acciones"
            className="w-11 h-11 rounded-full text-slate-700 select-none active:scale-[0.98]"
          >
            <IoEllipsisVerticalOutline className="w-4 h-4" />
          </Button>
        </div>

        {/* Identity Row */}
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-[#ecfdf5] text-[#164e43] border border-emerald-200 flex items-center justify-center text-sm font-bold shrink-0">
            {initial}
          </div>
          <div className="min-w-0 space-y-0.5">
            <h1 className="text-lg font-bold text-slate-900 leading-tight truncate">
              {contact.name || contact.phone || 'Sin nombre'}
            </h1>
            <p className="text-xs text-slate-500">
              {contact.name ? `${contact.phone} · WhatsApp` : 'WhatsApp'}
            </p>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => onJumpToSegment?.(segmentBadge.id)}
                className="relative before:absolute before:-inset-y-2 before:-inset-x-1 md:before:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#ecfdf5] border border-emerald-200 text-[#164e43] text-xs font-semibold cursor-pointer select-none active:scale-[0.98]"
              >
                <span>{segmentBadge.label}</span>
                <IoChevronForwardOutline className="w-3 h-3" />
              </button>
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${optInBadgeCls}`}>
                {optInLabel}
              </span>
            </div>
          </div>
        </div>

        {/* Metrics */}
        {hasOrders ? (
          <div className="space-y-2 pt-0.5">
            <div>
              <div className="flex items-center gap-1 text-xs text-slate-500">
                <span>Total en compras</span>
                <IoInformationCircleOutline className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <p className="text-[1.375rem] font-bold text-slate-900 tabular-nums mt-0.5">
                {formatCurrencyPen(contact.totalSpent)}
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <p className="text-xs text-slate-500">Compras</p>
                <p className="text-sm font-bold text-slate-900 tabular-nums">{contact.ordersCount}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Ticket promedio</p>
                <p className="text-sm font-bold text-slate-900 tabular-nums">
                  {formatCurrencyPen(contact.avgTicket)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Última compra</p>
                <p className="text-sm font-bold text-slate-900 tabular-nums">
                  {formatShortDateEs(contact.lastOrderAt)}
                </p>
              </div>
            </div>

            {favoriteItemsToShow.length > 0 && (
              <div className="space-y-1 pt-0.5">
                <p className="text-sm font-bold text-slate-900">Productos favoritos</p>
                {favoriteItemsToShow.map((prod) => (
                  <div key={prod.name} className="flex items-center justify-between text-xs">
                    <span className="text-slate-700 truncate pr-3">{prod.name}</span>
                    <span className="text-slate-500 tabular-nums shrink-0">
                      {prod.count} {prod.count === 1 ? 'compra' : 'compras'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-6 pt-0.5">
            <div>
              <p className="text-xs text-slate-500">Contacto creado</p>
              <p className="text-sm font-bold text-slate-900 tabular-nums">
                {formatShortDateEs(contact.createdAt)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Última actividad</p>
              <p className="text-sm font-bold text-slate-900 tabular-nums">
                {formatShortDateEs(contact.lastActivityAt)}
              </p>
            </div>
          </div>
        )}

        {/* Tags + "+ Etiqueta" pill */}
        <div className="flex flex-wrap items-center gap-1.5">
          {contact.tags.map((t) => (
            <span
              key={t.id}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-800 text-xs font-medium"
            >
              <span>{t.name}</span>
              <button
                type="button"
                onClick={() => void onRemoveTag(contact.id, t.id)}
                aria-label={`Quitar ${t.name}`}
                className="relative before:absolute before:-inset-2.5 md:before:hidden text-slate-400 hover:text-rose-600 cursor-pointer"
              >
                <IoCloseOutline className="w-3.5 h-3.5" />
              </button>
            </span>
          ))}
          <button
            type="button"
            onClick={() => setMobileTagModalOpen(true)}
            className="inline-flex items-center gap-1 min-h-11 px-3 py-1 rounded-full border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer select-none active:scale-[0.98]"
          >
            <IoAddOutline className="w-3.5 h-3.5" />
            <span>Etiqueta</span>
          </button>
        </div>

        {/* Accordion 1: Datos del contacto */}
        <Card className="rounded-2xl border-slate-200/90 bg-white overflow-hidden shadow-none">
          <button
            type="button"
            onClick={() => {
              const next = !datosExpanded;
              setDatosExpanded(next);
              if (next) onActiveTabChange?.('perfil');
            }}
            className="w-full min-h-11 px-3.5 py-2.5 flex items-center justify-between text-left cursor-pointer"
          >
            <div>
              <p className="text-sm font-bold text-slate-900">Datos del contacto</p>
              {!datosExpanded && (
                <p className="text-xs text-slate-400 mt-0.5">Correo, país, idioma</p>
              )}
            </div>
            {datosExpanded ? (
              <IoChevronUpOutline className="w-4 h-4 text-slate-400" />
            ) : (
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {datosExpanded && (
            <div className="px-3.5 pb-3 space-y-2.5 border-t border-slate-100 pt-2.5">
              <div className="space-y-1">
                <Label className="text-xs font-normal text-slate-500">Nombre</Label>
                <Input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onBlur={() => handleFieldBlur('name', name)}
                  className="h-11 text-base rounded-xl border-slate-200 bg-slate-50 focus-visible:border-[#164e43]"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-normal text-slate-500">Correo</Label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onBlur={() => handleFieldBlur('email', email)}
                  className="h-11 text-base rounded-xl border-slate-200 bg-slate-50 focus-visible:border-[#164e43]"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-normal text-slate-500">País</Label>
                <Input
                  type="text"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  onBlur={() => handleFieldBlur('country', country)}
                  className="h-11 text-base rounded-xl border-slate-200 bg-slate-50 focus-visible:border-[#164e43]"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-normal text-slate-500">Idioma</Label>
                <Input
                  type="text"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  onBlur={() => handleFieldBlur('language', language)}
                  className="h-11 text-base rounded-xl border-slate-200 bg-slate-50 focus-visible:border-[#164e43]"
                />
              </div>
              {customFields.map((cf) => (
                <div key={cf.id} className="space-y-1">
                  <Label className="text-xs font-normal text-slate-500">{cf.label}</Label>
                  <Input
                    type={cf.fieldType === 'number' ? 'number' : cf.fieldType === 'date' ? 'date' : 'text'}
                    value={fieldValues[cf.id] || ''}
                    onChange={(e) =>
                      setFieldValues((prev) => ({ ...prev, [cf.id]: e.target.value }))
                    }
                    onBlur={(e) => handleCustomFieldBlur(cf.id, e.target.value)}
                    className="h-11 text-base rounded-xl border-slate-200 bg-slate-50 focus-visible:border-[#164e43]"
                  />
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Accordion 2: Pedidos */}
        <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
          <button
            type="button"
            onClick={() => {
              const next = !pedidosExpanded;
              setPedidosExpanded(next);
              if (next) onActiveTabChange?.('pedidos');
            }}
            className="w-full min-h-11 px-3.5 py-2.5 flex items-center justify-between text-left cursor-pointer"
          >
            <div>
              <p className="text-sm font-bold text-slate-900">Pedidos</p>
              {!pedidosExpanded && (
                <p className="text-xs text-slate-400 mt-0.5">
                  {contact.recentOrders.length === 0
                    ? 'Sin pedidos'
                    : `${contact.recentOrders.length} ${contact.recentOrders.length === 1 ? 'pedido' : 'pedidos'}`}
                </p>
              )}
            </div>
            {pedidosExpanded ? (
              <IoChevronUpOutline className="w-4 h-4 text-slate-400" />
            ) : (
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {pedidosExpanded && (
            <div className="border-t border-slate-100">
              {contact.recentOrders.length === 0 ? (
                <p className="px-3.5 py-2.5 text-xs text-slate-400">Sin pedidos</p>
              ) : shouldVirtualizeOrders ? (
                <div ref={mobileOrdersScrollRef} className="max-h-80 overflow-y-auto">
                  <div
                    style={{
                      height: `${mobileOrdersVirtualizer.getTotalSize()}px`,
                      width: '100%',
                      position: 'relative',
                    }}
                  >
                    {(mobileOrderVirtualItems.length > 0
                      ? mobileOrderVirtualItems
                      : contact.recentOrders.slice(0, 12).map((_, index) => ({
                          index,
                          start: index * 78,
                        }))
                    ).map((vi) => {
                      const ord = contact.recentOrders[vi.index];
                      if (!ord) return null;
                      const badge = getOrderBadgeStyle(ord);
                      const firstItemName = ord.items?.[0]?.name || 'Pedido';
                      return (
                        <button
                          key={ord.id}
                          type="button"
                          data-index={vi.index}
                          ref={
                            mobileOrderVirtualItems.length > 0
                              ? mobileOrdersVirtualizer.measureElement
                              : undefined
                          }
                          style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            width: '100%',
                            transform: `translateY(${vi.start}px)`,
                          }}
                          onClick={() => onSelectOrder?.(ord)}
                          className="w-full min-h-11 px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white hover:bg-slate-50 text-left cursor-pointer border-b border-slate-100"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-sm font-bold text-slate-900 tabular-nums">
                              #{ord.orderNumber}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {firstItemName} · {formatShortDateEs(ord.createdAt)}
                            </p>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-semibold ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-sm font-bold text-slate-900 tabular-nums">
                              {formatCurrencyPen(ord.amount)}
                            </span>
                            <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {contact.recentOrders.map((ord) => {
                    const badge = getOrderBadgeStyle(ord);
                    const firstItemName = ord.items?.[0]?.name || 'Pedido';
                    return (
                      <button
                        key={ord.id}
                        type="button"
                        onClick={() => onSelectOrder?.(ord)}
                        className="w-full min-h-11 px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white hover:bg-slate-50 text-left cursor-pointer"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-bold text-slate-900 tabular-nums">
                            #{ord.orderNumber}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {firstItemName} · {formatShortDateEs(ord.createdAt)}
                          </p>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-semibold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-sm font-bold text-slate-900 tabular-nums">
                            {formatCurrencyPen(ord.amount)}
                          </span>
                          <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Accordion 3: Historial */}
        <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
          <button
            type="button"
            onClick={() => {
              const next = !historialExpanded;
              setHistorialExpanded(next);
              if (next) {
                onActiveTabChange?.('actividad');
              } else if (normalizedActiveTab === 'actividad') {
                onActiveTabChange?.('perfil');
              }
            }}
            className="w-full min-h-11 px-3.5 py-2.5 flex items-center justify-between text-left cursor-pointer"
          >
            <div>
              <p className="text-sm font-bold text-slate-900">Historial</p>
              {!historialExpanded && (
                <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                  {timelineEvents[0]
                    ? `${timelineEvents[0].title}: ${formatShortDateEs(timelineEvents[0].occurredAt)}`
                    : `Contacto creado: ${formatShortDateEs(contact.createdAt)}`}
                </p>
              )}
            </div>
            {historialExpanded ? (
              <IoChevronUpOutline className="w-4 h-4 text-slate-400" />
            ) : (
              <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {historialExpanded && (
            <div className="px-3.5 pb-3 pt-2.5 border-t border-slate-100">
              {shouldVirtualizeTimeline ? (
                <div ref={mobileTimelineScrollRef} className="max-h-80 overflow-y-auto pr-1">
                  <div
                    style={{
                      height: `${mobileTimelineVirtualizer.getTotalSize()}px`,
                      width: '100%',
                      position: 'relative',
                    }}
                  >
                    {(mobileTimelineVirtualItems.length > 0
                      ? mobileTimelineVirtualItems
                      : timelineEvents.slice(0, 12).map((_, index) => ({
                          index,
                          start: index * 48,
                        }))
                    ).map((vi) => {
                      const ev = timelineEvents[vi.index];
                      if (!ev) return null;
                      return (
                        <div
                          key={ev.id}
                          data-index={vi.index}
                          ref={
                            mobileTimelineVirtualItems.length > 0
                              ? mobileTimelineVirtualizer.measureElement
                              : undefined
                          }
                          style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            width: '100%',
                            transform: `translateY(${vi.start}px)`,
                          }}
                          className="flex items-start gap-2.5 pb-2.5"
                        >
                          <div className="flex flex-col items-center pt-1.5">
                            <span
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                vi.index === 0 ? 'bg-[#164e43]' : 'bg-slate-200'
                              }`}
                            />
                            {vi.index < timelineEvents.length - 1 && (
                              <span className="w-px h-5 bg-slate-200 mt-1" />
                            )}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-slate-900">{ev.title}</p>
                            <p className="text-xs text-slate-400 tabular-nums">
                              {formatShortDateEs(ev.occurredAt)}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {timelineEvents.map((ev, idx) => (
                    <div key={ev.id} className="flex items-start gap-2.5">
                      <div className="flex flex-col items-center pt-1.5">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            idx === 0 ? 'bg-[#164e43]' : 'bg-slate-200'
                          }`}
                        />
                        {idx < timelineEvents.length - 1 && (
                          <span className="w-px h-5 bg-slate-200 mt-1" />
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{ev.title}</p>
                        <p className="text-xs text-slate-400 tabular-nums">
                          {formatShortDateEs(ev.occurredAt)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Sticky Bottom Button: Ir a la conversación */}
      <div className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-xs border-t border-slate-200 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <Button
          type="button"
          onClick={() => onGoToConversation(contact)}
          className="w-full h-12 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-semibold gap-2 shadow-sm select-none active:scale-[0.98]"
        >
          <IoChatbubbleEllipsesOutline className="w-4 h-4" />
          <span>Ir a la conversación</span>
        </Button>
      </div>

      {/* Mobile Actions Bottom Sheet (⋮) */}
      <Sheet open={actionsMenuOpen} onOpenChange={setActionsMenuOpen}>
        <SheetContent side="bottom" className="md:hidden rounded-t-3xl px-3.5 pt-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-1">
          <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mb-1" />
          <SheetHeader className="text-left p-0 pb-1">
            <SheetTitle className="text-sm font-bold text-slate-900">Acciones</SheetTitle>
          </SheetHeader>
          {contact.optInStatus !== 'confirmado' ? (
            <button
              type="button"
              onClick={() => void handleOptInAction('confirmado', 'formulario')}
              className="w-full min-h-11 flex items-center px-3 py-2.5 rounded-xl text-left text-sm font-medium text-slate-800 hover:bg-[#ecfdf5] hover:text-[#164e43] cursor-pointer"
            >
              Marcar con permiso (opt-in)
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleOptInAction('sin_confirmar')}
              className="w-full min-h-11 flex items-center px-3 py-2.5 rounded-xl text-left text-sm font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              Marcar sin confirmar
            </button>
          )}
          {contact.optInStatus !== 'de_baja' && (
            <button
              type="button"
              onClick={() => void handleOptInAction('de_baja')}
              className="w-full min-h-11 flex items-center px-3 py-2.5 rounded-xl text-left text-sm font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              Dar de baja
            </button>
          )}
          {canManageCrmStructure && (
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="w-full min-h-11 flex items-center px-3 py-2.5 rounded-xl text-left text-sm font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
            >
              Eliminar contacto
            </button>
          )}
        </SheetContent>
      </Sheet>

      {/* Mobile Add Tag Bottom Sheet */}
      <Sheet open={mobileTagModalOpen} onOpenChange={setMobileTagModalOpen}>
        <SheetContent side="bottom" className="md:hidden rounded-t-3xl px-3.5 pt-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-2.5">
          <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mb-1" />
          <SheetHeader className="text-left p-0">
            <SheetTitle className="text-sm font-bold text-slate-900">Agregar etiqueta</SheetTitle>
          </SheetHeader>
          <form onSubmit={handleSubmitTag} className="space-y-2.5">
            <Input
              type="text"
              autoFocus
              list="crm-mobile-tags"
              value={newTagInput}
              onChange={(e) => setNewTagInput(e.target.value)}
              placeholder="Ej. vip, mayorista, frecuente"
              className="h-11 text-base px-3.5 rounded-xl border-slate-200 focus-visible:border-[#164e43]"
            />
            <datalist id="crm-mobile-tags">
              {availableTags.map((t) => (
                <option key={t.id} value={t.name} />
              ))}
            </datalist>
            <Button
              type="submit"
              disabled={!newTagInput.trim() || addingTag}
              className="w-full h-12 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-sm font-semibold text-white select-none active:scale-[0.98]"
            >
              {addingTag ? 'Agregando...' : 'Agregar'}
            </Button>
          </form>
        </SheetContent>
      </Sheet>
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { flexRender, useTable } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import {
  ContactCustomFieldDTO,
  ContactFilterGroup,
  ContactLogicOp,
  ContactOptInStatus,
  ContactRecentOrderDTO,
  ContactSegmentDTO,
  ContactsWhatsappStatusDTO,
  ContactTagDTO,
  CrmContact,
  StoreSettings,
} from '../types';
import {
  IoAddOutline,
  IoBagHandleOutline,
  IoCheckmarkOutline,
  IoChevronBackOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoCloudUploadOutline,
  IoDownloadOutline,
  IoEllipsisHorizontal,
  IoPersonAddOutline,
  IoPersonOutline,
  IoRefreshOutline,
  IoSearchOutline,
  IoStarOutline,
  IoTimeOutline,
  IoTrashOutline,
  MenuContactosIcon,
} from '../components/Icons';
import { notifyAction } from '../components/ActionToast';
import { AnchoredPopover } from '../components/AnchoredPopover';
import { Skeleton } from '../components/Skeleton';
import { Badge } from '../components/ui/badge';
import { Checkbox } from '../components/ui/checkbox';
import {
  lidiniSortableTableFeatures,
  type LidiniSortableColumnDef,
} from '../components/ui/data-table';
import {
  addContactTagApi,
  bulkContactsActionApi,
  createContactApi,
  createCustomColumnApi,
  createSegmentApi,
  deleteContactApi,
  deleteCustomColumnApi,
  deleteSegmentApi,
  exportContactsCsv,
  fetchContactsData,
  formatOptInLabel,
  formatShortDateEs,
  importContactsCsvApi,
  removeContactTagApi,
  updateContactApi,
  updateCustomColumnApi,
} from '../services/contactService';
import {
  BUILTIN_SEGMENTS,
  countWhatsappReachable,
  evaluateFilterGroups,
  filterContactsBySegment,
  matchesBuiltInSegment,
} from './contacts/segmentEngine';
import {
  AdvancedFilterModal,
  ColumnsManagerModal,
  CreateContactModal,
  CrmGuideModal,
  ImportCsvModal,
  TableColumnVisibility,
} from './contacts/CrmModals';
import { ContactDetailView } from './contacts/ContactDetailView';

interface ContactsViewProps {
  settings: StoreSettings;
  balance: number;
  selectedContactId?: string | null;
  onSelectedContactChange?: (contactId: string | null) => void;
  externalSyncTick?: number;
  onContactsSynced?: (contacts: CrmContact[]) => void;
  onOpenConversation?: (contactPhoneOrId: string) => void;
  onOpenWhatsAppChannel?: () => void;
  onOpenOrderFromContact?: (order: ContactRecentOrderDTO) => void;
  onMobileDetailOpenChange?: (isOpen: boolean) => void;
}

const COLUMNS_VISIBILITY_STORAGE_KEY = 'lidini_crm_columns_visibility_v1';

const contactsSwrCache = new Map<
  string,
  {
    contacts: CrmContact[];
    tags: ContactTagDTO[];
    customFields: ContactCustomFieldDTO[];
    segments: ContactSegmentDTO[];
    whatsappStatus: ContactsWhatsappStatusDTO;
  }
>();

/** Precarga en segundo plano: deja lista la caché para que la primera visita no muestre esqueleto. */
export async function prefetchContactsData(storeSlug: string): Promise<void> {
  if (!storeSlug || contactsSwrCache.has(storeSlug)) return;
  const res = await fetchContactsData(storeSlug);
  if (res.success && res.data) {
    contactsSwrCache.set(storeSlug, {
      contacts: res.data.contacts,
      tags: res.data.tags,
      customFields: res.data.customFields,
      segments: res.data.segments,
      whatsappStatus: res.data.whatsappStatus,
    });
  }
}

export const ContactsView: React.FC<ContactsViewProps> = ({
  settings,
  balance: _balance,
  selectedContactId: controlledSelectedContactId,
  onSelectedContactChange,
  externalSyncTick = 0,
  onContactsSynced,
  onOpenConversation,
  onOpenWhatsAppChannel,
  onOpenOrderFromContact,
  onMobileDetailOpenChange,
}) => {
  const storeSlug = settings.username || '';
  const cachedContactsData = storeSlug ? contactsSwrCache.get(storeSlug) : undefined;

  const [loading, setLoading] = useState(() => !cachedContactsData);
  const [contacts, setContacts] = useState<CrmContact[]>(() => cachedContactsData?.contacts ?? []);
  const [tags, setTags] = useState<ContactTagDTO[]>(() => cachedContactsData?.tags ?? []);
  const [customFields, setCustomFields] = useState<ContactCustomFieldDTO[]>(
    () => cachedContactsData?.customFields ?? []
  );
  const [segments, setSegments] = useState<ContactSegmentDTO[]>(
    () => cachedContactsData?.segments ?? []
  );
  const [whatsappStatus, setWhatsappStatus] = useState<ContactsWhatsappStatusDTO>(
    () =>
      cachedContactsData?.whatsappStatus ?? {
        connectionStatus: 'disconnected',
        connectedPhone: null,
        isEnabled: false,
        hasConnectedBefore: false,
      }
  );

  // Navigation & Filters
  const [internalSelectedContactId, setInternalSelectedContactId] = useState<string | null>(
    controlledSelectedContactId ?? null
  );
  const selectedContactId =
    controlledSelectedContactId !== undefined
      ? controlledSelectedContactId
      : internalSelectedContactId;
  const [mobileLevel, setMobileLevel] = useState<'hub' | 'list' | 'detail'>(
    selectedContactId ? 'detail' : 'hub'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSegmentId, setSelectedSegmentId] = useState<string>('todos');
  const [segmentSearchQuery, setSegmentSearchQuery] = useState('');

  // Advanced Filter State
  const [activeFilterGroups, setActiveFilterGroups] = useState<ContactFilterGroup[]>([]);
  const [activeFilterGroupOp, setActiveFilterGroupOp] = useState<ContactLogicOp>('AND');

  // Popovers & Modals
  const segmentBtnRef = useRef<HTMLButtonElement | null>(null);
  const splitMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const [segmentPopoverOpen, setSegmentPopoverOpen] = useState(false);
  const [splitMenuOpen, setSplitMenuOpen] = useState(false);

  const [filterModalState, setFilterModalState] = useState<{
    open: boolean;
    mode: 'filter' | 'segment';
    draftGroups: ContactFilterGroup[];
    draftGroupOp: ContactLogicOp;
  }>({ open: false, mode: 'filter', draftGroups: [], draftGroupOp: 'AND' });
  const [savingSegment, setSavingSegment] = useState(false);

  const [createContactOpen, setCreateContactOpen] = useState(false);
  const [importCsvOpen, setImportCsvOpen] = useState(false);
  const [columnsModalState, setColumnsModalState] = useState<{ open: boolean; focusNew?: boolean }>({
    open: false,
  });
  const [guideOpen, setGuideOpen] = useState(false);

  // Mobile sheets
  const [mobileAddSheetOpen, setMobileAddSheetOpen] = useState(false);
  const [mobileMoreSheetOpen, setMobileMoreSheetOpen] = useState(false);
  const [mobileSegmentSheetOpen, setMobileSegmentSheetOpen] = useState(false);

  // Bulk selection & inline bulk tag modal
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkTagInput, setBulkTagInput] = useState('');
  const [bulkTagOpen, setBulkTagOpen] = useState(false);

  const [colVisibility, setColVisibility] = useState<TableColumnVisibility>(() => {
    try {
      const saved = localStorage.getItem(COLUMNS_VISIBILITY_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return {
      ordersCount: true,
      lastOrderAt: true,
      nextRepurchaseAt: true,
      optIn: true,
      tags: true,
    };
  });

  const handleChangeColVisibility = (next: TableColumnVisibility) => {
    setColVisibility(next);
    try {
      localStorage.setItem(COLUMNS_VISIBILITY_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const onContactsSyncedRef = useRef(onContactsSynced);
  onContactsSyncedRef.current = onContactsSynced;

  const loadContacts = useCallback(
    async (silent = false) => {
      if (!storeSlug) return;
      if (!silent) setLoading(true);
      const res = await fetchContactsData(storeSlug);
      if (res.success && res.data) {
        setContacts(res.data.contacts);
        onContactsSyncedRef.current?.(res.data.contacts);
        setTags(res.data.tags);
        setCustomFields(res.data.customFields);
        setSegments(res.data.segments);
        setWhatsappStatus(res.data.whatsappStatus);
        contactsSwrCache.set(storeSlug, {
          contacts: res.data.contacts,
          tags: res.data.tags,
          customFields: res.data.customFields,
          segments: res.data.segments,
          whatsappStatus: res.data.whatsappStatus,
        });
      } else if (!silent && res.error) {
        notifyAction(res.error, 'error');
      }
      if (!silent) setLoading(false);
    },
    [storeSlug]
  );

  useEffect(() => {
    const hasCached = Boolean(storeSlug && contactsSwrCache.has(storeSlug));
    void loadContacts(hasCached);
  }, [loadContacts, storeSlug]);

  useEffect(() => {
    if (!loading) {
      onContactsSyncedRef.current?.(contacts);
      if (storeSlug) {
        contactsSwrCache.set(storeSlug, {
          contacts,
          tags,
          customFields,
          segments,
          whatsappStatus,
        });
      }
    }
  }, [contacts, tags, customFields, segments, whatsappStatus, storeSlug, loading]);

  useEffect(() => {
    if (externalSyncTick > 0) {
      void loadContacts(true);
    }
  }, [externalSyncTick, loadContacts]);

  useEffect(() => {
    if (controlledSelectedContactId === undefined) return;
    setInternalSelectedContactId(controlledSelectedContactId);
    if (controlledSelectedContactId) {
      setMobileLevel('detail');
    } else {
      setMobileLevel((prev) => (prev === 'detail' ? 'list' : prev));
    }
  }, [controlledSelectedContactId]);

  useEffect(() => {
    if (loading || !controlledSelectedContactId) return;
    const exists = contacts.some((c) => c.id === controlledSelectedContactId);
    if (!exists) {
      onSelectedContactChange?.(null);
    }
  }, [loading, contacts, controlledSelectedContactId, onSelectedContactChange]);

  useEffect(() => {
    onMobileDetailOpenChange?.(mobileLevel === 'detail' && Boolean(selectedContactId));
  }, [mobileLevel, selectedContactId, onMobileDetailOpenChange]);

  useEffect(() => {
    return () => {
      onMobileDetailOpenChange?.(false);
    };
  }, [onMobileDetailOpenChange]);

  // Selected contact entity
  const selectedContact = useMemo(
    () => contacts.find((c) => c.id === selectedContactId) || null,
    [contacts, selectedContactId]
  );

  // Built-in & Custom segment counts
  const segmentCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const seg of BUILTIN_SEGMENTS) {
      counts[seg.id] = contacts.filter((c) => matchesBuiltInSegment(c, seg.id)).length;
    }
    for (const cs of segments) {
      counts[cs.id] = contacts.filter((c) =>
        evaluateFilterGroups(c, cs.groups, cs.groupOperator)
      ).length;
    }
    return counts;
  }, [contacts, segments]);

  const segmentWhatsappReachable = useMemo(() => {
    const map: Record<string, number> = {};
    for (const seg of BUILTIN_SEGMENTS) {
      const subset = contacts.filter((c) => matchesBuiltInSegment(c, seg.id));
      map[seg.id] = countWhatsappReachable(subset);
    }
    return map;
  }, [contacts]);

  const totalConfirmadoCount = useMemo(
    () => contacts.filter((c) => c.optInStatus === 'confirmado').length,
    [contacts]
  );

  const hasAdvancedFilter = activeFilterGroups.length > 0;

  // Filtered list combining segment + advanced filter + text search
  const filteredContacts = useMemo(() => {
    let list = filterContactsBySegment(contacts, selectedSegmentId, segments);
    if (activeFilterGroups.length > 0) {
      list = list.filter((c) =>
        evaluateFilterGroups(c, activeFilterGroups, activeFilterGroupOp)
      );
    }
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((c) => {
        const inName = (c.name || '').toLowerCase().includes(q);
        const inPhone = (c.phone || '').toLowerCase().includes(q);
        const inEmail = (c.email || '').toLowerCase().includes(q);
        const inTags = (c.tags || []).some((t) => t.name.toLowerCase().includes(q));
        return inName || inPhone || inEmail || inTags;
      });
    }
    return list;
  }, [contacts, selectedSegmentId, segments, activeFilterGroups, activeFilterGroupOp, searchQuery]);

  const activeSegmentLabel = useMemo(() => {
    const built = BUILTIN_SEGMENTS.find((s) => s.id === selectedSegmentId);
    if (built) return built.label;
    const custom = segments.find((s) => s.id === selectedSegmentId);
    if (custom) return custom.name;
    return 'Todos';
  }, [selectedSegmentId, segments]);

  const visibleCustomFields = useMemo(
    () => customFields.filter((cf) => cf.isVisible),
    [customFields]
  );

  // Handlers
  const openContactDetail = (contact: CrmContact) => {
    setInternalSelectedContactId(contact.id);
    setMobileLevel('detail');
    onSelectedContactChange?.(contact.id);
  };

  const closeContactDetail = () => {
    setInternalSelectedContactId(null);
    setMobileLevel('list');
    onSelectedContactChange?.(null);
  };

  const handleSelectSegment = (segId: string) => {
    setSelectedSegmentId(segId);
    setSegmentPopoverOpen(false);
    setMobileSegmentSheetOpen(false);
    setMobileLevel('list');
    setSelectedIds(new Set());
  };

  const handleCreateContact = async (payload: {
    phone: string;
    name: string;
    email: string;
    tags: string;
  }) => {
    const res = await createContactApi(storeSlug, payload);
    if (res.success) {
      notifyAction('Contacto creado');
      await loadContacts(true);
    }
    return res;
  };

  const handleImportCsv = async (rows: Array<{ phone: string; name: string; email: string; country: string; language: string; tags: string }>) => {
    const res = await importContactsCsvApi(storeSlug, rows);
    if (res.success) {
      notifyAction(
        `${res.imported || 0} contacto(s) creado(s)${res.updated ? `, ${res.updated} actualizado(s)` : ''}`
      );
      await loadContacts(true);
    } else {
      notifyAction(res.error || 'Error importando contactos', 'error');
    }
  };

  const handleUpdateContact = async (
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
  ) => {
    // Optimistic update
    setContacts((prev) =>
      prev.map((c) => {
        if (c.id !== customerId) return c;
        return {
          ...c,
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.email !== undefined ? { email: patch.email ?? undefined } : {}),
          ...(patch.country !== undefined ? { country: patch.country ?? undefined } : {}),
          ...(patch.language !== undefined ? { language: patch.language ?? undefined } : {}),
          ...(patch.optInStatus !== undefined ? { optInStatus: patch.optInStatus } : {}),
          ...(patch.optInSource !== undefined ? { optInSource: patch.optInSource } : {}),
          ...(patch.fieldValues ? { fieldValues: { ...c.fieldValues, ...patch.fieldValues } } : {}),
        };
      })
    );
    const res = await updateContactApi(storeSlug, customerId, patch);
    if (!res.success) {
      notifyAction(res.error || 'No se pudieron guardar los cambios', 'error');
      await loadContacts(true);
    } else {
      notifyAction('Contacto actualizado');
      if (patch.optInStatus !== undefined) {
        await loadContacts(true);
      }
    }
  };

  const handleAddTag = async (customerId: string, label: string) => {
    const res = await addContactTagApi(storeSlug, customerId, label);
    if (res.success && res.tag) {
      const addedTag = res.tag;
      setContacts((prev) =>
        prev.map((c) => {
          if (c.id !== customerId) return c;
          if (c.tags.some((t) => t.id === addedTag.id)) return c;
          return {
            ...c,
            tagIds: [...c.tagIds, addedTag.id],
            tags: [...c.tags, addedTag],
          };
        })
      );
      setTags((prev) => (prev.some((t) => t.id === addedTag.id) ? prev : [...prev, addedTag]));
    } else {
      notifyAction(res.error || 'No se pudo agregar la etiqueta', 'error');
    }
  };

  const handleRemoveTag = async (customerId: string, tagId: string) => {
    setContacts((prev) =>
      prev.map((c) =>
        c.id === customerId
          ? {
              ...c,
              tagIds: c.tagIds.filter((id) => id !== tagId),
              tags: c.tags.filter((t) => t.id !== tagId),
            }
          : c
      )
    );
    const res = await removeContactTagApi(storeSlug, customerId, tagId);
    if (!res.success) {
      notifyAction(res.error || 'No se pudo quitar la etiqueta', 'error');
      await loadContacts(true);
    }
  };

  const handleDeleteContact = async (customerId: string) => {
    const res = await deleteContactApi(storeSlug, customerId);
    if (res.success) {
      setContacts((prev) => prev.filter((c) => c.id !== customerId));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(customerId);
        return next;
      });
      if (selectedContactId === customerId) {
        closeContactDetail();
      }
      notifyAction('Contacto eliminado');
    } else {
      notifyAction(res.error || 'No se pudo eliminar el contacto', 'error');
    }
  };

  const handleSaveSegment = async (
    name: string,
    groups: ContactFilterGroup[],
    groupOperator: ContactLogicOp
  ) => {
    setSavingSegment(true);
    const res = await createSegmentApi(storeSlug, { name, groupOperator, groups });
    setSavingSegment(false);
    if (res.success && res.segment) {
      const seg = res.segment;
      setSegments((prev) => [...prev.filter((s) => s.id !== seg.id && s.name !== seg.name), seg]);
      setSelectedSegmentId(seg.id);
      setActiveFilterGroups([]);
      setFilterModalState((s) => ({ ...s, open: false }));
      notifyAction(`Segmento "${seg.name}" guardado`);
    } else {
      notifyAction(res.error || 'No se pudo guardar el segmento', 'error');
    }
  };

  const handleDeleteSegment = async (segId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const res = await deleteSegmentApi(storeSlug, segId);
    if (res.success) {
      setSegments((prev) => prev.filter((s) => s.id !== segId));
      if (selectedSegmentId === segId) setSelectedSegmentId('todos');
      notifyAction('Segmento eliminado');
    } else {
      notifyAction(res.error || 'No se pudo eliminar el segmento', 'error');
    }
  };

  const handleBulkAction = async (
    action: 'delete' | 'grant_optin' | 'unsubscribe' | 'add_tag',
    tagName?: string
  ) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const res = await bulkContactsActionApi(storeSlug, {
      customerIds: ids,
      action,
      tagName,
    });
    if (res.success) {
      setSelectedIds(new Set());
      setBulkTagOpen(false);
      setBulkTagInput('');
      notifyAction('Acción masiva aplicada');
      await loadContacts(true);
    } else {
      notifyAction(res.error || 'Error en acción masiva', 'error');
    }
  };

  const toggleSelectAll = () => {
    if (filteredContacts.length === 0) return;
    if (selectedIds.size === filteredContacts.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredContacts.map((c) => c.id)));
    }
  };

  const handleGoToConversation = (contact: CrmContact) => {
    const target = contact.conversationPhone || contact.phone || contact.conversationId;
    if (!target) {
      notifyAction('Este contacto aún no tiene conversación iniciada.', 'info');
      return;
    }
    onOpenConversation?.(target);
  };

  const handleWriteToSegment = (segmentId?: string) => {
    const targetSeg = segmentId || selectedSegmentId;
    const subset = filterContactsBySegment(contacts, targetSeg, segments);
    const reachable = subset.filter(
      (c) => c.optInStatus === 'confirmado' && String(c.phone || '').replace(/\D/g, '').length >= 8
    );
    if (reachable.length === 0) {
      setSelectedSegmentId(targetSeg);
      setMobileLevel('list');
      notifyAction(
        'Aún no hay contactos con permiso (opt-in) en este segmento. Marca permiso en un contacto o importa una lista.',
        'info'
      );
      return;
    }
    const firstTarget = reachable[0].conversationPhone || reachable[0].phone;
    if (onOpenConversation && firstTarget) {
      notifyAction(`Abriendo conversación con ${reachable[0].name || firstTarget}`, 'info');
      onOpenConversation(firstTarget);
    }
  };

  const renderOptInPill = (optInStatus: ContactOptInStatus) => {
    if (optInStatus === 'confirmado') {
      return (
        <Badge variant="primary" appearance="light" size="md">
          ✓ formulario
        </Badge>
      );
    }
    if (optInStatus === 'de_baja') {
      return (
        <Badge variant="secondary" appearance="light" size="md">
          de baja
        </Badge>
      );
    }
    return (
      <Badge variant="secondary" appearance="light" size="md">
        sin confirmar
      </Badge>
    );
  };

  const toggleSelectIdOnly = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const contactColumns = useMemo<LidiniSortableColumnDef<CrmContact>[]>(() => {
    const cols: LidiniSortableColumnDef<CrmContact>[] = [
      {
        id: 'select',
        enableSorting: false,
        header: () => (
          <Checkbox
            checked={
              filteredContacts.length > 0 && selectedIds.size === filteredContacts.length
            }
            onCheckedChange={toggleSelectAll}
            aria-label="Seleccionar todos"
          />
        ),
        cell: ({ row }) => {
          const c = row.original;
          return (
            <div onClick={(e) => e.stopPropagation()} className="flex items-center">
              <Checkbox
                checked={selectedIds.has(c.id)}
                onCheckedChange={() => toggleSelectIdOnly(c.id)}
                aria-label={`Seleccionar ${c.name || c.phone}`}
              />
            </div>
          );
        },
      },
      {
        id: 'name',
        accessorFn: (row) => (row.name || row.phone || '').toLowerCase(),
        header: 'Contacto',
        cell: ({ row }) => {
          const c = row.original;
          return (
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 leading-snug truncate max-w-[260px]">
                {c.name || '—'}
              </p>
              <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                {c.phone || '—'}
              </p>
            </div>
          );
        },
      },
    ];

    if (colVisibility.ordersCount) {
      cols.push({
        id: 'ordersCount',
        accessorFn: (row) => Number(row.ordersCount || 0),
        header: () => <span className="ml-auto">Compras</span>,
        cell: ({ row }) => (
          <span className="font-medium text-slate-800 tabular-nums">
            {row.original.ordersCount || 0}
          </span>
        ),
      });
    }

    if (colVisibility.lastOrderAt) {
      cols.push({
        id: 'lastOrderAt',
        accessorFn: (row) => (row.lastOrderAt ? new Date(row.lastOrderAt).getTime() : 0),
        header: () => (
          <span className="leading-tight text-left">
            Última
            <br />
            compra
          </span>
        ),
        cell: ({ row }) => (
          <span className="text-slate-700 tabular-nums whitespace-nowrap">
            {formatShortDateEs(row.original.lastOrderAt)}
          </span>
        ),
      });
    }

    if (colVisibility.nextRepurchaseAt) {
      cols.push({
        id: 'nextRepurchaseAt',
        accessorFn: (row) =>
          row.nextRepurchaseAt ? new Date(row.nextRepurchaseAt).getTime() : 0,
        header: () => (
          <span className="leading-tight text-left">
            Recompra
            <br />
            prevista
          </span>
        ),
        cell: ({ row }) => (
          <span className="text-slate-700 tabular-nums whitespace-nowrap">
            {formatShortDateEs(row.original.nextRepurchaseAt)}
          </span>
        ),
      });
    }

    if (colVisibility.optIn) {
      cols.push({
        id: 'optIn',
        accessorFn: (row) => row.optInStatus || '',
        header: 'Opt-in',
        cell: ({ row }) => renderOptInPill(row.original.optInStatus),
      });
    }

    if (colVisibility.tags) {
      cols.push({
        id: 'tags',
        enableSorting: false,
        header: 'Etiquetas',
        cell: ({ row }) => {
          const c = row.original;
          return (
            <div className="flex flex-wrap gap-1 max-w-[200px]">
              {c.tags.slice(0, 3).map((t) => (
                <Badge key={t.id} variant="secondary" appearance="light" size="sm">
                  {t.name}
                </Badge>
              ))}
              {c.tags.length > 3 && (
                <span className="px-1.5 py-0.5 text-xs text-slate-400 font-medium">
                  +{c.tags.length - 3}
                </span>
              )}
            </div>
          );
        },
      });
    }

    for (const cf of visibleCustomFields) {
      cols.push({
        id: `cf_${cf.id}`,
        accessorFn: (row) => row.fieldValues?.[cf.id] || '',
        header: cf.label,
        cell: ({ row }) => (
          <span className="text-slate-700 text-xs">
            {row.original.fieldValues?.[cf.id] || '—'}
          </span>
        ),
      });
    }

    cols.push({
      id: 'addColumn',
      enableSorting: false,
      header: () => (
        <button
          type="button"
          onClick={() => setColumnsModalState({ open: true, focusNew: true })}
          className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-slate-500 hover:text-[#164e43] transition-colors cursor-pointer"
        >
          <span>+ Columna</span>
        </button>
      ),
      cell: () => null,
    });

    return cols;
  }, [colVisibility, visibleCustomFields, filteredContacts.length, selectedIds, toggleSelectAll, toggleSelectIdOnly]);

  const contactsTable = useTable({
    features: lidiniSortableTableFeatures,
    data: filteredContacts,
    columns: contactColumns,
    getRowId: (row) => row.id,
    initialState: { sorting: [] },
  });

  // Filtered segments inside dropdown
  const filteredBuiltInSegments = useMemo(() => {
    const q = segmentSearchQuery.trim().toLowerCase();
    if (!q) return BUILTIN_SEGMENTS;
    return BUILTIN_SEGMENTS.filter((s) => s.label.toLowerCase().includes(q));
  }, [segmentSearchQuery]);

  const filteredCustomSegments = useMemo(() => {
    const q = segmentSearchQuery.trim().toLowerCase();
    if (!q) return segments;
    return segments.filter((s) => s.name.toLowerCase().includes(q));
  }, [segments, segmentSearchQuery]);

  // If a contact detail is open, show ContactDetailView cleanly
  if (selectedContact) {
    return (
      <ContactDetailView
        contact={selectedContact}
        availableTags={tags}
        customFields={customFields}
        onBack={closeContactDetail}
        onUpdateContact={handleUpdateContact}
        onAddTag={handleAddTag}
        onRemoveTag={handleRemoveTag}
        onDeleteContact={handleDeleteContact}
        onGoToConversation={handleGoToConversation}
        onSelectOrder={onOpenOrderFromContact}
        onJumpToSegment={(segId) => {
          closeContactDetail();
          handleSelectSegment(segId);
        }}
      />
    );
  }

  return (
    <div className="bg-white min-h-full">
      {/* =====================================================================
          DESKTOP / LAPTOP CONTACTS LIST VIEW
         ===================================================================== */}
      <div className="hidden md:block max-w-[1260px] mx-auto px-6 lg:px-8 pt-4 pb-16 space-y-5">
        {/* Title Row */}
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-[22px] font-bold text-slate-900 tracking-tight tabular-nums">
            Contactos · {filteredContacts.length}
          </h1>
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-semibold text-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            Ver guía
          </button>
        </div>

        {/* Toolbar Row */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
            {/* Search Input */}
            <div className="relative w-full max-w-[260px]">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por nombre, teléfono o email"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 focus:border-[#164e43] bg-white text-[13px] text-slate-900 placeholder:text-slate-400 outline-none transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Filtros avanzados button */}
            <button
              type="button"
              onClick={() =>
                setFilterModalState({
                  open: true,
                  mode: 'filter',
                  draftGroups: activeFilterGroups,
                  draftGroupOp: activeFilterGroupOp,
                })
              }
              className={`px-3.5 py-2 rounded-xl border text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${
                hasAdvancedFilter
                  ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                  : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
              }`}
            >
              <span>Filtros avanzados</span>
              {hasAdvancedFilter && <span className="w-2 h-2 rounded-full bg-[#164e43]" />}
            </button>

            {/* Seleccionar segmento dropdown trigger */}
            <button
              ref={segmentBtnRef}
              type="button"
              onClick={() => {
                setSegmentSearchQuery('');
                setSegmentPopoverOpen((v) => !v);
              }}
              className={`px-3.5 py-2 rounded-xl border text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-2 ${
                segmentPopoverOpen || selectedSegmentId !== 'todos'
                  ? 'border-[#164e43]/60 bg-[#ecfdf5]/70 text-[#164e43]'
                  : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
              }`}
            >
              <span>
                {selectedSegmentId === 'todos' ? 'Seleccionar segmento' : activeSegmentLabel}
              </span>
              <IoChevronDownOutline className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setColumnsModalState({ open: true, focusNew: false })}
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-semibold text-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Campos
            </button>

            {/* Split Primary CTA: Crear contacto | v */}
            <div className="inline-flex rounded-xl overflow-hidden shadow-2xs shrink-0">
              <button
                type="button"
                onClick={() => setCreateContactOpen(true)}
                className="px-4 py-2 bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Crear contacto
              </button>
              <button
                ref={splitMenuBtnRef}
                type="button"
                onClick={() => setSplitMenuOpen((v) => !v)}
                aria-label="Más opciones para crear contacto"
                className="px-2.5 py-2 bg-[#164e43] hover:bg-[#123e35] border-l border-white/20 text-white transition-colors cursor-pointer flex items-center justify-center"
              >
                <IoChevronDownOutline className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Bulk Actions Bar when rows selected */}
        {selectedIds.size > 0 && (
          <div className="rounded-2xl bg-[#ecfdf5] border border-emerald-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-[13px] font-semibold text-[#164e43]">
              <span className="tabular-nums">
                {selectedIds.size} {selectedIds.size === 1 ? 'seleccionado' : 'seleccionados'}
              </span>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="text-xs font-medium text-slate-600 hover:underline cursor-pointer"
              >
                Deseleccionar
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {bulkTagOpen ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (bulkTagInput.trim()) void handleBulkAction('add_tag', bulkTagInput.trim());
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={bulkTagInput}
                    onChange={(e) => setBulkTagInput(e.target.value)}
                    placeholder="Etiqueta..."
                    autoFocus
                    className="px-2.5 py-1 rounded-lg border border-emerald-300 bg-white text-xs outline-none"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded-lg bg-[#164e43] text-white text-xs font-semibold cursor-pointer"
                  >
                    Aplicar
                  </button>
                  <button
                    type="button"
                    onClick={() => setBulkTagOpen(false)}
                    className="p-1 text-slate-500 cursor-pointer"
                  >
                    <IoCloseOutline className="w-3.5 h-3.5" />
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setBulkTagOpen(true)}
                  className="px-3 py-1.5 rounded-xl bg-white border border-emerald-200 text-xs font-semibold text-[#164e43] hover:bg-emerald-50 cursor-pointer"
                >
                  Agregar etiqueta
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleBulkAction('grant_optin')}
                className="px-3 py-1.5 rounded-xl bg-white border border-emerald-200 text-xs font-semibold text-[#164e43] hover:bg-emerald-50 cursor-pointer"
              >
                Marcar con permiso
              </button>
              <button
                type="button"
                onClick={() => {
                  const chosen = contacts.filter((c) => selectedIds.has(c.id));
                  exportContactsCsv(chosen, customFields, 'contactos_seleccionados.csv');
                }}
                className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Exportar CSV
              </button>
              <button
                type="button"
                onClick={() => void handleBulkAction('delete')}
                className="px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
              >
                Eliminar
              </button>
            </div>
          </div>
        )}

        {/* Contacts Table */}
        <div className="rounded-2xl border border-slate-200/80 bg-white overflow-x-auto">
          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3, 4, 5].map((n) => (
                <Skeleton key={n} className="w-full h-12 rounded-xl" />
              ))}
            </div>
          ) : filteredContacts.length === 0 ? (
            <div className="py-16 px-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#ecfdf5] text-[#164e43] mx-auto flex items-center justify-center">
                <MenuContactosIcon className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {contacts.length === 0
                    ? 'Aún no tienes contactos'
                    : 'Ningún contacto coincide con tu búsqueda'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {contacts.length === 0
                    ? 'Crea un contacto manualmente o importa una lista en CSV.'
                    : 'Prueba ajustando el segmento o los filtros avanzados.'}
                </p>
              </div>
              {contacts.length === 0 ? (
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setCreateContactOpen(true)}
                    className="px-4 py-2 rounded-xl bg-[#164e43] text-white text-xs font-semibold cursor-pointer"
                  >
                    Crear contacto
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportCsvOpen(true)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    Importar CSV
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedSegmentId('todos');
                    setActiveFilterGroups([]);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Restablecer filtros
                </button>
              )}
            </div>
          ) : (
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                {contactsTable.getHeaderGroups().map((headerGroup) => (
                  <tr
                    key={headerGroup.id}
                    className="border-b border-slate-100 text-[12.5px] font-semibold text-slate-500"
                  >
                    {headerGroup.headers.map((header) => {
                      const id = header.column.id;
                      const canSort = header.column.getCanSort();
                      const sorted = header.column.getIsSorted();
                      const thClass =
                        id === 'select'
                          ? 'py-3.5 pl-5 pr-2 w-10'
                          : id === 'ordersCount'
                            ? 'py-3.5 px-3 text-right'
                            : id === 'addColumn'
                              ? 'py-3.5 pl-3 pr-5 text-right whitespace-nowrap'
                              : id.startsWith('cf_')
                                ? 'py-3.5 px-3 whitespace-nowrap'
                                : 'py-3.5 px-3';
                      return (
                        <th key={header.id} className={thClass}>
                          {header.isPlaceholder ? null : canSort ? (
                            <button
                              type="button"
                              onClick={header.column.getToggleSortingHandler()}
                              className="inline-flex items-center gap-1 hover:text-slate-900 transition-colors cursor-pointer select-none"
                            >
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              {sorted === 'asc' ? (
                                <ArrowUp className="w-3 h-3 text-[#164e43] shrink-0" />
                              ) : sorted === 'desc' ? (
                                <ArrowDown className="w-3 h-3 text-[#164e43] shrink-0" />
                              ) : (
                                <ArrowUpDown className="w-3 h-3 opacity-35 shrink-0" />
                              )}
                            </button>
                          ) : (
                            flexRender(header.column.columnDef.header, header.getContext())
                          )}
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13.5px]">
                {contactsTable.getRowModel().rows.map((row) => {
                  const c = row.original;
                  const isChecked = selectedIds.has(c.id);
                  return (
                    <tr
                      key={row.id}
                      onClick={() => openContactDetail(c)}
                      className={`hover:bg-slate-50/80 transition-colors cursor-pointer ${
                        isChecked ? 'bg-[#ecfdf5]/40' : ''
                      }`}
                    >
                      {row.getAllCells().map((cell) => {
                        const id = cell.column.id;
                        const tdClass =
                          id === 'select'
                            ? 'py-3.5 pl-5 pr-2 align-middle'
                            : id === 'ordersCount'
                              ? 'py-3.5 px-3 text-right align-middle'
                              : id === 'addColumn'
                                ? 'py-3.5 pl-3 pr-5 text-right align-middle'
                                : 'py-3.5 px-3 align-middle';
                        return (
                          <td key={cell.id} className={tdClass}>
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Desktop Segment Selector Popover */}
      <AnchoredPopover
        open={segmentPopoverOpen}
        anchorRef={segmentBtnRef}
        onClose={() => setSegmentPopoverOpen(false)}
        placement="bottom-start"
      >
        <div className="w-[300px] bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center gap-2">
            <IoSearchOutline className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              autoFocus
              value={segmentSearchQuery}
              onChange={(e) => setSegmentSearchQuery(e.target.value)}
              placeholder="Buscar segmento..."
              className="flex-1 bg-transparent text-[13px] text-slate-900 placeholder:text-slate-400 outline-none"
            />
          </div>

          <div className="max-h-[340px] overflow-y-auto p-1.5 space-y-0.5">
            {filteredBuiltInSegments.map((seg) => {
              const active = selectedSegmentId === seg.id;
              return (
                <button
                  key={seg.id}
                  type="button"
                  onClick={() => handleSelectSegment(seg.id)}
                  className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-[13px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                      : 'text-slate-800 hover:bg-slate-50 font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {active ? (
                      <IoCheckmarkOutline className="w-4 h-4 text-[#164e43] shrink-0" />
                    ) : (
                      <span className="w-4 shrink-0" />
                    )}
                    <span className="truncate">{seg.label}</span>
                  </span>
                  {seg.id !== 'todos' && (
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold tabular-nums shrink-0">
                      {segmentCounts[seg.id] || 0}
                    </span>
                  )}
                </button>
              );
            })}

            {filteredCustomSegments.length > 0 && (
              <>
                <div className="my-1.5 border-t border-slate-100" />
                <p className="px-3 py-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                  Segmentos guardados
                </p>
                {filteredCustomSegments.map((seg) => {
                  const active = selectedSegmentId === seg.id;
                  return (
                    <div
                      key={seg.id}
                      onClick={() => handleSelectSegment(seg.id)}
                      className={`group w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-[13px] transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                          : 'text-slate-800 hover:bg-slate-50 font-medium'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {active ? (
                          <IoCheckmarkOutline className="w-4 h-4 text-[#164e43] shrink-0" />
                        ) : (
                          <span className="w-4 shrink-0" />
                        )}
                        <span className="truncate">{seg.name}</span>
                      </span>
                      <span className="flex items-center gap-1 shrink-0">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold tabular-nums">
                          {segmentCounts[seg.id] || 0}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => void handleDeleteSegment(seg.id, e)}
                          aria-label={`Eliminar segmento ${seg.name}`}
                          className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-slate-400 hover:text-rose-600 transition-opacity cursor-pointer"
                        >
                          <IoTrashOutline className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </div>
      </AnchoredPopover>

      {/* Desktop Split CTA Dropdown */}
      <AnchoredPopover
        open={splitMenuOpen}
        anchorRef={splitMenuBtnRef}
        onClose={() => setSplitMenuOpen(false)}
        placement="bottom-end"
      >
        <div className="w-48 bg-white rounded-2xl shadow-xl border border-slate-200 py-1.5 text-[13px]">
          <button
            type="button"
            onClick={() => {
              setSplitMenuOpen(false);
              setImportCsvOpen(true);
            }}
            className="w-full px-4 py-2 text-left font-medium text-slate-800 hover:bg-[#ecfdf5] hover:text-[#164e43] flex items-center gap-2 cursor-pointer"
          >
            <IoCloudUploadOutline className="w-4 h-4" />
            <span>Importar CSV</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSplitMenuOpen(false);
              exportContactsCsv(filteredContacts, customFields);
            }}
            className="w-full px-4 py-2 text-left font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
          >
            <IoDownloadOutline className="w-4 h-4" />
            <span>Exportar CSV</span>
          </button>
        </div>
      </AnchoredPopover>

      {/* =====================================================================
          MOBILE VIEW: LEVEL 1 HUB ("CRM") & LEVEL 2 CONTACTS LIST
         ===================================================================== */}
      <div className="md:hidden pb-24">
        {mobileLevel === 'hub' ? (
          <div className="px-4 pt-3 space-y-4">
            <h1 className="text-[22px] font-bold text-slate-900">CRM</h1>

            {/* Summary KPI + WhatsApp connection card */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-3.5 shadow-2xs">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-[11px] text-slate-500">Contactos</p>
                  <p className="text-[17px] font-bold text-slate-900 tabular-nums mt-0.5">
                    {contacts.length}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Con permiso</p>
                  <p className="text-[17px] font-bold text-slate-900 tabular-nums mt-0.5">
                    {totalConfirmadoCount}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                {whatsappStatus.connectionStatus === 'connected' ? (
                  <>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-[#10b981] shrink-0" />
                      <p className="text-xs text-slate-700 truncate">
                        WhatsApp conectado {whatsappStatus.connectedPhone ? `(${whatsappStatus.connectedPhone})` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenWhatsAppChannel?.()}
                      className="text-xs font-semibold text-[#164e43] shrink-0 cursor-pointer"
                    >
                      Ver canal
                    </button>
                  </>
                ) : (
                  <>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-amber-600 shrink-0" />
                      <p className="text-xs text-slate-700 leading-snug">
                        Tu número de WhatsApp se desconectó
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenWhatsAppChannel?.()}
                      className="text-xs font-bold text-[#164e43] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Reconectar WhatsApp
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Primary Action Button */}
            <button
              type="button"
              onClick={() => setImportCsvOpen(true)}
              className="w-full flex items-center justify-center gap-2 px-3 py-3 rounded-2xl border border-slate-200/90 bg-white hover:bg-slate-50 text-[13px] font-semibold text-slate-900 cursor-pointer"
            >
              <IoCloudUploadOutline className="w-4 h-4 text-slate-600 shrink-0" />
              <span>Importar contactos</span>
            </button>

            {/* CONTACTOS Grouped Segment List */}
            <div className="space-y-2 pt-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                CONTACTOS
              </p>

              <div className="rounded-2xl border border-slate-200/90 bg-white divide-y divide-slate-100 overflow-hidden">
                {/* All Contacts */}
                <button
                  type="button"
                  onClick={() => handleSelectSegment('todos')}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                      <MenuContactosIcon className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-[14px] font-bold text-slate-900">Contactos</p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {contacts.length} contactos
                      </p>
                    </div>
                  </div>
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
                </button>

                {/* 3 Highlighted Actionable Segments with Escribirles CTA */}
                {[
                  {
                    id: 'tus_mejores_clientes',
                    label: 'Tus mejores clientes',
                    icon: <IoStarOutline className="w-4 h-4" />,
                  },
                  {
                    id: 'los_que_no_vuelven',
                    label: 'Los que no vuelven',
                    icon: <IoPersonAddOutline className="w-4 h-4" />,
                  },
                  {
                    id: 'compraron_una_vez_reciente',
                    label: 'Compraron una vez hace poco',
                    icon: <IoBagHandleOutline className="w-4 h-4" />,
                  },
                ].map((item) => {
                  const totalCount = segmentCounts[item.id] || 0;
                  const reachableCount = segmentWhatsappReachable[item.id] || 0;
                  return (
                    <div
                      key={item.id}
                      onClick={() => handleSelectSegment(item.id)}
                      className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                          {item.icon}
                        </div>
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-bold text-slate-900 leading-snug">
                            {item.label}
                          </p>
                          <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                            {totalCount} contactos
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0 space-y-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleWriteToSegment(item.id);
                          }}
                          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold tabular-nums cursor-pointer ${
                            reachableCount > 0
                              ? 'bg-[#164e43] text-white'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          Escribirles ({reachableCount})
                        </button>
                        {reachableCount === 0 && (
                          <p className="text-[11px] text-slate-400">Nadie con permiso</p>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Segment drilldown rows */}
                {[
                  {
                    id: 'vence_ciclo',
                    label: 'Vence ciclo',
                    iconBg: 'bg-amber-50 text-amber-600',
                    countBg: 'bg-amber-50 text-amber-700',
                    icon: <IoTimeOutline className="w-4 h-4" />,
                  },
                  {
                    id: 'recurrentes',
                    label: 'Recurrentes',
                    iconBg: 'bg-slate-100 text-slate-600',
                    countBg: 'bg-slate-100 text-slate-600',
                    icon: <IoRefreshOutline className="w-4 h-4" />,
                  },
                  {
                    id: 'vip',
                    label: 'VIP',
                    iconBg: 'bg-slate-100 text-slate-600',
                    countBg: 'bg-slate-100 text-slate-600',
                    icon: <IoStarOutline className="w-4 h-4" />,
                  },
                  {
                    id: 'aun_no_compran',
                    label: 'Aún no compran',
                    iconBg: 'bg-slate-100 text-slate-600',
                    countBg: 'bg-slate-100 text-slate-600',
                    icon: <IoPersonOutline className="w-4 h-4" />,
                  },
                  {
                    id: 'clientes_nuevos',
                    label: 'Clientes nuevos',
                    iconBg: 'bg-slate-100 text-slate-600',
                    countBg: 'bg-slate-100 text-slate-600',
                    icon: <IoPersonAddOutline className="w-4 h-4" />,
                  },
                ].map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => handleSelectSegment(row.id)}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${row.iconBg}`}
                      >
                        {row.icon}
                      </div>
                      <span className="text-[14px] font-bold text-slate-900 truncate">
                        {row.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums ${row.countBg}`}
                      >
                        {segmentCounts[row.id] || 0}
                      </span>
                      <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                    </div>
                  </button>
                ))}

                {/* Saved Custom Segments on mobile hub */}
                {segments.map((seg) => (
                  <button
                    key={seg.id}
                    type="button"
                    onClick={() => handleSelectSegment(seg.id)}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                        <MenuContactosIcon className="w-4 h-4" />
                      </div>
                      <span className="text-[14px] font-bold text-slate-900 truncate">
                        {seg.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-xs font-semibold tabular-nums">
                        {segmentCounts[seg.id] || 0}
                      </span>
                      <IoChevronForwardOutline className="w-4 h-4 text-slate-400" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* LEVEL 2 MOBILE LIST VIEW */
          <div className="px-4 pt-3 space-y-3">
            {/* Subheader: < Contactos   +   ... */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setMobileLevel('hub')}
                className="flex items-center gap-1.5 text-[20px] font-bold text-slate-900 cursor-pointer"
              >
                <IoChevronBackOutline className="w-5 h-5 text-slate-600" />
                <span>Contactos</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMobileAddSheetOpen(true)}
                  aria-label="Agregar contactos"
                  className="w-9 h-9 rounded-xl border border-slate-200 bg-white flex items-center justify-center text-slate-700 cursor-pointer"
                >
                  <IoAddOutline className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setMobileMoreSheetOpen(true)}
                  aria-label="Más opciones"
                  className="w-9 h-9 rounded-xl border border-slate-200 bg-white flex items-center justify-center text-slate-700 cursor-pointer"
                >
                  <IoEllipsisHorizontal className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Search Input */}
            <div className="relative">
              <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por nombre, teléfono o email"
                className="w-full pl-10 pr-9 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#164e43] text-sm text-slate-900 placeholder:text-slate-400 outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Filter Pills: Segment · count v   &   Filtros avanzados */}
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setMobileSegmentSheetOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#164e43] bg-[#ecfdf5]/70 text-[#164e43] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
              >
                <span>
                  {activeSegmentLabel} · {filteredContacts.length}
                </span>
                <IoChevronDownOutline className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() =>
                  setFilterModalState({
                    open: true,
                    mode: 'filter',
                    draftGroups: activeFilterGroups,
                    draftGroupOp: activeFilterGroupOp,
                  })
                }
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  hasAdvancedFilter
                    ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                    : 'border-slate-200 bg-white text-slate-800'
                }`}
              >
                <span>Filtros avanzados</span>
                {hasAdvancedFilter && <span className="w-1.5 h-1.5 rounded-full bg-[#164e43]" />}
              </button>
            </div>

            {/* Contact Cards List */}
            <div className="rounded-2xl border border-slate-200/90 bg-white divide-y divide-slate-100 overflow-hidden">
              {loading ? (
                <div className="p-4 space-y-3">
                  {[1, 2, 3, 4].map((n) => (
                    <Skeleton key={n} className="w-full h-14 rounded-xl" />
                  ))}
                </div>
              ) : filteredContacts.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-2">
                  <p className="text-sm font-semibold text-slate-800">Sin contactos</p>
                  <p className="text-xs text-slate-500">
                    No hay resultados en este segmento o filtro.
                  </p>
                </div>
              ) : (
                filteredContacts.map((c) => {
                  const hasName = Boolean(c.name && c.name.trim());
                  return (
                    <div
                      key={c.id}
                      onClick={() => openContactDetail(c)}
                      className="px-4 py-3.5 active:bg-slate-50 cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-[14.5px] font-bold text-slate-900 truncate">
                          {hasName ? c.name : c.phone || '—'}
                        </p>
                        {c.lastOrderAt && (
                          <span className="text-xs text-slate-400 tabular-nums shrink-0">
                            {formatShortDateEs(c.lastOrderAt)}
                          </span>
                        )}
                      </div>

                      {hasName && (
                        <p className="text-[13px] text-slate-500 tabular-nums">{c.phone}</p>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-xs text-slate-500 tabular-nums mr-1">
                          {c.ordersCount || 0} {c.ordersCount === 1 ? 'compra' : 'compras'}
                        </span>
                        {renderOptInPill(c.optInStatus)}
                        {c.tags.map((t) => (
                          <span
                            key={t.id}
                            className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-medium"
                          >
                            {t.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Mobile Bottom Sheet: Agregar contactos (+ button) */}
      {mobileAddSheetOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="md:hidden fixed inset-0 z-[150] bg-black/45 flex flex-col justify-end"
            onClick={() => setMobileAddSheetOpen(false)}
          >
            <div
              className="bg-white rounded-t-3xl p-5 pb-8 space-y-1.5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mb-2" />
              <div className="flex items-center justify-between pb-1">
                <h4 className="text-base font-bold text-slate-900">Agregar contactos</h4>
                <button
                  type="button"
                  onClick={() => setMobileAddSheetOpen(false)}
                  className="p-1.5 rounded-full text-slate-500"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileAddSheetOpen(false);
                  setCreateContactOpen(true);
                }}
                className="w-full px-4 py-3 rounded-2xl text-left text-sm font-medium text-slate-900 hover:bg-slate-50"
              >
                Crear contacto
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileAddSheetOpen(false);
                  setImportCsvOpen(true);
                }}
                className="w-full px-4 py-3 rounded-2xl text-left text-sm font-medium text-slate-900 hover:bg-slate-50"
              >
                Importar CSV
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Mobile Bottom Sheet: More options (... button) */}
      {mobileMoreSheetOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="md:hidden fixed inset-0 z-[150] bg-black/45 flex flex-col justify-end"
            onClick={() => setMobileMoreSheetOpen(false)}
          >
            <div
              className="bg-white rounded-t-3xl p-5 pb-8 space-y-1.5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mb-2" />
              <div className="flex items-center justify-between pb-1">
                <h4 className="text-base font-bold text-slate-900">Opciones</h4>
                <button
                  type="button"
                  onClick={() => setMobileMoreSheetOpen(false)}
                  className="p-1.5 rounded-full text-slate-500"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileMoreSheetOpen(false);
                  setColumnsModalState({ open: true, focusNew: false });
                }}
                className="w-full px-4 py-3 rounded-2xl text-left text-sm font-medium text-slate-900 hover:bg-slate-50"
              >
                Campos
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMoreSheetOpen(false);
                  exportContactsCsv(filteredContacts, customFields);
                }}
                className="w-full px-4 py-3 rounded-2xl text-left text-sm font-medium text-slate-900 hover:bg-slate-50"
              >
                Exportar CSV
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Mobile Bottom Sheet: Seleccionar segmento */}
      {mobileSegmentSheetOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="md:hidden fixed inset-0 z-[150] bg-black/45 flex flex-col justify-end"
            onClick={() => setMobileSegmentSheetOpen(false)}
          >
            <div
              className="bg-white rounded-t-3xl p-5 pb-8 max-h-[82dvh] flex flex-col space-y-3 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto shrink-0" />
              <div className="flex items-center justify-between shrink-0">
                <h4 className="text-base font-bold text-slate-900">Segmentos</h4>
                <button
                  type="button"
                  onClick={() => setMobileSegmentSheetOpen(false)}
                  className="p-1.5 rounded-full text-slate-500"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>
              <div className="overflow-y-auto space-y-1">
                {BUILTIN_SEGMENTS.map((seg) => {
                  const active = selectedSegmentId === seg.id;
                  return (
                    <button
                      key={seg.id}
                      type="button"
                      onClick={() => handleSelectSegment(seg.id)}
                      className={`w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between text-left text-sm ${
                        active
                          ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                          : 'text-slate-800 hover:bg-slate-50 font-medium'
                      }`}
                    >
                      <span>{seg.label}</span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold tabular-nums">
                        {segmentCounts[seg.id] || 0}
                      </span>
                    </button>
                  );
                })}
                {segments.map((seg) => {
                  const active = selectedSegmentId === seg.id;
                  return (
                    <button
                      key={seg.id}
                      type="button"
                      onClick={() => handleSelectSegment(seg.id)}
                      className={`w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between text-left text-sm ${
                        active
                          ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                          : 'text-slate-800 hover:bg-slate-50 font-medium'
                      }`}
                    >
                      <span>{seg.name}</span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold tabular-nums">
                        {segmentCounts[seg.id] || 0}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modals */}
      <AdvancedFilterModal
        open={filterModalState.open}
        mode={filterModalState.mode}
        contacts={contacts}
        tags={tags}
        customFields={customFields}
        initialGroups={filterModalState.draftGroups}
        initialGroupOperator={filterModalState.draftGroupOp}
        hasActiveFilter={hasAdvancedFilter}
        saving={savingSegment}
        onClose={() => setFilterModalState((s) => ({ ...s, open: false }))}
        onSwitchToSegmentMode={(groups, groupOp) =>
          setFilterModalState({
            open: true,
            mode: 'segment',
            draftGroups: groups,
            draftGroupOp: groupOp,
          })
        }
        onApplyFilter={(groups, groupOp) => {
          setActiveFilterGroups(groups);
          setActiveFilterGroupOp(groupOp);
        }}
        onClearFilter={() => {
          setActiveFilterGroups([]);
          setActiveFilterGroupOp('AND');
        }}
        onSaveSegment={handleSaveSegment}
      />

      <CreateContactModal
        open={createContactOpen}
        onClose={() => setCreateContactOpen(false)}
        onCreate={handleCreateContact}
      />

      <ImportCsvModal
        open={importCsvOpen}
        onClose={() => setImportCsvOpen(false)}
        onImport={handleImportCsv}
      />

      <ColumnsManagerModal
        open={columnsModalState.open}
        focusNewColumn={columnsModalState.focusNew}
        visibility={colVisibility}
        customFields={customFields}
        onClose={() => setColumnsModalState({ open: false })}
        onChangeVisibility={handleChangeColVisibility}
        onCreateColumn={async (label, fieldType) => {
          const res = await createCustomColumnApi(storeSlug, label, fieldType);
          if (res.success && res.column) {
            setCustomFields((prev) => [...prev, res.column!]);
            notifyAction(`Columna "${res.column.label}" agregada`);
            return true;
          }
          notifyAction(res.error || 'No se pudo crear la columna', 'error');
          return false;
        }}
        onToggleCustomVisibility={async (colId, isVisible) => {
          setCustomFields((prev) =>
            prev.map((cf) => (cf.id === colId ? { ...cf, isVisible } : cf))
          );
          await updateCustomColumnApi(storeSlug, colId, { isVisible });
        }}
        onDeleteColumn={async (colId) => {
          const res = await deleteCustomColumnApi(storeSlug, colId);
          if (res.success) {
            setCustomFields((prev) => prev.filter((cf) => cf.id !== colId));
            notifyAction('Columna eliminada');
          } else {
            notifyAction(res.error || 'Error eliminando columna', 'error');
          }
        }}
      />

      <CrmGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
};

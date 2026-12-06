import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flexRender, useTable } from '@tanstack/react-table';
import { useVirtualizer, useWindowVirtualizer } from '@tanstack/react-virtual';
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
import { Skeleton } from '../components/Skeleton';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { ButtonGroup } from '../components/ui/button-group';
import { Card } from '../components/ui/card';
import { Checkbox } from '../components/ui/checkbox';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '../components/ui/empty';
import { Input } from '../components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '../components/ui/input-group';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '../components/ui/popover';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '../components/ui/sheet';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui/table';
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
import { createSessionSwrStore } from '../lib/swrStorage';
import { resolveStorePermissions } from '../utils/rolePermissions';

import type { ContactRouteTab } from '../routing/dashboardRoutes';

interface ContactsViewProps {
  settings: StoreSettings;
  balance: number;
  selectedContactId?: string | null;
  onSelectedContactChange?: (contactId: string | null) => void;
  selectedSegmentId?: string | null;
  onSelectedSegmentChange?: (
    segmentId: string | null,
    opts?: { clearContact?: boolean }
  ) => void;
  selectedContactTab?: ContactRouteTab | null;
  onSelectedContactTabChange?: (tab: ContactRouteTab) => void;
  externalSyncTick?: number;
  onContactsSynced?: (contacts: CrmContact[]) => void;
  onOpenConversation?: (contactPhoneOrId: string) => void;
  onOpenWhatsAppChannel?: () => void;
  onOpenOrderFromContact?: (order: ContactRecentOrderDTO) => void;
  onMobileDetailOpenChange?: (isOpen: boolean) => void;
}

const COLUMNS_VISIBILITY_STORAGE_KEY = 'lidini_crm_columns_visibility_v1';

const contactsSwrCache = createSessionSwrStore<{
  contacts: CrmContact[];
  tags: ContactTagDTO[];
  customFields: ContactCustomFieldDTO[];
  segments: ContactSegmentDTO[];
  whatsappStatus: ContactsWhatsappStatusDTO;
}>('contacts', { maxChars: 900_000 });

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
  selectedSegmentId: controlledSelectedSegmentId,
  onSelectedSegmentChange,
  selectedContactTab,
  onSelectedContactTabChange,
  externalSyncTick = 0,
  onContactsSynced,
  onOpenConversation,
  onOpenWhatsAppChannel,
  onOpenOrderFromContact,
  onMobileDetailOpenChange,
}) => {
  const storeSlug = settings.username || '';
  const perms = resolveStorePermissions(settings);
  const { canManageCrmStructure, canManageWhatsappChannel } = perms;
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
  const [internalSelectedSegmentId, setInternalSelectedSegmentId] = useState<string>(
    () => controlledSelectedSegmentId?.trim() || 'todos'
  );
  const selectedSegmentId =
    controlledSelectedSegmentId !== undefined
      ? controlledSelectedSegmentId?.trim() || 'todos'
      : internalSelectedSegmentId;
  const setSelectedSegmentId = (segId: string) => {
    setInternalSelectedSegmentId(segId);
  };
  const [mobileLevel, setMobileLevel] = useState<'hub' | 'list' | 'detail'>(
    selectedContactId ? 'detail' : selectedSegmentId !== 'todos' ? 'list' : 'hub'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [segmentSearchQuery, setSegmentSearchQuery] = useState('');

  // Advanced Filter State
  const [activeFilterGroups, setActiveFilterGroups] = useState<ContactFilterGroup[]>([]);
  const [activeFilterGroupOp, setActiveFilterGroupOp] = useState<ContactLogicOp>('AND');

  // Popovers & Modals
  const [segmentPopoverOpen, setSegmentPopoverOpen] = useState(false);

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
      setMobileLevel((prev) =>
        prev === 'detail' ? 'list' : selectedSegmentId !== 'todos' ? 'list' : prev
      );
    }
  }, [controlledSelectedContactId, selectedSegmentId]);

  useEffect(() => {
    if (controlledSelectedSegmentId === undefined) return;
    const nextSeg = controlledSelectedSegmentId?.trim() || 'todos';
    setInternalSelectedSegmentId(nextSeg);
    if (!controlledSelectedContactId && nextSeg !== 'todos') {
      setMobileLevel('list');
    }
  }, [controlledSelectedSegmentId, controlledSelectedContactId]);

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

  const handleSelectSegment = (segId: string, clearContact = false) => {
    setInternalSelectedSegmentId(segId);
    if (clearContact) {
      setInternalSelectedContactId(null);
    }
    setSegmentPopoverOpen(false);
    setMobileSegmentSheetOpen(false);
    setMobileLevel('list');
    setSelectedIds(new Set());
    onSelectedSegmentChange?.(segId === 'todos' ? null : segId, clearContact ? { clearContact: true } : undefined);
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
    if (!canManageCrmStructure) {
      notifyAction('Solo un Propietario o Admin puede importar contactos.', 'error');
      return;
    }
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
    if (!canManageCrmStructure) {
      notifyAction('Solo un Propietario o Admin puede eliminar contactos.', 'error');
      return;
    }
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
    if (!canManageCrmStructure) {
      notifyAction('Solo un Propietario o Admin puede crear segmentos.', 'error');
      return;
    }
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
    if (!canManageCrmStructure) return;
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
    if ((action === 'delete' || action === 'unsubscribe') && !canManageCrmStructure) {
      notifyAction('Solo un Propietario o Admin puede realizar esta acción.', 'error');
      return;
    }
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
              <p className="font-semibold text-slate-900 leading-snug truncate max-w-[16.25rem]">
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
            <div className="flex flex-wrap gap-1 max-w-50">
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

    if (canManageCrmStructure) {
      cols.push({
        id: 'addColumn',
        enableSorting: false,
        header: () => (
          <button
            type="button"
            onClick={() => setColumnsModalState({ open: true, focusNew: true })}
            className="inline-flex items-center gap-1 text-[0.78125rem] font-semibold text-slate-500 hover:text-[#164e43] transition-colors cursor-pointer"
          >
            <span>+ Columna</span>
          </button>
        ),
        cell: () => null,
      });
    }

    return cols;
  }, [colVisibility, visibleCustomFields, filteredContacts.length, selectedIds, toggleSelectAll, toggleSelectIdOnly, canManageCrmStructure]);

  const contactsTable = useTable({
    features: lidiniSortableTableFeatures,
    data: filteredContacts,
    columns: contactColumns,
    getRowId: (row) => row.id,
    initialState: { sorting: [] },
  });

  const desktopTableScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileContactsListRef = useRef<HTMLDivElement | null>(null);
  const [mobileListOffsetTop, setMobileListOffsetTop] = useState(0);

  const contactRows = contactsTable.getRowModel().rows;
  const shouldVirtualizeDesktop = contactRows.length > 35;
  const desktopRowVirtualizer = useVirtualizer({
    count: shouldVirtualizeDesktop ? contactRows.length : 0,
    getScrollElement: () => desktopTableScrollRef.current,
    estimateSize: () => 50,
    overscan: 10,
  });
  const desktopVirtualItems = shouldVirtualizeDesktop
    ? desktopRowVirtualizer.getVirtualItems()
    : [];
  const desktopPaddingTop =
    shouldVirtualizeDesktop && desktopVirtualItems.length > 0 ? desktopVirtualItems[0].start : 0;
  const desktopPaddingBottom =
    shouldVirtualizeDesktop && desktopVirtualItems.length > 0
      ? Math.max(
          0,
          desktopRowVirtualizer.getTotalSize() -
            desktopVirtualItems[desktopVirtualItems.length - 1].end
        )
      : 0;
  const visibleDesktopContactRows = shouldVirtualizeDesktop
    ? desktopVirtualItems.length > 0
      ? desktopVirtualItems.map((vi) => contactRows[vi.index]).filter(Boolean)
      : contactRows.slice(0, 25)
    : contactRows;

  const shouldVirtualizeMobile =
    mobileLevel === 'list' && !loading && filteredContacts.length > 35;
  const mobileListVirtualizer = useWindowVirtualizer({
    count: shouldVirtualizeMobile ? filteredContacts.length : 0,
    estimateSize: () => 88,
    overscan: 6,
    scrollMargin: mobileListOffsetTop,
  });
  const mobileVirtualItems = shouldVirtualizeMobile
    ? mobileListVirtualizer.getVirtualItems()
    : [];

  useEffect(() => {
    if (!shouldVirtualizeMobile) return;
    const el = mobileContactsListRef.current;
    if (el) {
      setMobileListOffsetTop(el.offsetTop);
    }
  }, [shouldVirtualizeMobile, filteredContacts.length, searchQuery, selectedSegmentId]);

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
        activeTab={selectedContactTab}
        onActiveTabChange={onSelectedContactTabChange}
        onBack={closeContactDetail}
        onUpdateContact={handleUpdateContact}
        onAddTag={handleAddTag}
        onRemoveTag={handleRemoveTag}
        onDeleteContact={handleDeleteContact}
        onGoToConversation={handleGoToConversation}
        onSelectOrder={onOpenOrderFromContact}
        canManageCrmStructure={canManageCrmStructure}
        onJumpToSegment={(segId) => {
          handleSelectSegment(segId, true);
        }}
      />
    );
  }

  return (
    <div className="min-h-full md:flex-1 md:min-h-0 md:flex md:flex-col">
      {/* =====================================================================
          DESKTOP / LAPTOP CONTACTS LIST VIEW
         ===================================================================== */}
      <div className="hidden md:flex md:flex-col md:flex-1 md:min-h-0 w-full max-w-[92.5rem] mx-auto px-2.5 sm:px-4 pt-1.5 pb-2 space-y-2">
        {/* Title Row */}
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-[1.1875rem] sm:text-[1.3125rem] font-bold text-slate-900 tracking-tight tabular-nums">
            Contactos · {filteredContacts.length}
          </h1>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setGuideOpen(true)}
            className="h-8 px-3 rounded-xl border-slate-200 text-[0.8125rem] font-semibold text-slate-800 whitespace-nowrap"
          >
            Ver guía
          </Button>
        </div>

        {/* Toolbar Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            {/* Search Input */}
            <InputGroup className="w-full max-w-[16.25rem] h-8 rounded-xl border-slate-200 bg-white shadow-none has-[[data-slot=input-group-control]:focus-visible]:border-[#164e43] has-[[data-slot=input-group-control]:focus-visible]:ring-0">
              <InputGroupAddon align="inline-start" className="pl-3 text-slate-400">
                <IoSearchOutline className="w-4 h-4" />
              </InputGroupAddon>
              <InputGroupInput
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por nombre, teléfono o email"
                className="text-[0.8125rem]"
              />
              {searchQuery && (
                <InputGroupAddon align="inline-end" className="pr-1.5">
                  <InputGroupButton
                    size="icon-xs"
                    aria-label="Limpiar búsqueda"
                    onClick={() => setSearchQuery('')}
                    className="text-slate-400 hover:text-slate-600"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                  </InputGroupButton>
                </InputGroupAddon>
              )}
            </InputGroup>

            {/* Filtros avanzados button */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setFilterModalState({
                  open: true,
                  mode: 'filter',
                  draftGroups: activeFilterGroups,
                  draftGroupOp: activeFilterGroupOp,
                })
              }
              className={`h-8 px-3 rounded-xl text-[0.8125rem] font-semibold whitespace-nowrap shrink-0 gap-1.5 ${
                hasAdvancedFilter
                  ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43] hover:bg-[#ecfdf5]/90'
                  : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
              }`}
            >
              <span>Filtros avanzados</span>
              {hasAdvancedFilter && <span className="w-2 h-2 rounded-full bg-[#164e43]" />}
            </Button>

            {/* Seleccionar segmento Popover */}
            <Popover
              open={segmentPopoverOpen}
              onOpenChange={(open) => {
                if (open) setSegmentSearchQuery('');
                setSegmentPopoverOpen(open);
              }}
            >
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className={`h-8 px-3 rounded-xl text-[0.8125rem] font-semibold whitespace-nowrap shrink-0 gap-1.5 ${
                    segmentPopoverOpen || selectedSegmentId !== 'todos'
                      ? 'border-[#164e43]/60 bg-[#ecfdf5]/70 text-[#164e43] hover:bg-[#ecfdf5]'
                      : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  <span>
                    {selectedSegmentId === 'todos' ? 'Seleccionar segmento' : activeSegmentLabel}
                  </span>
                  <IoChevronDownOutline className="w-3.5 h-3.5" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-[18.75rem] p-0 rounded-2xl overflow-hidden">
                <div className="px-2 py-2 border-b border-slate-100">
                  <InputGroup className="h-8 border-0 shadow-none bg-transparent has-[[data-slot=input-group-control]:focus-visible]:ring-0">
                    <InputGroupAddon align="inline-start" className="pl-2 text-slate-400">
                      <IoSearchOutline className="w-4 h-4" />
                    </InputGroupAddon>
                    <InputGroupInput
                      type="text"
                      autoFocus
                      value={segmentSearchQuery}
                      onChange={(e) => setSegmentSearchQuery(e.target.value)}
                      placeholder="Buscar segmento..."
                      className="text-[0.8125rem] text-slate-900 placeholder:text-slate-400"
                    />
                  </InputGroup>
                </div>

                <div className="max-h-[21.25rem] overflow-y-auto p-1 space-y-0.5">
                  {filteredBuiltInSegments.map((seg) => {
                    const active = selectedSegmentId === seg.id;
                    return (
                      <button
                        key={seg.id}
                        type="button"
                        onClick={() => handleSelectSegment(seg.id)}
                        className={`w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-left text-[0.8125rem] transition-colors cursor-pointer ${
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
                          <Badge variant="secondary" appearance="light" size="sm" className="tabular-nums shrink-0">
                            {segmentCounts[seg.id] || 0}
                          </Badge>
                        )}
                      </button>
                    );
                  })}

                  {filteredCustomSegments.length > 0 && (
                    <>
                      <div className="my-1 border-t border-slate-100" />
                      <p className="px-2.5 py-1 text-[0.65625rem] font-bold uppercase tracking-wider text-slate-400">
                        Segmentos guardados
                      </p>
                      {filteredCustomSegments.map((seg) => {
                        const active = selectedSegmentId === seg.id;
                        return (
                          <div
                            key={seg.id}
                            onClick={() => handleSelectSegment(seg.id)}
                            className={`group w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-left text-[0.8125rem] transition-colors cursor-pointer ${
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
                              <Badge variant="secondary" appearance="light" size="sm" className="tabular-nums">
                                {segmentCounts[seg.id] || 0}
                              </Badge>
                              {canManageCrmStructure && (
                                <button
                                  type="button"
                                  onClick={(e) => void handleDeleteSegment(seg.id, e)}
                                  aria-label={`Eliminar segmento ${seg.name}`}
                                  className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-slate-400 hover:text-rose-600 transition-opacity cursor-pointer"
                                >
                                  <IoTrashOutline className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </span>
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>
              </PopoverContent>
            </Popover>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setColumnsModalState({ open: true, focusNew: false })}
              className="h-8 px-3 rounded-xl border-slate-200 text-[0.8125rem] font-semibold text-slate-800 whitespace-nowrap shrink-0"
            >
              Campos
            </Button>

            {/* Split Primary CTA: Crear contacto | v */}
            <ButtonGroup className="rounded-xl overflow-hidden shadow-2xs shrink-0">
              <Button
                type="button"
                size="sm"
                onClick={() => setCreateContactOpen(true)}
                className="h-8 px-3.5 bg-[#164e43] hover:bg-[#123e35] text-white text-[0.8125rem] font-semibold whitespace-nowrap"
              >
                Crear contacto
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    size="sm"
                    aria-label="Más opciones para crear contacto"
                    className="h-8 px-2 bg-[#164e43] hover:bg-[#123e35] border-l border-white/20 text-white"
                  >
                    <IoChevronDownOutline className="w-3.5 h-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48 rounded-2xl p-1 text-[0.8125rem]">
                  {canManageCrmStructure && (
                    <DropdownMenuItem
                      onClick={() => setImportCsvOpen(true)}
                      className="gap-2 rounded-xl font-medium cursor-pointer"
                    >
                      <IoCloudUploadOutline className="w-4 h-4" />
                      <span>Importar CSV</span>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    onClick={() => exportContactsCsv(filteredContacts, customFields)}
                    className="gap-2 rounded-xl font-medium cursor-pointer"
                  >
                    <IoDownloadOutline className="w-4 h-4" />
                    <span>Exportar CSV</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </ButtonGroup>
          </div>
        </div>

        {/* Bulk Actions Bar when rows selected */}
        {selectedIds.size > 0 && (
          <div className="rounded-2xl bg-[#ecfdf5] border border-emerald-200 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 text-[0.8125rem] font-semibold text-[#164e43]">
              <span className="tabular-nums">
                {selectedIds.size} {selectedIds.size === 1 ? 'seleccionado' : 'seleccionados'}
              </span>
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={() => setSelectedIds(new Set())}
                className="h-auto p-0 text-xs font-medium text-slate-600"
              >
                Deseleccionar
              </Button>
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
                  <Input
                    type="text"
                    value={bulkTagInput}
                    onChange={(e) => setBulkTagInput(e.target.value)}
                    placeholder="Etiqueta..."
                    autoFocus
                    className="h-7 w-36 px-2.5 rounded-lg border-emerald-300 bg-white text-xs"
                  />
                  <Button
                    type="submit"
                    size="xs"
                    className="rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white font-semibold"
                  >
                    Aplicar
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setBulkTagOpen(false)}
                    className="h-7 w-7 text-slate-500"
                  >
                    <IoCloseOutline className="w-3.5 h-3.5" />
                  </Button>
                </form>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => setBulkTagOpen(true)}
                  className="rounded-xl bg-white border-emerald-200 text-[#164e43] hover:bg-emerald-50 font-semibold"
                >
                  Agregar etiqueta
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => void handleBulkAction('grant_optin')}
                className="rounded-xl bg-white border-emerald-200 text-[#164e43] hover:bg-emerald-50 font-semibold"
              >
                Marcar con permiso
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => {
                  const chosen = contacts.filter((c) => selectedIds.has(c.id));
                  exportContactsCsv(chosen, customFields, 'contactos_seleccionados.csv');
                }}
                className="rounded-xl bg-white border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold"
              >
                Exportar CSV
              </Button>
              {canManageCrmStructure && (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => void handleBulkAction('delete')}
                  className="rounded-xl bg-white border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700 font-semibold"
                >
                  Eliminar
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Contacts Table */}
        <Card className="rounded-2xl border-slate-200/80 bg-white overflow-hidden shadow-none md:flex-1 md:min-h-0 md:flex md:flex-col">
          {loading ? (
            <div className="p-3.5 space-y-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <Skeleton key={n} className="w-full h-10 rounded-xl" />
              ))}
            </div>
          ) : filteredContacts.length === 0 ? (
            <Empty className="py-6 px-4 border-0 gap-2">
              <EmptyHeader>
                <EmptyMedia variant="icon" className="w-12 h-12 rounded-2xl bg-[#ecfdf5] text-[#164e43]">
                  <MenuContactosIcon className="w-6 h-6" />
                </EmptyMedia>
                <EmptyTitle className="text-sm font-bold text-slate-900">
                  {contacts.length === 0
                    ? 'Aún no tienes contactos'
                    : 'Ningún contacto coincide con tu búsqueda'}
                </EmptyTitle>
                <EmptyDescription className="text-xs text-slate-500">
                  {contacts.length === 0
                    ? canManageCrmStructure
                      ? 'Crea un contacto manualmente o importa una lista en CSV.'
                      : 'Crea un contacto manualmente para comenzar.'
                    : 'Prueba ajustando el segmento o los filtros avanzados.'}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent className="flex-row flex-wrap justify-center gap-2 pt-1">
                {contacts.length === 0 ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setCreateContactOpen(true)}
                      className="rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold"
                    >
                      Crear contacto
                    </Button>
                    {canManageCrmStructure && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setImportCsvOpen(true)}
                        className="rounded-xl border-slate-200 text-slate-700 text-xs font-semibold"
                      >
                        Importar CSV
                      </Button>
                    )}
                  </>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedSegmentId('todos');
                      setActiveFilterGroups([]);
                    }}
                    className="rounded-xl border-slate-200 text-xs font-semibold text-slate-700"
                  >
                    Restablecer filtros
                  </Button>
                )}
              </EmptyContent>
            </Empty>
          ) : (
            <div
              ref={desktopTableScrollRef}
              className="overflow-auto md:flex-1 md:min-h-0"
            >
              <Table noWrapper className="w-full text-left border-collapse min-w-[48.75rem]">
              <TableHeader className="sticky top-0 z-10 bg-white shadow-[0_1px_0_0_#f1f5f9]">
                {contactsTable.getHeaderGroups().map((headerGroup) => (
                  <TableRow
                    key={headerGroup.id}
                    className="border-b border-slate-100 text-[0.78125rem] font-semibold text-slate-500 hover:bg-transparent"
                  >
                    {headerGroup.headers.map((header) => {
                      const id = header.column.id;
                      const canSort = header.column.getCanSort();
                      const sorted = header.column.getIsSorted();
                      const thClass =
                        id === 'select'
                          ? 'py-2 pl-3.5 pr-1.5 w-9 h-auto whitespace-nowrap'
                          : id === 'ordersCount'
                            ? 'py-2 px-2.5 text-right h-auto whitespace-nowrap'
                            : id === 'addColumn'
                              ? 'py-2 pl-2.5 pr-3.5 text-right whitespace-nowrap h-auto'
                              : 'py-2 px-2.5 whitespace-nowrap h-auto';
                      return (
                        <TableHead key={header.id} className={thClass}>
                          {header.isPlaceholder ? null : canSort ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={header.column.getToggleSortingHandler()}
                              className="-ml-2 h-7 px-2 gap-1 text-[0.78125rem] font-semibold text-slate-500 hover:text-slate-900 select-none"
                            >
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              {sorted === 'asc' ? (
                                <ArrowUp className="w-3 h-3 text-[#164e43] shrink-0" />
                              ) : sorted === 'desc' ? (
                                <ArrowDown className="w-3 h-3 text-[#164e43] shrink-0" />
                              ) : (
                                <ArrowUpDown className="w-3 h-3 opacity-35 shrink-0" />
                              )}
                            </Button>
                          ) : (
                            flexRender(header.column.columnDef.header, header.getContext())
                          )}
                        </TableHead>
                      );
                    })}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody className="divide-y divide-slate-100 text-[0.84375rem]">
                {desktopPaddingTop > 0 && (
                  <TableRow aria-hidden="true" className="hover:bg-transparent border-0">
                    <TableCell
                      colSpan={contactColumns.length}
                      style={{ height: `${desktopPaddingTop}px`, padding: 0, border: 0 }}
                    />
                  </TableRow>
                )}
                {visibleDesktopContactRows.map((row) => {
                  const c = row.original;
                  const isChecked = selectedIds.has(c.id);
                  return (
                    <TableRow
                      key={row.id}
                      onClick={() => openContactDetail(c)}
                      className={`hover:bg-slate-50/80 transition-colors cursor-pointer border-slate-100 ${
                        isChecked ? 'bg-[#ecfdf5]/40' : ''
                      }`}
                    >
                      {row.getAllCells().map((cell) => {
                        const id = cell.column.id;
                        const tdClass =
                          id === 'select'
                            ? 'py-2 pl-3.5 pr-1.5 align-middle'
                            : id === 'ordersCount'
                              ? 'py-2 px-2.5 text-right align-middle'
                              : id === 'addColumn'
                                ? 'py-2 pl-2.5 pr-3.5 text-right align-middle'
                                : 'py-2 px-2.5 align-middle';
                        return (
                          <TableCell key={cell.id} className={tdClass}>
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  );
                })}
                {desktopPaddingBottom > 0 && (
                  <TableRow aria-hidden="true" className="hover:bg-transparent border-0">
                    <TableCell
                      colSpan={contactColumns.length}
                      style={{ height: `${desktopPaddingBottom}px`, padding: 0, border: 0 }}
                    />
                  </TableRow>
                )}
              </TableBody>
            </Table>
            </div>
          )}
        </Card>
      </div>

      {/* =====================================================================
          MOBILE VIEW: LEVEL 1 HUB ("CRM") & LEVEL 2 CONTACTS LIST
         ===================================================================== */}
      <div className="md:hidden pb-[max(4.5rem,calc(4rem+env(safe-area-inset-bottom)))]">
        {mobileLevel === 'hub' ? (
          <div className="px-2.5 pt-1.5 space-y-2">
            <h1 className="text-lg font-bold text-slate-900">CRM</h1>

            {/* Summary KPI + WhatsApp connection card */}
            <Card className="rounded-2xl border-slate-200/90 bg-white py-2.5 px-3 space-y-2 shadow-2xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs text-slate-500">Contactos</p>
                  <p className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                    {contacts.length}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Con permiso</p>
                  <p className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                    {totalConfirmadoCount}
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                {whatsappStatus.connectionStatus === 'connected' ? (
                  <>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-[#10b981] shrink-0" />
                      <p className="text-xs text-slate-700 truncate">
                        WhatsApp conectado {whatsappStatus.connectedPhone ? `(${whatsappStatus.connectedPhone})` : ''}
                      </p>
                    </div>
                    {canManageWhatsappChannel && (
                      <Button
                        type="button"
                        variant="link"
                        size="xs"
                        onClick={() => onOpenWhatsAppChannel?.()}
                        className="relative h-auto p-0 text-xs font-semibold text-[#164e43] shrink-0 before:absolute before:-inset-y-2.5 before:-inset-x-1.5 select-none active:scale-[0.98]"
                      >
                        Ver canal
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-amber-600 shrink-0" />
                      <p className="text-xs text-slate-700 leading-snug">
                        Tu número de WhatsApp se desconectó
                      </p>
                    </div>
                    {canManageWhatsappChannel && (
                      <Button
                        type="button"
                        variant="link"
                        size="xs"
                        onClick={() => onOpenWhatsAppChannel?.()}
                        className="relative h-auto p-0 text-xs font-bold text-[#164e43] whitespace-nowrap shrink-0 before:absolute before:-inset-y-2.5 before:-inset-x-1.5 select-none active:scale-[0.98]"
                      >
                        Reconectar WhatsApp
                      </Button>
                    )}
                  </>
                )}
              </div>
            </Card>

            {/* Primary Action Button */}
            {canManageCrmStructure ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => setImportCsvOpen(true)}
                className="w-full min-h-11 h-auto gap-2 px-3 py-2.5 rounded-2xl border-slate-200/90 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-900 select-none active:scale-[0.98]"
              >
                <IoCloudUploadOutline className="w-4 h-4 text-slate-600 shrink-0" />
                <span>Importar contactos</span>
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateContactOpen(true)}
                className="w-full min-h-11 h-auto gap-2 px-3 py-2.5 rounded-2xl border-slate-200/90 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-900 select-none active:scale-[0.98]"
              >
                <IoPersonAddOutline className="w-4 h-4 text-slate-600 shrink-0" />
                <span>Crear contacto</span>
              </Button>
            )}

            {/* CONTACTOS Grouped Segment List */}
            <div className="space-y-1.5 pt-0.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400 px-1">
                CONTACTOS
              </p>

              <div className="rounded-2xl border border-slate-200/90 bg-white divide-y divide-slate-100 overflow-hidden">
                {/* All Contacts */}
                <button
                  type="button"
                  onClick={() => handleSelectSegment('todos')}
                  className="w-full min-h-12 px-3 py-2.5 flex items-center justify-between gap-2.5 text-left hover:bg-slate-50 active:bg-slate-50 select-none cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                      <MenuContactosIcon className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-900">Contactos</p>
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
                      className="min-h-12 px-3 py-2.5 flex items-center justify-between gap-2.5 hover:bg-slate-50 active:bg-slate-50 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                          {item.icon}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 leading-snug">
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
                          className={`min-h-11 px-3 py-2 rounded-xl text-xs font-semibold tabular-nums cursor-pointer select-none active:scale-[0.98] ${
                            reachableCount > 0
                              ? 'bg-[#164e43] text-white'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          Escribirles ({reachableCount})
                        </button>
                        {reachableCount === 0 && (
                          <p className="text-xs text-slate-400">Nadie con permiso</p>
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
                    className="w-full min-h-12 px-3 py-2.5 flex items-center justify-between gap-2.5 text-left hover:bg-slate-50 active:bg-slate-50 select-none cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${row.iconBg}`}
                      >
                        {row.icon}
                      </div>
                      <span className="text-sm font-bold text-slate-900 truncate">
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
                    className="w-full min-h-12 px-3 py-2.5 flex items-center justify-between gap-2.5 text-left hover:bg-slate-50 active:bg-slate-50 select-none cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                        <MenuContactosIcon className="w-4 h-4" />
                      </div>
                      <span className="text-sm font-bold text-slate-900 truncate">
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
          <div className="px-2.5 pt-1.5 space-y-2">
            {/* Subheader: < Contactos   +   ... */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileLevel('hub');
                  if (selectedSegmentId !== 'todos') {
                    setInternalSelectedSegmentId('todos');
                    onSelectedSegmentChange?.(null);
                  }
                }}
                className="min-h-11 pr-2 -ml-1 flex items-center gap-1 text-lg font-bold text-slate-900 cursor-pointer select-none active:scale-[0.98]"
              >
                <IoChevronBackOutline className="w-5 h-5 text-slate-600" />
                <span>Contactos</span>
              </button>

              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => setMobileAddSheetOpen(true)}
                  aria-label="Agregar contactos"
                  className="w-11 h-11 rounded-xl border-slate-200 text-slate-700 select-none active:scale-[0.98]"
                >
                  <IoAddOutline className="w-5 h-5" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => setMobileMoreSheetOpen(true)}
                  aria-label="Más opciones"
                  className="w-11 h-11 rounded-xl border-slate-200 text-slate-700 select-none active:scale-[0.98]"
                >
                  <IoEllipsisHorizontal className="w-5 h-5" />
                </Button>
              </div>
            </div>

            {/* Search Input */}
            <InputGroup className="h-11 rounded-2xl border-slate-200 bg-slate-50/70 shadow-none has-[[data-slot=input-group-control]:focus-visible]:bg-white has-[[data-slot=input-group-control]:focus-visible]:border-[#164e43] has-[[data-slot=input-group-control]:focus-visible]:ring-0">
              <InputGroupAddon align="inline-start" className="pl-3 text-slate-400">
                <IoSearchOutline className="w-4 h-4" />
              </InputGroupAddon>
              <InputGroupInput
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por nombre, teléfono o email"
                className="text-base"
              />
              {searchQuery && (
                <InputGroupAddon align="inline-end" className="pr-1">
                  <InputGroupButton
                    size="icon-xs"
                    aria-label="Limpiar búsqueda"
                    onClick={() => setSearchQuery('')}
                    className="w-11 h-11 text-slate-400"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                  </InputGroupButton>
                </InputGroupAddon>
              )}
            </InputGroup>

            {/* Filter Pills: Segment · count v   &   Filtros avanzados */}
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setMobileSegmentSheetOpen(true)}
                className="inline-flex items-center gap-1 min-h-11 px-3.5 py-2 rounded-full border border-[#164e43] bg-[#ecfdf5]/70 text-[#164e43] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer tabular-nums select-none active:scale-[0.98]"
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
                className={`inline-flex items-center gap-1 min-h-11 px-3.5 py-2 rounded-full border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer select-none active:scale-[0.98] ${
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
            <div
              ref={mobileContactsListRef}
              className="rounded-2xl border border-slate-200/90 bg-white divide-y divide-slate-100 overflow-hidden"
            >
              {loading ? (
                <div className="p-4 space-y-3">
                  {[1, 2, 3, 4].map((n) => (
                    <Skeleton key={n} className="w-full h-14 rounded-xl" />
                  ))}
                </div>
              ) : filteredContacts.length === 0 ? (
                <Empty className="py-12 px-4 border-0 gap-2">
                  <EmptyHeader>
                    <EmptyTitle className="text-sm font-semibold text-slate-800">Sin contactos</EmptyTitle>
                    <EmptyDescription className="text-xs text-slate-500">
                      No hay resultados en este segmento o filtro.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : shouldVirtualizeMobile && mobileVirtualItems.length > 0 ? (
                <div
                  style={{
                    height: `${mobileListVirtualizer.getTotalSize()}px`,
                    position: 'relative',
                    width: '100%',
                  }}
                >
                  {mobileVirtualItems.map((vi) => {
                    const c = filteredContacts[vi.index];
                    if (!c) return null;
                    const hasName = Boolean(c.name && c.name.trim());
                    return (
                      <div
                        key={c.id}
                        data-index={vi.index}
                        ref={mobileListVirtualizer.measureElement}
                        onClick={() => openContactDetail(c)}
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: '100%',
                          transform: `translateY(${vi.start - mobileListVirtualizer.options.scrollMargin}px)`,
                        }}
                        className={`px-3 py-2.5 active:bg-slate-50 cursor-pointer space-y-1 ${
                          vi.index > 0 ? 'border-t border-slate-100' : ''
                        }`}
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-[0.90625rem] font-bold text-slate-900 truncate">
                            {hasName ? c.name : c.phone || '—'}
                          </p>
                          {c.lastOrderAt && (
                            <span className="text-xs text-slate-400 tabular-nums shrink-0">
                              {formatShortDateEs(c.lastOrderAt)}
                            </span>
                          )}
                        </div>

                        {hasName && (
                          <p className="text-[0.8125rem] text-slate-500 tabular-nums">{c.phone}</p>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <span className="text-xs text-slate-500 tabular-nums mr-1">
                            {c.ordersCount || 0} {c.ordersCount === 1 ? 'compra' : 'compras'}
                          </span>
                          {renderOptInPill(c.optInStatus)}
                          {c.tags.map((t) => (
                            <Badge key={t.id} variant="secondary" appearance="light" size="sm">
                              {t.name}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                (shouldVirtualizeMobile ? filteredContacts.slice(0, 25) : filteredContacts).map((c) => {
                  const hasName = Boolean(c.name && c.name.trim());
                  return (
                    <div
                      key={c.id}
                      onClick={() => openContactDetail(c)}
                      className="px-3 py-2.5 active:bg-slate-50 cursor-pointer space-y-1"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-[0.90625rem] font-bold text-slate-900 truncate">
                          {hasName ? c.name : c.phone || '—'}
                        </p>
                        {c.lastOrderAt && (
                          <span className="text-xs text-slate-400 tabular-nums shrink-0">
                            {formatShortDateEs(c.lastOrderAt)}
                          </span>
                        )}
                      </div>

                      {hasName && (
                        <p className="text-[0.8125rem] text-slate-500 tabular-nums">{c.phone}</p>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-xs text-slate-500 tabular-nums mr-1">
                          {c.ordersCount || 0} {c.ordersCount === 1 ? 'compra' : 'compras'}
                        </span>
                        {renderOptInPill(c.optInStatus)}
                        {c.tags.map((t) => (
                          <Badge key={t.id} variant="secondary" appearance="light" size="sm">
                            {t.name}
                          </Badge>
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
      <Sheet open={mobileAddSheetOpen} onOpenChange={setMobileAddSheetOpen}>
        <SheetContent side="bottom" className="md:hidden rounded-t-3xl p-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-1">
          <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mb-0.5" />
          <SheetHeader className="text-left p-0 pb-1">
            <SheetTitle className="text-base font-bold text-slate-900">Agregar contactos</SheetTitle>
          </SheetHeader>
          <button
            type="button"
            onClick={() => {
              setMobileAddSheetOpen(false);
              setCreateContactOpen(true);
            }}
            className="w-full min-h-11 px-3 py-2.5 rounded-xl text-left text-sm font-medium text-slate-900 hover:bg-slate-50 active:bg-slate-50 select-none cursor-pointer"
          >
            Crear contacto
          </button>
          {canManageCrmStructure && (
            <button
              type="button"
              onClick={() => {
                setMobileAddSheetOpen(false);
                setImportCsvOpen(true);
              }}
              className="w-full min-h-11 px-3 py-2.5 rounded-xl text-left text-sm font-medium text-slate-900 hover:bg-slate-50 active:bg-slate-50 select-none cursor-pointer"
            >
              Importar CSV
            </button>
          )}
        </SheetContent>
      </Sheet>

      {/* Mobile Bottom Sheet: More options (... button) */}
      <Sheet open={mobileMoreSheetOpen} onOpenChange={setMobileMoreSheetOpen}>
        <SheetContent side="bottom" className="md:hidden rounded-t-3xl p-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-1">
          <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mb-0.5" />
          <SheetHeader className="text-left p-0 pb-1">
            <SheetTitle className="text-base font-bold text-slate-900">Opciones</SheetTitle>
          </SheetHeader>
          <button
            type="button"
            onClick={() => {
              setMobileMoreSheetOpen(false);
              setColumnsModalState({ open: true, focusNew: false });
            }}
            className="w-full min-h-11 px-3 py-2.5 rounded-xl text-left text-sm font-medium text-slate-900 hover:bg-slate-50 active:bg-slate-50 select-none cursor-pointer"
          >
            Campos
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileMoreSheetOpen(false);
              exportContactsCsv(filteredContacts, customFields);
            }}
            className="w-full min-h-11 px-3 py-2.5 rounded-xl text-left text-sm font-medium text-slate-900 hover:bg-slate-50 active:bg-slate-50 select-none cursor-pointer"
          >
            Exportar CSV
          </button>
        </SheetContent>
      </Sheet>

      {/* Mobile Bottom Sheet: Seleccionar segmento */}
      <Sheet open={mobileSegmentSheetOpen} onOpenChange={setMobileSegmentSheetOpen}>
        <SheetContent side="bottom" className="md:hidden rounded-t-3xl p-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] max-h-[82dvh] flex flex-col space-y-2">
          <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto shrink-0" />
          <SheetHeader className="text-left p-0 shrink-0">
            <SheetTitle className="text-base font-bold text-slate-900">Segmentos</SheetTitle>
          </SheetHeader>
          <div className="overflow-y-auto space-y-0.5">
            {BUILTIN_SEGMENTS.map((seg) => {
              const active = selectedSegmentId === seg.id;
              return (
                <button
                  key={seg.id}
                  type="button"
                  onClick={() => handleSelectSegment(seg.id)}
                  className={`w-full min-h-11 px-3 py-2.5 rounded-xl flex items-center justify-between text-left text-sm select-none cursor-pointer ${
                    active
                      ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                      : 'text-slate-800 hover:bg-slate-50 font-medium'
                  }`}
                >
                  <span>{seg.label}</span>
                  <Badge variant="secondary" appearance="light" size="sm" className="tabular-nums">
                    {segmentCounts[seg.id] || 0}
                  </Badge>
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
                  className={`w-full min-h-11 px-3 py-2.5 rounded-xl flex items-center justify-between text-left text-sm select-none cursor-pointer ${
                    active
                      ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                      : 'text-slate-800 hover:bg-slate-50 font-medium'
                  }`}
                >
                  <span>{seg.name}</span>
                  <Badge variant="secondary" appearance="light" size="sm" className="tabular-nums">
                    {segmentCounts[seg.id] || 0}
                  </Badge>
                </button>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>

      {/* Modals */}
      <AdvancedFilterModal
        open={filterModalState.open}
        mode={canManageCrmStructure ? filterModalState.mode : 'filter'}
        contacts={contacts}
        tags={tags}
        customFields={customFields}
        initialGroups={filterModalState.draftGroups}
        initialGroupOperator={filterModalState.draftGroupOp}
        hasActiveFilter={hasAdvancedFilter}
        saving={savingSegment}
        canManageCrmStructure={canManageCrmStructure}
        onClose={() => setFilterModalState((s) => ({ ...s, open: false }))}
        onSwitchToSegmentMode={(groups, groupOp) => {
          if (!canManageCrmStructure) return;
          setFilterModalState({
            open: true,
            mode: 'segment',
            draftGroups: groups,
            draftGroupOp: groupOp,
          });
        }}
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

      {canManageCrmStructure && (
        <ImportCsvModal
          open={importCsvOpen}
          onClose={() => setImportCsvOpen(false)}
          onImport={handleImportCsv}
        />
      )}

      <ColumnsManagerModal
        open={columnsModalState.open}
        focusNewColumn={canManageCrmStructure && columnsModalState.focusNew}
        canManageCrmStructure={canManageCrmStructure}
        visibility={colVisibility}
        customFields={customFields}
        onClose={() => setColumnsModalState({ open: false })}
        onChangeVisibility={handleChangeColVisibility}
        onCreateColumn={async (label, fieldType) => {
          if (!canManageCrmStructure) return false;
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
          if (!canManageCrmStructure) return;
          setCustomFields((prev) =>
            prev.map((cf) => (cf.id === colId ? { ...cf, isVisible } : cf))
          );
          await updateCustomColumnApi(storeSlug, colId, { isVisible });
        }}
        onDeleteColumn={async (colId) => {
          if (!canManageCrmStructure) return;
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

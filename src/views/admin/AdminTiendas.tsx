import React, { useState, useEffect, useMemo } from 'react';
import {
  IoStorefrontOutline,
  IoSearchOutline,
  IoWalletOutline,
  IoCheckmarkCircleOutline,
  IoCloseCircleOutline,
  IoTrashOutline,
  IoRefreshOutline,
  IoCloseOutline,
  IoChevronForwardOutline,
  IoMailOutline,
  IoLogoWhatsapp,
  IoCalendarOutline,
  IoCubeOutline,
  IoReceiptOutline,
  IoLocationOutline,
  IoPricetagOutline,
  IoAlertCircleOutline,
  IoDownloadOutline,
  IoCreateOutline,
  IoLayersOutline,
  IoArrowUpCircleOutline,
  IoArrowDownCircleOutline,
  IoPeopleOutline,
  IoAddOutline,
} from '../../components/Icons';
import { notifyAction } from '../../components/ActionToast';
import { Skeleton } from '../../components/Skeleton';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '../../components/ui/empty';
import { Input } from '../../components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import { Textarea } from '../../components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '../../components/ui/toggle-group';
import { DataTable, type LidiniColumnDef } from '../../components/ui/data-table';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '../../components/ui/sheet';
import {
  AdminStoreItem,
  AdminStoreMemberItem,
  AdminStoreMemberOwner,
  ONBOARDING_ACQUISITION_LABELS,
  ONBOARDING_AD_SPEND_LABELS,
  ONBOARDING_CATALOG_LABELS,
  ONBOARDING_CHANNEL_LABELS,
  ONBOARDING_MODEL_LABELS,
  ONBOARDING_ORDERS_LABELS,
  downloadCsv,
  fetchAdminStoreMembers,
  fetchStoreFinancialHistory,
  grantAdminStoreMemberAccess,
  isClientDisabledStore,
  isAdminSuspendedStore,
  revokeAdminStoreMemberAccess,
} from '../../services/adminService';
import { useLiveSync } from '../../hooks/useLiveSync';

interface AdminTiendasProps {
  stores: AdminStoreItem[];
  isLoading: boolean;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  statusFilter: string;
  setStatusFilter: (f: string) => void;
  onRefresh: () => void;
  onAddBalance: (store: AdminStoreItem) => void;
  onManageSubscription: (store: AdminStoreItem) => void;
  onSaveAdminNotes: (store: AdminStoreItem, notes: string) => Promise<boolean>;
  onToggleStatus: (store: AdminStoreItem) => void;
  onDeleteStore: (store: AdminStoreItem) => void;
  initialSelectedStoreId?: string | null;
  onClearInitialSelectedStore?: () => void;
}

const getPlanLabel = (planName: string) => {
  if (planName === 'PLAN_PREMIUM') return 'Premium';
  if (planName === 'PLAN_COMERCIAL') return 'Comercial';
  if (planName === 'PLAN_INICIAL') return 'Inicial';
  if (planName === 'PLAN_GRATUITO') return 'Plan Gratuito';
  return planName.replace('PLAN_', '');
};

const getPlanBadgeVariant = (planName: string): 'primary' | 'warning' | 'success' | 'secondary' => {
  if (planName === 'PLAN_PREMIUM') return 'primary';
  if (planName === 'PLAN_COMERCIAL') return 'warning';
  if (planName === 'PLAN_INICIAL') return 'success';
  return 'secondary';
};

const cleanWhatsappDigits = (raw: string) => {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 9 && digits.startsWith('9')) return `51${digits}`;
  return digits;
};

const isStoreExpiringOrExpired = (store: AdminStoreItem) => {
  if (store.planName === 'PLAN_GRATUITO' || !store.planExpiryDate) return false;
  const expMs = new Date(store.planExpiryDate).getTime();
  if (isNaN(expMs)) return false;
  return expMs <= Date.now() + 7 * 24 * 60 * 60 * 1000;
};

const getStoreStatusOrder = (store: AdminStoreItem) => {
  if (isAdminSuspendedStore(store)) return 2;
  if (isClientDisabledStore(store)) return 1;
  return 0;
};

export const AdminTiendas: React.FC<AdminTiendasProps> = ({
  stores,
  isLoading,
  searchQuery,
  setSearchQuery,
  statusFilter,
  setStatusFilter,
  onRefresh,
  onAddBalance,
  onManageSubscription,
  onSaveAdminNotes,
  onToggleStatus,
  onDeleteStore,
  initialSelectedStoreId,
  onClearInitialSelectedStore,
}) => {
  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [storeHistory, setStoreHistory] = useState<any[]>([]);
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [isSavingNotes, setIsSavingNotes] = useState(false);

  const [storeOwnerInfo, setStoreOwnerInfo] = useState<AdminStoreMemberOwner | null>(null);
  const [storeMembers, setStoreMembers] = useState<AdminStoreMemberItem[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [newMemberRole, setNewMemberRole] = useState<'Admin' | 'Usuario'>('Admin');
  const [isGrantingMember, setIsGrantingMember] = useState(false);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);

  useEffect(() => {
    if (initialSelectedStoreId) {
      setSelectedStoreId(initialSelectedStoreId);
      onClearInitialSelectedStore?.();
    }
  }, [initialSelectedStoreId, onClearInitialSelectedStore]);

  const selectedStore = selectedStoreId ? stores.find((s) => s.id === selectedStoreId) || null : null;

  useEffect(() => {
    if (!selectedStore) {
      setStoreHistory([]);
      setStoreMembers([]);
      setStoreOwnerInfo(null);
      setNewMemberEmail('');
      setIsEditingNotes(false);
      return;
    }
    setNotesDraft(selectedStore.adminNotes || '');
    setIsEditingNotes(false);
    let active = true;
    setHistoryLoading(true);
    setMembersLoading(true);
    fetchStoreFinancialHistory(selectedStore.id).then((res) => {
      if (!active) return;
      setStoreHistory(res.transactions || []);
      setHistoryLoading(false);
    });
    fetchAdminStoreMembers(selectedStore.id).then((res) => {
      if (!active) return;
      setStoreOwnerInfo(res.owner || null);
      setStoreMembers(res.members || []);
      setMembersLoading(false);
    });
    return () => {
      active = false;
    };
  }, [selectedStore?.id, selectedStore?.balance, selectedStore?.planName, selectedStore?.planExpiryDate]);

  useLiveSync({
    enabled: Boolean(selectedStore?.id),
    channelName: `admin-store-drawer-${selectedStore?.id || 'none'}`,
    tables: selectedStore?.id
      ? [
          { table: 'balance_transactions', filter: `storeId=eq.${selectedStore.id}` },
          { table: 'subscriptions', filter: `storeId=eq.${selectedStore.id}` },
          { table: 'store_members', filter: `storeId=eq.${selectedStore.id}` },
        ]
      : [],
    onSync: async () => {
      if (!selectedStore?.id) return;
      const [histRes, memRes] = await Promise.all([
        fetchStoreFinancialHistory(selectedStore.id),
        fetchAdminStoreMembers(selectedStore.id),
      ]);
      setStoreHistory(histRes.transactions || []);
      if (memRes.success) {
        setStoreOwnerInfo(memRes.owner || null);
        setStoreMembers(memRes.members || []);
      }
    },
    syncOnMount: false,
    pollMs: 8000,
    safetyPollMs: 30000,
    debounceMs: 400,
  });

  const displayedStores = useMemo(
    () => (statusFilter === 'por_vencer' ? stores.filter((s) => isStoreExpiringOrExpired(s)) : stores),
    [stores, statusFilter]
  );

  const columns = useMemo<LidiniColumnDef<AdminStoreItem>[]>(
    () => [
      {
        id: 'businessName',
        accessorFn: (row) => row.businessName || '',
        header: 'Comercio',
        meta: { cellClassName: 'max-w-[260px]' },
        cell: ({ row }) => {
          const store = row.original;
          return (
            <>
              <div className="font-bold text-slate-900 truncate">{store.businessName}</div>
              <div className="text-xs font-mono text-[#164e43] truncate mt-0.5">
                /{store.username}
              </div>
            </>
          );
        },
      },
      {
        id: 'planName',
        accessorFn: (row) => getPlanLabel(row.planName),
        header: 'Plan',
        meta: { cellClassName: 'whitespace-nowrap' },
        cell: ({ row }) => {
          const store = row.original;
          return (
            <div className="flex items-center gap-1.5">
              <Badge variant={getPlanBadgeVariant(store.planName)} appearance="light" size="md">
                {getPlanLabel(store.planName)}
              </Badge>
              {isStoreExpiringOrExpired(store) && (
                <Badge variant="warning" appearance="light" size="xs">
                  Por vencer
                </Badge>
              )}
            </div>
          );
        },
      },
      {
        id: 'balance',
        accessorFn: (row) => Number(row.balance || 0),
        header: () => <span className="ml-auto">Saldo</span>,
        meta: { headerClassName: 'text-right', cellClassName: 'text-right whitespace-nowrap' },
        cell: ({ row }) => (
          <span className="font-bold font-mono tabular-nums text-slate-900 text-sm whitespace-nowrap">
            S/ {Number(row.original.balance || 0).toFixed(2)}
          </span>
        ),
      },
      {
        id: 'status',
        accessorFn: (row) => getStoreStatusOrder(row),
        header: 'Estado',
        meta: { headerClassName: 'text-center', cellClassName: 'text-center whitespace-nowrap' },
        cell: ({ row }) => {
          const store = row.original;
          if (isAdminSuspendedStore(store)) {
            return (
              <Badge variant="destructive" appearance="light" size="md">
                <IoCloseCircleOutline className="w-3.5 h-3.5 shrink-0" />
                Suspendida
              </Badge>
            );
          }
          if (isClientDisabledStore(store)) {
            return (
              <Badge variant="warning" appearance="light" size="md">
                <IoAlertCircleOutline className="w-3.5 h-3.5 shrink-0" />
                Deshabilitada
              </Badge>
            );
          }
          return (
            <Badge variant="success" appearance="light" size="md">
              <IoCheckmarkCircleOutline className="w-3.5 h-3.5 shrink-0" />
              Activa
            </Badge>
          );
        },
      },
      {
        id: 'actions',
        enableSorting: false,
        header: 'Detalle',
        meta: { headerClassName: 'text-right', cellClassName: 'text-right whitespace-nowrap' },
        cell: ({ row }) => (
          <Button
            type="button"
            variant="soft"
            size="xs"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedStoreId(row.original.id);
            }}
          >
            <span>Ver</span>
            <IoChevronForwardOutline className="w-3.5 h-3.5" />
          </Button>
        ),
      },
    ],
    []
  );

  const handleExportCsv = () => {
    downloadCsv(
      `lidini-empresas-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Nombre Comercial',
        'Slug',
        'Rubro',
        'País',
        'Correo',
        'WhatsApp',
        'Plan',
        'Ciclo',
        'Vencimiento',
        'Saldo (S/)',
        'Productos',
        'Pedidos',
        'Estado',
        'Origen (Adquisición)',
        'Fecha Registro',
      ],
      displayedStores.map((s) => {
        const acqKey = s.onboardingProfile?.acquisitionSource || '';
        const acqLabel = acqKey
          ? acqKey === 'otro' && s.onboardingProfile?.acquisitionOtherDetail
            ? `Otro: ${s.onboardingProfile.acquisitionOtherDetail}`
            : ONBOARDING_ACQUISITION_LABELS[acqKey] || acqKey
          : '';
        return [
          s.businessName,
          `/${s.username}`,
          s.category,
          s.country,
          s.email,
          s.whatsappNumber,
          getPlanLabel(s.planName),
          s.billingCycle || '',
          s.planExpiryDate ? new Date(s.planExpiryDate).toLocaleDateString('es-PE') : 'Permanente',
          Number(s.balance || 0).toFixed(2),
          s.productCount,
          s.orderCount,
          isAdminSuspendedStore(s)
            ? 'Suspendida'
            : isClientDisabledStore(s)
            ? 'Deshabilitada por cliente'
            : 'Activa',
          acqLabel,
          s.createdAt,
        ];
      })
    );
  };

  const handleSaveNotes = async () => {
    if (!selectedStore) return;
    setIsSavingNotes(true);
    const ok = await onSaveAdminNotes(selectedStore, notesDraft);
    setIsSavingNotes(false);
    if (ok) {
      setIsEditingNotes(false);
    }
  };

  const handleGrantMemberAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStore || isGrantingMember) return;
    const cleanEmail = newMemberEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      notifyAction('Ingresa un correo electrónico válido.', 'error');
      return;
    }
    setIsGrantingMember(true);
    const res = await grantAdminStoreMemberAccess(selectedStore.id, {
      email: cleanEmail,
      role: newMemberRole,
      status: 'active',
    });
    setIsGrantingMember(false);
    if (!res.success) {
      notifyAction(res.error || 'No se pudo asignar el acceso', 'error');
      return;
    }
    if (res.members) {
      setStoreMembers(res.members);
    } else {
      const refreshed = await fetchAdminStoreMembers(selectedStore.id);
      if (refreshed.success) setStoreMembers(refreshed.members);
    }
    setNewMemberEmail('');
    notifyAction(`Acceso otorgado a ${cleanEmail}`, 'success');
  };

  const handleChangeMemberRole = async (member: AdminStoreMemberItem, nextRole: 'Admin' | 'Usuario') => {
    if (!selectedStore || member.isOwner || busyMemberId || member.role === nextRole) return;
    setBusyMemberId(member.id);
    const res = await grantAdminStoreMemberAccess(selectedStore.id, {
      email: member.email,
      name: member.name,
      phone: member.phone,
      role: nextRole,
      status: member.status === 'pending' ? 'pending' : 'active',
    });
    setBusyMemberId(null);
    if (!res.success) {
      notifyAction(res.error || 'No se pudo actualizar el rol', 'error');
      return;
    }
    if (res.members) setStoreMembers(res.members);
    notifyAction(`Rol de ${member.email} actualizado a ${nextRole}`, 'success');
  };

  const handleRevokeMemberAccess = async (member: AdminStoreMemberItem) => {
    if (!selectedStore || member.isOwner || busyMemberId) return;
    setBusyMemberId(member.id);
    const res = await revokeAdminStoreMemberAccess(selectedStore.id, member.id);
    setBusyMemberId(null);
    if (!res.success) {
      notifyAction(res.error || 'No se pudo revocar el acceso', 'error');
      return;
    }
    if (res.members) {
      setStoreMembers(res.members);
    } else {
      setStoreMembers((prev) => prev.filter((m) => m.id !== member.id));
    }
    notifyAction(`Acceso revocado a ${member.email}`, 'info');
  };

  return (
    <div className="space-y-5">
      {/* Barra superior estilo ReportsView */}
      <div className="bg-white border border-slate-200/85 rounded-xl p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative w-full lg:w-80">
          <IoSearchOutline className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
          <Input
            type="text"
            placeholder="Buscar por nombre, slug, email o teléfono..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-auto pl-9 pr-3 py-2 md:text-sm bg-[#edf2f7] rounded-md border-transparent focus-visible:border-slate-300 focus-visible:bg-white focus-visible:ring-0 text-slate-800 shadow-none"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto lg:justify-end">
          <div className="w-full lg:w-auto overflow-x-auto max-w-full pb-1 lg:pb-0">
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={statusFilter}
              onValueChange={(v) => {
                if (v) setStatusFilter(v);
              }}
              className="w-max rounded-md shadow-2xs bg-white"
            >
              {[
                { value: 'todas', label: 'Todas' },
                { value: 'activas', label: 'Activas' },
                { value: 'deshabilitadas', label: 'Deshabilitadas' },
                { value: 'inactivas', label: 'Suspendidas' },
                { value: 'por_vencer', label: 'Por vencer' },
              ].map((opt) => (
                <ToggleGroupItem
                  key={opt.value}
                  value={opt.value}
                  className="px-3 py-1.5 h-auto text-xs font-semibold whitespace-nowrap shrink-0 border-slate-300 text-slate-700 hover:bg-slate-50 data-[state=on]:bg-[#1b4d3e] data-[state=on]:text-white data-[state=on]:border-[#1b4d3e]"
                >
                  {opt.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          <div className="flex items-center justify-end gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              disabled={displayedStores.length === 0}
              className="text-[#1b4d3e] hover:bg-emerald-50"
              title="Exportar directorio a CSV"
            >
              <IoDownloadOutline className="w-4 h-4" />
              <span>CSV</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={onRefresh}
              title="Refrescar lista"
            >
              <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>
      </div>

      {/* Tabla TanStack Table + ReUI */}
      <DataTable
        columns={columns}
        data={displayedStores}
        isLoading={isLoading}
        loadingRows={6}
        pageSize={20}
        getRowId={(row) => row.id}
        onRowClick={(store) => setSelectedStoreId(store.id)}
        getRowClassName={(store) =>
          isAdminSuspendedStore(store)
            ? 'bg-rose-50/30'
            : isClientDisabledStore(store)
            ? 'bg-amber-50/30'
            : ''
        }
        emptyState={
          <Empty className="p-2 md:p-4 gap-2">
            <EmptyHeader>
              <EmptyMedia className="mb-0">
                <IoStorefrontOutline className="w-10 h-10 text-slate-300" />
              </EmptyMedia>
              <EmptyTitle className="text-xs font-normal text-slate-500">
                No se encontraron tiendas que coincidan con la búsqueda.
              </EmptyTitle>
            </EmptyHeader>
          </Empty>
        }
      />

      {/* Ventana lateral (Radix Sheet) de Detalle de Comercio */}
      <Sheet
        open={Boolean(selectedStore)}
        onOpenChange={(open) => {
          if (!open) setSelectedStoreId(null);
        }}
      >
        {selectedStore && (
          <SheetContent
            side="right"
            showCloseButton={false}
            className="w-full max-w-lg p-0 flex flex-col justify-between overflow-y-auto overflow-x-hidden"
          >
            {/* Header sticky */}
            <div className="p-5 sm:p-6 border-b border-slate-200 flex items-start justify-between gap-3 sticky top-0 bg-white z-20">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <SheetTitle className="text-lg md:text-xl font-bold text-slate-900 truncate">
                    {selectedStore.businessName}
                  </SheetTitle>
                  {isAdminSuspendedStore(selectedStore) ? (
                    <Badge variant="destructive" appearance="light" size="sm">
                      <IoCloseCircleOutline className="w-3.5 h-3.5" />
                      Suspendida
                    </Badge>
                  ) : isClientDisabledStore(selectedStore) ? (
                    <Badge variant="warning" appearance="light" size="sm">
                      <IoAlertCircleOutline className="w-3.5 h-3.5" />
                      Deshabilitada por cliente
                    </Badge>
                  ) : (
                    <Badge variant="success" appearance="light" size="sm">
                      <IoCheckmarkCircleOutline className="w-3.5 h-3.5" />
                      Activa
                    </Badge>
                  )}
                </div>
                <SheetDescription className="sr-only">
                  Detalle financiero, catálogo y acciones de {selectedStore.businessName}
                </SheetDescription>
                <div className="flex items-center gap-2 mt-1 text-xs text-slate-500">
                  <span className="font-mono text-[#164e43] font-semibold">/{selectedStore.username}</span>
                </div>
              </div>

              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setSelectedStoreId(null)}
                className="text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 shrink-0"
                title="Cerrar ventana"
              >
                <IoCloseOutline className="w-6 h-6" />
              </Button>
            </div>

            {/* Body */}
            <div className="p-5 sm:p-6 space-y-5 flex-1 text-xs">
              {/* Tarjetas de métricas principales */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                    Saldo actual
                  </span>
                  <div className="text-xl font-bold font-mono text-slate-900 mt-1">
                    S/ {Number(selectedStore.balance || 0).toFixed(2)}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                    Plan actual
                  </span>
                  <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                    <Badge variant={getPlanBadgeVariant(selectedStore.planName)} appearance="light" size="md">
                      {getPlanLabel(selectedStore.planName)}
                    </Badge>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {selectedStore.planName === 'PLAN_GRATUITO' ? (
                      <span className="text-emerald-700 font-semibold">Permanente</span>
                    ) : selectedStore.planExpiryDate && !isNaN(new Date(selectedStore.planExpiryDate).getTime()) ? (
                      <span>Vence: {new Date(selectedStore.planExpiryDate).toLocaleDateString('es-PE')}</span>
                    ) : (
                      <span>Ciclo: {selectedStore.billingCycle || 'mensual'}</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Contenido y uso */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Catálogo y Actividad
                </h4>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#164e43] flex items-center justify-center shrink-0">
                      <IoCubeOutline className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Productos</div>
                      <div className="font-bold text-slate-900">
                        {selectedStore.productCount}
                        {selectedStore.productLimit ? ` / ${selectedStore.productLimit}` : ' (Sin límite)'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                      <IoReceiptOutline className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Pedidos</div>
                      <div className="font-bold text-slate-900">{selectedStore.orderCount}</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Contacto y datos generales */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Información de Contacto y Registro
                </h4>
                <div className="space-y-2.5 text-slate-700">
                  <div className="flex items-center gap-2.5">
                    <IoMailOutline className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="font-medium break-all">{selectedStore.email || 'Sin correo'}</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <IoLogoWhatsapp className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="font-medium truncate">
                        {selectedStore.whatsappNumber || 'Sin teléfono'}
                      </span>
                    </div>
                    {cleanWhatsappDigits(selectedStore.whatsappNumber) && (
                      <a
                        href={`https://wa.me/${cleanWhatsappDigits(selectedStore.whatsappNumber)}?text=${encodeURIComponent(
                          `Hola ${selectedStore.businessName}, te escribimos desde el equipo de LIDINI.`
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs transition shrink-0"
                      >
                        <IoLogoWhatsapp className="w-3.5 h-3.5" />
                        <span>Abrir WhatsApp</span>
                      </a>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5">
                    <IoPricetagOutline className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>{selectedStore.category || 'General'}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <IoLocationOutline className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>{selectedStore.country || 'Perú'}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <IoCalendarOutline className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>Registrado el {selectedStore.createdAt || '-'}</span>
                  </div>
                </div>
              </div>

              {/* Perfil Comercial y Origen (Onboarding) */}
              {selectedStore.onboardingProfile && (
                <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Perfil Comercial y Origen (Onboarding)
                    </h4>
                    <Badge
                      variant={
                        selectedStore.onboardingProfile.whatsappOnboardingOptIn
                          ? 'success'
                          : 'secondary'
                      }
                      appearance="light"
                      size="xs"
                    >
                      {selectedStore.onboardingProfile.whatsappOnboardingOptIn
                        ? 'Aceptó ayuda WA'
                        : 'Sin ayuda WA'}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 pt-1 text-xs">
                    <div>
                      <span className="text-slate-400 block">¿Cómo llegó?</span>
                      <span className="font-semibold text-slate-800">
                        {selectedStore.onboardingProfile.acquisitionSource
                          ? selectedStore.onboardingProfile.acquisitionSource === 'otro' &&
                            selectedStore.onboardingProfile.acquisitionOtherDetail
                            ? `Otro: ${selectedStore.onboardingProfile.acquisitionOtherDetail}`
                            : ONBOARDING_ACQUISITION_LABELS[
                                selectedStore.onboardingProfile.acquisitionSource
                              ] || selectedStore.onboardingProfile.acquisitionSource
                          : 'Sin registrar'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Modelo</span>
                      <span className="font-semibold text-slate-800">
                        {selectedStore.onboardingProfile.businessModel
                          ? ONBOARDING_MODEL_LABELS[
                              selectedStore.onboardingProfile.businessModel
                            ] || selectedStore.onboardingProfile.businessModel
                          : '-'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Pedidos/día</span>
                      <span className="font-semibold text-slate-800">
                        {selectedStore.onboardingProfile.dailyOrdersRange
                          ? ONBOARDING_ORDERS_LABELS[
                              selectedStore.onboardingProfile.dailyOrdersRange
                            ] || selectedStore.onboardingProfile.dailyOrdersRange
                          : '-'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Catálogo / Anuncios</span>
                      <span className="font-semibold text-slate-800">
                        {selectedStore.onboardingProfile.catalogSizeRange
                          ? ONBOARDING_CATALOG_LABELS[
                              selectedStore.onboardingProfile.catalogSizeRange
                            ] || selectedStore.onboardingProfile.catalogSizeRange
                          : '-'}
                        {selectedStore.onboardingProfile.monthlyAdSpendRange
                          ? ` · ${
                              ONBOARDING_AD_SPEND_LABELS[
                                selectedStore.onboardingProfile.monthlyAdSpendRange
                              ] || selectedStore.onboardingProfile.monthlyAdSpendRange
                            }`
                          : ''}
                      </span>
                    </div>
                  </div>
                  {selectedStore.onboardingProfile.salesChannels?.length > 0 && (
                    <div className="pt-1 flex flex-wrap gap-1.5">
                      {selectedStore.onboardingProfile.salesChannels.map((ch) => (
                        <span
                          key={ch}
                          className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium"
                        >
                          {ONBOARDING_CHANNEL_LABELS[ch] || ch}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Equipo y Accesos de Usuario */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold text-slate-800">
                    <IoPeopleOutline className="w-4 h-4 text-[#164e43]" />
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Equipo y Accesos de Usuario
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-400">
                    {storeMembers.length} / 15
                  </span>
                </div>

                {storeOwnerInfo?.email && (
                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-emerald-50/60 border border-emerald-200/70">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        {storeOwnerInfo.fullName || selectedStore.businessName}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {storeOwnerInfo.email}
                      </div>
                    </div>
                    <Badge variant="success" appearance="light" size="xs" className="shrink-0">
                      Propietario
                    </Badge>
                  </div>
                )}

                {membersLoading ? (
                  <div className="space-y-2 py-1">
                    <Skeleton className="w-full h-9 rounded-lg" />
                    <Skeleton className="w-full h-9 rounded-lg" />
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {storeMembers
                      .filter((m) => !m.isOwner && m.email.toLowerCase() !== (storeOwnerInfo?.email || '').toLowerCase())
                      .map((member) => {
                        const isBusy = busyMemberId === member.id;
                        return (
                          <div key={member.id} className="py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-semibold text-slate-800 truncate">
                                  {member.name || member.email}
                                </span>
                                <Badge
                                  variant={member.status === 'pending' ? 'warning' : 'secondary'}
                                  appearance="light"
                                  size="xs"
                                >
                                  {member.status === 'pending' ? 'Pendiente' : 'Activo'}
                                </Badge>
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">{member.email}</div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <Select
                                value={member.role === 'Usuario' ? 'Usuario' : 'Admin'}
                                disabled={isBusy}
                                onValueChange={(v) =>
                                  void handleChangeMemberRole(member, v as 'Admin' | 'Usuario')
                                }
                              >
                                <SelectTrigger className="w-[92px] h-7 rounded-md border-slate-200 text-[11px] font-medium">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="Admin">Admin</SelectItem>
                                  <SelectItem value="Usuario">Usuario</SelectItem>
                                </SelectContent>
                              </Select>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                disabled={isBusy}
                                onClick={() => void handleRevokeMemberAccess(member)}
                                title="Revocar acceso"
                                className="text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                              >
                                <IoTrashOutline className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    {storeMembers.filter(
                      (m) => !m.isOwner && m.email.toLowerCase() !== (storeOwnerInfo?.email || '').toLowerCase()
                    ).length === 0 && (
                      <p className="text-[11.5px] text-slate-400 italic py-1">
                        Sin usuarios adicionales con acceso a esta tienda.
                      </p>
                    )}
                  </div>
                )}

                <form onSubmit={handleGrantMemberAccess} className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row gap-2">
                  <Input
                    type="email"
                    value={newMemberEmail}
                    disabled={isGrantingMember || storeMembers.length >= 15}
                    onChange={(e) => setNewMemberEmail(e.target.value)}
                    placeholder="usuario@email.com"
                    className="flex-1 h-8 rounded-lg bg-slate-50 border-slate-200 text-xs"
                  />
                  <Select
                    value={newMemberRole}
                    disabled={isGrantingMember || storeMembers.length >= 15}
                    onValueChange={(v) => setNewMemberRole(v as 'Admin' | 'Usuario')}
                  >
                    <SelectTrigger className="w-full sm:w-[96px] h-8 rounded-lg border-slate-200 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Admin">Admin</SelectItem>
                      <SelectItem value="Usuario">Usuario</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    type="submit"
                    size="xs"
                    disabled={isGrantingMember || storeMembers.length >= 15 || !newMemberEmail.trim()}
                    className="h-8 px-3 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold gap-1 shrink-0"
                  >
                    <IoAddOutline className="w-3.5 h-3.5" />
                    <span>{isGrantingMember ? 'Asignando...' : 'Dar acceso'}</span>
                  </Button>
                </form>
              </div>

              {/* Notas internas editables */}
              <div className="bg-amber-50/60 border border-amber-200/80 rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold text-amber-900">
                    <IoAlertCircleOutline className="w-4 h-4" />
                    <span>Observaciones y Notas Internas</span>
                  </div>
                  {!isEditingNotes && (
                    <Button
                      type="button"
                      variant="link"
                      size="xs"
                      onClick={() => {
                        setNotesDraft(selectedStore.adminNotes || '');
                        setIsEditingNotes(true);
                      }}
                      className="h-auto p-0 gap-1 text-xs font-bold text-amber-900"
                    >
                      <IoCreateOutline className="w-3.5 h-3.5" />
                      <span>{selectedStore.adminNotes ? 'Editar' : 'Agregar nota'}</span>
                    </Button>
                  )}
                </div>

                {isAdminSuspendedStore(selectedStore) && selectedStore.disabledReason && (
                  <p className="text-rose-800 bg-rose-50 border border-rose-200 rounded-lg p-2 leading-relaxed">
                    <b>Motivo suspensión:</b> {selectedStore.disabledReason}
                  </p>
                )}
                {isClientDisabledStore(selectedStore) && (
                  <p className="text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2 leading-relaxed">
                    <b>Estado de la tienda:</b> Deshabilitada temporalmente por el cliente (puede reactivarla desde su panel).
                  </p>
                )}

                {isEditingNotes ? (
                  <div className="space-y-2">
                    <Textarea
                      rows={3}
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      placeholder="Anota acuerdos comerciales, seguimiento de soporte o detalles de pago..."
                      className="md:text-xs border-amber-300 rounded-lg focus-visible:ring-[#164e43]/30 text-slate-800"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setIsEditingNotes(false)}
                        className="text-xs font-bold text-slate-600 rounded-lg"
                      >
                        Cancelar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={isSavingNotes}
                        onClick={handleSaveNotes}
                        className="text-xs font-bold bg-[#164e43] hover:bg-[#123e35] text-white rounded-lg"
                      >
                        {isSavingNotes ? 'Guardando...' : 'Guardar nota'}
                      </Button>
                    </div>
                  </div>
                ) : selectedStore.adminNotes ? (
                  <p className="text-amber-900 leading-relaxed whitespace-pre-line">
                    {selectedStore.adminNotes}
                  </p>
                ) : (
                  <p className="text-amber-800/70 italic">Sin notas internas registradas.</p>
                )}
              </div>

              {/* Historial financiero reciente */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Historial de Saldo y Pagos
                  </h4>
                  <span className="text-xs text-slate-400">{storeHistory.length} mov.</span>
                </div>

                {historyLoading ? (
                  <div className="space-y-2.5 py-2">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <Skeleton className="w-6 h-6 rounded-full" />
                          <div className="space-y-1">
                            <Skeleton className="w-28 h-3 rounded" />
                            <Skeleton className="w-20 h-2.5 rounded" />
                          </div>
                        </div>
                        <Skeleton className="w-16 h-3.5 rounded" />
                      </div>
                    ))}
                  </div>
                ) : storeHistory.length === 0 ? (
                  <div className="py-4 text-center text-slate-400 italic">
                    Sin transacciones registradas.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto pr-1">
                    {storeHistory.map((tx) => {
                      const amt = Number(tx.amount) || 0;
                      const bonus = Number(tx.bonusAmount) || 0;
                      const isPositive = amt >= 0;
                      return (
                        <div key={tx.id} className="py-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {isPositive ? (
                              <IoArrowUpCircleOutline className="w-4 h-4 text-emerald-600 shrink-0" />
                            ) : (
                              <IoArrowDownCircleOutline className="w-4 h-4 text-rose-600 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-800 truncate">{tx.title}</div>
                              <div className="text-xs text-slate-400">
                                {tx.createdAt
                                  ? new Date(tx.createdAt).toLocaleDateString('es-PE', {
                                      timeZone: 'America/Lima',
                                    })
                                  : ''}{' '}
                                • {tx.status}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div
                              className={`font-mono font-bold ${
                                tx.status === 'rechazado'
                                  ? 'text-slate-400 line-through'
                                  : isPositive
                                  ? 'text-emerald-700'
                                  : 'text-rose-700'
                              }`}
                            >
                              {isPositive ? `+S/ ${amt.toFixed(2)}` : `-S/ ${Math.abs(amt).toFixed(2)}`}
                            </div>
                            {bonus > 0 && (
                              <div className="text-xs font-mono text-emerald-600">
                                +S/ {bonus.toFixed(2)} bono
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Footer sticky de acciones */}
            <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 sticky bottom-0 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  onClick={() => onAddBalance(selectedStore)}
                  className="h-auto py-2.5 px-2.5 sm:px-3 text-xs font-bold text-white bg-[#164e43] hover:bg-[#123e35] rounded-lg shadow-2xs min-w-0"
                >
                  <IoWalletOutline className="w-4 h-4 shrink-0" />
                  <span className="sm:hidden">Saldo</span>
                  <span className="hidden sm:inline">Saldo (+/-)</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onManageSubscription(selectedStore)}
                  className="h-auto py-2.5 px-2.5 sm:px-3 text-xs font-bold text-[#164e43] bg-emerald-50 hover:bg-emerald-100 border-emerald-200 rounded-lg min-w-0"
                >
                  <IoLayersOutline className="w-4 h-4 shrink-0" />
                  <span className="sm:hidden">Plan</span>
                  <span className="hidden sm:inline">Gestionar Plan</span>
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onToggleStatus(selectedStore)}
                  className={`h-auto py-2 px-3 text-xs font-bold rounded-lg ${
                    isAdminSuspendedStore(selectedStore)
                      ? 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                      : 'text-amber-800 bg-amber-50 hover:bg-amber-100 border-amber-200'
                  }`}
                >
                  {isAdminSuspendedStore(selectedStore) ? (
                    <>
                      <IoCheckmarkCircleOutline className="w-4 h-4" />
                      <span>Reactivar</span>
                    </>
                  ) : (
                    <>
                      <IoCloseCircleOutline className="w-4 h-4" />
                      <span>Suspender</span>
                    </>
                  )}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const target = selectedStore;
                    setSelectedStoreId(null);
                    onDeleteStore(target);
                  }}
                  className="h-auto py-2 px-3 text-xs font-bold text-rose-700 bg-white hover:bg-rose-50 border-rose-200 rounded-lg"
                >
                  <IoTrashOutline className="w-4 h-4" />
                  <span>Eliminar</span>
                </Button>
              </div>
            </div>
          </SheetContent>
        )}
      </Sheet>
    </div>
  );
};

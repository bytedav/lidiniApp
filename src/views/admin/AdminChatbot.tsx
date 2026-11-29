import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IoCloseCircleOutline,
  IoCloseOutline,
  IoDownloadOutline,
  IoLogoWhatsapp,
  IoRefreshOutline,
  IoSearchOutline,
  IoStorefrontOutline,
} from '../../components/Icons';
import {
  ChatbotConnectionStatus,
  disconnectAdminChatbotInstance,
  fetchAdminChatbotOverview,
} from '../../services/chatbotService';
import { downloadCsv } from '../../services/adminService';
import { createSessionSwrStore } from '../../lib/swrStorage';
import { AnimatedNumber } from '../../components/dashboardblocks/animated-number';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { DataTable, type LidiniColumnDef } from '../../components/ui/data-table';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../components/ui/alert-dialog';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '../../components/ui/empty';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '../../components/ui/input-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import { Spinner } from '../../components/ui/spinner';

interface AdminChatbotConfigRow {
  id: string;
  storeId: string;
  storeName: string;
  storeUsername: string;
  connectedPhone: string | null;
  email: string;
  connectionStatus: ChatbotConnectionStatus;
  evolutionInstanceName: string | null;
}

interface AdminChatbotProps {
  onToast: (text: string, type?: 'success' | 'error') => void;
  onInspectStore?: (storeId: string) => void;
}

function getConnLabel(
  status: ChatbotConnectionStatus
): { label: string; variant: 'success' | 'warning' | 'info' | 'secondary' } {
  switch (status) {
    case 'connected':
      return { label: 'Conectado', variant: 'success' };
    case 'qr':
      return { label: 'Esperando QR', variant: 'warning' };
    case 'connecting':
      return { label: 'Conectando', variant: 'info' };
    default:
      return { label: 'Desconectado', variant: 'secondary' };
  }
}

const ADMIN_CHATBOT_CACHE_KEY = 'overview';
const adminChatbotSwrCache = createSessionSwrStore<{
  evolutionConfigured: boolean;
  configs: AdminChatbotConfigRow[];
}>('admin-chatbot', { maxChars: 500_000 });

export const AdminChatbot: React.FC<AdminChatbotProps> = ({ onToast, onInspectStore }) => {
  const initialCached = adminChatbotSwrCache.get(ADMIN_CHATBOT_CACHE_KEY);
  const [isLoading, setIsLoading] = useState(() => !initialCached);
  const [evolutionConfigured, setEvolutionConfigured] = useState(
    () => initialCached?.evolutionConfigured ?? false
  );
  const [configs, setConfigs] = useState<AdminChatbotConfigRow[]>(
    () => initialCached?.configs ?? []
  );

  const [storeSearch, setStoreSearch] = useState('');
  const [connFilter, setConnFilter] = useState<'todas' | 'connected' | 'qr'>('todas');
  const [instanceToDisconnect, setInstanceToDisconnect] = useState<AdminChatbotConfigRow | null>(null);
  const [isDisconnecting, setIsDisconnecting] = useState(false);

  const loadOverview = useCallback(
    async (silent = false) => {
      if (!silent) setIsLoading(true);
      try {
        const data = await fetchAdminChatbotOverview();
        if (data?.success) {
          const evo = Boolean(data.evolutionConfigured);
          const rows = (data.configs || []).filter((c) => Boolean(c.evolutionInstanceName));
          setEvolutionConfigured(evo);
          setConfigs(rows);
          adminChatbotSwrCache.set(ADMIN_CHATBOT_CACHE_KEY, {
            evolutionConfigured: evo,
            configs: rows,
          });
        }
      } catch {
        if (!silent) onToast('No se pudo cargar el estado de chatbots', 'error');
      } finally {
        if (!silent) setIsLoading(false);
      }
    },
    [onToast]
  );

  useEffect(() => {
    void loadOverview(adminChatbotSwrCache.has(ADMIN_CHATBOT_CACHE_KEY));
  }, [loadOverview]);

  const metrics = useMemo(() => {
    const total = configs.length;
    const connectedWa = configs.filter((c) => c.connectionStatus === 'connected').length;
    const waitingQr = configs.filter(
      (c) => c.connectionStatus === 'qr' || c.connectionStatus === 'connecting'
    ).length;
    return { total, connectedWa, waitingQr };
  }, [configs]);

  const filteredConfigs = useMemo(() => {
    const q = storeSearch.trim().toLowerCase();
    return configs.filter((c) => {
      if (connFilter === 'connected' && c.connectionStatus !== 'connected') return false;
      if (
        connFilter === 'qr' &&
        c.connectionStatus !== 'qr' &&
        c.connectionStatus !== 'connecting'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        c.storeName.toLowerCase().includes(q) ||
        c.storeUsername.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        (c.connectedPhone || '').toLowerCase().includes(q) ||
        (c.evolutionInstanceName || '').toLowerCase().includes(q)
      );
    });
  }, [configs, connFilter, storeSearch]);

  const handleConfirmDisconnect = async () => {
    if (!instanceToDisconnect) return;
    setIsDisconnecting(true);
    const res = await disconnectAdminChatbotInstance({
      storeId: instanceToDisconnect.storeId,
      instanceName: instanceToDisconnect.evolutionInstanceName || undefined,
    });
    setIsDisconnecting(false);
    if (res.success) {
      const targetName = instanceToDisconnect.storeName || instanceToDisconnect.evolutionInstanceName;
      setConfigs((prev) => prev.filter((c) => c.id !== instanceToDisconnect.id));
      setInstanceToDisconnect(null);
      onToast(`Instancia WhatsApp de ${targetName} desconectada`);
      void loadOverview(true);
    } else {
      onToast(res.error || 'No se pudo desconectar la instancia', 'error');
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      `lidini-chatbot-instancias-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Empresa', 'Slug', 'Correo', 'Teléfono conectado', 'Instancia Evolution', 'Estado'],
      filteredConfigs.map((c) => [
        c.storeName || '',
        `/${c.storeUsername}`,
        c.email || '',
        c.connectedPhone ? `+${c.connectedPhone}` : '',
        c.evolutionInstanceName || '',
        getConnLabel(c.connectionStatus).label,
      ])
    );
  };

  const columns = useMemo<LidiniColumnDef<AdminChatbotConfigRow>[]>(
    () => [
      {
        accessorKey: 'storeName',
        header: 'Empresa',
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div>
              <div className="font-bold text-slate-900">{item.storeName || 'Sin nombre'}</div>
              <div className="text-slate-500 font-mono text-xs tabular-nums">
                /{item.storeUsername}
                {item.connectedPhone ? ` · +${item.connectedPhone}` : ''}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'evolutionInstanceName',
        header: 'Instancia',
        meta: { cellClassName: 'font-mono text-slate-600' },
        cell: ({ row }) => row.original.evolutionInstanceName || '-',
      },
      {
        accessorKey: 'connectionStatus',
        header: 'Conexión WA',
        cell: ({ row }) => {
          const conn = getConnLabel(row.original.connectionStatus);
          return (
            <Badge variant={conn.variant} size="sm" className="rounded-md">
              {conn.label}
            </Badge>
          );
        },
      },
      {
        id: 'servicio',
        enableSorting: false,
        header: 'Servicio',
        cell: () => (
          <Badge variant="success" size="sm" className="rounded-md">
            Gratis / Incluido
          </Badge>
        ),
      },
      {
        id: 'actions',
        enableSorting: false,
        header: () => <span className="block text-right">Acciones</span>,
        meta: { headerClassName: 'text-right whitespace-nowrap', cellClassName: 'text-right whitespace-nowrap' },
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="inline-flex items-center justify-end gap-1.5">
              {onInspectStore && item.storeId && (
                <Button
                  type="button"
                  variant="soft"
                  size="xs"
                  onClick={(e) => {
                    e.stopPropagation();
                    onInspectStore(item.storeId);
                  }}
                  className="h-11 md:h-7 px-3 md:px-2.5"
                >
                  <IoStorefrontOutline className="w-3.5 h-3.5" />
                  <span>Ver tienda</span>
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={(e) => {
                  e.stopPropagation();
                  setInstanceToDisconnect(item);
                }}
                className="h-11 md:h-7 px-3 md:px-2.5 text-rose-700 border-rose-200 hover:bg-rose-50 hover:text-rose-800"
              >
                <IoCloseCircleOutline className="w-3.5 h-3.5" />
                <span>Desconectar</span>
              </Button>
            </div>
          );
        },
      },
    ],
    [onInspectStore]
  );

  return (
    <div className="space-y-3">
      {/* Header bar */}
      <Card className="rounded-xl border-slate-200/80 shadow-2xs p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200/80 text-[#1b4d3e] flex items-center justify-center shrink-0">
            <IoLogoWhatsapp className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Chatbot WhatsApp (Incluido gratis)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Monitorea o desconecta instancias activas de WhatsApp en Evolution Go para cada empresa.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={evolutionConfigured ? 'success' : 'warning'} size="md" className="rounded-md">
            {evolutionConfigured ? 'Evolution Go conectado' : 'Evolution Go sin credenciales'}
          </Badge>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={filteredConfigs.length === 0}
            className="h-11 md:h-8 text-[#1b4d3e] hover:bg-emerald-50"
          >
            <IoDownloadOutline className="w-4 h-4" />
            <span>CSV ({filteredConfigs.length})</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadOverview(false)}
            disabled={isLoading}
            className="h-11 md:h-8"
          >
            <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </Button>
        </div>
      </Card>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <Card className="rounded-xl border-slate-200/80 shadow-2xs p-3">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Instancias activas</p>
          <p className="text-2xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
            <AnimatedNumber value={metrics.total} />
          </p>
        </Card>
        <Card className="rounded-xl border-slate-200/80 shadow-2xs p-3">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">WhatsApp en línea</p>
          <p className="text-2xl font-bold font-mono text-[#1b4d3e] mt-1 tabular-nums">
            <AnimatedNumber value={metrics.connectedWa} />
          </p>
        </Card>
        <Card className="rounded-xl border-slate-200/80 shadow-2xs p-3">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Esperando QR</p>
          <p className="text-2xl font-bold font-mono text-amber-700 mt-1 tabular-nums">
            <AnimatedNumber value={metrics.waitingQr} />
          </p>
        </Card>
      </div>

      {/* Store Configs Filter + DataTable */}
      <div className="space-y-2.5">
        <Card className="rounded-xl border-slate-200/80 px-3 sm:px-3.5 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2.5 bg-white shadow-2xs">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Instancias de WhatsApp activas</h3>
            <p className="text-xs text-slate-500">
              Solo se muestran instancias reales existentes en Evolution Go. Al desvincularse se eliminan.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <InputGroup className="w-full sm:w-64 h-11 md:h-8 bg-white">
              <InputGroupAddon align="inline-start">
                <IoSearchOutline className="w-4 h-4 text-slate-400" />
              </InputGroupAddon>
              <InputGroupInput
                type="text"
                value={storeSearch}
                onChange={(e) => setStoreSearch(e.target.value)}
                placeholder="Buscar tienda, instancia o número..."
                className="h-11 md:h-8 text-base md:text-xs"
              />
              {storeSearch && (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    aria-label="Limpiar búsqueda"
                    onClick={() => setStoreSearch('')}
                    className="size-9 md:size-6"
                  >
                    <IoCloseOutline className="w-3.5 h-3.5" />
                  </InputGroupButton>
                </InputGroupAddon>
              )}
            </InputGroup>

            <Select value={connFilter} onValueChange={(v) => setConnFilter(v as 'todas' | 'connected' | 'qr')}>
              <SelectTrigger className="w-full sm:w-44 h-11 md:h-8 text-base md:text-xs bg-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas ({configs.length})</SelectItem>
                <SelectItem value="connected">Conectados ({metrics.connectedWa})</SelectItem>
                <SelectItem value="qr">Esperando QR ({metrics.waitingQr})</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </Card>

        <DataTable
          columns={columns}
          data={filteredConfigs}
          isLoading={isLoading}
          loadingRows={5}
          pageSize={25}
          getRowId={(row) => row.id}
          tableClassName="text-xs"
          emptyState={
            <Empty className="py-5">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <IoLogoWhatsapp className="size-5 text-slate-400" />
                </EmptyMedia>
                <EmptyTitle className="text-sm font-semibold text-slate-700">
                  Sin instancias activas
                </EmptyTitle>
                <EmptyDescription className="text-xs text-slate-500">
                  No hay instancias de WhatsApp activas en Evolution Go que coincidan con el filtro.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          }
        />
      </div>

      <AlertDialog
        open={Boolean(instanceToDisconnect)}
        onOpenChange={(open) => !open && !isDisconnecting && setInstanceToDisconnect(null)}
      >
        <AlertDialogContent className="max-w-md p-4">
          {instanceToDisconnect && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle className="text-base">
                  ¿Desconectar instancia de WhatsApp?
                </AlertDialogTitle>
                <AlertDialogDescription className="text-xs sm:text-sm text-slate-500">
                  Se eliminará la instancia <span className="font-mono font-semibold text-slate-700">{instanceToDisconnect.evolutionInstanceName}</span> de{' '}
                  <span className="font-semibold text-slate-800">{instanceToDisconnect.storeName}</span> y la empresa deberá volver a escanear el código QR para reconectar.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isDisconnecting}
                  onClick={() => setInstanceToDisconnect(null)}
                  className="h-11 md:h-8"
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={isDisconnecting}
                  onClick={handleConfirmDisconnect}
                  className="h-11 md:h-8"
                >
                  {isDisconnecting ? (
                    <>
                      <Spinner className="size-3.5" />
                      <span>Desconectando...</span>
                    </>
                  ) : (
                    <span>Sí, desconectar</span>
                  )}
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

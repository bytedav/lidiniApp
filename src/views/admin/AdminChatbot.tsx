import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IoCloseOutline,
  IoLogoWhatsapp,
  IoRefreshOutline,
  IoSearchOutline,
} from '../../components/Icons';
import {
  ChatbotConnectionStatus,
  fetchAdminChatbotOverview,
} from '../../services/chatbotService';
import { createSessionSwrStore } from '../../lib/swrStorage';
import { AnimatedNumber } from '../../components/dashboardblocks/animated-number';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { DataTable, type LidiniColumnDef } from '../../components/ui/data-table';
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

export const AdminChatbot: React.FC<AdminChatbotProps> = ({ onToast }) => {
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
              <div className="text-slate-500 font-mono text-[11px]">
                @{item.storeUsername}
                {item.connectedPhone ? ` • +${item.connectedPhone}` : ''}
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
    ],
    []
  );

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <Card className="rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-[#1b4d3e] flex items-center justify-center shrink-0">
            <IoLogoWhatsapp className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Chatbot WhatsApp (Incluido gratis)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Monitorea el estado de vinculación de WhatsApp de cada tienda. Este servicio es gratuito para todos los usuarios.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Badge variant={evolutionConfigured ? 'success' : 'warning'} size="md" className="rounded-md">
            {evolutionConfigured ? 'Evolution Go conectado' : 'Evolution Go sin credenciales'}
          </Badge>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadOverview(false)}
            disabled={isLoading}
          >
            <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </Button>
        </div>
      </Card>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <Card className="rounded-xl p-4">
          <p className="text-xs font-semibold text-slate-500">Instancias activas</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            <AnimatedNumber value={metrics.total} />
          </p>
        </Card>
        <Card className="rounded-xl p-4">
          <p className="text-xs font-semibold text-slate-500">WhatsApp en línea</p>
          <p className="text-2xl font-bold text-[#1b4d3e] mt-1 tabular-nums">
            <AnimatedNumber value={metrics.connectedWa} />
          </p>
        </Card>
        <Card className="rounded-xl p-4">
          <p className="text-xs font-semibold text-slate-500">Esperando QR</p>
          <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            <AnimatedNumber value={metrics.waitingQr} />
          </p>
        </Card>
      </div>

      {/* Store Configs Filter + DataTable */}
      <div className="space-y-3">
        <Card className="rounded-xl px-4 sm:px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white shadow-none">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Instancias de WhatsApp activas</h3>
            <p className="text-xs text-slate-500">
              Solo se muestran instancias reales existentes en Evolution Go. Al desvincularse se eliminan.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <InputGroup className="w-full sm:w-64 h-8 bg-white">
              <InputGroupAddon align="inline-start">
                <IoSearchOutline className="w-4 h-4 text-slate-400" />
              </InputGroupAddon>
              <InputGroupInput
                type="text"
                value={storeSearch}
                onChange={(e) => setStoreSearch(e.target.value)}
                placeholder="Buscar tienda, instancia o número..."
                className="h-8 text-xs"
              />
              {storeSearch && (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    aria-label="Limpiar búsqueda"
                    onClick={() => setStoreSearch('')}
                  >
                    <IoCloseOutline className="w-3.5 h-3.5" />
                  </InputGroupButton>
                </InputGroupAddon>
              )}
            </InputGroup>

            <Select value={connFilter} onValueChange={(v) => setConnFilter(v as 'todas' | 'connected' | 'qr')}>
              <SelectTrigger className="w-full sm:w-44 h-8 bg-white">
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
            <Empty className="py-8">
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
    </div>
  );
};

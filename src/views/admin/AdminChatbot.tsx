import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IoLogoWhatsapp,
  IoRefreshOutline,
  IoSearchOutline,
} from '../../components/Icons';
import {
  ChatbotConnectionStatus,
  fetchAdminChatbotOverview,
} from '../../services/chatbotService';
import { TableRowsSkeleton } from '../../components/Skeleton';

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

function getConnLabel(status: ChatbotConnectionStatus): { label: string; cls: string } {
  switch (status) {
    case 'connected':
      return { label: 'Conectado', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
    case 'qr':
      return { label: 'Esperando QR', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
    case 'connecting':
      return { label: 'Conectando', cls: 'bg-sky-50 text-sky-800 border-sky-200' };
    default:
      return { label: 'Desconectado', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
  }
}

let adminChatbotSwrCache: {
  evolutionConfigured: boolean;
  configs: AdminChatbotConfigRow[];
} | null = null;

export const AdminChatbot: React.FC<AdminChatbotProps> = ({ onToast }) => {
  const [isLoading, setIsLoading] = useState(() => !adminChatbotSwrCache);
  const [evolutionConfigured, setEvolutionConfigured] = useState(
    () => adminChatbotSwrCache?.evolutionConfigured ?? false
  );
  const [configs, setConfigs] = useState<AdminChatbotConfigRow[]>(
    () => adminChatbotSwrCache?.configs ?? []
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
          adminChatbotSwrCache = { evolutionConfigured: evo, configs: rows };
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
    void loadOverview(Boolean(adminChatbotSwrCache));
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

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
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
          <span
            className={`px-2.5 py-1 rounded-md text-xs font-semibold border ${
              evolutionConfigured
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {evolutionConfigured ? 'Evolution Go conectado' : 'Evolution Go sin credenciales'}
          </span>
          <button
            type="button"
            onClick={() => void loadOverview(false)}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-2xs">
          <p className="text-xs font-semibold text-slate-500">Instancias activas</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{metrics.total}</p>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-2xs">
          <p className="text-xs font-semibold text-slate-500">WhatsApp en línea</p>
          <p className="text-2xl font-bold text-[#1b4d3e] mt-1 tabular-nums">{metrics.connectedWa}</p>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-2xs">
          <p className="text-xs font-semibold text-slate-500">Esperando QR</p>
          <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">{metrics.waitingQr}</p>
        </div>
      </div>

      {/* Store Configs Table */}
      <div className="bg-white border border-slate-200/80 rounded-xl shadow-2xs overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-[#f8fafc]">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Instancias de WhatsApp activas</h3>
            <p className="text-xs text-slate-500">Solo se muestran instancias reales existentes en Evolution Go. Al desvincularse se eliminan.</p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative">
              <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={storeSearch}
                onChange={(e) => setStoreSearch(e.target.value)}
                placeholder="Buscar tienda, instancia o número..."
                className="w-full sm:w-60 pl-9 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b4d3e]/20 focus:border-[#1b4d3e]"
              />
            </div>

            <select
              value={connFilter}
              onChange={(e) => setConnFilter(e.target.value as any)}
              className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#1b4d3e]/20"
            >
              <option value="todas">Todas ({configs.length})</option>
              <option value="connected">Conectados ({metrics.connectedWa})</option>
              <option value="qr">Esperando QR ({metrics.waitingQr})</option>
            </select>
          </div>
        </div>

        {isLoading ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-bold text-slate-600">
                  <th className="py-2.5 px-4">Empresa</th>
                  <th className="py-2.5 px-4">Instancia</th>
                  <th className="py-2.5 px-4">Conexión WA</th>
                  <th className="py-2.5 px-4">Servicio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                <TableRowsSkeleton rows={5} cols={4} />
              </tbody>
            </table>
          </div>
        ) : filteredConfigs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No hay instancias de WhatsApp activas en Evolution Go.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-bold text-slate-600">
                  <th className="py-2.5 px-4">Empresa</th>
                  <th className="py-2.5 px-4">Instancia</th>
                  <th className="py-2.5 px-4">Conexión WA</th>
                  <th className="py-2.5 px-4">Servicio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filteredConfigs.map((row) => {
                  const conn = getConnLabel(row.connectionStatus);
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{row.storeName || 'Sin nombre'}</div>
                        <div className="text-slate-500 font-mono text-[11px]">
                          @{row.storeUsername}{row.connectedPhone ? ` • +${row.connectedPhone}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600">
                        {row.evolutionInstanceName}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-block px-2 py-0.5 rounded border font-semibold ${conn.cls}`}>
                          {conn.label}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-block px-2 py-0.5 rounded border font-semibold bg-emerald-50 text-emerald-800 border-emerald-200">
                          Gratis / Incluido
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

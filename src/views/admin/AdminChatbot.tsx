import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IoLogoWhatsapp,
  IoRefreshOutline,
  IoCheckmarkCircleOutline,
  IoCloseCircleOutline,
  IoEyeOutline,
  IoSearchOutline,
  IoTimeOutline,
  IoCloseOutline,
  IoPowerOutline,
  IoCalendarOutline,
  IoSparklesOutline,
} from 'react-icons/io5';
import {
  ChatbotPaymentRequestDTO,
  ChatbotPlanStatus,
  ChatbotConnectionStatus,
  fetchAdminChatbotOverview,
  manageAdminStoreChatbot,
  reviewAdminChatbotPayment,
} from '../../services/chatbotService';

interface AdminChatbotConfigRow {
  id: string;
  storeId: string;
  storeName: string;
  storeUsername: string;
  whatsappNumber: string;
  email: string;
  isEnabled: boolean;
  trialUsed: boolean;
  planStatus: ChatbotPlanStatus;
  connectionStatus: ChatbotConnectionStatus;
  serviceExpiresAt: string | null;
  evolutionInstanceName: string | null;
}

interface AdminChatbotProps {
  onToast: (text: string, type?: 'success' | 'error') => void;
  onViewReceipt: (receiptUrl: string, title: string) => void;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getPlanLabel(status: ChatbotPlanStatus): { label: string; cls: string } {
  switch (status) {
    case 'active':
      return { label: 'Activo', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
    case 'trial':
      return { label: 'Prueba 15 días', cls: 'bg-sky-50 text-sky-800 border-sky-200' };
    case 'pending_payment':
      return { label: 'Pago pendiente', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
    case 'expired':
      return { label: 'Vencido', cls: 'bg-rose-50 text-rose-800 border-rose-200' };
    default:
      return { label: 'Inactivo', cls: 'bg-slate-100 text-slate-700 border-slate-200' };
  }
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

export const AdminChatbot: React.FC<AdminChatbotProps> = ({ onToast, onViewReceipt }) => {
  const [isLoading, setIsLoading] = useState(true);
  const [evolutionConfigured, setEvolutionConfigured] = useState(false);
  const [requests, setRequests] = useState<ChatbotPaymentRequestDTO[]>([]);
  const [configs, setConfigs] = useState<AdminChatbotConfigRow[]>([]);

  const [requestFilter, setRequestFilter] = useState<'pendiente_verificacion' | 'completado' | 'rechazado' | 'todas'>(
    'pendiente_verificacion'
  );
  const [storeSearch, setStoreSearch] = useState('');
  const [storeFilter, setStoreFilter] = useState<'todas' | 'activos' | 'conectados' | 'vencidos'>('todas');

  // Review payment modal state
  const [reviewTarget, setReviewTarget] = useState<{
    req: ChatbotPaymentRequestDTO;
    approve: boolean;
  } | null>(null);
  const [reviewDays, setReviewDays] = useState<number>(30);
  const [reviewNotes, setReviewNotes] = useState<string>('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  // Manual store manage modal state
  const [manageTarget, setManageTarget] = useState<AdminChatbotConfigRow | null>(null);
  const [manageDays, setManageDays] = useState<number>(30);
  const [isSubmittingManage, setIsSubmittingManage] = useState(false);

  const loadOverview = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const data = await fetchAdminChatbotOverview();
      if (data?.success) {
        setEvolutionConfigured(Boolean(data.evolutionConfigured));
        setRequests(data.requests || []);
        setConfigs(data.configs || []);
      }
    } catch {
      if (!silent) onToast('No se pudo cargar el estado de chatbots', 'error');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadOverview(false);
  }, [loadOverview]);

  const metrics = useMemo(() => {
    const pendingRequests = requests.filter((r) => r.status === 'pendiente_verificacion').length;
    const activeBots = configs.filter((c) => c.isEnabled && (c.planStatus === 'active' || c.planStatus === 'trial')).length;
    const connectedWa = configs.filter((c) => c.connectionStatus === 'connected').length;
    const expiredBots = configs.filter((c) => c.planStatus === 'expired').length;
    return { pendingRequests, activeBots, connectedWa, expiredBots };
  }, [requests, configs]);

  const filteredRequests = useMemo(() => {
    if (requestFilter === 'todas') return requests;
    return requests.filter((r) => r.status === requestFilter);
  }, [requests, requestFilter]);

  const filteredConfigs = useMemo(() => {
    const q = storeSearch.trim().toLowerCase();
    return configs.filter((c) => {
      if (storeFilter === 'activos' && !(c.isEnabled && (c.planStatus === 'active' || c.planStatus === 'trial'))) {
        return false;
      }
      if (storeFilter === 'conectados' && c.connectionStatus !== 'connected') {
        return false;
      }
      if (storeFilter === 'vencidos' && c.planStatus !== 'expired') {
        return false;
      }
      if (!q) return true;
      return (
        c.storeName.toLowerCase().includes(q) ||
        c.storeUsername.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.whatsappNumber.toLowerCase().includes(q)
      );
    });
  }, [configs, storeFilter, storeSearch]);

  const handleOpenReview = (req: ChatbotPaymentRequestDTO, approve: boolean) => {
    setReviewTarget({ req, approve });
    setReviewDays(req.days || 30);
    setReviewNotes('');
  };

  const handleConfirmReview = async () => {
    if (!reviewTarget) return;
    setIsSubmittingReview(true);
    try {
      const res = await reviewAdminChatbotPayment({
        requestId: reviewTarget.req.id,
        approve: reviewTarget.approve,
        days: reviewTarget.approve ? Math.max(1, Number(reviewDays) || 30) : undefined,
        adminNotes: reviewNotes.trim() || undefined,
      });
      if (res.success) {
        onToast(
          reviewTarget.approve
            ? `Chatbot activado por ${Math.max(1, Number(reviewDays) || 30)} días`
            : 'Comprobante de chatbot rechazado'
        );
        setReviewTarget(null);
        await loadOverview(true);
      } else {
        onToast(res.error || 'No se pudo procesar la solicitud', 'error');
      }
    } catch {
      onToast('Error de conexión al procesar la solicitud', 'error');
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const handleManualAction = async (action: 'activate' | 'deactivate', row: AdminChatbotConfigRow, days?: number) => {
    setIsSubmittingManage(true);
    try {
      const res = await manageAdminStoreChatbot({
        storeId: row.storeId,
        action,
        days: action === 'activate' ? Math.max(1, Number(days) || 30) : undefined,
      });
      if (res.success) {
        onToast(
          action === 'activate'
            ? `Chatbot habilitado para ${row.storeName} (+${Math.max(1, Number(days) || 30)} días)`
            : `Chatbot desactivado para ${row.storeName}`
        );
        setManageTarget(null);
        await loadOverview(true);
      } else {
        onToast(res.error || 'No se pudo actualizar el chatbot', 'error');
      }
    } catch {
      onToast('Error de conexión al actualizar el chatbot', 'error');
    } finally {
      setIsSubmittingManage(false);
    }
  };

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
              Gestión de Chatbot WhatsApp
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Verifica comprobantes de reactivación y administra el estado de cada tienda conectada con Evolution API.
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
            {evolutionConfigured ? 'Evolution API conectada' : 'Evolution API sin credenciales'}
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
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-2xs">
          <p className="text-xs font-semibold text-slate-500">Solicitudes por revisar</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{metrics.pendingRequests}</p>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-2xs">
          <p className="text-xs font-semibold text-slate-500">Servicios activos / prueba</p>
          <p className="text-2xl font-bold text-[#1b4d3e] mt-1 tabular-nums">{metrics.activeBots}</p>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-2xs">
          <p className="text-xs font-semibold text-slate-500">WhatsApp en línea</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{metrics.connectedWa}</p>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-2xs">
          <p className="text-xs font-semibold text-slate-500">Planes vencidos</p>
          <p className="text-2xl font-bold text-rose-700 mt-1 tabular-nums">{metrics.expiredBots}</p>
        </div>
      </div>

      {/* Section 1: Payment Requests */}
      <div className="bg-white border border-slate-200/80 rounded-xl shadow-2xs overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#f8fafc]">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Solicitudes de activación y renovación</h3>
            <p className="text-xs text-slate-500">Comprobantes enviados por tiendas tras finalizar su prueba gratuita o renovación.</p>
          </div>

          <div className="inline-flex rounded-md shadow-2xs bg-white overflow-x-auto max-w-full">
            {[
              { id: 'pendiente_verificacion', label: 'Pendientes' },
              { id: 'completado', label: 'Aprobadas' },
              { id: 'rechazado', label: 'Rechazadas' },
              { id: 'todas', label: 'Todas' },
            ].map((tab, idx, arr) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRequestFilter(tab.id as any)}
                className={`px-3 py-1.5 text-xs font-semibold border-y border-r first:border-l transition-colors whitespace-nowrap cursor-pointer ${
                  idx === 0 ? 'rounded-l-md' : ''
                } ${idx === arr.length - 1 ? 'rounded-r-md' : ''} ${
                  requestFilter === tab.id
                    ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="p-8 text-center text-xs text-slate-500">Cargando solicitudes...</div>
        ) : filteredRequests.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No hay solicitudes en esta categoría.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredRequests.map((req) => (
              <div
                key={req.id}
                className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      {req.storeName || 'Tienda sin nombre'}
                    </span>
                    {req.storeUsername && (
                      <span className="text-xs font-mono text-slate-500">@{req.storeUsername}</span>
                    )}
                    <span
                      className={`px-2 py-0.5 text-xs font-semibold rounded border ${
                        req.status === 'completado'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : req.status === 'rechazado'
                          ? 'bg-rose-50 text-rose-800 border-rose-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {req.status === 'completado'
                        ? 'Aprobado'
                        : req.status === 'rechazado'
                        ? 'Rechazado'
                        : 'Pendiente'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
                    <span>
                      Monto: <strong className="text-slate-900">S/ {Number(req.amount || 0).toFixed(2)}</strong>
                    </span>
                    <span>
                      Duración solicitada: <strong className="text-slate-900">{req.days || 30} días</strong>
                    </span>
                    {req.operationCode && (
                      <span>
                        Operación: <strong className="font-mono text-slate-900">{req.operationCode}</strong>
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <IoTimeOutline className="w-3.5 h-3.5" />
                      {formatDateTime(req.createdAt)}
                    </span>
                  </div>

                  {req.notes && (
                    <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-1.5 mt-1">
                      Nota del comercio: {req.notes}
                    </p>
                  )}
                  {req.adminNotes && (
                    <p className="text-xs text-slate-600 bg-emerald-50/50 border border-emerald-200/70 rounded-lg px-2.5 py-1.5 mt-1">
                      Nota admin: {req.adminNotes}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {req.receiptUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        onViewReceipt(
                          req.receiptUrl!,
                          `Comprobante Chatbot • ${req.storeName || req.storeUsername || ''}`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer whitespace-nowrap"
                    >
                      <IoEyeOutline className="w-4 h-4" />
                      <span>Ver comprobante</span>
                    </button>
                  )}

                  {req.status === 'pendiente_verificacion' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleOpenReview(req, true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1b4d3e] hover:bg-[#164034] text-white text-xs font-bold transition cursor-pointer whitespace-nowrap"
                      >
                        <IoCheckmarkCircleOutline className="w-4 h-4" />
                        <span>Aprobar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenReview(req, false)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold transition cursor-pointer whitespace-nowrap"
                      >
                        <IoCloseCircleOutline className="w-4 h-4" />
                        <span>Rechazar</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Section 2: Store Configs Table */}
      <div className="bg-white border border-slate-200/80 rounded-xl shadow-2xs overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-[#f8fafc]">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Tiendas y estado de conexión WhatsApp</h3>
            <p className="text-xs text-slate-500">Activa, extiende o deshabilita el servicio de chatbot de forma manual.</p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative">
              <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={storeSearch}
                onChange={(e) => setStoreSearch(e.target.value)}
                placeholder="Buscar tienda o número..."
                className="w-full sm:w-56 pl-9 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1b4d3e]/20 focus:border-[#1b4d3e]"
              />
            </div>

            <select
              value={storeFilter}
              onChange={(e) => setStoreFilter(e.target.value as any)}
              className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#1b4d3e]/20"
            >
              <option value="todas">Todas ({configs.length})</option>
              <option value="activos">Activos / Prueba ({metrics.activeBots})</option>
              <option value="conectados">WhatsApp en línea ({metrics.connectedWa})</option>
              <option value="vencidos">Vencidos ({metrics.expiredBots})</option>
            </select>
          </div>
        </div>

        {isLoading ? (
          <div className="p-8 text-center text-xs text-slate-500">Cargando tiendas...</div>
        ) : filteredConfigs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No se encontraron tiendas con configuración de chatbot.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-bold text-slate-600">
                  <th className="py-2.5 px-4">Empresa</th>
                  <th className="py-2.5 px-4">Plan Chatbot</th>
                  <th className="py-2.5 px-4">Conexión WA</th>
                  <th className="py-2.5 px-4">Vencimiento</th>
                  <th className="py-2.5 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filteredConfigs.map((row) => {
                  const plan = getPlanLabel(row.planStatus);
                  const conn = getConnLabel(row.connectionStatus);
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{row.storeName || 'Sin nombre'}</div>
                        <div className="text-slate-500 font-mono text-[11px]">
                          @{row.storeUsername} {row.whatsappNumber ? `• ${row.whatsappNumber}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-block px-2 py-0.5 rounded border font-semibold ${plan.cls}`}>
                          {plan.label}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-block px-2 py-0.5 rounded border font-semibold ${conn.cls}`}>
                          {conn.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 tabular-nums text-slate-700">
                        {formatDateTime(row.serviceExpiresAt)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setManageTarget(row);
                              setManageDays(30);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[#1b4d3e] font-bold transition cursor-pointer whitespace-nowrap"
                          >
                            <IoSparklesOutline className="w-3.5 h-3.5" />
                            <span>Activar / Extender</span>
                          </button>
                          {row.isEnabled && (
                            <button
                              type="button"
                              disabled={isSubmittingManage}
                              onClick={() => void handleManualAction('deactivate', row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold transition cursor-pointer whitespace-nowrap disabled:opacity-50"
                            >
                              <IoPowerOutline className="w-3.5 h-3.5" />
                              <span>Desactivar</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Review Payment */}
      {reviewTarget && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-2xs">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h4 className="font-bold text-slate-900 text-sm">
                  {reviewTarget.approve ? 'Aprobar reactivación de Chatbot' : 'Rechazar comprobante de Chatbot'}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  {reviewTarget.req.storeName || reviewTarget.req.storeUsername}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3 flex items-center justify-between tabular-nums">
                <span className="text-slate-600">Monto reportado:</span>
                <span className="font-bold text-slate-900 text-sm">
                  S/ {Number(reviewTarget.req.amount || 0).toFixed(2)}
                </span>
              </div>

              {reviewTarget.approve && (
                <div>
                  <label className="font-bold text-slate-800 block mb-1.5">
                    Días de servicio a habilitar
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {[15, 30, 90, 365].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setReviewDays(d)}
                        className={`px-2.5 py-1 rounded-md border font-bold cursor-pointer transition ${
                          reviewDays === d
                            ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        +{d} días
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={730}
                    value={reviewDays}
                    onChange={(e) => setReviewDays(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-[#edf2f7] rounded-lg border border-transparent focus:border-slate-300 focus:bg-white font-mono text-slate-900 outline-none"
                  />
                </div>
              )}

              <div>
                <label className="font-bold text-slate-800 block mb-1.5">
                  Nota para la tienda (opcional)
                </label>
                <textarea
                  rows={2}
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder={
                    reviewTarget.approve
                      ? 'Ej: Pago verificado, servicio habilitado.'
                      : 'Ej: El comprobante no coincide o es ilegible.'
                  }
                  className="w-full px-3 py-2 bg-[#edf2f7] rounded-lg border border-transparent focus:border-slate-300 focus:bg-white text-slate-800 outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReviewTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isSubmittingReview}
                  onClick={() => void handleConfirmReview()}
                  className={`px-4 py-2 rounded-lg text-white font-bold cursor-pointer transition disabled:opacity-50 ${
                    reviewTarget.approve
                      ? 'bg-[#1b4d3e] hover:bg-[#164034]'
                      : 'bg-rose-700 hover:bg-rose-800'
                  }`}
                >
                  {isSubmittingReview
                    ? 'Procesando...'
                    : reviewTarget.approve
                    ? 'Confirmar y Activar'
                    : 'Confirmar Rechazo'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Manual Activate / Extend */}
      {manageTarget && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-2xs">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h4 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                  <IoCalendarOutline className="w-4 h-4 text-[#1b4d3e]" />
                  Activar o extender Chatbot
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">{manageTarget.storeName}</p>
              </div>
              <button
                type="button"
                onClick={() => setManageTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="font-bold text-slate-800 block mb-1.5">Días a agregar / habilitar</label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {[15, 30, 90, 180, 365].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setManageDays(d)}
                      className={`px-2.5 py-1 rounded-md border font-bold cursor-pointer transition ${
                        manageDays === d
                          ? 'bg-[#1b4d3e] text-white border-[#1b4d3e]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      +{d} días
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={1}
                  max={730}
                  value={manageDays}
                  onChange={(e) => setManageDays(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[#edf2f7] rounded-lg border border-transparent focus:border-slate-300 focus:bg-white font-mono text-slate-900 outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setManageTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isSubmittingManage}
                  onClick={() => void handleManualAction('activate', manageTarget, manageDays)}
                  className="px-4 py-2 rounded-lg bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold cursor-pointer transition disabled:opacity-50"
                >
                  {isSubmittingManage ? 'Guardando...' : 'Aplicar activación'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

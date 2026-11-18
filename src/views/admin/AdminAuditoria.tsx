import React, { useState } from 'react';
import {
  IoShieldCheckmarkOutline,
  IoRefreshOutline,
  IoCodeWorkingOutline,
  IoCloseOutline,
  IoChevronForwardOutline,
  IoCloudOfflineOutline,
  IoImagesOutline,
  IoServerOutline,
  IoTrashOutline,
  IoSearchOutline,
  IoWarningOutline,
  IoCheckmarkCircleOutline,
  IoLockClosedOutline,
} from '../../components/Icons';
import {
  AdminAuditLogItem,
  DbOrphansAuditReport,
  R2AndMediaAuditReport,
  runAdminDbOrphansAudit,
  runAdminR2Audit,
} from '../../services/adminService';
import { SubTabsNav } from '../../components/SubTabsNav';
import { TableRowsSkeleton } from '../../components/Skeleton';

interface AdminAuditoriaProps {
  logs: AdminAuditLogItem[];
  isLoading: boolean;
  onRefresh: () => void;
  onToast?: (msg: string, type?: 'success' | 'error') => void;
  onAuditCompleted?: () => void;
}

const DB_ORPHAN_COUNT_LABELS: Array<{
  key: keyof DbOrphansAuditReport['counts'];
  label: string;
}> = [
  { key: 'softDeletedStores', label: 'Empresas en papelera (soft-deleted)' },
  { key: 'orphanStoresWithoutUser', label: 'Empresas sin usuario dueño' },
  { key: 'orphanPublicUsers', label: 'Usuarios (role=user) sin empresas' },
  { key: 'orphanAuthUsers', label: 'Cuentas Auth huérfanas sin empresa' },
  { key: 'orphanProducts', label: 'Productos sin empresa' },
  { key: 'orphanCategories', label: 'Categorías sin empresa' },
  { key: 'orphanProductVariants', label: 'Variantes sin producto' },
  { key: 'orphanProductVariantOptions', label: 'Opciones de variante huérfanas' },
  { key: 'orphanOrders', label: 'Pedidos sin empresa' },
  { key: 'orphanOrderItems', label: 'Ítems de pedido sin pedido' },
  { key: 'orphanChatbotMessages', label: 'Mensajes de chatbot huérfanos' },
  { key: 'orphanChatbotConversations', label: 'Conversaciones chatbot sin empresa' },
  { key: 'orphanChatbotPaymentRequests', label: 'Pagos chatbot sin empresa' },
  { key: 'orphanChatbotConfigs', label: 'Configs chatbot sin empresa' },
  { key: 'orphanStoreVisits', label: 'Visitas sin empresa' },
  { key: 'orphanDaySchedules', label: 'Horarios sin empresa' },
  { key: 'orphanTimeRanges', label: 'Franjas horarias huérfanas' },
  { key: 'orphanSubscriptions', label: 'Suscripciones sin empresa' },
  { key: 'orphanBalanceTransactions', label: 'Movimientos de saldo sin empresa' },
  { key: 'orphanCoupons', label: 'Cupones sin empresa' },
  { key: 'orphanOrderFields', label: 'Campos de pedido sin empresa' },
  { key: 'orphanStorePaymentMethods', label: 'Métodos de pago sin empresa' },
  { key: 'orphanShippingZones', label: 'Zonas de envío sin empresa' },
  { key: 'orphanStorePaymentConfigs', label: 'Configs y métodos de pago manuales huérfanos' },
  { key: 'orphanPromotions', label: 'Promociones e historial sin empresa' },
  { key: 'orphanChatbotTemplates', label: 'Plantillas, etiquetas y reglas chatbot huérfanas' },
  { key: 'orphanStoreCustomers', label: 'Clientes CRM sin empresa' },
  { key: 'orphanStoreNews', label: 'Novedades de tienda huérfanas' },
  { key: 'orphanFeedbacks', label: 'Feedbacks huérfanos' },
];

const DB_FK_FIX_LABELS: Array<{
  key: keyof DbOrphansAuditReport['counts'];
  label: string;
}> = [
  { key: 'brokenFkProductsCategory', label: 'products.categoryId apuntando a categoría inexistente' },
  { key: 'brokenFkOrderItemsProduct', label: 'order_items.productId apuntando a producto inexistente' },
  { key: 'brokenFkOrdersConversation', label: 'orders.chatbotConversationId inexistente' },
  { key: 'brokenFkOrdersPromotion', label: 'orders.promotionId apuntando a promoción inexistente' },
  { key: 'brokenFkTransactionsAdmin', label: 'balance_transactions.adminUserId inexistente' },
  { key: 'brokenFkChatbotPaymentsReviewer', label: 'chatbot_payment_requests.reviewedByUserId inexistente' },
  { key: 'brokenFkNewsAuthor', label: 'news.authorId inexistente' },
  { key: 'brokenFkFeedbacksUser', label: 'feedbacks.userId inexistente' },
  { key: 'brokenFkAuditLogsAdmin', label: 'admin_audit_logs.adminUserId inexistente' },
];

export const AdminAuditoria: React.FC<AdminAuditoriaProps> = ({
  logs,
  isLoading,
  onRefresh,
  onToast,
  onAuditCompleted,
}) => {
  const [subTab, setSubTab] = useState<'bitacora' | 'limpieza'>('bitacora');
  const [selectedLog, setSelectedLog] = useState<AdminAuditLogItem | null>(null);

  // Estado Auditoría R2 y Fotos
  const [graceMinutes, setGraceMinutes] = useState<number>(15);
  const [checkExternalUrls, setCheckExternalUrls] = useState<boolean>(false);
  const [r2Loading, setR2Loading] = useState<boolean>(false);
  const [r2Executing, setR2Executing] = useState<boolean>(false);
  const [r2ConfirmPending, setR2ConfirmPending] = useState<boolean>(false);
  const [r2Report, setR2Report] = useState<R2AndMediaAuditReport | null>(null);

  // Estado Auditoría Datos Huérfanos BD
  const [cleanSoftDeletedStores, setCleanSoftDeletedStores] = useState<boolean>(true);
  const [cleanOrphanUsers, setCleanOrphanUsers] = useState<boolean>(true);
  const [cleanAuthOrphanUsers, setCleanAuthOrphanUsers] = useState<boolean>(true);
  const [dbLoading, setDbLoading] = useState<boolean>(false);
  const [dbExecuting, setDbExecuting] = useState<boolean>(false);
  const [dbConfirmPending, setDbConfirmPending] = useState<boolean>(false);
  const [dbReport, setDbReport] = useState<DbOrphansAuditReport | null>(null);

  const getActionBadgeClass = (action: string) => {
    if (action.includes('AGREGAR_SALDO') || action.includes('APROBAR')) {
      return 'bg-emerald-100 text-emerald-800';
    }
    if (action.includes('RECHAZAR') || action.includes('DESACTIVAR') || action.includes('ELIMINAR')) {
      return 'bg-rose-100 text-rose-800';
    }
    if (action.includes('GESTIONAR_ROL')) {
      return 'bg-purple-100 text-purple-800';
    }
    if (action.includes('MODIFICAR_SUSCRIPCION') || action.includes('AJUSTAR_SALDO')) {
      return 'bg-sky-100 text-sky-800';
    }
    if (
      action.includes('EDITAR') ||
      action.includes('ACTIVAR') ||
      action.includes('GESTIONAR_RUBRO')
    ) {
      return 'bg-amber-100 text-amber-800';
    }
    return 'bg-slate-100 text-slate-800';
  };

  const handleAnalyzeR2 = async () => {
    setR2Loading(true);
    setR2ConfirmPending(false);
    const res = await runAdminR2Audit({
      dryRun: true,
      graceMinutes,
      checkExternalUrls,
    });
    setR2Loading(false);
    if (res.success && res.report) {
      setR2Report(res.report);
      onToast?.('Análisis de R2 y referencias completado');
    } else {
      onToast?.(res.error || 'Error al analizar R2', 'error');
    }
  };

  const handleExecuteR2Cleanup = async () => {
    setR2Executing(true);
    const res = await runAdminR2Audit({
      dryRun: false,
      graceMinutes,
      checkExternalUrls,
    });
    setR2Executing(false);
    setR2ConfirmPending(false);
    if (res.success && res.report) {
      setR2Report(res.report);
      const s = res.report.summary;
      onToast?.(
        `Limpieza R2 aplicada: ${s.r2ObjectsDeleted} en R2, ${s.localFilesDeleted} locales y ${s.dbRecordsCleaned} registros BD limpiados`
      );
      onAuditCompleted?.();
    } else {
      onToast?.(res.error || 'Error ejecutando limpieza de R2', 'error');
    }
  };

  const handleAnalyzeDbOrphans = async () => {
    setDbLoading(true);
    setDbConfirmPending(false);
    const res = await runAdminDbOrphansAudit({
      dryRun: true,
      cleanSoftDeletedStores,
      cleanOrphanUsers,
      cleanAuthOrphanUsers,
    });
    setDbLoading(false);
    if (res.success && res.report) {
      setDbReport(res.report);
      onToast?.('Análisis de registros huérfanos en BD completado');
    } else {
      onToast?.(res.error || 'Error al analizar la base de datos', 'error');
    }
  };

  const handleExecuteDbOrphansCleanup = async () => {
    setDbExecuting(true);
    const res = await runAdminDbOrphansAudit({
      dryRun: false,
      cleanSoftDeletedStores,
      cleanOrphanUsers,
      cleanAuthOrphanUsers,
    });
    setDbExecuting(false);
    setDbConfirmPending(false);
    if (res.success && res.report) {
      setDbReport(res.report);
      const ex = res.report.executed;
      onToast?.(
        `Depuración BD aplicada: ${ex.rowsDeleted} filas huérfanas eliminadas, ${ex.fkPointersRepaired} punteros reparados`
      );
      onAuditCompleted?.();
    } else {
      onToast?.(res.error || 'Error ejecutando depuración de BD', 'error');
    }
  };

  const r2TotalCleanable = r2Report
    ? r2Report.summary.r2OrphanObjectsFound +
      r2Report.summary.r2BrokenObjectsFound +
      r2Report.summary.localOrphanFilesFound +
      r2Report.summary.localBrokenFilesFound +
      r2Report.summary.dbBrokenRefsFound +
      r2Report.summary.dbDuplicateImagesFound
    : 0;

  const dbTotalCleanable = dbReport
    ? dbReport.counts.totalOrphanRows + dbReport.counts.totalBrokenFkFixes
    : 0;

  return (
    <div className="space-y-6">
      <SubTabsNav
        tabs={[
          { id: 'bitacora', label: 'Bitácora de Auditoría' },
          { id: 'limpieza', label: 'Limpieza R2 y BD' },
        ]}
        activeTab={subTab}
        onChange={setSubTab}
        rightAction={
          subTab === 'bitacora' ? (
            <button
              onClick={onRefresh}
              title="Refrescar auditoría"
              className="p-2 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition cursor-pointer"
            >
              <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          ) : undefined
        }
      />

      {subTab === 'bitacora' && (
        <div className="bg-white rounded-xl border border-slate-100 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs md:text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-100 text-xs font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4 whitespace-nowrap">Fecha (PE)</th>
                  <th className="py-3 px-4 whitespace-nowrap">Acción</th>
                  <th className="py-3 px-4">Objetivo</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {isLoading ? (
                  <TableRowsSkeleton rows={6} cols={4} />
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-12 text-center text-slate-400">
                      <IoShieldCheckmarkOutline className="w-10 h-10 mx-auto mb-2 text-slate-300" />
                      <span>Aún no hay registros de auditoría almacenados.</span>
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr
                      key={log.id}
                      onClick={() => setSelectedLog(log)}
                      className="cursor-pointer hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap font-medium text-slate-900">
                        {log.createdAt
                          ? new Date(log.createdAt).toLocaleString('es-PE', {
                              timeZone: 'America/Lima',
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '-'}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold tracking-wider whitespace-nowrap ${getActionBadgeClass(
                            log.action
                          )}`}
                        >
                          {log.action}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 max-w-[260px]">
                        <div className="font-semibold text-slate-900 truncate">
                          {log.targetName || log.targetId || '-'}
                        </div>
                        <div className="text-xs font-mono text-slate-500 truncate">
                          {log.targetEntity}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedLog(log);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-[#164e43] bg-emerald-50 hover:bg-emerald-100 rounded-lg transition whitespace-nowrap"
                        >
                          <span>Ver</span>
                          <IoChevronForwardOutline className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'limpieza' && (
        <div className="space-y-6">
          {/* Bloque 1: Auditoría de R2 y Referencias de Fotos */}
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#164e43] flex items-center justify-center shrink-0">
                  <IoImagesOutline className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Auditoría de Cloudflare R2 y Fotos
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Detecta archivos huérfanos en R2/almacenamiento local, objetos rotos o vacíos y referencias rotas o duplicadas en base de datos.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleAnalyzeR2}
                  disabled={r2Loading || r2Executing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white transition disabled:opacity-50 cursor-pointer"
                >
                  <IoSearchOutline className={`w-4 h-4 ${r2Loading ? 'animate-pulse' : ''}`} />
                  <span>{r2Loading ? 'Analizando...' : 'Analizar R2 y Fotos'}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-slate-100 text-xs">
              <label className="flex items-center gap-2 text-slate-700">
                <span className="font-semibold">Margen de gracia (min):</span>
                <input
                  type="number"
                  min={0}
                  max={10080}
                  value={graceMinutes}
                  onChange={(e) => setGraceMinutes(Math.max(0, Number(e.target.value) || 0))}
                  className="w-20 px-2.5 py-1 border border-slate-200 rounded-lg text-xs font-mono text-slate-800 focus:outline-none focus:border-[#164e43]"
                />
              </label>

              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={checkExternalUrls}
                  onChange={(e) => setCheckExternalUrls(e.target.checked)}
                  className="rounded border-slate-300 text-[#164e43] focus:ring-[#164e43]"
                />
                <span>Verificar URLs externas (detectar HTTP 404/410)</span>
              </label>
            </div>

            {r2Report && (
              <div className="space-y-4 pt-2">
                {r2Report.warnings.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-1">
                    {r2Report.warnings.map((w, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <IoCloudOfflineOutline className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-semibold text-slate-500 block">Objetos R2</span>
                    <span className="text-lg font-bold text-slate-900">{r2Report.summary.r2ObjectsScanned}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-100">
                    <span className="text-[11px] font-semibold text-amber-700 block">Huérfanos R2</span>
                    <span className="text-lg font-bold text-amber-900">{r2Report.summary.r2OrphanObjectsFound}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-100">
                    <span className="text-[11px] font-semibold text-rose-700 block">Rotos en R2</span>
                    <span className="text-lg font-bold text-rose-900">{r2Report.summary.r2BrokenObjectsFound}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-100">
                    <span className="text-[11px] font-semibold text-rose-700 block">Refs rotas BD</span>
                    <span className="text-lg font-bold text-rose-900">
                      {r2Report.summary.dbBrokenRefsFound + r2Report.summary.dbDuplicateImagesFound}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-semibold text-slate-500 block">Locales huérf./rotos</span>
                    <span className="text-lg font-bold text-slate-900">
                      {r2Report.summary.localOrphanFilesFound + r2Report.summary.localBrokenFilesFound}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-100">
                    <span className="text-[11px] font-semibold text-emerald-700 block">En gracia (omitidos)</span>
                    <span className="text-lg font-bold text-emerald-900">{r2Report.summary.r2SkippedRecentGrace}</span>
                  </div>
                </div>

                {r2Report.mode === 'EXECUTED' && (
                  <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2 font-semibold">
                    <IoCheckmarkCircleOutline className="w-5 h-5 text-emerald-700 shrink-0" />
                    <span>
                      Limpieza ejecutada: {r2Report.summary.r2ObjectsDeleted} objetos eliminados en R2,{' '}
                      {r2Report.summary.localFilesDeleted} archivos locales borrados y{' '}
                      {r2Report.summary.dbRecordsCleaned} registros actualizados en BD ({r2Report.summary.dbMediaEntriesRemoved} entradas limpiadas).
                    </span>
                  </div>
                )}

                {r2Report.mode === 'DRY_RUN' && r2TotalCleanable > 0 && r2Report.databaseConnected && (
                  <div className="p-4 rounded-xl bg-rose-50/60 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 text-xs text-rose-900">
                      <IoWarningOutline className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold block">Se detectaron {r2TotalCleanable} elementos limpiables.</span>
                        <span className="text-rose-700">
                          Esta acción eliminará permanentemente los archivos huérfanos/rotos en almacenamiento y limpiará las referencias rotas en BD.
                        </span>
                      </div>
                    </div>

                    {!r2ConfirmPending ? (
                      <button
                        type="button"
                        onClick={() => setR2ConfirmPending(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-rose-600 hover:bg-rose-700 text-white transition shrink-0 cursor-pointer"
                      >
                        <IoTrashOutline className="w-4 h-4" />
                        <span>Limpiar R2 y Fotos</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setR2ConfirmPending(false)}
                          disabled={r2Executing}
                          className="px-3 py-2 text-xs font-bold rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={handleExecuteR2Cleanup}
                          disabled={r2Executing}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-rose-700 hover:bg-rose-800 text-white transition disabled:opacity-50 cursor-pointer"
                        >
                          <IoTrashOutline className="w-4 h-4" />
                          <span>{r2Executing ? 'Limpiando...' : 'Confirmar Eliminación'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {r2Report.mode === 'DRY_RUN' && r2TotalCleanable === 0 && r2Report.databaseConnected && (
                  <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
                    <IoCheckmarkCircleOutline className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>No se encontraron fotos huérfanas ni referencias rotas en la auditoría actual.</span>
                  </div>
                )}

                {(r2Report.samples.r2OrphanKeys.length > 0 ||
                  r2Report.samples.r2BrokenKeys.length > 0 ||
                  r2Report.samples.dbBrokenRefs.length > 0) && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
                    {(r2Report.samples.r2OrphanKeys.length > 0 || r2Report.samples.r2BrokenKeys.length > 0) && (
                      <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                          Muestra de objetos R2 detectados
                        </div>
                        <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 text-xs">
                          {r2Report.samples.r2BrokenKeys.map((item, idx) => (
                            <div key={`brk-${idx}`} className="px-3.5 py-2 flex items-center justify-between gap-2 bg-rose-50/40">
                              <span className="font-mono text-slate-800 truncate">{item.key}</span>
                              <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-[11px] font-bold shrink-0">
                                {item.reason}
                              </span>
                            </div>
                          ))}
                          {r2Report.samples.r2OrphanKeys.map((item, idx) => (
                            <div key={`orp-${idx}`} className="px-3.5 py-2 flex items-center justify-between gap-2">
                              <span className="font-mono text-slate-700 truncate">{item.key}</span>
                              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[11px] font-bold shrink-0">
                                huérfano ({Math.max(1, Math.round(item.size / 1024))} KB)
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {r2Report.samples.dbBrokenRefs.length > 0 && (
                      <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                          Muestra de referencias rotas en BD
                        </div>
                        <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 text-xs">
                          {r2Report.samples.dbBrokenRefs.map((ref, idx) => (
                            <div key={`dbref-${idx}`} className="px-3.5 py-2 space-y-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-800">
                                  {ref.table}.{ref.field}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-[11px] font-bold">
                                  {ref.reason}
                                </span>
                              </div>
                              <div className="font-mono text-[11px] text-slate-500 truncate">
                                ID: {ref.recordId} · {ref.sample}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bloque 2: Auditoría de Datos Huérfanos en Base de Datos */}
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#164e43] flex items-center justify-center shrink-0">
                  <IoServerOutline className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Auditoría de Datos Huérfanos en Base de Datos
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Detecta registros operacionales sin empresa o sin padre válido, tiendas en papelera, usuarios residuales y claves foráneas rotas, protegiendo las tablas de configuración.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleAnalyzeDbOrphans}
                disabled={dbLoading || dbExecuting}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white transition disabled:opacity-50 shrink-0 cursor-pointer"
              >
                <IoSearchOutline className={`w-4 h-4 ${dbLoading ? 'animate-pulse' : ''}`} />
                <span>{dbLoading ? 'Escaneando BD...' : 'Analizar Huérfanos BD'}</span>
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 flex items-start gap-2.5 text-xs text-slate-700">
              <IoLockClosedOutline className="w-4 h-4 text-[#164e43] shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-slate-900">Tablas de configuración protegidas (nunca se eliminan): </span>
                <span className="font-mono text-[11px] text-slate-600">
                  plans, business_categories, saas_settings, admin_audit_logs, news (globales), users (admin/superadmin)
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={cleanSoftDeletedStores}
                  onChange={(e) => setCleanSoftDeletedStores(e.target.checked)}
                  className="rounded border-slate-300 text-[#164e43] focus:ring-[#164e43]"
                />
                <span>Purgar tiendas en papelera (soft-deleted) y sus datos</span>
              </label>

              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={cleanOrphanUsers}
                  onChange={(e) => setCleanOrphanUsers(e.target.checked)}
                  className="rounded border-slate-300 text-[#164e43] focus:ring-[#164e43]"
                />
                <span>Eliminar usuarios (role=user) sin empresas</span>
              </label>

              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={cleanAuthOrphanUsers}
                  onChange={(e) => setCleanAuthOrphanUsers(e.target.checked)}
                  className="rounded border-slate-300 text-[#164e43] focus:ring-[#164e43]"
                />
                <span>Limpiar auth.users residuales sin empresa</span>
              </label>
            </div>

            {dbReport && (
              <div className="space-y-4 pt-2">
                {dbReport.warnings.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-1">
                    {dbReport.warnings.map((w, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <IoCloudOfflineOutline className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-100">
                    <span className="text-[11px] font-semibold text-amber-700 block">Filas huérfanas</span>
                    <span className="text-lg font-bold text-amber-900">{dbReport.counts.totalOrphanRows}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-100">
                    <span className="text-[11px] font-semibold text-sky-700 block">FKs rotas reparables</span>
                    <span className="text-lg font-bold text-sky-900">{dbReport.counts.totalBrokenFkFixes}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-semibold text-slate-500 block">Tiendas en papelera</span>
                    <span className="text-lg font-bold text-slate-900">{dbReport.counts.softDeletedStores}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] font-semibold text-slate-500 block">Usuarios sin empresa</span>
                    <span className="text-lg font-bold text-slate-900">
                      {dbReport.counts.orphanPublicUsers + dbReport.counts.orphanAuthUsers}
                    </span>
                  </div>
                </div>

                {dbReport.mode === 'EXECUTED' && (
                  <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2 font-semibold">
                    <IoCheckmarkCircleOutline className="w-5 h-5 text-emerald-700 shrink-0" />
                    <span>
                      Depuración ejecutada: {dbReport.executed.rowsDeleted} filas eliminadas,{' '}
                      {dbReport.executed.fkPointersRepaired} referencias reparadas y{' '}
                      {dbReport.executed.storageMediaDeleted} archivos R2/locales limpiados.
                    </span>
                  </div>
                )}

                {dbReport.mode === 'DRY_RUN' && dbTotalCleanable > 0 && dbReport.databaseConnected && (
                  <div className="p-4 rounded-xl bg-rose-50/60 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 text-xs text-rose-900">
                      <IoWarningOutline className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold block">
                          Se detectaron {dbReport.counts.totalOrphanRows} registros huérfanos y{' '}
                          {dbReport.counts.totalBrokenFkFixes} punteros FK rotos.
                        </span>
                        <span className="text-rose-700">
                          Las tablas de configuración global se mantienen intactas. También se eliminarán archivos R2 asociados a las filas eliminadas.
                        </span>
                      </div>
                    </div>

                    {!dbConfirmPending ? (
                      <button
                        type="button"
                        onClick={() => setDbConfirmPending(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-rose-600 hover:bg-rose-700 text-white transition shrink-0 cursor-pointer"
                      >
                        <IoTrashOutline className="w-4 h-4" />
                        <span>Depurar BD Huérfanos</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setDbConfirmPending(false)}
                          disabled={dbExecuting}
                          className="px-3 py-2 text-xs font-bold rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={handleExecuteDbOrphansCleanup}
                          disabled={dbExecuting}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-rose-700 hover:bg-rose-800 text-white transition disabled:opacity-50 cursor-pointer"
                        >
                          <IoTrashOutline className="w-4 h-4" />
                          <span>{dbExecuting ? 'Depurando...' : 'Confirmar Depuración'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {dbReport.mode === 'DRY_RUN' && dbTotalCleanable === 0 && dbReport.databaseConnected && (
                  <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
                    <IoCheckmarkCircleOutline className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>La base de datos no presenta registros operacionales huérfanos ni claves rotas.</span>
                  </div>
                )}

                {dbTotalCleanable > 0 && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                        Desglose por tabla operacional
                      </div>
                      <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 text-xs">
                        {DB_ORPHAN_COUNT_LABELS.filter(({ key }) => Number(dbReport.counts[key]) > 0).map(
                          ({ key, label }) => (
                            <div key={key} className="px-3.5 py-2 flex items-center justify-between gap-2">
                              <span className="text-slate-700">{label}</span>
                              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                                {dbReport.counts[key]}
                              </span>
                            </div>
                          )
                        )}
                        {DB_FK_FIX_LABELS.filter(({ key }) => Number(dbReport.counts[key]) > 0).map(
                          ({ key, label }) => (
                            <div key={key} className="px-3.5 py-2 flex items-center justify-between gap-2">
                              <span className="text-slate-700 font-mono text-[11px]">{label}</span>
                              <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-900 font-bold">
                                {dbReport.counts[key]}
                              </span>
                            </div>
                          )
                        )}
                      </div>
                    </div>

                    {(dbReport.samples.softDeletedStores.length > 0 || dbReport.samples.orphanUsers.length > 0) && (
                      <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                          Empresas/usuarios pendientes de depuración
                        </div>
                        <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 text-xs">
                          {dbReport.samples.softDeletedStores.map((st) => (
                            <div key={st.id} className="px-3.5 py-2 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 truncate">{st.businessName}</div>
                                <div className="font-mono text-[11px] text-slate-500 truncate">/{st.username}</div>
                              </div>
                              <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-[11px] font-bold shrink-0">
                                Papelera
                              </span>
                            </div>
                          ))}
                          {dbReport.samples.orphanUsers.map((u) => (
                            <div key={u.id} className="px-3.5 py-2 flex items-center justify-between gap-2">
                              <span className="font-mono text-slate-700 truncate">{u.email}</span>
                              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[11px] font-bold shrink-0">
                                Usuario huérfano
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Ventana lateral (Drawer) de Detalle de Auditoría */}
      {selectedLog && (
        <div
          onClick={() => setSelectedLog(null)}
          className="fixed inset-0 z-[100] overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white h-full shadow-2xl flex flex-col justify-between overflow-y-auto overflow-x-hidden"
          >
            {/* Header sticky */}
            <div className="p-5 sm:p-6 border-b border-slate-200 flex items-center justify-between gap-3 sticky top-0 bg-white z-20">
              <div className="flex items-center gap-2 min-w-0">
                <IoCodeWorkingOutline className="w-5 h-5 text-[#164e43] shrink-0" />
                <h2 className="text-lg md:text-xl font-bold text-slate-900 truncate">
                  Detalle de Auditoría
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer p-1.5 rounded-lg hover:bg-slate-100 transition shrink-0"
                title="Cerrar ventana"
              >
                <IoCloseOutline className="w-6 h-6" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 sm:p-6 space-y-5 flex-1 text-xs">
              <div>
                <span
                  className={`inline-block px-2.5 py-1 rounded-full text-xs font-bold tracking-wider ${getActionBadgeClass(
                    selectedLog.action
                  )}`}
                >
                  {selectedLog.action}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200/70">
                <div>
                  <span className="text-xs text-slate-400 block">Entidad</span>
                  <span className="font-bold text-slate-800">{selectedLog.targetEntity}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-400 block">Objetivo</span>
                  <span className="font-bold text-slate-800 break-all">
                    {selectedLog.targetName || selectedLog.targetId || '-'}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-400 block">ID Objetivo</span>
                  <span className="font-mono text-slate-700 break-all">{selectedLog.targetId || '-'}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-400 block">IP Origen</span>
                  <span className="font-mono text-slate-800">{selectedLog.ip || 'No registrada'}</span>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-xs text-slate-400 block">Fecha y Hora (PE)</span>
                  <span className="text-slate-800 font-medium">
                    {selectedLog.createdAt
                      ? new Date(selectedLog.createdAt).toLocaleString('es-PE', {
                          timeZone: 'America/Lima',
                        })
                      : '-'}
                  </span>
                </div>
                {selectedLog.userAgent && (
                  <div className="sm:col-span-2">
                    <span className="text-xs text-slate-400 block">Dispositivo / User-Agent</span>
                    <span className="font-mono text-xs text-slate-600 break-all">
                      {selectedLog.userAgent}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-2">
                  Payload JSON
                </span>
                {selectedLog.details ? (
                  <pre className="p-4 bg-slate-900 text-emerald-400 text-xs rounded-xl overflow-x-auto max-h-96 font-mono leading-relaxed">
                    {JSON.stringify(selectedLog.details, null, 2)}
                  </pre>
                ) : (
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-slate-400 italic">
                    Sin payload adicional registrado.
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 sticky bottom-0 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="w-full py-2.5 px-4 text-xs font-bold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

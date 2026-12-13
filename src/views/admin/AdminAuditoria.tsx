import React, { useMemo, useState } from 'react';
import {
  IoShieldCheckmarkOutline,
  IoRefreshOutline,
  IoCodeWorkingOutline,
  IoChevronForwardOutline,
  IoCloudOfflineOutline,
  IoImagesOutline,
  IoServerOutline,
  IoTrashOutline,
  IoSearchOutline,
  IoWarningOutline,
  IoCheckmarkCircleOutline,
  IoLockClosedOutline,
  IoDownloadOutline,
} from '../../components/Icons';
import {
  AdminAuditLogItem,
  DbOrphansAuditReport,
  R2AndMediaAuditReport,
  downloadCsv,
  runAdminDbOrphansAudit,
  runAdminR2Audit,
} from '../../services/adminService';
import { SubTabsNav } from '../../components/SubTabsNav';
import { AnimatedNumber } from '../../components/dashboardblocks/animated-number';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { Checkbox } from '../../components/ui/checkbox';
import { DataTable, type LidiniColumnDef } from '../../components/ui/data-table';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '../../components/ui/empty';
import { Input } from '../../components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '../../components/ui/input-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '../../components/ui/sheet';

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
  { key: 'orphanBrands', label: 'Marcas sin empresa' },
  { key: 'orphanProductVariants', label: 'Variantes sin producto' },
  { key: 'orphanProductVariantOptions', label: 'Opciones de variante huérfanas' },
  { key: 'orphanProductSkus', label: 'Combinaciones SKU huérfanas' },
  { key: 'orphanOrders', label: 'Pedidos sin empresa' },
  { key: 'orphanOrderItems', label: 'Ítems de pedido sin pedido' },
  { key: 'orphanChatbotMessages', label: 'Mensajes de chatbot huérfanos' },
  { key: 'orphanChatbotConversations', label: 'Conversaciones chatbot sin empresa' },
  { key: 'orphanChatbotConfigs', label: 'Configs chatbot sin empresa' },
  { key: 'orphanStoreVisits', label: 'Visitas sin empresa' },
  { key: 'orphanDaySchedules', label: 'Horarios sin empresa' },
  { key: 'orphanTimeRanges', label: 'Franjas horarias huérfanas' },
  { key: 'orphanSubscriptions', label: 'Suscripciones sin empresa' },
  { key: 'orphanBalanceTransactions', label: 'Movimientos de saldo sin empresa' },
  { key: 'orphanShippingZones', label: 'Zonas de envío sin empresa' },
  { key: 'orphanStorePaymentConfigs', label: 'Configs y métodos de pago manuales huérfanos' },
  { key: 'orphanPromotions', label: 'Promociones e historial sin empresa' },
  { key: 'orphanChatbotExtras', label: 'Etiquetas y reglas chatbot huérfanas' },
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
  { key: 'brokenFkNewsAuthor', label: 'news.authorId inexistente' },
  { key: 'brokenFkFeedbacksUser', label: 'feedbacks.userId inexistente' },
  { key: 'brokenFkAuditLogsAdmin', label: 'admin_audit_logs.adminUserId inexistente' },
];

type AuditCategoryFilter =
  | 'todas'
  | 'saldo'
  | 'suscripciones'
  | 'empresas'
  | 'planes'
  | 'novedades'
  | 'anuncios'
  | 'blog'
  | 'tutoriales'
  | 'sistema';

function matchesCategoryFilter(action: string, category: AuditCategoryFilter): boolean {
  if (category === 'todas') return true;
  if (category === 'saldo') {
    return (
      action.includes('SALDO') ||
      action.includes('RECARGA') ||
      action.includes('APROBAR') ||
      action.includes('RECHAZAR')
    );
  }
  if (category === 'suscripciones') return action.includes('SUSCRIPCION');
  if (category === 'empresas') {
    return action.includes('EMPRESA') || action.includes('TIENDA') || action.includes('ACTIVAR');
  }
  if (category === 'planes') return action.includes('PLAN');
  if (category === 'novedades') return action.includes('NOVEDAD');
  if (category === 'anuncios') return action.includes('ANUNCIO');
  if (category === 'blog') return action.includes('BLOG');
  if (category === 'tutoriales') return action.includes('TUTORIAL');
  if (category === 'sistema') {
    return (
      action.includes('ROL') ||
      action.includes('CONFIG') ||
      action.includes('RUBRO') ||
      action.includes('LIMPIEZA') ||
      action.includes('AUDITORIA')
    );
  }
  return true;
}

export const AdminAuditoria: React.FC<AdminAuditoriaProps> = ({
  logs,
  isLoading,
  onRefresh,
  onToast,
  onAuditCompleted,
}) => {
  const [subTab, setSubTab] = useState<'bitacora' | 'limpieza'>('bitacora');
  const [selectedLog, setSelectedLog] = useState<AdminAuditLogItem | null>(null);
  const [logSearch, setLogSearch] = useState('');
  const [logCategory, setLogCategory] = useState<AuditCategoryFilter>('todas');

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

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return logs.filter((log) => {
      if (!matchesCategoryFilter(log.action, logCategory)) return false;
      if (!q) return true;
      return (
        log.action.toLowerCase().includes(q) ||
        log.targetEntity.toLowerCase().includes(q) ||
        (log.targetName || '').toLowerCase().includes(q) ||
        (log.targetId || '').toLowerCase().includes(q) ||
        (log.adminEmail || '').toLowerCase().includes(q) ||
        (log.adminName || '').toLowerCase().includes(q) ||
        (log.ip || '').toLowerCase().includes(q)
      );
    });
  }, [logs, logSearch, logCategory]);

  const handleExportLogsCsv = () => {
    downloadCsv(
      `lidini-auditoria-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Fecha (PE)', 'Actor Email', 'Actor Nombre', 'Acción', 'Entidad', 'Objetivo', 'ID Objetivo', 'IP Origen'],
      filteredLogs.map((log) => [
        log.createdAt
          ? new Date(log.createdAt).toLocaleString('es-PE', { timeZone: 'America/Lima' })
          : '',
        log.adminEmail || '',
        log.adminName || '',
        log.action,
        log.targetEntity,
        log.targetName || '',
        log.targetId || '',
        log.ip || '',
      ])
    );
  };

  const getActionBadgeClass = (action: string) => {
    if (action.includes('AGREGAR_SALDO') || action.includes('APROBAR') || action.includes('CREAR_')) {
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

  const auditColumns = useMemo<LidiniColumnDef<AdminAuditLogItem>[]>(
    () => [
      {
        accessorKey: 'createdAt',
        header: 'Fecha (PE)',
        meta: {
          headerClassName: 'whitespace-nowrap',
          cellClassName: 'whitespace-nowrap font-mono tabular-nums font-medium text-slate-900',
        },
        cell: ({ row }) => {
          const log = row.original;
          return log.createdAt
            ? new Date(log.createdAt).toLocaleString('es-PE', {
                timeZone: 'America/Lima',
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })
            : '-';
        },
      },
      {
        id: 'actor',
        accessorFn: (row) => row.adminEmail || row.adminName || 'Sistema',
        header: 'Actor',
        meta: { cellClassName: 'max-w-50' },
        cell: ({ row }) => {
          const log = row.original;
          return (
            <div className="min-w-0">
              <div className="font-semibold text-slate-800 truncate">
                {log.adminEmail || log.adminName || 'Sistema'}
              </div>
              {log.ip && (
                <div className="text-xs font-mono text-slate-400 truncate">{log.ip}</div>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: 'action',
        header: 'Acción',
        meta: { headerClassName: 'whitespace-nowrap', cellClassName: 'whitespace-nowrap' },
        cell: ({ row }) => (
          <Badge size="sm" className={`tracking-wider ${getActionBadgeClass(row.original.action)}`}>
            {row.original.action}
          </Badge>
        ),
      },
      {
        id: 'target',
        accessorFn: (row) => `${row.targetName || row.targetId || ''} ${row.targetEntity || ''}`,
        header: 'Objetivo',
        meta: { cellClassName: 'max-w-[16.25rem]' },
        cell: ({ row }) => {
          const log = row.original;
          return (
            <div>
              <div className="font-semibold text-slate-900 truncate">
                {log.targetName || log.targetId || '-'}
              </div>
              <div className="text-xs font-mono text-slate-500 truncate">{log.targetEntity}</div>
            </div>
          );
        },
      },
      {
        id: 'detalle',
        enableSorting: false,
        header: () => <span className="block text-right">Detalle</span>,
        meta: {
          headerClassName: 'text-right whitespace-nowrap',
          cellClassName: 'text-right whitespace-nowrap',
        },
        cell: ({ row }) => (
          <Button
            type="button"
            variant="soft"
            size="xs"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedLog(row.original);
            }}
            className="h-11 md:h-7 px-3 md:px-2.5"
          >
            <span>Ver</span>
            <IoChevronForwardOutline className="w-3.5 h-3.5" />
          </Button>
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-3">
      <SubTabsNav
        tabs={[
          { id: 'bitacora', label: 'Bitácora de Auditoría' },
          { id: 'limpieza', label: 'Limpieza R2 y BD' },
        ]}
        activeTab={subTab}
        onChange={setSubTab}
        rightAction={
          subTab === 'bitacora' ? (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExportLogsCsv}
                disabled={filteredLogs.length === 0}
                className="h-11 md:h-8 text-[#1b4d3e] hover:bg-emerald-50"
              >
                <IoDownloadOutline className="w-4 h-4" />
                <span>CSV ({filteredLogs.length})</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="icon-sm"
                onClick={onRefresh}
                title="Refrescar auditoría"
                className="size-11 md:size-8"
              >
                <IoRefreshOutline className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              </Button>
            </div>
          ) : undefined
        }
      />

      {subTab === 'bitacora' && (
        <div className="space-y-2.5">
          <Card className="p-2.5 sm:p-3 rounded-xl border-slate-200/80 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1 min-w-0">
              <IoSearchOutline className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
              <Input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Buscar por actor, acción, empresa, entidad o IP..."
                className="h-11 md:h-8 pl-9 text-base md:text-xs bg-[#edf2f7] border-transparent focus-visible:bg-white"
              />
            </div>
            <Select value={logCategory} onValueChange={(v) => setLogCategory(v as AuditCategoryFilter)}>
              <SelectTrigger className="w-full sm:w-52 h-11 md:h-8 text-base md:text-xs bg-white font-semibold">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas las categorías</SelectItem>
                <SelectItem value="saldo">Saldo y Recargas</SelectItem>
                <SelectItem value="suscripciones">Suscripciones</SelectItem>
                <SelectItem value="empresas">Empresas</SelectItem>
                <SelectItem value="planes">Planes y Tarifas</SelectItem>
                <SelectItem value="novedades">Novedades Software</SelectItem>
                <SelectItem value="anuncios">Anuncios y Avisos</SelectItem>
                <SelectItem value="blog">Blog</SelectItem>
                <SelectItem value="tutoriales">Tutoriales</SelectItem>
                <SelectItem value="sistema">Sistema, Roles y R2</SelectItem>
              </SelectContent>
            </Select>
          </Card>

          <DataTable
            columns={auditColumns}
            data={filteredLogs}
            isLoading={isLoading}
            loadingRows={6}
            pageSize={25}
            getRowId={(row) => row.id}
            onRowClick={(log) => setSelectedLog(log)}
            emptyState={
              <Empty className="py-5">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <IoShieldCheckmarkOutline className="size-5 text-slate-400" />
                  </EmptyMedia>
                  <EmptyTitle className="text-sm font-semibold text-slate-700">
                    Sin registros de auditoría
                  </EmptyTitle>
                  <EmptyDescription className="text-xs text-slate-500">
                    No hay eventos administrativos que coincidan con el criterio actual.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            }
          />
        </div>
      )}

      {subTab === 'limpieza' && (
        <div className="space-y-3">
          {/* Bloque 1: Auditoría de R2 y Referencias de Fotos */}
          <Card className="rounded-xl border-slate-200/80 shadow-2xs p-3 sm:p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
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
                <Button
                  type="button"
                  size="sm"
                  onClick={handleAnalyzeR2}
                  disabled={r2Loading || r2Executing}
                  className="h-11 md:h-8"
                >
                  <IoSearchOutline className={`w-4 h-4 ${r2Loading ? 'animate-spin' : ''}`} />
                  <span>{r2Loading ? 'Analizando...' : 'Analizar R2 y Fotos'}</span>
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 text-xs">
              <label className="flex items-center gap-2 text-slate-700">
                <span className="font-semibold">Margen de gracia:</span>
                <InputGroup className="w-28 h-11 md:h-8">
                  <InputGroupInput
                    type="number"
                    min={0}
                    max={10080}
                    value={graceMinutes}
                    onChange={(e) => setGraceMinutes(Math.max(0, Number(e.target.value) || 0))}
                    className="h-11 md:h-8 px-2.5 text-base md:text-xs font-mono"
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupText className="text-xs">min</InputGroupText>
                  </InputGroupAddon>
                </InputGroup>
              </label>

              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
                <Checkbox
                  checked={checkExternalUrls}
                  onCheckedChange={(checked) => setCheckExternalUrls(Boolean(checked))}
                />
                <span>Verificar URLs externas (detectar HTTP 404/410)</span>
              </label>
            </div>

            {r2Report && (
              <div className="space-y-2.5 pt-1.5">
                {r2Report.warnings.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-1">
                    {r2Report.warnings.map((w, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <IoCloudOfflineOutline className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                    <span className="text-xs font-semibold text-slate-500 block">Objetos R2</span>
                    <span className="text-lg font-bold font-mono text-slate-900 tabular-nums">
                      <AnimatedNumber value={r2Report.summary.r2ObjectsScanned} />
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/70">
                    <span className="text-xs font-semibold text-amber-700 block">Huérfanos R2</span>
                    <span className="text-lg font-bold font-mono text-amber-900 tabular-nums">
                      <AnimatedNumber value={r2Report.summary.r2OrphanObjectsFound} />
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200/70">
                    <span className="text-xs font-semibold text-rose-700 block">Rotos en R2</span>
                    <span className="text-lg font-bold font-mono text-rose-900 tabular-nums">
                      <AnimatedNumber value={r2Report.summary.r2BrokenObjectsFound} />
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200/70">
                    <span className="text-xs font-semibold text-rose-700 block">Refs rotas BD</span>
                    <span className="text-lg font-bold font-mono text-rose-900 tabular-nums">
                      <AnimatedNumber value={r2Report.summary.dbBrokenRefsFound + r2Report.summary.dbDuplicateImagesFound} />
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                    <span className="text-xs font-semibold text-slate-500 block">Locales huérf./rotos</span>
                    <span className="text-lg font-bold font-mono text-slate-900 tabular-nums">
                      <AnimatedNumber value={r2Report.summary.localOrphanFilesFound + r2Report.summary.localBrokenFilesFound} />
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/70">
                    <span className="text-xs font-semibold text-emerald-700 block">En gracia (omitidos)</span>
                    <span className="text-lg font-bold font-mono text-emerald-900 tabular-nums">
                      <AnimatedNumber value={r2Report.summary.r2SkippedRecentGrace} />
                    </span>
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
                  <div className="p-3 rounded-xl bg-rose-50/60 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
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
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => setR2ConfirmPending(true)}
                        className="h-11 md:h-8 shrink-0"
                      >
                        <IoTrashOutline className="w-4 h-4" />
                        <span>Limpiar R2 y Fotos</span>
                      </Button>
                    ) : (
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setR2ConfirmPending(false)}
                          disabled={r2Executing}
                          className="h-11 md:h-8"
                        >
                          Cancelar
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          onClick={handleExecuteR2Cleanup}
                          disabled={r2Executing}
                          className="h-11 md:h-8"
                        >
                          <IoTrashOutline className="w-4 h-4" />
                          <span>{r2Executing ? 'Limpiando...' : 'Confirmar Eliminación'}</span>
                        </Button>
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
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
                    {(r2Report.samples.r2OrphanKeys.length > 0 || r2Report.samples.r2BrokenKeys.length > 0) && (
                      <div className="border border-slate-200/80 rounded-xl overflow-hidden">
                        <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                          Muestra de objetos R2 detectados
                        </div>
                        <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 text-xs">
                          {r2Report.samples.r2BrokenKeys.map((item, idx) => (
                            <div key={`brk-${idx}`} className="px-3.5 py-2 flex items-center justify-between gap-2 bg-rose-50/40">
                              <span className="font-mono text-slate-800 truncate">{item.key}</span>
                              <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-xs font-bold shrink-0">
                                {item.reason}
                              </span>
                            </div>
                          ))}
                          {r2Report.samples.r2OrphanKeys.map((item, idx) => (
                            <div key={`orp-${idx}`} className="px-3.5 py-2 flex items-center justify-between gap-2">
                              <span className="font-mono text-slate-700 truncate">{item.key}</span>
                              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-xs font-bold shrink-0">
                                huérfano ({Math.max(1, Math.round(item.size / 1024))} KB)
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {r2Report.samples.dbBrokenRefs.length > 0 && (
                      <div className="border border-slate-200/80 rounded-xl overflow-hidden">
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
                                <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-xs font-bold">
                                  {ref.reason}
                                </span>
                              </div>
                              <div className="font-mono text-xs text-slate-500 truncate">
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
          </Card>

          {/* Bloque 2: Auditoría de Datos Huérfanos en Base de Datos */}
          <Card className="rounded-xl border-slate-200/80 shadow-2xs p-3 sm:p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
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

              <Button
                type="button"
                size="sm"
                onClick={handleAnalyzeDbOrphans}
                disabled={dbLoading || dbExecuting}
                className="h-11 md:h-8 shrink-0"
              >
                <IoSearchOutline className={`w-4 h-4 ${dbLoading ? 'animate-spin' : ''}`} />
                <span>{dbLoading ? 'Escaneando BD...' : 'Analizar Huérfanos BD'}</span>
              </Button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 flex items-start gap-2.5 text-xs text-slate-700">
              <IoLockClosedOutline className="w-4 h-4 text-[#164e43] shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-slate-900">Tablas de configuración protegidas (nunca se eliminan): </span>
                <span className="font-mono text-xs text-slate-600">
                  plans, business_categories, saas_settings, admin_audit_logs, news (globales), users (admin/superadmin)
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
                <Checkbox
                  checked={cleanSoftDeletedStores}
                  onCheckedChange={(checked) => setCleanSoftDeletedStores(Boolean(checked))}
                />
                <span>Purgar tiendas en papelera (soft-deleted) y sus datos</span>
              </label>

              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
                <Checkbox
                  checked={cleanOrphanUsers}
                  onCheckedChange={(checked) => setCleanOrphanUsers(Boolean(checked))}
                />
                <span>Eliminar usuarios (role=user) sin empresas</span>
              </label>

              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
                <Checkbox
                  checked={cleanAuthOrphanUsers}
                  onCheckedChange={(checked) => setCleanAuthOrphanUsers(Boolean(checked))}
                />
                <span>Limpiar auth.users residuales sin empresa</span>
              </label>
            </div>

            {dbReport && (
              <div className="space-y-2.5 pt-1.5">
                {dbReport.warnings.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-1">
                    {dbReport.warnings.map((w, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <IoCloudOfflineOutline className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/70">
                    <span className="text-xs font-semibold text-amber-700 block">Filas huérfanas</span>
                    <span className="text-lg font-bold font-mono text-amber-900 tabular-nums">
                      <AnimatedNumber value={dbReport.counts.totalOrphanRows} />
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-sky-50/70 border border-sky-200/70">
                    <span className="text-xs font-semibold text-sky-700 block">FKs rotas reparables</span>
                    <span className="text-lg font-bold font-mono text-sky-900 tabular-nums">
                      <AnimatedNumber value={dbReport.counts.totalBrokenFkFixes} />
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                    <span className="text-xs font-semibold text-slate-500 block">Tiendas en papelera</span>
                    <span className="text-lg font-bold font-mono text-slate-900 tabular-nums">
                      <AnimatedNumber value={dbReport.counts.softDeletedStores} />
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                    <span className="text-xs font-semibold text-slate-500 block">Usuarios sin empresa</span>
                    <span className="text-lg font-bold font-mono text-slate-900 tabular-nums">
                      <AnimatedNumber value={dbReport.counts.orphanPublicUsers + dbReport.counts.orphanAuthUsers} />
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
                  <div className="p-3 rounded-xl bg-rose-50/60 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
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
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => setDbConfirmPending(true)}
                        className="h-11 md:h-8 shrink-0"
                      >
                        <IoTrashOutline className="w-4 h-4" />
                        <span>Depurar BD Huérfanos</span>
                      </Button>
                    ) : (
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setDbConfirmPending(false)}
                          disabled={dbExecuting}
                          className="h-11 md:h-8"
                        >
                          Cancelar
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          onClick={handleExecuteDbOrphansCleanup}
                          disabled={dbExecuting}
                          className="h-11 md:h-8"
                        >
                          <IoTrashOutline className="w-4 h-4" />
                          <span>{dbExecuting ? 'Depurando...' : 'Confirmar Depuración'}</span>
                        </Button>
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
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    <div className="border border-slate-200/80 rounded-xl overflow-hidden">
                      <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                        Desglose por tabla operacional
                      </div>
                      <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 text-xs">
                        {DB_ORPHAN_COUNT_LABELS.filter(({ key }) => Number(dbReport.counts[key]) > 0).map(
                          ({ key, label }) => (
                            <div key={key} className="px-3.5 py-2 flex items-center justify-between gap-2">
                              <span className="text-slate-700">{label}</span>
                              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold font-mono tabular-nums">
                                {dbReport.counts[key]}
                              </span>
                            </div>
                          )
                        )}
                        {DB_FK_FIX_LABELS.filter(({ key }) => Number(dbReport.counts[key]) > 0).map(
                          ({ key, label }) => (
                            <div key={key} className="px-3.5 py-2 flex items-center justify-between gap-2">
                              <span className="text-slate-700 font-mono text-xs">{label}</span>
                              <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-900 font-bold font-mono tabular-nums">
                                {dbReport.counts[key]}
                              </span>
                            </div>
                          )
                        )}
                      </div>
                    </div>

                    {(dbReport.samples.softDeletedStores.length > 0 || dbReport.samples.orphanUsers.length > 0) && (
                      <div className="border border-slate-200/80 rounded-xl overflow-hidden">
                        <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                          Empresas/usuarios pendientes de depuración
                        </div>
                        <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 text-xs">
                          {dbReport.samples.softDeletedStores.map((st) => (
                            <div key={st.id} className="px-3.5 py-2 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 truncate">{st.businessName}</div>
                                <div className="font-mono text-xs text-slate-500 truncate">/{st.username}</div>
                              </div>
                              <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-xs font-bold shrink-0">
                                Papelera
                              </span>
                            </div>
                          ))}
                          {dbReport.samples.orphanUsers.map((u) => (
                            <div key={u.id} className="px-3.5 py-2 flex items-center justify-between gap-2">
                              <span className="font-mono text-slate-700 truncate">{u.email}</span>
                              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-xs font-bold shrink-0">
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
          </Card>
        </div>
      )}

      {/* Drawer de Detalle de Auditoría */}
      <Sheet open={Boolean(selectedLog)} onOpenChange={(open) => !open && setSelectedLog(null)}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-lg p-0 gap-0 overflow-y-auto overflow-x-hidden flex flex-col justify-between"
        >
          {selectedLog && (
            <>
              <SheetHeader className="px-3.5 sm:px-4 py-2.5 pr-11 border-b border-slate-200 sticky top-0 bg-white z-20 text-left">
                <div className="flex items-center gap-2 min-w-0">
                  <IoCodeWorkingOutline className="w-5 h-5 text-[#164e43] shrink-0" />
                  <SheetTitle className="text-lg md:text-xl font-bold text-slate-900 truncate">
                    Detalle de Auditoría
                  </SheetTitle>
                </div>
                <SheetDescription className="sr-only">
                  Información técnica y payload JSON del registro de auditoría seleccionado.
                </SheetDescription>
              </SheetHeader>

              <div className="px-3.5 sm:px-4 divide-y divide-slate-100 flex-1 text-xs">
                <div className="py-3 space-y-2">
                  <Badge
                    variant="outline"
                    className={`px-2.5 py-1 text-xs font-bold tracking-wider border-0 ${getActionBadgeClass(
                      selectedLog.action
                    )}`}
                  >
                    {selectedLog.action}
                  </Badge>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <span className="text-xs text-slate-400 block">Actor</span>
                      <span className="font-bold text-slate-800 break-all">
                        {selectedLog.adminEmail || selectedLog.adminName || 'Sistema'}
                      </span>
                    </div>
                    <div>
                      <span className="text-xs text-slate-400 block">IP Origen</span>
                      <span className="font-mono text-slate-800">{selectedLog.ip || 'No registrada'}</span>
                    </div>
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
                    <div className="sm:col-span-2">
                      <span className="text-xs text-slate-400 block">ID Objetivo</span>
                      <span className="font-mono text-slate-700 break-all">{selectedLog.targetId || '-'}</span>
                    </div>
                    <div className="sm:col-span-2">
                      <span className="text-xs text-slate-400 block">Fecha y Hora (PE)</span>
                      <span className="text-slate-800 font-mono tabular-nums font-medium">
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
                </div>

                <div className="py-3">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                    Payload JSON
                  </span>
                  {selectedLog.details ? (
                    <pre className="p-3 bg-slate-900 text-emerald-400 text-xs rounded-xl overflow-x-auto max-h-96 font-mono leading-relaxed">
                      {JSON.stringify(selectedLog.details, null, 2)}
                    </pre>
                  ) : (
                    <div className="p-3 bg-slate-50 rounded-xl text-slate-400 italic">
                      Sin payload adicional registrado.
                    </div>
                  )}
                </div>
              </div>

              <SheetFooter className="px-3.5 sm:px-4 py-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-slate-50 border-t border-slate-200 sticky bottom-0 flex-row justify-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedLog(null)}
                  className="w-full min-h-11 md:min-h-9"
                >
                  Cerrar
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
};

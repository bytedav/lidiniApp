import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { flexRender, useTable } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { motion } from 'motion/react';
import {
  Order,
  OrderOnlinePaymentSummary,
  OrderPaymentCondition,
  OrderWorkflowStage,
  Product,
  StoreSettings,
} from '../../types';
import { exportOrdersToCsv, exportOrdersToExcel } from '../../utils/ordersExport';
import {
  downloadOrdersDispatchPdf,
  downloadOrdersPickingPdf,
} from '../../utils/orderPdfGenerator';
import {
  formatMoney,
  formatOrderDateShort,
  formatOrderTime,
  getEffectiveCarrier,
  getEffectiveChannel,
  getEffectiveOrigin,
  getEffectivePaymentCondition,
  getEffectiveWorkflowStage,
  getOrderBoardTab,
  getOrderDisplayNumber,
  getOrderMainTab,
  getOrderUnitsCount,
  getPrimaryItemImage,
  matchesOrderSearchQuery,
  FIXED_PAYMENT_CONDITIONS,
  ORDER_ORIGINS,
  OrderBoardTab,
  OrderTableTab,
  PAYMENT_CONDITION_META,
  SALES_CHANNELS,
  getMergedShippingOptions,
  STAGE_META,
  toOrderYMD,
  WORKFLOW_STAGE_ORDER,
} from './orderHelpers';
import { RejectOrderModal } from './RejectOrderModal';
import { ReviewOrdersModal } from './ReviewOrdersModal';
import { OrdersExportPdfModal } from './OrdersExportPdfModal';
import { ManualOrderModal } from './ManualOrderModal';
import { OrderDetailModal } from './OrderDetailModal';
import { StageIcon, StageStatusMenu } from './StageStatusMenu';
import {
  IoAddOutline,
  IoCalendarOutline,
  IoCheckboxOutline,
  IoCheckmarkCircle,
  IoCheckmarkOutline,
  IoChevronBackOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoCubeOutline,
  IoDownloadOutline,
  IoEllipsisHorizontal,
  IoFunnelOutline,
  IoOptionsOutline,
  IoReceiptOutline,
  IoSearchOutline,
  IoSwapVerticalOutline,
  IoTableRowsOutline,
  IoViewColumnsOutline,
  MenuCajaIcon,
} from '../../components/Icons';
import { notifyAction } from '../../components/ActionToast';
import { AnchoredPopover } from '../../components/AnchoredPopover';
import { Checkbox } from '../../components/ui/checkbox';
import {
  lidiniSortableTableFeatures,
  type LidiniSortableColumnDef,
} from '../../components/ui/data-table';
import { Switch } from '../../components/ui/switch';

import { isPlainLeftClick, pathFromState } from '../../routing/dashboardRoutes';

interface PedidosModuleProps {
  settings: StoreSettings;
  products: Product[];
  orders: Order[];
  onCreateOrder: (
    order: Order
  ) => Promise<{ success: boolean; order?: Order; error?: string }>;
  onUpdateOrderStatus: (
    orderId: string,
    payload: {
      workflowStage: OrderWorkflowStage;
      status?: Order['status'];
      rejectionReason?: string;
      rejectionComment?: string;
    }
  ) => Promise<{ success: boolean; order?: Order }>;
  onPatchOrder: (
    orderId: string,
    payload: Record<string, any>
  ) => Promise<{ success: boolean; order?: Order; error?: string }>;
  onBulkUpdateOrderStatus: (
    orderIds: string[],
    payload: {
      workflowStage: OrderWorkflowStage;
      status?: Order['status'];
      rejectionReason?: string;
      rejectionComment?: string;
    }
  ) => Promise<{ success: boolean; orders?: Order[] }>;
  onRequestDeleteOrder: (order: Order) => void;
  onOrderSynced?: (order: Order) => void;
  onOpenCaja?: () => void;
  initialTableTab?: OrderTableTab;
  viewMode?: 'table' | 'board';
  onViewModeChange?: (mode: 'table' | 'board') => void;
  tableTab?: OrderTableTab;
  onTableTabChange?: (tab: OrderTableTab) => void;
  boardTab?: OrderBoardTab;
  onBoardTabChange?: (tab: OrderBoardTab) => void;
  focusOrderId?: string | null;
  onClearFocusOrder?: () => void;
  onOnlinePaymentGenerated?: (orderId: string, payment: OrderOnlinePaymentSummary) => void;
}

const MONTH_NAMES_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

const WEEK_DAYS_ES = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];

function buildMonthGrid(monthDate: Date): Array<string | null> {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const firstDay = new Date(year, month, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: Array<string | null> = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(
      `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    );
  }
  return cells;
}

export const PedidosModule: React.FC<PedidosModuleProps> = ({
  settings,
  products,
  orders,
  onCreateOrder,
  onUpdateOrderStatus,
  onPatchOrder,
  onBulkUpdateOrderStatus,
  onRequestDeleteOrder,
  onOrderSynced,
  onOpenCaja,
  initialTableTab,
  viewMode: controlledViewMode,
  onViewModeChange,
  tableTab: controlledTableTab,
  onTableTabChange,
  boardTab: controlledBoardTab,
  onBoardTabChange,
  focusOrderId,
  onClearFocusOrder,
  onOnlinePaymentGenerated,
}) => {
  const [internalViewMode, setInternalViewMode] = useState<'table' | 'board'>(
    controlledViewMode ?? 'table'
  );
  const [internalTableTab, setInternalTableTab] = useState<OrderTableTab>(
    controlledTableTab ?? initialTableTab ?? 'por-confirmar'
  );
  const [internalBoardTab, setInternalBoardTab] = useState<OrderBoardTab>(
    controlledBoardTab ?? 'por-confirmar'
  );

  const viewMode = controlledViewMode ?? internalViewMode;
  const tableTab = controlledTableTab ?? internalTableTab;
  const boardTab = controlledBoardTab ?? internalBoardTab;

  const setViewMode = (mode: 'table' | 'board') => {
    setInternalViewMode(mode);
    onViewModeChange?.(mode);
  };
  const setTableTab = (tab: OrderTableTab) => {
    setInternalTableTab(tab);
    onTableTabChange?.(tab);
  };
  const setBoardTab = (tab: OrderBoardTab) => {
    setInternalBoardTab(tab);
    onBoardTabChange?.(tab);
  };

  useEffect(() => {
    if (controlledViewMode) setInternalViewMode(controlledViewMode);
  }, [controlledViewMode]);
  useEffect(() => {
    if (controlledTableTab) setInternalTableTab(controlledTableTab);
  }, [controlledTableTab]);
  useEffect(() => {
    if (controlledBoardTab) setInternalBoardTab(controlledBoardTab);
  }, [controlledBoardTab]);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStage, setFilterStage] = useState<'Todos' | OrderWorkflowStage>('Todos');
  const [filterPayment, setFilterPayment] = useState<'Todos' | OrderPaymentCondition>('Todos');
  const [filterCarrier, setFilterCarrier] = useState<string>('Todos');
  const [filterTracking, setFilterTracking] = useState<'Todos' | 'con' | 'sin'>('Todos');
  const [filterChannel, setFilterChannel] = useState<string>('Todos');
  const [filterOrigin, setFilterOrigin] = useState<string>('Todos');
  const [filterProduct, setFilterProduct] = useState<string>('Todos');
  const [showTestOrders, setShowTestOrders] = useState<boolean>(true);
  const [periodStart, setPeriodStart] = useState<string | null>(null);
  const [periodEnd, setPeriodEnd] = useState<string | null>(null);
  const [periodAnchorMonth, setPeriodAnchorMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  // Popovers & Menus
  const [activePopover, setActivePopover] = useState<
    | null
    | 'period'
    | 'newOrder'
    | 'estado'
    | 'pago'
    | 'envio'
    | 'rastreo'
    | 'canal'
    | 'origen'
    | 'productos'
    | 'exportar'
    | 'boardFilters'
    | 'bulkMove'
  >(null);
  const [popoverAnchorEl, setPopoverAnchorEl] = useState<HTMLElement | null>(null);
  const toggleAnchoredPopover = (
    key: NonNullable<typeof activePopover>,
    el: HTMLElement
  ) => {
    setPopoverAnchorEl(el);
    setActivePopover((p) => (p === key ? null : key));
  };
  const [rowMenu, setRowMenu] = useState<{
    kind: 'payment' | 'partial' | 'carrier' | 'stage';
    orderId: string;
    rect: { top: number; bottom: number; left: number; right: number; width: number };
  } | null>(null);
  const [partialPendingInput, setPartialPendingInput] = useState('');
  const [isSavingPartial, setIsSavingPartial] = useState(false);

  // Kanban column sorting / dragging
  const [boardColSortMap, setBoardColSortMap] = useState<
    Record<string, 'recent' | 'oldest' | 'highest' | 'lowest'>
  >({});
  const [boardColMenuId, setBoardColMenuId] = useState<string | null>(null);
  const [boardColAnchorEl, setBoardColAnchorEl] = useState<HTMLElement | null>(null);
  const [draggedOrderId, setDraggedOrderId] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);

  // Selection
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [mobileSelectionMode, setMobileSelectionMode] = useState(false);

  // Mobile UI state
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [mobileFilterSheetOpen, setMobileFilterSheetOpen] = useState(false);
  const [mobileMoreSheetOpen, setMobileMoreSheetOpen] = useState(false);
  const [mobileNewSheetOpen, setMobileNewSheetOpen] = useState(false);
  const [mobileBulkSheetOpen, setMobileBulkSheetOpen] = useState(false);
  const [mobileCarrierOrderId, setMobileCarrierOrderId] = useState<string | null>(null);

  // Modals / Drawers
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  useEffect(() => {
    if (!focusOrderId) return;
    if (initialTableTab) setTableTab(initialTableTab);
    setViewMode('table');
    setSelectedOrderId(focusOrderId);
    onClearFocusOrder?.();
  }, [focusOrderId, initialTableTab, onClearFocusOrder]);
  const [manualModalState, setManualModalState] = useState<{
    open: boolean;
    preset: 'manual' | 'caja';
  }>({ open: false, preset: 'manual' });
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [pdfExportModalState, setPdfExportModalState] = useState<{
    open: boolean;
    preselectedIds?: string[];
    defaultFormat?: 'dispatch' | 'picking';
  }>({ open: false });
  const [rejectModalState, setRejectModalState] = useState<{
    open: boolean;
    orders: Order[];
    onDone?: () => void;
  }>({ open: false, orders: [] });
  const [isRejecting, setIsRejecting] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('[data-orders-portal="true"], [data-popover-portal="true"]')) return;
      if (rootRef.current && !rootRef.current.contains(target as Node)) {
        setActivePopover(null);
        setBoardColMenuId(null);
      }
      setRowMenu(null);
    };
    const onScrollOrResize = () => {
      setRowMenu(null);
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, []);

  // Reset stage subfilter when switching table tabs
  useEffect(() => {
    setFilterStage('Todos');
    setSelectedIds([]);
  }, [tableTab]);

  const selectedOrder = useMemo(
    () => (selectedOrderId ? orders.find((o) => o.id === selectedOrderId) || null : null),
    [orders, selectedOrderId]
  );

  // Distinct options from existing orders + standard catalog lists
  const distinctCarriers = useMemo(() => {
    const set = new Set<string>();
    orders.forEach((o) => {
      const c = getEffectiveCarrier(o);
      // 'Otro' ya se agrega como opción fija en los filtros/selectores: evitar duplicarlo.
      if (c && c.trim().toLowerCase() !== 'otro') set.add(c);
    });
    return Array.from(set);
  }, [orders]);

  const shippingOptions = useMemo(() => getMergedShippingOptions(settings), [settings]);

  const distinctProducts = useMemo(
    () => Array.from(new Set(orders.flatMap((o) => (o.items || []).map((i) => i.name)).filter(Boolean))),
    [orders]
  );

  // Common filter matching
  const matchesCommonFilters = (order: Order): boolean => {
    if (!showTestOrders && order.isTestOrder) return false;
    if (!matchesOrderSearchQuery(order, searchQuery)) return false;

    if (periodStart) {
      const ymd = toOrderYMD(order.createdAt || order.dateStr);
      if (!ymd || ymd < periodStart) return false;
      if (periodEnd && ymd > periodEnd) return false;
      if (!periodEnd && ymd !== periodStart) return false;
    }

    if (filterPayment !== 'Todos' && getEffectivePaymentCondition(order) !== filterPayment) {
      return false;
    }

    if (filterCarrier !== 'Todos') {
      const car = getEffectiveCarrier(order);
      if (filterCarrier === 'Otro') {
        if (!car) return false;
      } else if (car !== filterCarrier) {
        return false;
      }
    }

    if (filterTracking !== 'Todos') {
      const hasTrack = Boolean(order.trackingCode && order.trackingCode.trim());
      if (filterTracking === 'con' && !hasTrack) return false;
      if (filterTracking === 'sin' && hasTrack) return false;
    }

    if (filterChannel !== 'Todos' && getEffectiveChannel(order) !== filterChannel) {
      return false;
    }

    if (filterOrigin !== 'Todos' && getEffectiveOrigin(order) !== filterOrigin) {
      return false;
    }

    if (filterProduct !== 'Todos') {
      if (filterProduct === 'Sin productos') {
        if ((order.items || []).length > 0) return false;
      } else if (!(order.items || []).some((it) => it.name === filterProduct)) {
        return false;
      }
    }

    return true;
  };

  const baseFilteredOrders = useMemo(
    () => orders.filter(matchesCommonFilters),
    [
      orders,
      showTestOrders,
      searchQuery,
      periodStart,
      periodEnd,
      filterPayment,
      filterCarrier,
      filterTracking,
      filterChannel,
      filterOrigin,
      filterProduct,
    ]
  );

  const porConfirmarOrders = useMemo(
    () => baseFilteredOrders.filter((o) => getOrderMainTab(o) === 'por-confirmar'),
    [baseFilteredOrders]
  );
  const pagosPorValidarOrders = useMemo(
    () =>
      baseFilteredOrders.filter((o) => {
        const st = getEffectiveWorkflowStage(o);
        return (
          st !== 'finalizado' &&
          st !== 'cancelado' &&
          st !== 'rechazado' &&
          getEffectivePaymentCondition(o) === 'por_validar'
        );
      }),
    [baseFilteredOrders]
  );
  const enCursoOrders = useMemo(
    () => baseFilteredOrders.filter((o) => getOrderMainTab(o) === 'en-curso'),
    [baseFilteredOrders]
  );
  const terminadosOrders = useMemo(
    () => baseFilteredOrders.filter((o) => getOrderMainTab(o) === 'terminados'),
    [baseFilteredOrders]
  );

  const completadosBoardCount = useMemo(
    () => baseFilteredOrders.filter((o) => getOrderBoardTab(o) === 'completados').length,
    [baseFilteredOrders]
  );
  const canceladosBoardCount = useMemo(
    () => baseFilteredOrders.filter((o) => getOrderBoardTab(o) === 'cancelados').length,
    [baseFilteredOrders]
  );

  const tableOrders = useMemo(() => {
    const byTab =
      tableTab === 'por-confirmar'
        ? porConfirmarOrders
        : tableTab === 'pagos-por-validar'
          ? pagosPorValidarOrders
          : tableTab === 'en-curso'
            ? enCursoOrders
            : terminadosOrders;
    if (filterStage === 'Todos') return byTab;
    return byTab.filter((o) => getEffectiveWorkflowStage(o) === filterStage);
  }, [tableTab, porConfirmarOrders, pagosPorValidarOrders, enCursoOrders, terminadosOrders, filterStage]);

  const activeFiltersCount =
    (filterStage !== 'Todos' ? 1 : 0) +
    (filterPayment !== 'Todos' ? 1 : 0) +
    (filterCarrier !== 'Todos' ? 1 : 0) +
    (filterTracking !== 'Todos' ? 1 : 0) +
    (filterChannel !== 'Todos' ? 1 : 0) +
    (filterOrigin !== 'Todos' ? 1 : 0) +
    (filterProduct !== 'Todos' ? 1 : 0) +
    (periodStart ? 1 : 0);

  const clearAllFilters = () => {
    setSearchQuery('');
    setFilterStage('Todos');
    setFilterPayment('Todos');
    setFilterCarrier('Todos');
    setFilterTracking('Todos');
    setFilterChannel('Todos');
    setFilterOrigin('Todos');
    setFilterProduct('Todos');
    setPeriodStart(null);
    setPeriodEnd(null);
  };

  const isOrderFinalized = (order: Order): boolean => {
    const st = getEffectiveWorkflowStage(order);
    return st === 'finalizado' || st === 'cancelado';
  };

  const openRowMenu = (
    e: React.MouseEvent<HTMLElement>,
    kind: 'payment' | 'partial' | 'carrier' | 'stage',
    orderId: string
  ) => {
    e.stopPropagation();
    const target = orders.find((o) => o.id === orderId);
    if (target && isOrderFinalized(target)) return;
    const r = e.currentTarget.getBoundingClientRect();
    setRowMenu((prev) =>
      prev && prev.orderId === orderId && prev.kind === kind
        ? null
        : {
            kind,
            orderId,
            rect: {
              top: r.top,
              bottom: r.bottom,
              left: r.left,
              right: r.right,
              width: r.width,
            },
          }
    );
  };

  const handleStageTransition = async (order: Order, nextStage: OrderWorkflowStage) => {
    setRowMenu(null);
    if (isOrderFinalized(order)) {
      const st = getEffectiveWorkflowStage(order);
      notifyAction(
        st === 'cancelado'
          ? 'Un pedido cancelado es de solo lectura y no se puede editar.'
          : 'Un pedido finalizado es de solo vista y no se puede editar.'
      );
      return;
    }
    if (nextStage === 'rechazado') {
      setRejectModalState({ open: true, orders: [order] });
      return;
    }
    const res = await onUpdateOrderStatus(order.id, {
      workflowStage: nextStage,
      status: STAGE_META[nextStage].legacyStatus,
    });
    if (res.success) {
      notifyAction(`Estado del pedido actualizado a ${STAGE_META[nextStage].label}`);
    }
  };

  const handlePaymentConditionChange = async (
    order: Order,
    cond: OrderPaymentCondition
  ) => {
    if (isOrderFinalized(order)) {
      setRowMenu(null);
      return;
    }
    if (cond === 'parcial') {
      const existingPending =
        order.pendingPaymentAmount != null && Number(order.pendingPaymentAmount) > 0
          ? Number(order.pendingPaymentAmount).toFixed(2)
          : '';
      setPartialPendingInput(existingPending);
      setRowMenu((prev) =>
        prev
          ? { ...prev, kind: 'partial', orderId: order.id }
          : {
              kind: 'partial',
              orderId: order.id,
              rect: {
                top: window.innerHeight / 2 - 80,
                bottom: window.innerHeight / 2 - 40,
                left: window.innerWidth / 2 - 135,
                right: window.innerWidth / 2 + 135,
                width: 270,
              },
            }
      );
      return;
    }

    setRowMenu(null);
    const total = Number(order.amount || 0);
    const paidAmount = cond === 'completo' ? total : 0;
    const pendingPaymentAmount = cond === 'completo' ? 0 : +total.toFixed(2);
    const res = await onPatchOrder(order.id, {
      paymentCondition: cond,
      paidAmount,
      pendingPaymentAmount,
    });
    if (res.success) {
      notifyAction(`Pago actualizado a ${PAYMENT_CONDITION_META[cond].label}`);
    }
  };

  const handleSavePartialPayment = async (order: Order) => {
    if (isOrderFinalized(order)) {
      setRowMenu(null);
      return;
    }
    const total = Number(order.amount || 0);
    const parsedPending = Math.min(total, Math.max(0, +(Number(partialPendingInput) || 0).toFixed(2)));
    const paidAmount = Math.max(0, +(total - parsedPending).toFixed(2));
    setIsSavingPartial(true);
    try {
      const res = await onPatchOrder(order.id, {
        paymentCondition: 'parcial',
        pendingPaymentAmount: parsedPending,
        paidAmount,
      });
      if (res.success) {
        setRowMenu(null);
        notifyAction(
          `Pago parcial guardado (pendiente: ${formatMoney(parsedPending, order.currency)})`
        );
      }
    } finally {
      setIsSavingPartial(false);
    }
  };

  const handleCarrierChange = async (order: Order, carrier: string) => {
    setRowMenu(null);
    setMobileCarrierOrderId(null);
    if (isOrderFinalized(order)) return;
    const res = await onPatchOrder(order.id, {
      shippingCarrier: carrier || null,
      deliveryMethod: carrier || null,
    });
    if (res.success) {
      notifyAction(carrier ? `Envío asignado: ${carrier}` : 'Envío limpiado');
    }
  };

  const handleConfirmReject = async (reason: string, comment: string) => {
    const targets = rejectModalState.orders.filter((o) => !isOrderFinalized(o));
    if (targets.length === 0) {
      setRejectModalState({ open: false, orders: [] });
      return;
    }
    setIsRejecting(true);
    try {
      if (targets.length === 1) {
        const res = await onUpdateOrderStatus(targets[0].id, {
          workflowStage: 'rechazado',
          status: 'Rechazado',
          rejectionReason: reason,
          rejectionComment: comment || undefined,
        });
        if (res.success) {
          notifyAction(`Pedido #${getOrderDisplayNumber(targets[0])} rechazado`);
          rejectModalState.onDone?.();
          setRejectModalState({ open: false, orders: [] });
        }
      } else {
        const res = await onBulkUpdateOrderStatus(
          targets.map((t) => t.id),
          {
            workflowStage: 'rechazado',
            status: 'Rechazado',
            rejectionReason: reason,
            rejectionComment: comment || undefined,
          }
        );
        if (res.success) {
          notifyAction(`${targets.length} pedidos rechazados`);
          setSelectedIds([]);
          setMobileSelectionMode(false);
          rejectModalState.onDone?.();
          setRejectModalState({ open: false, orders: [] });
        }
      }
    } finally {
      setIsRejecting(false);
    }
  };

  const handleBulkMoveStage = async (targetStage: OrderWorkflowStage) => {
    setActivePopover(null);
    setMobileBulkSheetOpen(false);
    const pickedOrders = orders.filter((o) => selectedIds.includes(o.id));
    if (pickedOrders.length === 0) return;
    const editableOrders = pickedOrders.filter((o) => !isOrderFinalized(o));
    if (editableOrders.length === 0) {
      notifyAction('Los pedidos finalizados o cancelados son de solo lectura y no se pueden modificar.');
      return;
    }
    if (targetStage === 'rechazado') {
      setRejectModalState({ open: true, orders: editableOrders });
      return;
    }
    const res = await onBulkUpdateOrderStatus(
      editableOrders.map((o) => o.id),
      {
        workflowStage: targetStage,
        status: STAGE_META[targetStage].legacyStatus,
      }
    );
    if (res.success) {
      const skippedCount = pickedOrders.length - editableOrders.length;
      notifyAction(
        skippedCount > 0
          ? `${editableOrders.length} movidos a ${STAGE_META[targetStage].label} (${skippedCount} omitidos)`
          : `${editableOrders.length} pedidos movidos a ${STAGE_META[targetStage].label}`
      );
      setSelectedIds([]);
      setMobileSelectionMode(false);
    }
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const allTableSelected =
    tableOrders.length > 0 && tableOrders.every((o) => selectedIds.includes(o.id));

  const toggleSelectAllTable = () => {
    const visibleIds = new Set(tableOrders.map((o) => o.id));
    if (allTableSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...tableOrders.map((o) => o.id)])));
    }
  };

  useEffect(() => {
    const allowedSet = new Set(
      (viewMode === 'table' ? tableOrders : baseFilteredOrders).map((o) => o.id)
    );
    setSelectedIds((prev) => {
      const next = prev.filter((id) => allowedSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [viewMode, tableOrders, baseFilteredOrders]);

  // Board columns per tab
  const boardColumnsForTab: OrderWorkflowStage[] =
    boardTab === 'por-confirmar'
      ? ['en_validacion']
      : boardTab === 'en-curso'
        ? ['en_preparacion', 'listo_para_envio', 'enviado']
        : boardTab === 'completados'
          ? ['entregado', 'finalizado']
          : ['rechazado', 'cancelado'];

  const sortColumnOrders = (colId: string, list: Order[]): Order[] => {
    const mode = boardColSortMap[colId] || 'recent';
    const copy = [...list];
    if (mode === 'highest') return copy.sort((a, b) => Number(b.amount) - Number(a.amount));
    if (mode === 'lowest') return copy.sort((a, b) => Number(a.amount) - Number(b.amount));
    if (mode === 'oldest') {
      return copy.sort(
        (a, b) =>
          new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
      );
    }
    return copy.sort(
      (a, b) =>
        new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
  };

  const tabStageFilterOptions: OrderWorkflowStage[] =
    tableTab === 'por-confirmar'
      ? ['en_validacion']
      : tableTab === 'pagos-por-validar'
        ? ['en_validacion', 'en_preparacion', 'listo_para_envio', 'enviado', 'entregado']
        : tableTab === 'en-curso'
          ? ['en_preparacion', 'listo_para_envio', 'enviado']
          : ['entregado', 'finalizado', 'rechazado', 'cancelado'];

  const periodLabel = periodStart
    ? periodEnd && periodEnd !== periodStart
      ? `${periodStart.slice(5)} → ${periodEnd.slice(5)}`
      : periodStart
    : 'Período';

  const orderColumns = useMemo<LidiniSortableColumnDef<Order>[]>(
    () => [
      {
        id: 'select',
        enableSorting: false,
        header: () => (
          <Checkbox
            checked={allTableSelected}
            onCheckedChange={toggleSelectAllTable}
            aria-label="Seleccionar todos los pedidos"
          />
        ),
        cell: ({ row }) => {
          const order = row.original;
          return (
            <div onClick={(e) => e.stopPropagation()} className="flex items-center">
              <Checkbox
                checked={selectedIds.includes(order.id)}
                onCheckedChange={() => toggleSelectId(order.id)}
                aria-label={`Seleccionar pedido #${getOrderDisplayNumber(order)}`}
              />
            </div>
          );
        },
      },
      {
        id: 'id',
        accessorFn: (row) => String(getOrderDisplayNumber(row)),
        header: 'ID',
        cell: ({ row }) => {
          const order = row.original;
          return (
            <>
              <div className="text-sm font-bold text-slate-900 tabular-nums">
                #{getOrderDisplayNumber(order)}
              </div>
              {order.isTestOrder && (
                <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-700">
                  Prueba
                </span>
              )}
            </>
          );
        },
      },
      {
        id: 'customer',
        accessorFn: (row) => (row.customerName || row.customerPhone || '').toLowerCase(),
        header: 'Cliente',
        cell: ({ row }) => {
          const order = row.original;
          return (
            <>
              {order.customerName && (
                <div className="text-xs font-bold text-slate-900 truncate max-w-[160px]">
                  {order.customerName}
                </div>
              )}
              {order.customerPhone && (
                <div className="text-xs text-slate-500 tabular-nums">
                  {order.customerPhone}
                </div>
              )}
              <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-semibold">
                {getEffectiveChannel(order)}
              </span>
            </>
          );
        },
      },
      {
        id: 'date',
        accessorFn: (row) => new Date(row.createdAt || row.dateStr || 0).getTime(),
        header: 'Fecha',
        cell: ({ row }) => (
          <span className="text-xs font-medium text-slate-700 whitespace-nowrap tabular-nums">
            {formatOrderDateShort(row.original)}
          </span>
        ),
      },
      {
        id: 'products',
        accessorFn: (row) => getOrderUnitsCount(row),
        header: 'Productos',
        cell: ({ row }) => {
          const order = row.original;
          const units = getOrderUnitsCount(order);
          const thumb = getPrimaryItemImage(order, products);
          return (
            <div className="flex items-center gap-2.5">
              {thumb ? (
                <img
                  src={thumb}
                  alt=""
                  className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                  <IoCubeOutline className="w-4 h-4" />
                </div>
              )}
              <span className="text-xs text-slate-600 tabular-nums">
                {units} {units === 1 ? 'unidad' : 'unidades'}
              </span>
            </div>
          );
        },
      },
      {
        id: 'amount',
        accessorFn: (row) => Number(row.amount || 0),
        header: 'Total',
        cell: ({ row }) => (
          <span className="text-sm font-bold text-slate-900 whitespace-nowrap tabular-nums">
            {formatMoney(row.original.amount, row.original.currency)}
          </span>
        ),
      },
      {
        id: 'payment',
        accessorFn: (row) => getEffectivePaymentCondition(row),
        header: 'Pago',
        cell: ({ row }) => {
          const order = row.original;
          const stage = getEffectiveWorkflowStage(order);
          const orderIsFinalized = stage === 'finalizado' || stage === 'cancelado';
          const pCond = getEffectivePaymentCondition(order);
          const pMeta = PAYMENT_CONDITION_META[pCond];
          return (
            <div onClick={orderIsFinalized ? undefined : (e) => e.stopPropagation()}>
              {orderIsFinalized ? (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold cursor-default ${pMeta.badgeClass}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${pMeta.dotClass}`} />
                  <span>{pMeta.label}</span>
                </span>
              ) : (
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => openRowMenu(e, 'payment', order.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold cursor-pointer ${pMeta.badgeClass}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${pMeta.dotClass}`} />
                  <span>{pMeta.label}</span>
                  <IoChevronDownOutline className="w-3 h-3 opacity-70" />
                </button>
              )}
              {pCond === 'parcial' && Number(order.pendingPaymentAmount || 0) > 0 && (
                <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                  Falta {formatMoney(order.pendingPaymentAmount, order.currency)}
                </div>
              )}
            </div>
          );
        },
      },
      {
        id: 'carrier',
        accessorFn: (row) => getEffectiveCarrier(row) || '',
        header: 'Envío',
        cell: ({ row }) => {
          const order = row.original;
          const stage = getEffectiveWorkflowStage(order);
          const orderIsFinalized = stage === 'finalizado' || stage === 'cancelado';
          const carrier = getEffectiveCarrier(order);
          return (
            <div onClick={orderIsFinalized ? undefined : (e) => e.stopPropagation()}>
              {orderIsFinalized ? (
                <span className="text-xs font-semibold text-slate-500 cursor-default">
                  {carrier || 'Sin envío'}
                </span>
              ) : (
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => openRowMenu(e, 'carrier', order.id)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-[#164e43] cursor-pointer"
                >
                  <span>{carrier || 'Elegir envío'}</span>
                  <IoChevronDownOutline className="w-3 h-3 text-slate-400" />
                </button>
              )}
              {order.trackingCode && (
                <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                  Guía: {order.trackingCode}
                </div>
              )}
            </div>
          );
        },
      },
      {
        id: 'stage',
        accessorFn: (row) => getEffectiveWorkflowStage(row),
        header: () => <span className="ml-auto">Estado</span>,
        cell: ({ row }) => {
          const order = row.original;
          const stage = getEffectiveWorkflowStage(order);
          const orderIsFinalized = stage === 'finalizado' || stage === 'cancelado';
          const sMeta = STAGE_META[stage];
          return (
            <div onClick={orderIsFinalized ? undefined : (e) => e.stopPropagation()}>
              {orderIsFinalized ? (
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold cursor-default ${sMeta.badgeClass}`}
                >
                  <StageIcon stage={stage} className="w-3.5 h-3.5" />
                  <span>{sMeta.label}</span>
                </span>
              ) : (
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => openRowMenu(e, 'stage', order.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90 ${sMeta.badgeClass}`}
                >
                  <StageIcon stage={stage} className="w-3.5 h-3.5" />
                  <span>{sMeta.label}</span>
                  <IoChevronDownOutline className="w-3 h-3 opacity-70" />
                </button>
              )}
            </div>
          );
        },
      },
    ],
    [allTableSelected, products, selectedIds, toggleSelectAllTable]
  );

  const ordersTable = useTable({
    features: lidiniSortableTableFeatures,
    data: tableOrders,
    columns: orderColumns,
    getRowId: (row) => row.id,
    initialState: { sorting: [] },
  });

  return (
    <div ref={rootRef} className="w-full flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* =====================================================================
          DESKTOP VIEW (md:flex)
         ===================================================================== */}
      <div className="hidden md:flex flex-col gap-3.5 flex-1 min-h-0 overflow-hidden">
        {/* Top Toolbar */}
        <div className="flex items-center justify-between gap-3 flex-wrap shrink-0 relative z-30">
          <div className="flex items-center gap-2.5 flex-1 min-w-[260px] max-w-xl">
            <div className="relative flex-1">
              <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar pedidos..."
                className="w-full h-10 pl-10 pr-8 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#164e43]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Period Picker */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={(e) => toggleAnchoredPopover('period', e.currentTarget)}
                className={`inline-flex items-center gap-2 h-10 px-3.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  periodStart
                    ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                    : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                }`}
              >
                <IoCalendarOutline className="w-4 h-4 shrink-0" />
                <span className="tabular-nums">{periodLabel}</span>
              </button>

              <AnchoredPopover
                open={activePopover === 'period'}
                anchorEl={popoverAnchorEl}
                onClose={() => setActivePopover(null)}
                placement="bottom-start"
                zIndex={130}
                className="w-[min(540px,calc(100vw-1.25rem))] bg-white rounded-2xl border border-slate-200 shadow-xl p-4"
              >
                <div className="flex items-center justify-between mb-3">
                  <button
                    type="button"
                    onClick={() =>
                      setPeriodAnchorMonth(
                        (d) => new Date(d.getFullYear(), d.getMonth() - 1, 1)
                      )
                    }
                    className="w-7 h-7 rounded-lg hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                  >
                    <IoChevronBackOutline className="w-4 h-4" />
                  </button>
                  <div className="text-xs font-bold text-slate-800">
                    Selecciona fecha o rango
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setPeriodAnchorMonth(
                        (d) => new Date(d.getFullYear(), d.getMonth() + 1, 1)
                      )
                    }
                    className="w-7 h-7 rounded-lg hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                  >
                    <IoChevronForwardOutline className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {[0, 1].map((offset) => {
                    const mDate = new Date(
                      periodAnchorMonth.getFullYear(),
                      periodAnchorMonth.getMonth() + offset,
                      1
                    );
                    const cells = buildMonthGrid(mDate);
                    return (
                      <div key={offset}>
                        <div className="text-center text-xs font-bold text-slate-800 mb-2">
                          {MONTH_NAMES_ES[mDate.getMonth()]} {mDate.getFullYear()}
                        </div>
                        <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-slate-400 mb-1">
                          {WEEK_DAYS_ES.map((wd) => (
                            <div key={wd}>{wd}</div>
                          ))}
                        </div>
                        <div className="grid grid-cols-7 gap-1">
                          {cells.map((ymd, idx) => {
                            if (!ymd) return <div key={idx} className="h-7" />;
                            const isStart = periodStart === ymd;
                            const isEnd = periodEnd === ymd;
                            const inRange =
                              periodStart &&
                              periodEnd &&
                              ymd > periodStart &&
                              ymd < periodEnd;
                            return (
                              <button
                                key={ymd}
                                type="button"
                                onClick={() => {
                                  if (!periodStart || (periodStart && periodEnd)) {
                                    setPeriodStart(ymd);
                                    setPeriodEnd(null);
                                  } else if (ymd < periodStart) {
                                    setPeriodEnd(periodStart);
                                    setPeriodStart(ymd);
                                  } else {
                                    setPeriodEnd(ymd);
                                  }
                                }}
                                className={`h-7 rounded-lg text-xs tabular-nums cursor-pointer transition-colors ${
                                  isStart || isEnd
                                    ? 'bg-[#164e43] text-white font-bold'
                                    : inRange
                                      ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                                      : 'hover:bg-slate-100 text-slate-700'
                                }`}
                              >
                                {Number(ymd.slice(8))}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between pt-3 mt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setPeriodStart(null);
                      setPeriodEnd(null);
                      setActivePopover(null);
                    }}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Limpiar
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivePopover(null)}
                    className="px-3.5 py-1.5 rounded-lg bg-[#164e43] text-white text-xs font-bold cursor-pointer"
                  >
                    Aplicar
                  </button>
                </div>
              </AnchoredPopover>
            </div>
          </div>

          {/* Right Toolbar Actions */}
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <div className="inline-flex items-center p-1 rounded-xl border border-slate-200 bg-white gap-1 shrink-0">
              <a
                href={pathFromState({
                  tab: 'inicio',
                  subtab: 'pedidos',
                  ordersView: 'table',
                  ordersTab: tableTab,
                })}
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  setViewMode('table');
                }}
                title="Vista de tabla"
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-[#ecfdf5] text-[#164e43]'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <IoTableRowsOutline className="w-4 h-4" />
              </a>
              <a
                href={pathFromState({
                  tab: 'inicio',
                  subtab: 'pedidos',
                  ordersView: 'board',
                  ordersBoardTab: boardTab,
                })}
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  setViewMode('board');
                }}
                title="Vista de tablero"
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                  viewMode === 'board'
                    ? 'bg-[#ecfdf5] text-[#164e43]'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <IoViewColumnsOutline className="w-4 h-4" />
              </a>
            </div>

            <div className="relative shrink-0">
              <button
                type="button"
                onClick={(e) => toggleAnchoredPopover('newOrder', e.currentTarget)}
                className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <IoAddOutline className="w-4 h-4 shrink-0" />
                <span>Nuevo pedido</span>
                <IoChevronDownOutline className="w-3.5 h-3.5 shrink-0" />
              </button>

              <AnchoredPopover
                open={activePopover === 'newOrder'}
                anchorEl={popoverAnchorEl}
                onClose={() => setActivePopover(null)}
                placement="bottom-end"
                zIndex={130}
                className="w-52 bg-white rounded-2xl border border-slate-200 shadow-xl py-1.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    setManualModalState({ open: true, preset: 'manual' });
                  }}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                >
                  <IoAddOutline className="w-4 h-4 text-[#164e43] shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-slate-900">Pedido manual</div>
                    <div className="text-[11px] text-slate-500">WhatsApp, web o teléfono</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    if (onOpenCaja) {
                      onOpenCaja();
                    } else {
                      setManualModalState({ open: true, preset: 'caja' });
                    }
                  }}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                >
                  <MenuCajaIcon className="w-4 h-4 text-[#164e43] shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-slate-900">Caja / Tienda física</div>
                    <div className="text-[11px] text-slate-500">Venta presencial directa</div>
                  </div>
                </button>
              </AnchoredPopover>
            </div>
          </div>
        </div>

        {/* Stage Tabs Bar (Table vs Board) */}
        <div className="flex items-end justify-between border-b border-slate-200 gap-3 shrink-0 relative z-20 flex-wrap">
          {viewMode === 'table' ? (
            <div className="min-w-0 max-w-full overflow-x-auto no-scrollbar">
              <div className="flex items-center gap-4 lg:gap-6 -mb-px min-w-max">
                {(
                  [
                    { id: 'por-confirmar', label: 'Por confirmar', count: porConfirmarOrders.length },
                    { id: 'en-curso', label: 'En curso', count: enCursoOrders.length },
                    { id: 'terminados', label: 'Terminados', count: null },
                  ] as const
                ).map((tab) => {
                  const active = tableTab === tab.id;
                  const href = pathFromState({
                    tab: 'inicio',
                    subtab: 'pedidos',
                    ordersView: 'table',
                    ordersTab: tab.id,
                  });
                  return (
                    <a
                      key={tab.id}
                      href={href}
                      onClick={(e) => {
                        if (!isPlainLeftClick(e)) return;
                        e.preventDefault();
                        setTableTab(tab.id);
                      }}
                      className={`pb-3 text-sm font-bold border-b-2 transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'border-[#164e43] text-slate-900'
                          : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <span>{tab.label}</span>
                      {tab.count !== null && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-bold tabular-nums ${
                            active
                              ? 'bg-[#ecfdf5] text-[#164e43]'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {tab.count}
                        </span>
                      )}
                    </a>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="min-w-0 max-w-full overflow-x-auto no-scrollbar">
              <div className="flex items-center gap-4 lg:gap-6 -mb-px min-w-max">
                {(
                  [
                    { id: 'por-confirmar', label: 'Por confirmar', count: porConfirmarOrders.length },
                    { id: 'en-curso', label: 'En curso', count: enCursoOrders.length },
                    { id: 'completados', label: 'Completados', count: completadosBoardCount },
                    { id: 'cancelados', label: 'Cancelados', count: canceladosBoardCount },
                  ] as const
                ).map((tab) => {
                  const active = boardTab === tab.id;
                  const href = pathFromState({
                    tab: 'inicio',
                    subtab: 'pedidos',
                    ordersView: 'board',
                    ordersBoardTab: tab.id,
                  });
                  return (
                    <a
                      key={tab.id}
                      href={href}
                      onClick={(e) => {
                        if (!isPlainLeftClick(e)) return;
                        e.preventDefault();
                        setBoardTab(tab.id);
                      }}
                      className={`pb-3 text-sm font-bold border-b-2 transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'border-[#164e43] text-slate-900'
                          : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-bold tabular-nums ${
                          active
                            ? 'bg-[#ecfdf5] text-[#164e43]'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </a>
                  );
                })}
              </div>
            </div>
          )}

          {(viewMode === 'board' ||
            porConfirmarOrders.length > 0 ||
            (viewMode === 'table' &&
              (pagosPorValidarOrders.length > 0 || tableTab === 'pagos-por-validar'))) && (
            <div className="flex items-center gap-2 pb-2 shrink-0 flex-wrap">
              {viewMode === 'table' &&
                (pagosPorValidarOrders.length > 0 || tableTab === 'pagos-por-validar') && (
                  <button
                    type="button"
                    onClick={() =>
                      setTableTab(
                        tableTab === 'pagos-por-validar' ? 'por-confirmar' : 'pagos-por-validar'
                      )
                    }
                    className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer shrink-0 tabular-nums whitespace-nowrap ${
                      tableTab === 'pagos-por-validar'
                        ? 'bg-amber-600 border-amber-600 text-white shadow-2xs'
                        : 'bg-amber-50 border-amber-200/90 text-amber-800 hover:bg-amber-100/80'
                    }`}
                  >
                    <IoReceiptOutline className="w-3.5 h-3.5 shrink-0" />
                    <span>Pagos por validar</span>
                    <span
                      className={`min-w-[18px] h-[18px] px-1.5 rounded-full text-[11px] font-bold inline-flex items-center justify-center ${
                        tableTab === 'pagos-por-validar'
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-200/80 text-amber-900'
                      }`}
                    >
                      {pagosPorValidarOrders.length}
                    </span>
                    {tableTab === 'pagos-por-validar' && (
                      <IoCloseOutline className="w-3.5 h-3.5 ml-0.5 opacity-90 shrink-0" />
                    )}
                  </button>
                )}
              {viewMode === 'board' && (
                <>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={(e) => toggleAnchoredPopover('boardFilters', e.currentTarget)}
                      className={`inline-flex items-center gap-2 h-8 px-3 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap ${
                        activeFiltersCount > 0
                          ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                          : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <IoFunnelOutline className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Filtros{activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ''}
                      </span>
                    </button>

                    <AnchoredPopover
                      open={activePopover === 'boardFilters'}
                      anchorEl={popoverAnchorEl}
                      onClose={() => setActivePopover(null)}
                      placement="bottom-end"
                      zIndex={130}
                      className="w-[min(18rem,calc(100vw-1.25rem))] bg-white rounded-2xl border border-slate-200 shadow-xl p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900">
                          Filtros del tablero
                        </span>
                        <button
                          type="button"
                          onClick={clearAllFilters}
                          className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          Limpiar
                        </button>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Condición de pago
                        </label>
                        <select
                          value={filterPayment}
                          onChange={(e) => setFilterPayment(e.target.value as any)}
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                        >
                          <option value="Todos">Todos</option>
                          {(Object.keys(PAYMENT_CONDITION_META) as OrderPaymentCondition[]).map(
                            (pk) => (
                              <option key={pk} value={pk}>
                                {PAYMENT_CONDITION_META[pk].label}
                              </option>
                            )
                          )}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Canal de venta
                        </label>
                        <select
                          value={filterChannel}
                          onChange={(e) => setFilterChannel(e.target.value)}
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                        >
                          <option value="Todos">Todos</option>
                          {SALES_CHANNELS.map((ch) => (
                            <option key={ch} value={ch}>
                              {ch}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Envío
                        </label>
                        <select
                          value={filterCarrier}
                          onChange={(e) => setFilterCarrier(e.target.value)}
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                        >
                          <option value="Todos">Todos</option>
                          {distinctCarriers.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                          <option value="Otro">Otro</option>
                        </select>
                      </div>
                      <label className="flex items-center justify-between pt-1 cursor-pointer">
                        <span className="text-xs font-medium text-slate-700">
                          Mostrar pedidos de prueba
                        </span>
                        <input
                          type="checkbox"
                          checked={showTestOrders}
                          onChange={(e) => setShowTestOrders(e.target.checked)}
                          className="w-4 h-4 accent-[#164e43]"
                        />
                      </label>
                    </AnchoredPopover>
                  </div>

                  <button
                    type="button"
                    onClick={() => void exportOrdersToExcel(baseFilteredOrders, settings)}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                  >
                    <IoDownloadOutline className="w-3.5 h-3.5 shrink-0" />
                    <span>Excel</span>
                  </button>
                </>
              )}

              {porConfirmarOrders.length > 0 && (
                <button
                  type="button"
                  onClick={() => setReviewModalOpen(true)}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-bold transition-colors cursor-pointer shrink-0 tabular-nums whitespace-nowrap"
                >
                  <IoCheckmarkCircle className="w-4 h-4 shrink-0" />
                  <span>
                    Revisar {porConfirmarOrders.length}{' '}
                    {porConfirmarOrders.length === 1 ? 'pedido' : 'pedidos'}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* ===================================================================
            DESKTOP TABLE MODE
           =================================================================== */}
        {viewMode === 'table' && (
          <motion.div
            key="orders-desktop-table"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="flex-1 min-h-0 flex flex-col gap-3"
          >
            {/* Filter Pills Row */}
            <div className="flex flex-wrap items-center gap-2 shrink-0 relative z-20">
              {/* Estado del pedido */}
              {tableTab === 'por-confirmar' ? (
                <div className="h-8 px-3 rounded-lg bg-slate-100 text-slate-500 text-xs font-medium inline-flex items-center">
                  Estado del pedido: Nuevo
                </div>
              ) : (
                <div className="relative">
                  <button
                    type="button"
                    onClick={(e) => toggleAnchoredPopover('estado', e.currentTarget)}
                    className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      filterStage !== 'Todos'
                        ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                        : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                    }`}
                  >
                    <span>
                      Estado del pedido
                      {filterStage !== 'Todos' ? `: ${STAGE_META[filterStage].label}` : ''}
                    </span>
                    <IoChevronDownOutline className="w-3.5 h-3.5 shrink-0" />
                  </button>
                  <AnchoredPopover
                    open={activePopover === 'estado'}
                    anchorEl={popoverAnchorEl}
                    onClose={() => setActivePopover(null)}
                    placement="bottom-start"
                    zIndex={130}
                    className="w-52 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setFilterStage('Todos');
                        setActivePopover(null);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                    >
                      <IoCheckmarkOutline
                        className={`w-3.5 h-3.5 ${
                          filterStage === 'Todos' ? 'text-[#164e43]' : 'opacity-0'
                        }`}
                      />
                      <span>Todos</span>
                    </button>
                    {tabStageFilterOptions.map((stKey) => (
                      <button
                        key={stKey}
                        type="button"
                        onClick={() => {
                          setFilterStage(stKey);
                          setActivePopover(null);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                      >
                        <IoCheckmarkOutline
                          className={`w-3.5 h-3.5 ${
                            filterStage === stKey ? 'text-[#164e43]' : 'opacity-0'
                          }`}
                        />
                        <span>{STAGE_META[stKey].label}</span>
                      </button>
                    ))}
                  </AnchoredPopover>
                </div>
              )}

              {/* Condición de pago */}
              <div className="relative">
                <button
                  type="button"
                  onClick={(e) => toggleAnchoredPopover('pago', e.currentTarget)}
                  className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    filterPayment !== 'Todos'
                      ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <span>
                    Condición de pago
                    {filterPayment !== 'Todos' ? `: ${PAYMENT_CONDITION_META[filterPayment].label}` : ''}
                  </span>
                  <IoChevronDownOutline className="w-3.5 h-3.5 shrink-0" />
                </button>
                <AnchoredPopover
                  open={activePopover === 'pago'}
                  anchorEl={popoverAnchorEl}
                  onClose={() => setActivePopover(null)}
                  placement="bottom-start"
                  zIndex={130}
                  className="w-48 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setFilterPayment('Todos');
                      setActivePopover(null);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                  >
                    <IoCheckmarkOutline
                      className={`w-3.5 h-3.5 ${
                        filterPayment === 'Todos' ? 'text-[#164e43]' : 'opacity-0'
                      }`}
                    />
                    <span>Todos</span>
                  </button>
                  {(Object.keys(PAYMENT_CONDITION_META) as OrderPaymentCondition[]).map((pk) => (
                    <button
                      key={pk}
                      type="button"
                      onClick={() => {
                        setFilterPayment(pk);
                        setActivePopover(null);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                    >
                      <IoCheckmarkOutline
                        className={`w-3.5 h-3.5 ${
                          filterPayment === pk ? 'text-[#164e43]' : 'opacity-0'
                        }`}
                      />
                      <span>{PAYMENT_CONDITION_META[pk].label}</span>
                    </button>
                  ))}
                </AnchoredPopover>
              </div>

              {/* Envío */}
              <div className="relative">
                <button
                  type="button"
                  onClick={(e) => toggleAnchoredPopover('envio', e.currentTarget)}
                  className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    filterCarrier !== 'Todos'
                      ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <span>Envío{filterCarrier !== 'Todos' ? `: ${filterCarrier}` : ''}</span>
                  <IoChevronDownOutline className="w-3.5 h-3.5 shrink-0" />
                </button>
                <AnchoredPopover
                  open={activePopover === 'envio'}
                  anchorEl={popoverAnchorEl}
                  onClose={() => setActivePopover(null)}
                  placement="bottom-start"
                  zIndex={130}
                  className="w-44 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5"
                >
                  {['Todos', ...distinctCarriers, 'Otro'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        setFilterCarrier(c);
                        setActivePopover(null);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                    >
                      <IoCheckmarkOutline
                        className={`w-3.5 h-3.5 ${
                          filterCarrier === c ? 'text-[#164e43]' : 'opacity-0'
                        }`}
                      />
                      <span>{c}</span>
                    </button>
                  ))}
                </AnchoredPopover>
              </div>

              {/* Rastreo */}
              <div className="relative">
                <button
                  type="button"
                  onClick={(e) => toggleAnchoredPopover('rastreo', e.currentTarget)}
                  className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    filterTracking !== 'Todos'
                      ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <span>Rastreo</span>
                  <IoChevronDownOutline className="w-3.5 h-3.5 shrink-0" />
                </button>
                <AnchoredPopover
                  open={activePopover === 'rastreo'}
                  anchorEl={popoverAnchorEl}
                  onClose={() => setActivePopover(null)}
                  placement="bottom-start"
                  zIndex={130}
                  className="w-44 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5"
                >
                  {(
                    [
                      { id: 'Todos', label: 'Todos' },
                      { id: 'con', label: 'Con código' },
                      { id: 'sin', label: 'Sin código' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setFilterTracking(opt.id);
                        setActivePopover(null);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                    >
                      <IoCheckmarkOutline
                        className={`w-3.5 h-3.5 ${
                          filterTracking === opt.id ? 'text-[#164e43]' : 'opacity-0'
                        }`}
                      />
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </AnchoredPopover>
              </div>

              {/* Canal de venta */}
              <div className="relative">
                <button
                  type="button"
                  onClick={(e) => toggleAnchoredPopover('canal', e.currentTarget)}
                  className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    filterChannel !== 'Todos'
                      ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <span>Canal de venta{filterChannel !== 'Todos' ? `: ${filterChannel}` : ''}</span>
                  <IoChevronDownOutline className="w-3.5 h-3.5 shrink-0" />
                </button>
                <AnchoredPopover
                  open={activePopover === 'canal'}
                  anchorEl={popoverAnchorEl}
                  onClose={() => setActivePopover(null)}
                  placement="bottom-start"
                  zIndex={130}
                  className="w-44 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5"
                >
                  {['Todos', ...SALES_CHANNELS].map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => {
                        setFilterChannel(ch);
                        setActivePopover(null);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                    >
                      <IoCheckmarkOutline
                        className={`w-3.5 h-3.5 ${
                          filterChannel === ch ? 'text-[#164e43]' : 'opacity-0'
                        }`}
                      />
                      <span>{ch}</span>
                    </button>
                  ))}
                </AnchoredPopover>
              </div>

              {/* Origen del pedido */}
              <div className="relative">
                <button
                  type="button"
                  onClick={(e) => toggleAnchoredPopover('origen', e.currentTarget)}
                  className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    filterOrigin !== 'Todos'
                      ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <span>Origen del pedido</span>
                  <IoChevronDownOutline className="w-3.5 h-3.5 shrink-0" />
                </button>
                <AnchoredPopover
                  open={activePopover === 'origen'}
                  anchorEl={popoverAnchorEl}
                  onClose={() => setActivePopover(null)}
                  placement="bottom-start"
                  zIndex={130}
                  className="w-44 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5"
                >
                  {['Todos', ...ORDER_ORIGINS].map((or) => (
                    <button
                      key={or}
                      type="button"
                      onClick={() => {
                        setFilterOrigin(or);
                        setActivePopover(null);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                    >
                      <IoCheckmarkOutline
                        className={`w-3.5 h-3.5 ${
                          filterOrigin === or ? 'text-[#164e43]' : 'opacity-0'
                        }`}
                      />
                      <span>{or}</span>
                    </button>
                  ))}
                </AnchoredPopover>
              </div>

              {/* Productos del pedido */}
              <div className="relative">
                <button
                  type="button"
                  onClick={(e) => toggleAnchoredPopover('productos', e.currentTarget)}
                  className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    filterProduct !== 'Todos'
                      ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <span>Productos del pedido</span>
                  <IoChevronDownOutline className="w-3.5 h-3.5 shrink-0" />
                </button>
                <AnchoredPopover
                  open={activePopover === 'productos'}
                  anchorEl={popoverAnchorEl}
                  onClose={() => setActivePopover(null)}
                  placement="bottom-start"
                  zIndex={130}
                  className="w-56 max-h-64 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5"
                >
                  {['Todos', 'Sin productos', ...distinctProducts].map((pn) => (
                    <button
                      key={pn}
                      type="button"
                      onClick={() => {
                        setFilterProduct(pn);
                        setActivePopover(null);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                    >
                      <IoCheckmarkOutline
                        className={`w-3.5 h-3.5 shrink-0 ${
                          filterProduct === pn ? 'text-[#164e43]' : 'opacity-0'
                        }`}
                      />
                      <span className="truncate">{pn}</span>
                    </button>
                  ))}
                </AnchoredPopover>
              </div>

              {activeFiltersCount > 0 && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="h-8 px-2.5 text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                >
                  Limpiar filtros ({activeFiltersCount})
                </button>
              )}
            </div>

            {/* Test Switch + Exportar pedidos */}
            <div className="flex flex-wrap items-center justify-between gap-3 shrink-0 relative z-20">
              <div className="flex items-center gap-4 flex-wrap">
                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                  <span className="text-xs font-semibold text-slate-700">
                    Mostrar pedidos de prueba
                  </span>
                  <Switch
                    checked={showTestOrders}
                    onCheckedChange={setShowTestOrders}
                    aria-label="Mostrar pedidos de prueba"
                  />
                </label>

                <div className="relative">
                  <button
                    type="button"
                    onClick={(e) => toggleAnchoredPopover('exportar', e.currentTarget)}
                    className="inline-flex items-center gap-2 h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer whitespace-nowrap"
                  >
                    <IoDownloadOutline className="w-4 h-4 shrink-0" />
                    <span>Exportar pedidos</span>
                    <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </button>

                  <AnchoredPopover
                    open={activePopover === 'exportar'}
                    anchorEl={popoverAnchorEl}
                    onClose={() => setActivePopover(null)}
                    placement="bottom-start"
                    zIndex={130}
                    className="w-52 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActivePopover(null);
                        void exportOrdersToExcel(tableOrders, settings);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Exportar Excel (.xlsx)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActivePopover(null);
                        exportOrdersToCsv(tableOrders, settings);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Exportar CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActivePopover(null);
                        setPdfExportModalState({
                          open: true,
                          preselectedIds: selectedIds.length > 0 ? selectedIds : undefined,
                        });
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Pedidos en PDF...
                    </button>
                  </AnchoredPopover>
                </div>
              </div>

              {/* Bulk Selection Bar */}
              {selectedIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl bg-[#ecfdf5] border border-emerald-200">
                  <span className="text-xs font-bold text-[#164e43] tabular-nums">
                    {selectedIds.length} seleccionado(s)
                  </span>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={(e) => toggleAnchoredPopover('bulkMove', e.currentTarget)}
                      className="px-2.5 py-1 rounded-lg bg-[#164e43] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <span>Mover a</span>
                      <IoChevronDownOutline className="w-3 h-3 shrink-0" />
                    </button>
                    <AnchoredPopover
                      open={activePopover === 'bulkMove'}
                      anchorEl={popoverAnchorEl}
                      onClose={() => setActivePopover(null)}
                      placement="bottom-end"
                      zIndex={130}
                      className="w-48 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5"
                    >
                      {WORKFLOW_STAGE_ORDER.map((stKey) => (
                        <button
                          key={stKey}
                          type="button"
                          onClick={() => void handleBulkMoveStage(stKey)}
                          className="w-full px-3 py-2 text-left text-xs hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                        >
                          <span className={`w-2 h-2 rounded-full ${STAGE_META[stKey].dotClass}`} />
                          <span className="font-medium text-slate-800">
                            {STAGE_META[stKey].label}
                          </span>
                        </button>
                      ))}
                    </AnchoredPopover>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      void downloadOrdersDispatchPdf(
                        orders.filter((o) => selectedIds.includes(o.id)),
                        settings
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-xs font-semibold text-[#164e43] hover:bg-emerald-50 cursor-pointer whitespace-nowrap"
                  >
                    Para despachar PDF
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void downloadOrdersPickingPdf(
                        orders.filter((o) => selectedIds.includes(o.id)),
                        settings,
                        products
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-xs font-semibold text-[#164e43] hover:bg-emerald-50 cursor-pointer whitespace-nowrap"
                  >
                    Para separar PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800 px-1.5 cursor-pointer"
                  >
                    Limpiar
                  </button>
                </div>
              )}
            </div>

            {/* Table Card */}
            <div className="flex-1 min-h-0 bg-white rounded-2xl border border-slate-200 flex flex-col overflow-hidden relative z-10">
              {tableOrders.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-12 text-center space-y-2.5">
                  <div className="w-11 h-11 mx-auto rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center">
                    <IoCubeOutline className="w-6 h-6" />
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    No se encontraron resultados
                  </div>
                  <p className="text-xs text-slate-500">
                    Intenta ajustar los filtros de búsqueda.
                  </p>
                </div>
              ) : (
                <div className="flex-1 min-h-0 overflow-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="sticky top-0 z-10 bg-slate-50 shadow-[0_1px_0_0_#e2e8f0]">
                      {ordersTable.getHeaderGroups().map((headerGroup) => (
                        <tr
                          key={headerGroup.id}
                          className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500"
                        >
                          {headerGroup.headers.map((header) => {
                            const id = header.column.id;
                            const canSort = header.column.getCanSort();
                            const sorted = header.column.getIsSorted();
                            const thClass =
                              id === 'select'
                                ? 'py-3 pl-4 pr-2 w-10'
                                : id === 'stage'
                                  ? 'py-3 pl-3 pr-4 bg-slate-100 text-right w-44'
                                  : 'py-3 px-3';
                            return (
                              <th key={header.id} className={thClass}>
                                {header.isPlaceholder ? null : canSort ? (
                                  <button
                                    type="button"
                                    onClick={header.column.getToggleSortingHandler()}
                                    className={`inline-flex items-center gap-1 hover:text-slate-900 transition-colors cursor-pointer select-none ${
                                      id === 'stage' ? 'ml-auto' : ''
                                    }`}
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
                    <tbody className="divide-y divide-slate-100">
                      {ordersTable.getRowModel().rows.map((row) => {
                        const order = row.original;
                        return (
                          <tr
                            key={row.id}
                            onClick={() => setSelectedOrderId(order.id)}
                            className="hover:bg-slate-50/70 transition-colors cursor-pointer"
                          >
                            {row.getAllCells().map((cell) => {
                              const id = cell.column.id;
                              const tdClass =
                                id === 'select'
                                  ? 'py-3.5 pl-4 pr-2'
                                  : id === 'id' ||
                                      id === 'products' ||
                                      id === 'amount'
                                    ? 'py-3.5 px-3 whitespace-nowrap'
                                    : id === 'date'
                                      ? 'py-3.5 px-3 whitespace-nowrap'
                                      : id === 'payment' || id === 'carrier'
                                        ? 'py-3.5 px-3 whitespace-nowrap relative'
                                        : id === 'stage'
                                          ? 'py-3.5 pl-3 pr-4 bg-slate-50/70 text-right whitespace-nowrap relative'
                                          : 'py-3.5 px-3';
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
                </div>
              )}
            </div>
          </motion.div>
        )}

        {/* ===================================================================
            DESKTOP KANBAN BOARD MODE
           =================================================================== */}
        {viewMode === 'board' && (
          <motion.div
            key="orders-desktop-board"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="flex-1 min-h-0 flex flex-col"
          >
            {/* Columns Strip (horizontal scroll when needed, vertical scroll inside each column) */}
            <div className="flex-1 min-h-0 flex gap-4 overflow-x-auto pb-2 items-stretch relative z-10">
              {boardColumnsForTab.map((colStage) => {
                const colMeta = STAGE_META[colStage];
                const colOrders = sortColumnOrders(
                  colStage,
                  baseFilteredOrders.filter((o) => getEffectiveWorkflowStage(o) === colStage)
                );
                const isOver = dragOverColId === colStage;

                return (
                  <div
                    key={colStage}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverColId(colStage);
                    }}
                    onDragLeave={() => setDragOverColId(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverColId(null);
                      const oid = draggedOrderId || e.dataTransfer.getData('text/plain');
                      setDraggedOrderId(null);
                      const found = orders.find((o) => o.id === oid);
                      if (
                        found &&
                        !isOrderFinalized(found) &&
                        getEffectiveWorkflowStage(found) !== colStage
                      ) {
                        void handleStageTransition(found, colStage);
                      }
                    }}
                    className={`rounded-2xl border p-3.5 pb-2.5 h-full min-h-0 flex flex-col min-w-[300px] flex-1 transition-colors ${
                      isOver
                        ? 'border-[#164e43] bg-[#ecfdf5]/50'
                        : 'border-slate-200 bg-slate-50/70'
                    }`}
                  >
                    {/* Column Header (fixed at top of column) */}
                    <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold ${colMeta.badgeClass}`}
                        >
                          <StageIcon stage={colStage} className="w-3.5 h-3.5" />
                          <span>{colMeta.label}</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] font-bold text-slate-600 tabular-nums">
                          {colOrders.length}
                        </span>
                      </div>

                      <div className="relative">
                        <button
                          type="button"
                          onClick={(e) => {
                            setBoardColAnchorEl(e.currentTarget);
                            setBoardColMenuId((id) => (id === colStage ? null : colStage));
                          }}
                          className="w-7 h-7 rounded-lg hover:bg-white text-slate-500 flex items-center justify-center cursor-pointer"
                        >
                          <IoEllipsisHorizontal className="w-4 h-4" />
                        </button>
                        <AnchoredPopover
                          open={boardColMenuId === colStage}
                          anchorEl={boardColAnchorEl}
                          onClose={() => setBoardColMenuId(null)}
                          placement="bottom-end"
                          zIndex={130}
                          className="w-48 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5"
                        >
                          <div className="px-3 py-1 text-[10px] font-bold uppercase text-slate-400">
                            Ordenar por
                          </div>
                          {(
                            [
                              { id: 'recent', label: 'Más recientes' },
                              { id: 'oldest', label: 'Más antiguos' },
                              { id: 'highest', label: 'Mayor monto' },
                              { id: 'lowest', label: 'Menor monto' },
                            ] as const
                          ).map((srt) => (
                            <button
                              key={srt.id}
                              type="button"
                              onClick={() => {
                                setBoardColSortMap((prev) => ({
                                  ...prev,
                                  [colStage]: srt.id,
                                }));
                                setBoardColMenuId(null);
                              }}
                              className="w-full px-3 py-1.5 text-left text-xs hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                            >
                              <IoSwapVerticalOutline className="w-3.5 h-3.5 text-slate-400" />
                              <span>{srt.label}</span>
                            </button>
                          ))}
                        </AnchoredPopover>
                      </div>
                    </div>

                    {/* Cards (vertically scrollable inside column) */}
                    <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-2.5 pb-1">
                      {colOrders.length === 0 ? (
                        <div className="h-full min-h-[180px] flex items-center justify-center text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl bg-white/60 px-4">
                          Sin pedidos
                        </div>
                      ) : (
                        colOrders.map((order) => {
                          const pCond = getEffectivePaymentCondition(order);
                          const pMeta = PAYMENT_CONDITION_META[pCond];
                          const thumb = getPrimaryItemImage(order, products);
                          const units = getOrderUnitsCount(order);
                          const cardFinalized = isOrderFinalized(order);

                          return (
                            <div
                              key={order.id}
                              draggable={!cardFinalized}
                              onDragStart={(e) => {
                                if (cardFinalized) {
                                  e.preventDefault();
                                  return;
                                }
                                setDraggedOrderId(order.id);
                                e.dataTransfer.setData('text/plain', order.id);
                              }}
                              onClick={() => setSelectedOrderId(order.id)}
                              className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs hover:border-[#164e43]/40 transition-colors cursor-pointer space-y-2.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <div className="text-xs font-extrabold text-slate-900 tabular-nums">
                                    #{getOrderDisplayNumber(order)}
                                  </div>
                                  <div className="text-[11px] text-slate-400 tabular-nums">
                                    {formatOrderDateShort(order)} · {formatOrderTime(order)}
                                  </div>
                                </div>
                                <div className="text-sm font-extrabold text-slate-900 tabular-nums">
                                  {formatMoney(order.amount, order.currency)}
                                </div>
                              </div>

                              <div className="flex items-center gap-2.5">
                                {thumb ? (
                                  <img
                                    src={thumb}
                                    alt=""
                                    className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0"
                                  />
                                ) : (
                                  <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                                    <IoCubeOutline className="w-4 h-4" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-slate-800 truncate">
                                    {order.customerName || order.customerPhone || 'Cliente'}
                                  </div>
                                  <div className="text-[11px] text-slate-500 tabular-nums">
                                    {units} {units === 1 ? 'unidad' : 'unidades'} · {getEffectiveChannel(order)}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${pMeta.badgeClass}`}
                                >
                                  <span className={`w-1.5 h-1.5 rounded-full ${pMeta.dotClass}`} />
                                  {pMeta.label}
                                </span>
                                <span className="text-[11px] font-medium text-slate-500 truncate">
                                  {getEffectiveCarrier(order) || 'Sin envío'}
                                </span>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </div>

      {/* =====================================================================
          MOBILE VIEW (md:hidden)
         ===================================================================== */}
      <div className="md:hidden flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
        {/* Mobile Header */}
        {mobileSelectionMode ? (
          <div className="flex items-center justify-between gap-2 py-2 px-1 shrink-0">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMobileSelectionMode(false);
                  setSelectedIds([]);
                }}
                className="w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5 text-slate-700" />
              </button>
              <span className="text-base font-bold text-slate-900 tabular-nums">
                {selectedIds.length} Seleccionados
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Limpiar selección
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 pt-1 shrink-0">
            <h1 className="text-[22px] font-extrabold tracking-tight text-slate-900">
              Pedidos
            </h1>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMobileSearchOpen((v) => !v)}
                aria-label="Buscar"
                className={`w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                  mobileSearchOpen || searchQuery
                    ? 'bg-[#ecfdf5] text-[#164e43] ring-1 ring-[#164e43]/30'
                    : 'bg-[#f4f4f5] hover:bg-slate-200/80 text-slate-700'
                }`}
              >
                <IoSearchOutline className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setMobileFilterSheetOpen(true)}
                aria-label="Filtros"
                className={`relative w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                  activeFiltersCount > 0
                    ? 'bg-[#ecfdf5] text-[#164e43] ring-1 ring-[#164e43]/30'
                    : 'bg-[#f4f4f5] hover:bg-slate-200/80 text-slate-700'
                }`}
              >
                <IoOptionsOutline className="w-4 h-4" />
                {activeFiltersCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#164e43] text-white text-[10px] font-bold flex items-center justify-center">
                    {activeFiltersCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setMobileMoreSheetOpen(true)}
                aria-label="Más opciones"
                className="w-9 h-9 rounded-xl bg-[#f4f4f5] hover:bg-slate-200/80 text-slate-700 flex items-center justify-center cursor-pointer transition-colors"
              >
                <IoEllipsisHorizontal className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setMobileNewSheetOpen(true)}
                aria-label="Nuevo pedido"
                className="w-9 h-9 rounded-xl bg-[#f4f4f5] hover:bg-[#ecfdf5] text-slate-800 hover:text-[#164e43] flex items-center justify-center cursor-pointer transition-colors"
              >
                <IoAddOutline className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}

        {/* Mobile Search Input */}
        {mobileSearchOpen && (
          <div className="relative shrink-0">
            <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Busca por #ID, cliente, producto o teléfono..."
              className="w-full h-10 pl-10 pr-8 rounded-xl border border-slate-200 bg-white text-sm text-slate-900"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              >
                <IoCloseOutline className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {/* Mobile Stage Tabs */}
        <div className="flex items-center gap-5 overflow-x-auto no-scrollbar border-b border-slate-200 shrink-0">
          {(
            [
              { id: 'por-confirmar', label: 'Por confirmar', count: porConfirmarOrders.length },
              { id: 'en-curso', label: 'En curso', count: enCursoOrders.length },
              { id: 'terminados', label: 'Terminados', count: null },
            ] as const
          ).map((tab) => {
            const active = tableTab === tab.id;
            const href = pathFromState({
              tab: 'inicio',
              subtab: 'pedidos',
              ordersView: 'table',
              ordersTab: tab.id,
            });
            return (
              <a
                key={tab.id}
                href={href}
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  setTableTab(tab.id);
                }}
                className={`pb-2.5 text-[13px] font-bold border-b-2 flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#164e43] text-slate-900'
                    : 'border-transparent text-slate-500'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== null && tab.count > 0 && (
                  <span
                    className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold tabular-nums inline-flex items-center justify-center ${
                      active
                        ? 'bg-[#164e43] text-white'
                        : 'bg-slate-200/80 text-slate-700'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </a>
            );
          })}
        </div>

        {/* Mobile Conditional Quick Alert for Pagos por validar (> 0 or active) */}
        {(pagosPorValidarOrders.length > 0 || tableTab === 'pagos-por-validar') &&
          !mobileSelectionMode && (
            <button
              type="button"
              onClick={() =>
                setTableTab(
                  tableTab === 'pagos-por-validar' ? 'por-confirmar' : 'pagos-por-validar'
                )
              }
              className={`w-full py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 cursor-pointer transition-colors shrink-0 tabular-nums ${
                tableTab === 'pagos-por-validar'
                  ? 'bg-amber-600 border-amber-600 text-white'
                  : 'bg-amber-50 border-amber-200/90 text-amber-800 hover:bg-amber-100/80'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <IoReceiptOutline className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {tableTab === 'pagos-por-validar'
                    ? 'Viendo pagos por validar'
                    : 'Pagos por validar'}
                </span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0">
                <span
                  className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold inline-flex items-center justify-center ${
                    tableTab === 'pagos-por-validar'
                      ? 'bg-white/20 text-white'
                      : 'bg-amber-200/80 text-amber-900'
                  }`}
                >
                  {pagosPorValidarOrders.length}
                </span>
                {tableTab === 'pagos-por-validar' && <IoCloseOutline className="w-4 h-4" />}
              </span>
            </button>
          )}

        {/* Mobile Orders List (scrollable inside remaining viewport height) */}
        <div
          className={`flex-1 min-h-0 overflow-y-auto pr-0.5 ${
            (tableTab === 'por-confirmar' && porConfirmarOrders.length > 0 && !mobileSelectionMode) ||
            (mobileSelectionMode && selectedIds.length > 0)
              ? 'pb-36'
              : 'pb-24'
          }`}
        >
        {(() => {
          const isSearching = Boolean(searchQuery.trim());
          const listToShow = isSearching ? baseFilteredOrders : tableOrders;
          if (listToShow.length === 0) {
            return (
              <div className="py-16 text-center space-y-2">
                <div className="w-11 h-11 mx-auto rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center">
                  <IoCubeOutline className="w-6 h-6" />
                </div>
                <div className="text-sm font-bold text-slate-900">
                  {tableTab === 'por-confirmar'
                    ? 'Nada por confirmar'
                    : tableTab === 'pagos-por-validar'
                      ? 'Sin pagos por validar'
                      : 'No hay pedidos en esta sección'}
                </div>
                <p className="text-xs text-slate-500">
                  {activeFiltersCount > 0
                    ? 'Ajusta tus filtros para ver más pedidos.'
                    : 'Cuando recibas nuevos pedidos aparecerán aquí.'}
                </p>
              </div>
            );
          }

          const renderCompactMobileRow = (order: Order, showStagePill = false) => {
            const isSelected = selectedIds.includes(order.id);
            const stage = getEffectiveWorkflowStage(order);
            const sMeta = STAGE_META[stage];
            const thumb = getPrimaryItemImage(order, products);
            const units = getOrderUnitsCount(order);
            const carrier = getEffectiveCarrier(order);
            const titleLabel =
              order.customerName?.trim() ||
              order.customerPhone?.trim() ||
              `#${getOrderDisplayNumber(order)}`;

            return (
              <div
                key={order.id}
                onClick={() => {
                  if (mobileSelectionMode) {
                    toggleSelectId(order.id);
                  } else {
                    setSelectedOrderId(order.id);
                  }
                }}
                className={`px-3.5 py-3 flex items-center justify-between gap-3 cursor-pointer active:bg-slate-50 transition-colors ${
                  isSelected ? 'bg-[#ecfdf5]/75' : 'bg-white'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {mobileSelectionMode && (
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-[#164e43] border-[#164e43] text-white'
                          : 'bg-white border-slate-300'
                      }`}
                    >
                      {isSelected && <IoCheckmarkOutline className="w-3.5 h-3.5" />}
                    </span>
                  )}

                  {thumb ? (
                    <img
                      src={thumb}
                      alt=""
                      className="w-11 h-11 rounded-xl object-cover border border-slate-200/80 shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-xl bg-[#f4f4f5] flex items-center justify-center text-slate-500 shrink-0">
                      <IoCubeOutline className="w-5 h-5" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-sm font-medium text-slate-900 truncate">
                        {titleLabel}
                      </span>
                      {showStagePill && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold shrink-0 ${sMeta.badgeClass}`}
                        >
                          <StageIcon stage={stage} className="w-2.5 h-2.5" />
                          <span>{sMeta.label}</span>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5 text-xs text-slate-500 mt-0.5 tabular-nums">
                      <span>
                        {units} {units === 1 ? 'unidad' : 'unidades'}
                      </span>
                      {stage === 'finalizado' || stage === 'cancelado' ? (
                        <span className="truncate text-slate-400 font-medium">
                          {carrier || 'Sin envío'}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setMobileCarrierOrderId(order.id);
                          }}
                          className="inline-flex items-center gap-0.5 text-slate-500 hover:text-[#164e43] font-medium cursor-pointer truncate max-w-[140px]"
                        >
                          <span className="truncate">{carrier || 'Elegir envío'}</span>
                          <IoChevronDownOutline className="w-3 h-3 shrink-0 opacity-75" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right">
                    <div className="text-sm font-bold text-slate-900 tabular-nums">
                      {formatMoney(order.amount, order.currency)}
                    </div>
                    <div className="text-xs text-slate-400 tabular-nums mt-0.5">
                      {formatOrderTime(order) || formatOrderDateShort(order)}
                    </div>
                  </div>
                  <IoChevronForwardOutline className="w-4 h-4 text-slate-400 shrink-0" />
                </div>
              </div>
            );
          };

          // En curso & Terminados: grouped by workflow stage inside unified cards
          if (!isSearching && (tableTab === 'en-curso' || tableTab === 'terminados')) {
            const stageOrder: OrderWorkflowStage[] =
              tableTab === 'en-curso'
                ? ['en_preparacion', 'listo_para_envio', 'enviado']
                : ['entregado', 'finalizado', 'cancelado', 'rechazado'];

            const groups = stageOrder
              .map((stKey) => ({
                stage: stKey,
                meta: STAGE_META[stKey],
                items: listToShow.filter((o) => getEffectiveWorkflowStage(o) === stKey),
              }))
              .filter((g) => g.items.length > 0);

            return (
              <div className="space-y-4 pt-1">
                {groups.map((grp) => (
                  <div key={grp.stage} className="space-y-2">
                    <div className="flex items-center gap-2 px-0.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wider ${grp.meta.badgeClass}`}
                      >
                        <StageIcon stage={grp.stage} className="w-3 h-3" />
                        <span>{grp.meta.label}</span>
                      </span>
                      <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                        · {grp.items.length}
                      </span>
                    </div>

                    <div className="rounded-2xl border border-slate-200/90 bg-white divide-y divide-slate-100 overflow-hidden shadow-2xs">
                      {grp.items.map((ord) => renderCompactMobileRow(ord, false))}
                    </div>
                  </div>
                ))}
              </div>
            );
          }

          // Por confirmar or global mobile search results
          return (
            <div className="space-y-2.5 pt-1">
              {listToShow.map((order) => {
                const isSelected = selectedIds.includes(order.id);
                const stage = getEffectiveWorkflowStage(order);
                const sMeta = STAGE_META[stage];
                const pCond = getEffectivePaymentCondition(order);
                const pMeta = PAYMENT_CONDITION_META[pCond];
                const thumb = getPrimaryItemImage(order, products);
                const firstItem = order.items?.[0];
                const extraCount = Math.max(0, (order.items?.length || 0) - 1);
                const units = getOrderUnitsCount(order);
                const carrier = getEffectiveCarrier(order);

                return (
                  <div
                    key={order.id}
                    onClick={() => {
                      if (mobileSelectionMode) {
                        toggleSelectId(order.id);
                      } else {
                        setSelectedOrderId(order.id);
                      }
                    }}
                    className={`rounded-2xl border p-3.5 transition-colors cursor-pointer space-y-2.5 ${
                      isSelected
                        ? 'border-[#164e43] bg-[#ecfdf5]/70'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {mobileSelectionMode && (
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'bg-[#164e43] border-[#164e43] text-white'
                                : 'bg-white border-slate-300'
                            }`}
                          >
                            {isSelected && <IoCheckmarkOutline className="w-3.5 h-3.5" />}
                          </span>
                        )}

                        {thumb ? (
                          <img
                            src={thumb}
                            alt=""
                            className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-xl bg-[#f4f4f5] flex items-center justify-center text-slate-400 shrink-0">
                            <IoCubeOutline className="w-5 h-5" />
                          </div>
                        )}

                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 truncate">
                            {order.customerName?.trim() ||
                              (firstItem
                                ? `${firstItem.name}${extraCount > 0 ? ` +${extraCount} más` : ''}`
                                : `#${getOrderDisplayNumber(order)}`)}
                          </div>
                          <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                            #{getOrderDisplayNumber(order)} · {units}{' '}
                            {units === 1 ? 'unidad' : 'unidades'}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-sm font-extrabold text-slate-900 tabular-nums">
                          {formatMoney(order.amount, order.currency)}
                        </div>
                        <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                          {formatOrderTime(order) || formatOrderDateShort(order)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${sMeta.badgeClass}`}
                        >
                          <StageIcon stage={stage} className="w-3 h-3" />
                          {sMeta.label}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold ${pMeta.badgeClass}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${pMeta.dotClass}`} />
                          {pMeta.label}
                        </span>
                      </div>

                      {stage === 'finalizado' || stage === 'cancelado' ? (
                        <span className="text-[11px] font-medium text-slate-400 shrink-0">
                          {carrier || 'Sin envío'}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setMobileCarrierOrderId(order.id);
                          }}
                          className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-slate-600 hover:text-[#164e43] shrink-0"
                        >
                          <span>{carrier || 'Elegir envío'}</span>
                          <IoChevronDownOutline className="w-3 h-3 opacity-75" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}
        </div>

        {/* Mobile Floating Revisar Pedidos CTA (above bottom navigation capsule) */}
        {tableTab === 'por-confirmar' && porConfirmarOrders.length > 0 && !mobileSelectionMode && (
          <div className="fixed bottom-[84px] left-4 right-4 z-[35]">
            <button
              type="button"
              onClick={() => setReviewModalOpen(true)}
              className="w-full py-3 px-4 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-bold shadow-[0_8px_24px_rgba(15,23,42,0.22)] flex items-center justify-center gap-2 cursor-pointer tabular-nums active:scale-[0.99] transition-all"
            >
              <IoCheckmarkCircle className="w-4 h-4 shrink-0" />
              <span>
                Revisar {porConfirmarOrders.length}{' '}
                {porConfirmarOrders.length === 1 ? 'pedido' : 'pedidos'}
              </span>
            </button>
          </div>
        )}

        {/* Mobile Floating Selection Action Bar */}
        {mobileSelectionMode && selectedIds.length > 0 && (
          <div className="fixed bottom-[84px] left-4 right-4 z-50">
            <button
              type="button"
              onClick={() => setMobileBulkSheetOpen(true)}
              className="w-full py-3 px-4 rounded-2xl bg-[#164e43] text-white text-sm font-bold shadow-xl flex items-center justify-between cursor-pointer"
            >
              <span className="tabular-nums">{selectedIds.length} Seleccionados</span>
              <span>Acciones</span>
            </button>
          </div>
        )}
      </div>

      {/* =====================================================================
          MOBILE BOTTOM SHEETS
         ===================================================================== */}
      {mobileNewSheetOpen && (
        <div
          className="fixed inset-0 z-[115] bg-black/45 flex items-end md:hidden"
          onClick={() => setMobileNewSheetOpen(false)}
        >
          <div
            className="w-full max-h-[88dvh] overflow-y-auto bg-white rounded-t-3xl p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mb-1" />
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Nuevo pedido</h3>
              <button
                type="button"
                onClick={() => setMobileNewSheetOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center"
              >
                <IoCloseOutline className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileNewSheetOpen(false);
                if (onOpenCaja) {
                  onOpenCaja();
                } else {
                  setManualModalState({ open: true, preset: 'caja' });
                }
              }}
              className="w-full p-3.5 rounded-2xl border border-slate-200 flex items-center gap-3 text-left"
            >
              <div className="w-10 h-10 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center">
                <MenuCajaIcon className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900">Caja</div>
                <div className="text-xs text-slate-500">Venta en tienda física al instante</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileNewSheetOpen(false);
                setManualModalState({ open: true, preset: 'manual' });
              }}
              className="w-full p-3.5 rounded-2xl border border-slate-200 flex items-center gap-3 text-left"
            >
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                <IoAddOutline className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900">Pedido manual</div>
                <div className="text-xs text-slate-500">WhatsApp, Instagram o teléfono</div>
              </div>
            </button>
          </div>
        </div>
      )}

      {mobileMoreSheetOpen && (
        <div
          className="fixed inset-0 z-[115] bg-black/45 flex items-end md:hidden"
          onClick={() => setMobileMoreSheetOpen(false)}
        >
          <div
            className="w-full max-h-[88dvh] overflow-y-auto bg-white rounded-t-3xl p-5 space-y-2.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mb-1" />
            <div className="flex items-center justify-between pb-1">
              <h3 className="text-base font-bold text-slate-900">Opciones</h3>
              <button
                type="button"
                onClick={() => setMobileMoreSheetOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center"
              >
                <IoCloseOutline className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileMoreSheetOpen(false);
                setMobileSelectionMode(true);
                setSelectedIds([]);
              }}
              className="w-full p-3 rounded-xl border border-slate-200 flex items-center gap-3 text-sm font-semibold text-slate-800"
            >
              <IoCheckboxOutline className="w-4 h-4 text-[#164e43]" />
              <span>Seleccionar pedidos</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMoreSheetOpen(false);
                void exportOrdersToExcel(tableOrders, settings);
              }}
              className="w-full p-3 rounded-xl border border-slate-200 flex items-center gap-3 text-sm font-semibold text-slate-800"
            >
              <IoDownloadOutline className="w-4 h-4 text-[#164e43]" />
              <span>Exportar Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMoreSheetOpen(false);
                exportOrdersToCsv(tableOrders, settings);
              }}
              className="w-full p-3 rounded-xl border border-slate-200 flex items-center gap-3 text-sm font-semibold text-slate-800"
            >
              <IoDownloadOutline className="w-4 h-4 text-slate-500" />
              <span>Exportar CSV</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMoreSheetOpen(false);
                setPdfExportModalState({ open: true });
              }}
              className="w-full p-3 rounded-xl border border-slate-200 flex items-center gap-3 text-sm font-semibold text-slate-800"
            >
              <IoCubeOutline className="w-4 h-4 text-slate-500" />
              <span>Pedidos en PDF...</span>
            </button>
            <label className="w-full p-3 rounded-xl border border-slate-200 flex items-center justify-between text-sm font-semibold text-slate-800">
              <span>Mostrar pedidos de prueba</span>
              <input
                type="checkbox"
                checked={showTestOrders}
                onChange={(e) => setShowTestOrders(e.target.checked)}
                className="w-4 h-4 accent-[#164e43]"
              />
            </label>
          </div>
        </div>
      )}

      {mobileBulkSheetOpen && (
        <div
          className="fixed inset-0 z-[115] bg-black/45 flex items-end md:hidden"
          onClick={() => setMobileBulkSheetOpen(false)}
        >
          <div
            className="w-full bg-white rounded-t-3xl p-5 space-y-4 max-h-[85dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 tabular-nums">
                {selectedIds.length} Seleccionados
              </h3>
              <button
                type="button"
                onClick={() => setMobileBulkSheetOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center"
              >
                <IoCloseOutline className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase text-slate-400">DESCARGAR PDF</div>
              <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    setMobileBulkSheetOpen(false);
                    void downloadOrdersDispatchPdf(
                      orders.filter((o) => selectedIds.includes(o.id)),
                      settings
                    );
                  }}
                  className="w-full p-3.5 text-left"
                >
                  <div className="text-sm font-bold text-slate-900">Para despachar</div>
                  <div className="text-xs text-slate-500">Cliente y dirección</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileBulkSheetOpen(false);
                    void downloadOrdersPickingPdf(
                      orders.filter((o) => selectedIds.includes(o.id)),
                      settings,
                      products
                    );
                  }}
                  className="w-full p-3.5 text-left"
                >
                  <div className="text-sm font-bold text-slate-900">Para separar</div>
                  <div className="text-xs text-slate-500">Fotos de cada producto</div>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase text-slate-400">MOVER ESTADO</div>
              <div className="grid grid-cols-2 gap-2">
                {WORKFLOW_STAGE_ORDER.map((stKey) => (
                  <button
                    key={stKey}
                    type="button"
                    onClick={() => void handleBulkMoveStage(stKey)}
                    className="p-2.5 rounded-xl border border-slate-200 text-left text-xs font-semibold text-slate-800 flex items-center gap-2"
                  >
                    <span className={`w-2 h-2 rounded-full ${STAGE_META[stKey].dotClass}`} />
                    <span>{STAGE_META[stKey].label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {mobileFilterSheetOpen && (
        <div
          className="fixed inset-0 z-[115] bg-black/45 flex items-end md:hidden"
          onClick={() => setMobileFilterSheetOpen(false)}
        >
          <div
            className="w-full bg-white rounded-t-3xl p-5 space-y-4 max-h-[85dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Filtrar pedidos</h3>
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-xs font-semibold text-rose-600"
              >
                Limpiar todo
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Condición de pago
                </label>
                <select
                  value={filterPayment}
                  onChange={(e) => setFilterPayment(e.target.value as any)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm"
                >
                  <option value="Todos">Todos</option>
                  {(Object.keys(PAYMENT_CONDITION_META) as OrderPaymentCondition[]).map((pk) => (
                    <option key={pk} value={pk}>
                      {PAYMENT_CONDITION_META[pk].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Canal de venta
                </label>
                <select
                  value={filterChannel}
                  onChange={(e) => setFilterChannel(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm"
                >
                  <option value="Todos">Todos</option>
                  {SALES_CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Envío
                </label>
                <select
                  value={filterCarrier}
                  onChange={(e) => setFilterCarrier(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm"
                >
                  <option value="Todos">Todos</option>
                  {distinctCarriers.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  <option value="Otro">Otro</option>
                </select>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileFilterSheetOpen(false)}
              className="w-full py-2.5 rounded-xl bg-[#164e43] text-white text-sm font-bold"
            >
              Ver resultados
            </button>
          </div>
        </div>
      )}

      {mobileCarrierOrderId && (() => {
        const target = orders.find((o) => o.id === mobileCarrierOrderId);
        if (!target || isOrderFinalized(target)) return null;
        return (
          <div
            className="fixed inset-0 z-[115] bg-black/45 flex items-end md:hidden"
            onClick={() => setMobileCarrierOrderId(null)}
          >
            <div
              className="w-full max-h-[88dvh] overflow-y-auto bg-white rounded-t-3xl p-5 space-y-2.5"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-base font-bold text-slate-900">
                Elegir envío — #{getOrderDisplayNumber(target)}
              </h3>
              {shippingOptions.length === 0 ? (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5">
                  No hay métodos de envío activos. Configúralos en Ajustes → Envíos y plazos.
                </p>
              ) : (
                shippingOptions.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => void handleCarrierChange(target, opt)}
                    className="w-full p-3 rounded-xl border border-slate-200 text-left text-sm font-semibold text-slate-800"
                  >
                    {opt}
                  </button>
                ))
              )}
            </div>
          </div>
        );
      })()}

      {/* =====================================================================
          MODALS & DETAIL DRAWER
         ===================================================================== */}
      <OrderDetailModal
        order={selectedOrder}
        settings={settings}
        products={products}
        onClose={() => setSelectedOrderId(null)}
        onUpdateStatus={onUpdateOrderStatus}
        onPatchOrder={onPatchOrder}
        onRequestReject={(ord) => setRejectModalState({ open: true, orders: [ord] })}
        onRequestDelete={(ord) => {
          setSelectedOrderId(null);
          onRequestDeleteOrder(ord);
        }}
        onOnlinePaymentGenerated={onOnlinePaymentGenerated}
      />

      <ManualOrderModal
        open={manualModalState.open}
        initialPreset={manualModalState.preset}
        settings={settings}
        products={products}
        onClose={() => setManualModalState((s) => ({ ...s, open: false }))}
        onCreateOrder={onCreateOrder}
      />

      <ReviewOrdersModal
        open={reviewModalOpen}
        orders={porConfirmarOrders}
        products={products}
        onClose={() => setReviewModalOpen(false)}
        onAcceptOrder={async (ord) => {
          const res = await onUpdateOrderStatus(ord.id, {
            workflowStage: 'en_preparacion',
            status: 'Confirmado',
          });
          if (res.success) {
            notifyAction(`Pedido #${getOrderDisplayNumber(ord)} aceptado`);
          }
          return res.success;
        }}
        onRequestRejectOrder={(ord, onRejected) => {
          setRejectModalState({
            open: true,
            orders: [ord],
            onDone: onRejected,
          });
        }}
      />

      <OrdersExportPdfModal
        open={pdfExportModalState.open}
        orders={orders}
        preselectedIds={pdfExportModalState.preselectedIds}
        defaultFormat={pdfExportModalState.defaultFormat}
        settings={settings}
        products={products}
        onClose={() => setPdfExportModalState({ open: false })}
      />

      <RejectOrderModal
        open={rejectModalState.open}
        orders={rejectModalState.orders}
        isSubmitting={isRejecting}
        onClose={() => setRejectModalState({ open: false, orders: [] })}
        onConfirm={handleConfirmReject}
      />

      {/* =====================================================================
          PORTAL FOR TABLE ROW MENUS & PAGO PENDIENTE MODAL (NEVER CLIPPED)
         ===================================================================== */}
      {rowMenu &&
        typeof document !== 'undefined' &&
        (() => {
          const targetOrder = orders.find((o) => o.id === rowMenu.orderId);
          if (!targetOrder || isOrderFinalized(targetOrder)) return null;
          const r = rowMenu.rect;
          const vw = window.innerWidth;
          const vh = window.innerHeight;

          const computeFixedStyle = (
            width: number,
            estHeight: number,
            alignRight = false
          ): React.CSSProperties => {
            const rawLeft = alignRight ? r.right - width : r.left;
            const left = Math.min(vw - width - 10, Math.max(10, rawLeft));
            const maxHeight = Math.max(120, vh - 20);
            const clampedEst = Math.min(estHeight, maxHeight);
            const fitsBelow = r.bottom + clampedEst + 12 <= vh;
            const top = fitsBelow
              ? r.bottom + 6
              : Math.max(10, Math.min(r.top - clampedEst - 6, vh - clampedEst - 10));
            return { position: 'fixed', top, left, maxHeight, overflowY: 'auto', zIndex: 130 };
          };

          if (rowMenu.kind === 'payment') {
            return createPortal(
              <div
                data-orders-portal="true"
                style={computeFixedStyle(180, 152, false)}
                className="w-45 bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-2 space-y-1"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                {FIXED_PAYMENT_CONDITIONS.map((pk) => {
                  const meta = PAYMENT_CONDITION_META[pk];
                  const isCurrent = getEffectivePaymentCondition(targetOrder) === pk;
                  return (
                    <button
                      key={pk}
                      type="button"
                      onClick={() => void handlePaymentConditionChange(targetOrder, pk)}
                      className={`w-full px-1.5 py-1 rounded-xl text-left flex items-center cursor-pointer transition-colors ${
                        isCurrent ? 'bg-slate-100/90' : 'hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold ${meta.badgeClass}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                        <span>{meta.label}</span>
                      </span>
                    </button>
                  );
                })}
              </div>,
              document.body
            );
          }

          if (rowMenu.kind === 'partial') {
            return createPortal(
              <div
                data-orders-portal="true"
                style={computeFixedStyle(272, 168, false)}
                className="w-[272px] bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-4 space-y-3"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="text-[15px] font-bold text-slate-900">
                  Pago pendiente
                </div>
                <input
                  type="number"
                  min="0"
                  max={Number(targetOrder.amount || 0)}
                  step="0.01"
                  autoFocus
                  value={partialPendingInput}
                  onChange={(e) => setPartialPendingInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSavePartialPayment(targetOrder);
                    } else if (e.key === 'Escape') {
                      setRowMenu(null);
                    }
                  }}
                  placeholder="0.00"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#164e43]/75 focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/20 text-sm text-slate-900 placeholder:text-slate-400 tabular-nums outline-none"
                />
                <div className="flex items-center justify-end gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setRowMenu(null)}
                    disabled={isSavingPartial}
                    className="px-4 py-2 rounded-xl bg-[#f4f4f5] hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSavePartialPayment(targetOrder)}
                    disabled={isSavingPartial}
                    className="px-4 py-2 rounded-xl bg-[#18181b] hover:bg-zinc-800 disabled:opacity-60 text-white text-xs font-bold cursor-pointer transition-colors"
                  >
                    {isSavingPartial ? 'Guardando...' : 'Guardar'}
                  </button>
                </div>
              </div>,
              document.body
            );
          }

          if (rowMenu.kind === 'carrier') {
            const currCarrier = getEffectiveCarrier(targetOrder);
            return createPortal(
              <div
                data-orders-portal="true"
                style={computeFixedStyle(184, 240, false)}
                className="w-46 bg-white rounded-2xl border border-slate-200/90 shadow-2xl py-1.5"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                {shippingOptions.length === 0 ? (
                  <div className="px-3.5 py-2 text-[11px] text-amber-700 leading-snug">
                    Sin envíos activos. Configura en Ajustes → Envíos y plazos.
                  </div>
                ) : (
                  shippingOptions.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => void handleCarrierChange(targetOrder, opt)}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {opt}
                    </button>
                  ))
                )}
                {currCarrier && (
                  <button
                    type="button"
                    onClick={() => void handleCarrierChange(targetOrder, '')}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-50 border-t border-slate-100 mt-1 cursor-pointer"
                  >
                    Quitar envío
                  </button>
                )}
              </div>,
              document.body
            );
          }

          return createPortal(
            <div
              data-orders-portal="true"
              style={computeFixedStyle(240, 345, true)}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <StageStatusMenu
                currentStage={getEffectiveWorkflowStage(targetOrder)}
                onSelectStage={(stKey) => {
                  void handleStageTransition(targetOrder, stKey);
                }}
              />
            </div>,
            document.body
          );
        })()}
    </div>
  );
};

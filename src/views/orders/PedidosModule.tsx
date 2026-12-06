import React, { useEffect, useMemo, useRef, useState } from 'react';
import { flexRender, useTable } from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { es } from 'date-fns/locale';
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
import { Skeleton, TableRowsSkeleton } from '../../components/Skeleton';
import { notifyAction } from '../../components/ActionToast';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { ButtonGroup } from '../../components/ui/button-group';
import { Calendar } from '../../components/ui/calendar';
import { Checkbox } from '../../components/ui/checkbox';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '../../components/ui/input-group';
import {
  lidiniSortableTableFeatures,
  type LidiniSortableColumnDef,
} from '../../components/ui/data-table';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '../../components/ui/popover';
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
  SheetHeader,
  SheetTitle,
} from '../../components/ui/sheet';
import { Switch } from '../../components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '../../components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../components/ui/table';

import {
  isPlainLeftClick,
  type OrderRouteSection,
  pathFromState,
} from '../../routing/dashboardRoutes';
import { resolveStorePermissions } from '../../utils/rolePermissions';

interface PedidosModuleProps {
  settings: StoreSettings;
  products: Product[];
  orders: Order[];
  ordersReady?: boolean;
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
  routeOrderId?: string | null;
  routeOrderStage?: OrderWorkflowStage | null;
  routeOrderSection?: OrderRouteSection | null;
  onOrderRouteChange?: (
    params: {
      orderId?: string | null;
      orderStage?: OrderWorkflowStage | null;
      orderSection?: OrderRouteSection | null;
      ordersView?: 'table' | 'board';
      ordersTab?: OrderTableTab;
      ordersBoardTab?: OrderBoardTab;
    },
    mode?: 'push' | 'replace'
  ) => void;
  onOnlinePaymentGenerated?: (orderId: string, payment: OrderOnlinePaymentSummary) => void;
}

function parseOrderYmdDate(ymd: string | null): Date | undefined {
  if (!ymd) return undefined;
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return undefined;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function formatDateToYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

interface KanbanOrderColumnProps {
  colStage: OrderWorkflowStage;
  colOrders: Order[];
  isOver: boolean;
  boardColMenuId: OrderWorkflowStage | null;
  setBoardColMenuId: React.Dispatch<React.SetStateAction<OrderWorkflowStage | null>>;
  setBoardColSortMap: React.Dispatch<
    React.SetStateAction<Partial<Record<OrderWorkflowStage, 'recent' | 'oldest' | 'highest' | 'lowest'>>>
  >;
  draggedOrderId: string | null;
  setDraggedOrderId: React.Dispatch<React.SetStateAction<string | null>>;
  setDragOverColId: React.Dispatch<React.SetStateAction<OrderWorkflowStage | null>>;
  orders: Order[];
  products: Product[];
  isOrderFinalized: (order: Order) => boolean;
  handleStageTransition: (order: Order, nextStage: OrderWorkflowStage) => Promise<void> | void;
  onSelectOrder: (orderId: string) => void;
}

const KanbanOrderColumn: React.FC<KanbanOrderColumnProps> = React.memo(
  ({
    colStage,
    colOrders,
    isOver,
    boardColMenuId,
    setBoardColMenuId,
    setBoardColSortMap,
    draggedOrderId,
    setDraggedOrderId,
    setDragOverColId,
    orders,
    products,
    isOrderFinalized,
    handleStageTransition,
    onSelectOrder,
  }) => {
    const colMeta = STAGE_META[colStage];
    const colScrollRef = useRef<HTMLDivElement | null>(null);
    const shouldVirtualize = colOrders.length > 25;
    const colVirtualizer = useVirtualizer({
      count: shouldVirtualize ? colOrders.length : 0,
      getScrollElement: () => colScrollRef.current,
      estimateSize: () => 126,
      overscan: 6,
    });
    const virtualItems = shouldVirtualize ? colVirtualizer.getVirtualItems() : [];

    const renderKanbanCard = (
      order: Order,
      virtualMeta?: { index: number; start: number }
    ) => {
      const pCond = getEffectivePaymentCondition(order);
      const pMeta = PAYMENT_CONDITION_META[pCond];
      const thumb = getPrimaryItemImage(order, products);
      const units = getOrderUnitsCount(order);
      const cardFinalized = isOrderFinalized(order);

      const cardNode = (
        <div
          key={virtualMeta ? undefined : order.id}
          draggable={!cardFinalized}
          onDragStart={(e) => {
            if (cardFinalized) {
              e.preventDefault();
              return;
            }
            setDraggedOrderId(order.id);
            e.dataTransfer.setData('text/plain', order.id);
          }}
          onClick={() => onSelectOrder(order.id)}
          className="bg-white rounded-xl border border-slate-200 p-2.5 shadow-2xs hover:border-[#164e43]/40 transition-colors cursor-pointer space-y-2"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-extrabold text-slate-900 tabular-nums">
                #{getOrderDisplayNumber(order)}
              </div>
              <div className="text-[0.6875rem] text-slate-400 tabular-nums">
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
                loading="lazy"
                decoding="async"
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
              <div className="text-[0.6875rem] text-slate-500 tabular-nums">
                {units} {units === 1 ? 'unidad' : 'unidades'} · {getEffectiveChannel(order)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[0.6875rem] font-semibold ${pMeta.badgeClass}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${pMeta.dotClass}`} />
              {pMeta.label}
            </span>
            <span className="text-[0.6875rem] font-medium text-slate-500 truncate">
              {getEffectiveCarrier(order) || 'Sin envío'}
            </span>
          </div>
        </div>
      );

      if (!virtualMeta) return cardNode;
      return (
        <div
          key={order.id}
          data-index={virtualMeta.index}
          ref={colVirtualizer.measureElement}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            transform: `translateY(${virtualMeta.start}px)`,
          }}
          className="pb-2"
        >
          {cardNode}
        </div>
      );
    };

    return (
      <div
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
        className={`rounded-2xl border p-2.5 pb-2 h-full min-h-0 flex flex-col min-w-[18.125rem] flex-1 transition-colors ${
          isOver
            ? 'border-[#164e43] bg-[#ecfdf5]/50'
            : 'border-slate-200 bg-slate-50/70'
        }`}
      >
        {/* Column Header (fixed at top of column) */}
        <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold ${colMeta.badgeClass}`}
            >
              <StageIcon stage={colStage} className="w-3.5 h-3.5" />
              <span>{colMeta.label}</span>
            </span>
            <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[0.6875rem] font-bold text-slate-600 tabular-nums">
              {colOrders.length}
            </span>
          </div>

          <div className="relative">
            <Popover
              open={boardColMenuId === colStage}
              onOpenChange={(open) => setBoardColMenuId(open ? colStage : null)}
            >
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="w-7 h-7 rounded-lg hover:bg-white text-slate-500 flex items-center justify-center cursor-pointer"
                >
                  <IoEllipsisHorizontal className="w-4 h-4" />
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                sideOffset={6}
                className="w-48 bg-white rounded-xl border border-slate-200 shadow-xl p-0 py-1.5 z-[130]"
              >
                <div className="px-3 py-1 text-[0.625rem] font-bold uppercase text-slate-400">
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
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {/* Cards (vertically scrollable inside column) */}
        <div
          ref={colScrollRef}
          className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-2 pb-1"
        >
          {colOrders.length === 0 ? (
            <div className="h-full min-h-[11.25rem] flex items-center justify-center text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl bg-white/60 px-4">
              Sin pedidos
            </div>
          ) : shouldVirtualize && virtualItems.length > 0 ? (
            <div
              style={{
                height: `${colVirtualizer.getTotalSize()}px`,
                position: 'relative',
                width: '100%',
              }}
            >
              {virtualItems.map((vi) => {
                const order = colOrders[vi.index];
                if (!order) return null;
                return renderKanbanCard(order, { index: vi.index, start: vi.start });
              })}
            </div>
          ) : (
            (shouldVirtualize ? colOrders.slice(0, 20) : colOrders).map((order) =>
              renderKanbanCard(order)
            )
          )}
        </div>
      </div>
    );
  }
);

export const PedidosModule: React.FC<PedidosModuleProps> = ({
  settings,
  products,
  orders,
  ordersReady = true,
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
  routeOrderId,
  routeOrderStage,
  routeOrderSection,
  onOrderRouteChange,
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
  const [rowMenu, setRowMenu] = useState<{
    kind: 'payment' | 'partial' | 'carrier' | 'stage';
    orderId: string;
  } | null>(null);
  const [partialPendingInput, setPartialPendingInput] = useState('');
  const [isSavingPartial, setIsSavingPartial] = useState(false);

  // Kanban column sorting / dragging
  const [boardColSortMap, setBoardColSortMap] = useState<
    Record<string, 'recent' | 'oldest' | 'highest' | 'lowest'>
  >({});
  const [boardColMenuId, setBoardColMenuId] = useState<OrderWorkflowStage | null>(null);
  const [draggedOrderId, setDraggedOrderId] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<OrderWorkflowStage | null>(null);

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
  const [internalSelectedOrderId, setInternalSelectedOrderId] = useState<string | null>(
    routeOrderId ?? null
  );
  const selectedOrderId = routeOrderId !== undefined ? routeOrderId : internalSelectedOrderId;

  useEffect(() => {
    if (routeOrderId !== undefined) {
      setInternalSelectedOrderId(routeOrderId);
    }
  }, [routeOrderId]);

  const openOrderInModal = (id: string) => {
    setInternalSelectedOrderId(id);
    onOrderRouteChange?.({ orderId: id, orderStage: null, orderSection: null }, 'push');
  };

  const closeOrderModal = () => {
    setInternalSelectedOrderId(null);
    onOrderRouteChange?.({ orderId: null, orderStage: null, orderSection: null }, 'push');
  };

  useEffect(() => {
    if (!focusOrderId) return;
    if (initialTableTab) setTableTab(initialTableTab);
    setViewMode('table');
    setInternalSelectedOrderId(focusOrderId);
    onOrderRouteChange?.(
      {
        orderId: focusOrderId,
        orderStage: null,
        orderSection: null,
        ordersView: 'table',
        ...(initialTableTab ? { ordersTab: initialTableTab } : {}),
      },
      'replace'
    );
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

  // Reset stage subfilter when switching table tabs
  useEffect(() => {
    setFilterStage('Todos');
    setSelectedIds([]);
  }, [tableTab]);

  const selectedOrder = useMemo(() => {
    if (!selectedOrderId) return null;
    return (
      orders.find((o) => o.id === selectedOrderId) ||
      orders.find((o) => o.orderNumber != null && String(o.orderNumber) === selectedOrderId) ||
      null
    );
  }, [orders, selectedOrderId]);

  const shippingOptions = useMemo(() => getMergedShippingOptions(settings), [settings]);

  useEffect(() => {
    if (
      filterCarrier !== 'Todos' &&
      shippingOptions.length > 0 &&
      !shippingOptions.some((opt) => opt.toLowerCase() === filterCarrier.trim().toLowerCase())
    ) {
      setFilterCarrier('Todos');
    }
  }, [filterCarrier, shippingOptions]);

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
      if (!car || car.trim().toLowerCase() !== filterCarrier.trim().toLowerCase()) {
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
      setRowMenu({ kind: 'partial', orderId: order.id });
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
                <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[0.625rem] font-bold text-amber-700">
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
                <div className="text-xs font-bold text-slate-900 truncate max-w-40">
                  {order.customerName}
                </div>
              )}
              {order.customerPhone && (
                <div className="text-xs text-slate-500 tabular-nums">
                  {order.customerPhone}
                </div>
              )}
              <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[0.6875rem] font-semibold">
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
                  loading="lazy"
                  decoding="async"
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
          const isPaymentMenuOpen =
            !orderIsFinalized &&
            rowMenu?.orderId === order.id &&
            (rowMenu.kind === 'payment' || rowMenu.kind === 'partial');
          const isPartialView = isPaymentMenuOpen && rowMenu?.kind === 'partial';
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
                <Popover
                  open={isPaymentMenuOpen}
                  onOpenChange={(open) => {
                    if (open) {
                      setRowMenu({ kind: 'payment', orderId: order.id });
                    } else {
                      setRowMenu((prev) =>
                        prev?.orderId === order.id &&
                        (prev.kind === 'payment' || prev.kind === 'partial')
                          ? null
                          : prev
                      );
                    }
                  }}
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold cursor-pointer ${pMeta.badgeClass}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${pMeta.dotClass}`} />
                      <span>{pMeta.label}</span>
                      <IoChevronDownOutline className="w-3 h-3 opacity-70" />
                    </button>
                  </PopoverTrigger>
                  {isPaymentMenuOpen && (
                    <PopoverContent
                      align="start"
                      side="bottom"
                      sideOffset={6}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      className={
                        isPartialView
                          ? 'w-[16.25rem] bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-3 space-y-2 z-[130]'
                          : 'w-45 bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-2 space-y-1 z-[130]'
                      }
                    >
                      {!isPartialView ? (
                        FIXED_PAYMENT_CONDITIONS.map((pk) => {
                          const meta = PAYMENT_CONDITION_META[pk];
                          const isCurrent = pCond === pk;
                          return (
                            <button
                              key={pk}
                              type="button"
                              onClick={() => void handlePaymentConditionChange(order, pk)}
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
                        })
                      ) : (
                        <>
                          <div className="text-[0.9375rem] font-bold text-slate-900">
                            Pago pendiente
                          </div>
                          <Input
                            type="number"
                            min="0"
                            max={Number(order.amount || 0)}
                            step="0.01"
                            autoFocus
                            value={partialPendingInput}
                            onChange={(e) => setPartialPendingInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleSavePartialPayment(order);
                              } else if (e.key === 'Escape') {
                                setRowMenu(null);
                              }
                            }}
                            placeholder="0.00"
                            className="h-11 px-3.5 rounded-xl border-[#164e43]/75 focus-visible:border-[#164e43] text-sm text-slate-900 placeholder:text-slate-400 tabular-nums"
                          />
                          <div className="flex items-center justify-end gap-2 pt-0.5">
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => setRowMenu(null)}
                              disabled={isSavingPartial}
                              className="rounded-xl text-xs font-bold"
                            >
                              Cancelar
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => void handleSavePartialPayment(order)}
                              disabled={isSavingPartial}
                              className="rounded-xl bg-[#18181b] hover:bg-zinc-800 text-white text-xs font-bold"
                            >
                              {isSavingPartial ? 'Guardando...' : 'Guardar'}
                            </Button>
                          </div>
                        </>
                      )}
                    </PopoverContent>
                  )}
                </Popover>
              )}
              {pCond === 'parcial' && Number(order.pendingPaymentAmount || 0) > 0 && (
                <div className="text-[0.6875rem] text-slate-500 tabular-nums mt-0.5">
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
          const isCarrierMenuOpen =
            !orderIsFinalized &&
            rowMenu?.orderId === order.id &&
            rowMenu.kind === 'carrier';
          return (
            <div onClick={orderIsFinalized ? undefined : (e) => e.stopPropagation()}>
              {orderIsFinalized ? (
                <span className="text-xs font-semibold text-slate-500 cursor-default">
                  {carrier || 'Sin envío'}
                </span>
              ) : (
                <Popover
                  open={isCarrierMenuOpen}
                  onOpenChange={(open) => {
                    if (open) {
                      setRowMenu({ kind: 'carrier', orderId: order.id });
                    } else {
                      setRowMenu((prev) =>
                        prev?.orderId === order.id && prev.kind === 'carrier' ? null : prev
                      );
                    }
                  }}
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-[#164e43] cursor-pointer"
                    >
                      <span>{carrier || 'Elegir envío'}</span>
                      <IoChevronDownOutline className="w-3 h-3 text-slate-400" />
                    </button>
                  </PopoverTrigger>
                  {isCarrierMenuOpen && (
                    <PopoverContent
                      align="start"
                      side="bottom"
                      sideOffset={6}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      className="w-46 bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-0 py-1.5 z-[130]"
                    >
                      {shippingOptions.length === 0 ? (
                        <div className="px-3.5 py-2 text-[0.6875rem] text-amber-700 leading-snug">
                          Sin envíos activos. Configura en Ajustes → Envíos y plazos.
                        </div>
                      ) : (
                        shippingOptions.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => void handleCarrierChange(order, opt)}
                            className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            {opt}
                          </button>
                        ))
                      )}
                      {carrier && (
                        <button
                          type="button"
                          onClick={() => void handleCarrierChange(order, '')}
                          className="w-full px-3.5 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-50 border-t border-slate-100 mt-1 cursor-pointer"
                        >
                          Quitar envío
                        </button>
                      )}
                    </PopoverContent>
                  )}
                </Popover>
              )}
              {order.trackingCode && (
                <div className="text-[0.6875rem] text-slate-500 tabular-nums mt-0.5">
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
          const isStageMenuOpen =
            !orderIsFinalized &&
            rowMenu?.orderId === order.id &&
            rowMenu.kind === 'stage';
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
                <Popover
                  open={isStageMenuOpen}
                  onOpenChange={(open) => {
                    if (open) {
                      setRowMenu({ kind: 'stage', orderId: order.id });
                    } else {
                      setRowMenu((prev) =>
                        prev?.orderId === order.id && prev.kind === 'stage' ? null : prev
                      );
                    }
                  }}
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90 ${sMeta.badgeClass}`}
                    >
                      <StageIcon stage={stage} className="w-3.5 h-3.5" />
                      <span>{sMeta.label}</span>
                      <IoChevronDownOutline className="w-3 h-3 opacity-70" />
                    </button>
                  </PopoverTrigger>
                  {isStageMenuOpen && (
                    <PopoverContent
                      align="end"
                      side="bottom"
                      sideOffset={6}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      className="w-auto p-0 border-0 bg-transparent shadow-none z-[130]"
                    >
                      <StageStatusMenu
                        currentStage={stage}
                        onSelectStage={(stKey) => {
                          void handleStageTransition(order, stKey);
                        }}
                      />
                    </PopoverContent>
                  )}
                </Popover>
              )}
            </div>
          );
        },
      },
    ],
    [
      allTableSelected,
      isSavingPartial,
      partialPendingInput,
      products,
      rowMenu,
      selectedIds,
      shippingOptions,
      toggleSelectAllTable,
    ]
  );

  const ordersTable = useTable({
    features: lidiniSortableTableFeatures,
    data: tableOrders,
    columns: orderColumns,
    getRowId: (row) => row.id,
    initialState: { sorting: [] },
  });

  const desktopTableScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileOrdersScrollRef = useRef<HTMLDivElement | null>(null);

  const orderTableRows = ordersTable.getRowModel().rows;
  const shouldVirtualizeDesktopOrders = orderTableRows.length > 35;
  const desktopOrderVirtualizer = useVirtualizer({
    count: shouldVirtualizeDesktopOrders ? orderTableRows.length : 0,
    getScrollElement: () => desktopTableScrollRef.current,
    estimateSize: () => 48,
    overscan: 10,
  });
  const desktopOrderVirtualItems = shouldVirtualizeDesktopOrders
    ? desktopOrderVirtualizer.getVirtualItems()
    : [];
  const desktopOrderPaddingTop =
    shouldVirtualizeDesktopOrders && desktopOrderVirtualItems.length > 0
      ? desktopOrderVirtualItems[0].start
      : 0;
  const desktopOrderPaddingBottom =
    shouldVirtualizeDesktopOrders && desktopOrderVirtualItems.length > 0
      ? Math.max(
          0,
          desktopOrderVirtualizer.getTotalSize() -
            desktopOrderVirtualItems[desktopOrderVirtualItems.length - 1].end
        )
      : 0;
  const visibleDesktopOrderRows = shouldVirtualizeDesktopOrders
    ? desktopOrderVirtualItems.length > 0
      ? desktopOrderVirtualItems.map((vi) => orderTableRows[vi.index]).filter(Boolean)
      : orderTableRows.slice(0, 25)
    : orderTableRows;

  const isSearchingMobile = Boolean(searchQuery.trim());
  const mobileListToShow = isSearchingMobile ? baseFilteredOrders : tableOrders;
  const isMobileFlatBranch =
    isSearchingMobile || (tableTab !== 'en-curso' && tableTab !== 'terminados');
  const shouldVirtualizeMobileFlat = isMobileFlatBranch && mobileListToShow.length > 30;
  const mobileFlatOrderVirtualizer = useVirtualizer({
    count: shouldVirtualizeMobileFlat ? mobileListToShow.length : 0,
    getScrollElement: () => mobileOrdersScrollRef.current,
    estimateSize: () => 108,
    overscan: 6,
  });
  const mobileFlatVirtualItems = shouldVirtualizeMobileFlat
    ? mobileFlatOrderVirtualizer.getVirtualItems()
    : [];

  return (
    <div ref={rootRef} className="w-full flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* =====================================================================
          DESKTOP VIEW (md:flex)
         ===================================================================== */}
      <div className="hidden md:flex flex-col gap-2 flex-1 min-h-0 overflow-hidden">
        {/* Top Toolbar */}
        <div className="flex items-center justify-between gap-2 flex-wrap shrink-0 relative z-30">
          <div className="flex items-center gap-2 flex-1 min-w-[16.25rem] max-w-xl">
            <InputGroup className="flex-1 h-9 rounded-xl border-slate-200 bg-white">
              <InputGroupAddon align="inline-start">
                <IoSearchOutline className="w-4 h-4 text-slate-400" />
              </InputGroupAddon>
              <InputGroupInput
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar pedidos..."
                className="h-9 text-sm text-slate-900 placeholder:text-slate-400"
              />
              {searchQuery && (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    aria-label="Limpiar búsqueda"
                    onClick={() => setSearchQuery('')}
                    className="text-slate-400 hover:text-slate-700"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                  </InputGroupButton>
                </InputGroupAddon>
              )}
            </InputGroup>

            {/* Period Picker */}
            <div className="relative shrink-0">
              <Popover
                open={activePopover === 'period'}
                onOpenChange={(open) => setActivePopover(open ? 'period' : null)}
              >
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    className={`h-9 px-3 rounded-xl text-xs font-semibold whitespace-nowrap ${
                      periodStart
                        ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43] hover:bg-[#ecfdf5]'
                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <IoCalendarOutline className="w-4 h-4 shrink-0" />
                    <span className="tabular-nums">{periodLabel}</span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  sideOffset={6}
                  className="w-auto max-w-[calc(100vw-1.25rem)] bg-white rounded-2xl border border-slate-200 shadow-xl p-3 z-[130]"
                >
                  <div className="text-center text-xs font-bold text-slate-800 pt-1 pb-2">
                    Selecciona fecha o rango
                  </div>
                  <Calendar
                    mode="range"
                    numberOfMonths={2}
                    locale={es}
                    weekStartsOn={1}
                    selected={{
                      from: parseOrderYmdDate(periodStart),
                      to: parseOrderYmdDate(periodEnd),
                    }}
                    onSelect={(range) => {
                      if (!range?.from) {
                        setPeriodStart(null);
                        setPeriodEnd(null);
                        return;
                      }
                      const nextStart = formatDateToYmd(range.from);
                      const nextEnd = range.to ? formatDateToYmd(range.to) : null;
                      setPeriodStart(nextStart);
                      setPeriodEnd(nextEnd && nextEnd !== nextStart ? nextEnd : null);
                    }}
                    className="p-1"
                  />

                <div className="flex items-center justify-between pt-3 mt-3 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => {
                      setPeriodStart(null);
                      setPeriodEnd(null);
                      setActivePopover(null);
                    }}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                  >
                    Limpiar
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    onClick={() => setActivePopover(null)}
                    className="px-3.5 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-bold"
                  >
                    Aplicar
                  </Button>
                </div>
                </PopoverContent>
              </Popover>
            </div>
          </div>

          {/* Right Toolbar Actions */}
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <ButtonGroup className="shrink-0">
              <Button
                asChild
                variant="outline"
                size="icon-sm"
                className={`h-9 w-9 rounded-xl ${
                  viewMode === 'table'
                    ? 'bg-[#ecfdf5] text-[#164e43] border-[#164e43]/30 hover:bg-[#ecfdf5] hover:text-[#164e43]'
                    : 'bg-white text-slate-500 hover:text-slate-800'
                }`}
              >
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
                  aria-pressed={viewMode === 'table'}
                >
                  <IoTableRowsOutline className="w-4 h-4" />
                </a>
              </Button>
              <Button
                asChild
                variant="outline"
                size="icon-sm"
                className={`h-9 w-9 rounded-xl ${
                  viewMode === 'board'
                    ? 'bg-[#ecfdf5] text-[#164e43] border-[#164e43]/30 hover:bg-[#ecfdf5] hover:text-[#164e43]'
                    : 'bg-white text-slate-500 hover:text-slate-800'
                }`}
              >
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
                  aria-pressed={viewMode === 'board'}
                >
                  <IoViewColumnsOutline className="w-4 h-4" />
                </a>
              </Button>
            </ButtonGroup>

            <div className="relative shrink-0">
              <Popover
                open={activePopover === 'newOrder'}
                onOpenChange={(open) => setActivePopover(open ? 'newOrder' : null)}
              >
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    className="h-9 px-3.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-bold whitespace-nowrap"
                  >
                    <IoAddOutline className="w-4 h-4 shrink-0" />
                    <span>Nuevo pedido</span>
                    <IoChevronDownOutline className="w-3.5 h-3.5 shrink-0" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="end"
                  sideOffset={6}
                  className="w-52 bg-white rounded-2xl border border-slate-200 shadow-xl p-0 py-1.5 z-[130]"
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
                      <div className="text-[0.6875rem] text-slate-500">WhatsApp, web o teléfono</div>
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
                      <div className="text-[0.6875rem] text-slate-500">Venta presencial directa</div>
                    </div>
                  </button>
                </PopoverContent>
              </Popover>
            </div>
          </div>
        </div>

        {/* Stage Tabs Bar (Table vs Board) */}
        <div className="flex items-end justify-between border-b border-slate-200 gap-2.5 shrink-0 relative z-20 flex-wrap">
          {viewMode === 'table' ? (
            <Tabs
              value={tableTab}
              onValueChange={(v) => setTableTab(v as OrderTableTab)}
              className="min-w-0 max-w-full overflow-x-auto no-scrollbar"
            >
              <TabsList
                aria-label="Etapas de pedidos"
                className="flex items-center gap-3 lg:gap-5 h-auto p-0 bg-transparent border-0 rounded-none -mb-px min-w-max"
              >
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
                    <TabsTrigger
                      key={tab.id}
                      value={tab.id}
                      asChild
                      className="rounded-none bg-transparent shadow-none data-[state=active]:bg-transparent data-[state=active]:shadow-none px-0 pb-2 pt-0.5 text-[0.8125rem] font-bold border-0 border-b-2 border-transparent data-[state=active]:border-[#164e43] data-[state=active]:text-slate-900 text-slate-500 hover:text-slate-800 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <a
                        href={href}
                        onClick={(e) => {
                          if (!isPlainLeftClick(e)) return;
                          e.preventDefault();
                          setTableTab(tab.id);
                        }}
                      >
                        <span>{tab.label}</span>
                        {tab.count !== null && (
                          <Badge
                            variant={active ? 'primary' : 'secondary'}
                            appearance="light"
                            size="xs"
                            className="rounded-full tabular-nums"
                          >
                            {tab.count}
                          </Badge>
                        )}
                      </a>
                    </TabsTrigger>
                  );
                })}
              </TabsList>
            </Tabs>
          ) : (
            <Tabs
              value={boardTab}
              onValueChange={(v) => setBoardTab(v as OrderBoardTab)}
              className="min-w-0 max-w-full overflow-x-auto no-scrollbar"
            >
              <TabsList
                aria-label="Etapas del tablero de pedidos"
                className="flex items-center gap-3 lg:gap-5 h-auto p-0 bg-transparent border-0 rounded-none -mb-px min-w-max"
              >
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
                    <TabsTrigger
                      key={tab.id}
                      value={tab.id}
                      asChild
                      className="rounded-none bg-transparent shadow-none data-[state=active]:bg-transparent data-[state=active]:shadow-none px-0 pb-2 pt-0.5 text-[0.8125rem] font-bold border-0 border-b-2 border-transparent data-[state=active]:border-[#164e43] data-[state=active]:text-slate-900 text-slate-500 hover:text-slate-800 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <a
                        href={href}
                        onClick={(e) => {
                          if (!isPlainLeftClick(e)) return;
                          e.preventDefault();
                          setBoardTab(tab.id);
                        }}
                      >
                        <span>{tab.label}</span>
                        <Badge
                          variant={active ? 'primary' : 'secondary'}
                          appearance="light"
                          size="xs"
                          className="rounded-full tabular-nums"
                        >
                          {tab.count}
                        </Badge>
                      </a>
                    </TabsTrigger>
                  );
                })}
              </TabsList>
            </Tabs>
          )}

          {(viewMode === 'board' ||
            porConfirmarOrders.length > 0 ||
            (viewMode === 'table' &&
              (pagosPorValidarOrders.length > 0 || tableTab === 'pagos-por-validar'))) && (
            <div className="flex items-center gap-2 pb-2 shrink-0 flex-wrap">
              {viewMode === 'table' &&
                (pagosPorValidarOrders.length > 0 || tableTab === 'pagos-por-validar') && (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() =>
                      setTableTab(
                        tableTab === 'pagos-por-validar' ? 'por-confirmar' : 'pagos-por-validar'
                      )
                    }
                    className={`rounded-xl font-bold tabular-nums whitespace-nowrap ${
                      tableTab === 'pagos-por-validar'
                        ? 'bg-amber-600 border-amber-600 text-white hover:bg-amber-700 hover:text-white shadow-2xs'
                        : 'bg-amber-50 border-amber-200/90 text-amber-800 hover:bg-amber-100/80'
                    }`}
                  >
                    <IoReceiptOutline className="w-3.5 h-3.5 shrink-0" />
                    <span>Pagos por validar</span>
                    <span
                      className={`min-w-[1.125rem] h-[1.125rem] px-1.5 rounded-full text-[0.6875rem] font-bold inline-flex items-center justify-center ${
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
                  </Button>
                )}
              {viewMode === 'board' && (
                <>
                  <div className="relative">
                    <Popover
                      open={activePopover === 'boardFilters'}
                      onOpenChange={(open) => setActivePopover(open ? 'boardFilters' : null)}
                    >
                      <PopoverTrigger asChild>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          className={`rounded-xl font-semibold whitespace-nowrap ${
                            activeFiltersCount > 0
                              ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43] hover:bg-[#ecfdf5]'
                              : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <IoFunnelOutline className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Filtros{activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ''}
                          </span>
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        align="end"
                        sideOffset={6}
                        className="w-[min(18rem,calc(100vw-1.25rem))] bg-white rounded-2xl border border-slate-200 shadow-xl p-3 space-y-2 z-[130]"
                      >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900">
                          Filtros del tablero
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={clearAllFilters}
                          className="h-auto px-1 py-0 text-[0.6875rem] font-semibold text-rose-600 hover:text-rose-700 hover:bg-transparent hover:underline"
                        >
                          Limpiar
                        </Button>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[0.6875rem] font-semibold text-slate-600">
                          Condición de pago
                        </Label>
                        <Select
                          value={filterPayment}
                          onValueChange={(v) => setFilterPayment(v as any)}
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="z-[140]">
                            <SelectItem value="Todos">Todos</SelectItem>
                            {(Object.keys(PAYMENT_CONDITION_META) as OrderPaymentCondition[]).map(
                              (pk) => (
                                <SelectItem key={pk} value={pk}>
                                  {PAYMENT_CONDITION_META[pk].label}
                                </SelectItem>
                              )
                            )}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[0.6875rem] font-semibold text-slate-600">
                          Canal de venta
                        </Label>
                        <Select value={filterChannel} onValueChange={setFilterChannel}>
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="z-[140]">
                            <SelectItem value="Todos">Todos</SelectItem>
                            {SALES_CHANNELS.map((ch) => (
                              <SelectItem key={ch} value={ch}>
                                {ch}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[0.6875rem] font-semibold text-slate-600">
                          Envío
                        </Label>
                        <Select value={filterCarrier} onValueChange={setFilterCarrier}>
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="z-[140]">
                            <SelectItem value="Todos">Todos</SelectItem>
                            {shippingOptions.map((c) => (
                              <SelectItem key={c} value={c}>
                                {c}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <label className="flex items-center justify-between pt-1 cursor-pointer">
                        <span className="text-xs font-medium text-slate-700">
                          Mostrar pedidos de prueba
                        </span>
                        <Switch
                          checked={showTestOrders}
                          onCheckedChange={setShowTestOrders}
                          aria-label="Mostrar pedidos de prueba"
                        />
                      </label>
                      </PopoverContent>
                    </Popover>
                  </div>

                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => void exportOrdersToExcel(baseFilteredOrders, settings)}
                    className="rounded-xl border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap"
                  >
                    <IoDownloadOutline className="w-3.5 h-3.5 shrink-0" />
                    <span>Excel</span>
                  </Button>
                </>
              )}

              {porConfirmarOrders.length > 0 && (
                <Button
                  type="button"
                  size="xs"
                  onClick={() => setReviewModalOpen(true)}
                  className="px-3.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-bold shrink-0 tabular-nums whitespace-nowrap"
                >
                  <IoCheckmarkCircle className="w-4 h-4 shrink-0" />
                  <span>
                    Revisar {porConfirmarOrders.length}{' '}
                    {porConfirmarOrders.length === 1 ? 'pedido' : 'pedidos'}
                  </span>
                </Button>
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
            className="flex-1 min-h-0 flex flex-col gap-2"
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
                  <Popover
                    open={activePopover === 'estado'}
                    onOpenChange={(open) => setActivePopover(open ? 'estado' : null)}
                  >
                    <PopoverTrigger asChild>
                      <button
                        type="button"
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
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      sideOffset={6}
                      className="w-52 bg-white rounded-xl border border-slate-200 shadow-xl p-0 py-1.5 z-[130]"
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
                    </PopoverContent>
                  </Popover>
                </div>
              )}

              {/* Condición de pago */}
              <div className="relative">
                <Popover
                  open={activePopover === 'pago'}
                  onOpenChange={(open) => setActivePopover(open ? 'pago' : null)}
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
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
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    sideOffset={6}
                    className="w-48 bg-white rounded-xl border border-slate-200 shadow-xl p-0 py-1.5 z-[130]"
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
                  </PopoverContent>
                </Popover>
              </div>

              {/* Envío */}
              <div className="relative">
                <Popover
                  open={activePopover === 'envio'}
                  onOpenChange={(open) => setActivePopover(open ? 'envio' : null)}
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                        filterCarrier !== 'Todos'
                          ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                          : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      <span>Envío{filterCarrier !== 'Todos' ? `: ${filterCarrier}` : ''}</span>
                      <IoChevronDownOutline className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    sideOffset={6}
                    className="min-w-44 w-auto max-w-64 bg-white rounded-xl border border-slate-200 shadow-xl p-0 py-1.5 z-[130]"
                  >
                    {['Todos', ...shippingOptions].map((c) => (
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
                          className={`w-3.5 h-3.5 shrink-0 ${
                            filterCarrier === c ? 'text-[#164e43]' : 'opacity-0'
                          }`}
                        />
                        <span>{c}</span>
                      </button>
                    ))}
                    {shippingOptions.length === 0 && (
                      <div className="px-3.5 py-1.5 text-[0.6875rem] text-slate-400">
                        Sin tipos de entrega en Envíos y plazos
                      </div>
                    )}
                  </PopoverContent>
                </Popover>
              </div>

              {/* Rastreo */}
              <div className="relative">
                <Popover
                  open={activePopover === 'rastreo'}
                  onOpenChange={(open) => setActivePopover(open ? 'rastreo' : null)}
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                        filterTracking !== 'Todos'
                          ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                          : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      <span>Rastreo</span>
                      <IoChevronDownOutline className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    sideOffset={6}
                    className="w-44 bg-white rounded-xl border border-slate-200 shadow-xl p-0 py-1.5 z-[130]"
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
                  </PopoverContent>
                </Popover>
              </div>

              {/* Canal de venta */}
              <div className="relative">
                <Popover
                  open={activePopover === 'canal'}
                  onOpenChange={(open) => setActivePopover(open ? 'canal' : null)}
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                        filterChannel !== 'Todos'
                          ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                          : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      <span>Canal de venta{filterChannel !== 'Todos' ? `: ${filterChannel}` : ''}</span>
                      <IoChevronDownOutline className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    sideOffset={6}
                    className="w-44 bg-white rounded-xl border border-slate-200 shadow-xl p-0 py-1.5 z-[130]"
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
                  </PopoverContent>
                </Popover>
              </div>

              {/* Origen del pedido */}
              <div className="relative">
                <Popover
                  open={activePopover === 'origen'}
                  onOpenChange={(open) => setActivePopover(open ? 'origen' : null)}
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                        filterOrigin !== 'Todos'
                          ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                          : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      <span>Origen del pedido</span>
                      <IoChevronDownOutline className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    sideOffset={6}
                    className="w-44 bg-white rounded-xl border border-slate-200 shadow-xl p-0 py-1.5 z-[130]"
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
                  </PopoverContent>
                </Popover>
              </div>

              {/* Productos del pedido */}
              <div className="relative">
                <Popover
                  open={activePopover === 'productos'}
                  onOpenChange={(open) => setActivePopover(open ? 'productos' : null)}
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                        filterProduct !== 'Todos'
                          ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                          : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      <span>Productos del pedido</span>
                      <IoChevronDownOutline className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    sideOffset={6}
                    className="w-56 max-h-64 overflow-y-auto bg-white rounded-xl border border-slate-200 shadow-xl p-0 py-1.5 z-[130]"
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
                  </PopoverContent>
                </Popover>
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
            <div className="flex flex-wrap items-center justify-between gap-2 shrink-0 relative z-20">
              <div className="flex items-center gap-3 flex-wrap">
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
                  <Popover
                    open={activePopover === 'exportar'}
                    onOpenChange={(open) => setActivePopover(open ? 'exportar' : null)}
                  >
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="rounded-xl border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap"
                      >
                        <IoDownloadOutline className="w-4 h-4 shrink-0" />
                        <span>Exportar pedidos</span>
                        <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      sideOffset={6}
                      className="w-52 bg-white rounded-xl border border-slate-200 shadow-xl p-0 py-1.5 z-[130]"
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
                    </PopoverContent>
                  </Popover>
                </div>
              </div>

              {/* Bulk Selection Bar */}
              {selectedIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl bg-[#ecfdf5] border border-emerald-200">
                  <span className="text-xs font-bold text-[#164e43] tabular-nums">
                    {selectedIds.length} seleccionado(s)
                  </span>

                  <div className="relative">
                    <Popover
                      open={activePopover === 'bulkMove'}
                      onOpenChange={(open) => setActivePopover(open ? 'bulkMove' : null)}
                    >
                      <PopoverTrigger asChild>
                        <Button
                          type="button"
                          size="xs"
                          className="h-7 px-2.5 rounded-lg bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-bold whitespace-nowrap"
                        >
                          <span>Mover a</span>
                          <IoChevronDownOutline className="w-3 h-3 shrink-0" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        align="end"
                        sideOffset={6}
                        className="w-48 bg-white rounded-xl border border-slate-200 shadow-xl p-0 py-1.5 z-[130]"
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
                      </PopoverContent>
                    </Popover>
                  </div>

                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() =>
                      void downloadOrdersDispatchPdf(
                        orders.filter((o) => selectedIds.includes(o.id)),
                        settings
                      )
                    }
                    className="h-7 px-2.5 rounded-lg bg-white border-emerald-200 text-xs font-semibold text-[#164e43] hover:bg-emerald-50 whitespace-nowrap"
                  >
                    Para despachar PDF
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() =>
                      void downloadOrdersPickingPdf(
                        orders.filter((o) => selectedIds.includes(o.id)),
                        settings,
                        products
                      )
                    }
                    className="h-7 px-2.5 rounded-lg bg-white border-emerald-200 text-xs font-semibold text-[#164e43] hover:bg-emerald-50 whitespace-nowrap"
                  >
                    Para separar PDF
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    onClick={() => setSelectedIds([])}
                    className="h-7 px-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800"
                  >
                    Limpiar
                  </Button>
                </div>
              )}
            </div>

            {/* Table Card */}
            <div className="flex-1 min-h-0 bg-white rounded-2xl border border-slate-200 flex flex-col overflow-hidden relative z-10">
              {tableOrders.length === 0 ? (
                !ordersReady && orders.length === 0 ? (
                  <div className="flex-1 min-h-0 overflow-hidden p-4">
                    <TableRowsSkeleton rows={6} cols={6} />
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center py-8 text-center space-y-2">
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
                )
              ) : (
                <div ref={desktopTableScrollRef} className="flex-1 min-h-0 overflow-auto">
                  <Table noWrapper>
                    <TableHeader className="sticky top-0 z-10 bg-slate-50 shadow-[0_1px_0_0_#e2e8f0]">
                      {ordersTable.getHeaderGroups().map((headerGroup) => (
                        <TableRow
                          key={headerGroup.id}
                          className="border-b border-slate-200 bg-slate-50 hover:bg-slate-50 text-xs font-semibold text-slate-500"
                        >
                          {headerGroup.headers.map((header) => {
                            const id = header.column.id;
                            const canSort = header.column.getCanSort();
                            const sorted = header.column.getIsSorted();
                            const thClass =
                              id === 'select'
                                ? 'py-2 pl-3.5 pr-2 w-10 normal-case tracking-normal font-semibold whitespace-nowrap'
                                : id === 'stage'
                                  ? 'py-2 pl-2.5 pr-3.5 bg-slate-100 text-right w-44 normal-case tracking-normal font-semibold whitespace-nowrap'
                                  : 'py-2 px-2.5 normal-case tracking-normal font-semibold whitespace-nowrap';
                            return (
                              <TableHead key={header.id} className={thClass}>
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
                              </TableHead>
                            );
                          })}
                        </TableRow>
                      ))}
                    </TableHeader>
                    <TableBody>
                      {desktopOrderPaddingTop > 0 && (
                        <TableRow aria-hidden="true" className="hover:bg-transparent border-0">
                          <TableCell
                            colSpan={orderColumns.length}
                            style={{ height: `${desktopOrderPaddingTop}px`, padding: 0, border: 0 }}
                          />
                        </TableRow>
                      )}
                      {visibleDesktopOrderRows.map((row) => {
                        const order = row.original;
                        return (
                          <TableRow
                            key={row.id}
                            data-state={selectedIds.includes(order.id) ? 'selected' : undefined}
                            onClick={() => openOrderInModal(order.id)}
                            className="cursor-pointer"
                          >
                            {row.getAllCells().map((cell) => {
                              const id = cell.column.id;
                              const tdClass =
                                id === 'select'
                                  ? 'py-2 pl-3.5 pr-2'
                                  : id === 'id' ||
                                      id === 'products' ||
                                      id === 'amount' ||
                                      id === 'date'
                                    ? 'py-2 px-2.5 whitespace-nowrap'
                                    : id === 'payment' || id === 'carrier'
                                      ? 'py-2 px-2.5 whitespace-nowrap relative'
                                      : id === 'stage'
                                        ? 'py-2 pl-2.5 pr-3.5 bg-slate-50/70 text-right whitespace-nowrap relative'
                                        : 'py-2 px-2.5';
                              return (
                                <TableCell key={cell.id} className={tdClass}>
                                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                </TableCell>
                              );
                            })}
                          </TableRow>
                        );
                      })}
                      {desktopOrderPaddingBottom > 0 && (
                        <TableRow aria-hidden="true" className="hover:bg-transparent border-0">
                          <TableCell
                            colSpan={orderColumns.length}
                            style={{
                              height: `${desktopOrderPaddingBottom}px`,
                              padding: 0,
                              border: 0,
                            }}
                          />
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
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
            <div className="flex-1 min-h-0 flex gap-2.5 overflow-x-auto pb-1.5 items-stretch relative z-10">
              {boardColumnsForTab.map((colStage) => {
                const colOrders = sortColumnOrders(
                  colStage,
                  baseFilteredOrders.filter((o) => getEffectiveWorkflowStage(o) === colStage)
                );
                return (
                  <KanbanOrderColumn
                    key={colStage}
                    colStage={colStage}
                    colOrders={colOrders}
                    isOver={dragOverColId === colStage}
                    boardColMenuId={boardColMenuId}
                    setBoardColMenuId={setBoardColMenuId}
                    setBoardColSortMap={setBoardColSortMap}
                    draggedOrderId={draggedOrderId}
                    setDraggedOrderId={setDraggedOrderId}
                    setDragOverColId={setDragOverColId}
                    orders={orders}
                    products={products}
                    isOrderFinalized={isOrderFinalized}
                    handleStageTransition={handleStageTransition}
                    onSelectOrder={openOrderInModal}
                  />
                );
              })}
            </div>
          </motion.div>
        )}
      </div>

      {/* =====================================================================
          MOBILE VIEW (md:hidden)
         ===================================================================== */}
      <div className="md:hidden flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
        {/* Mobile Header */}
        {mobileSelectionMode ? (
          <div className="flex items-center justify-between gap-2 py-1 px-1 shrink-0">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => {
                  setMobileSelectionMode(false);
                  setSelectedIds([]);
                }}
                aria-label="Salir de selección"
                className="w-11 h-11 rounded-full select-none active:scale-[0.98]"
              >
                <IoCloseOutline className="w-5 h-5 text-slate-700" />
              </Button>
              <span className="text-sm font-bold text-slate-900 tabular-nums">
                {selectedIds.length} Seleccionados
              </span>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setSelectedIds([])}
              className="h-11 px-3.5 rounded-xl text-xs font-semibold select-none active:scale-[0.98]"
            >
              Limpiar selección
            </Button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 pt-0.5 shrink-0">
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
              Pedidos
            </h1>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="secondary"
                size="icon"
                onClick={() => setMobileSearchOpen((v) => !v)}
                aria-label="Buscar"
                className={`w-11 h-11 rounded-xl select-none active:scale-[0.98] ${
                  mobileSearchOpen || searchQuery
                    ? 'bg-[#ecfdf5] text-[#164e43] ring-1 ring-[#164e43]/30 hover:bg-[#ecfdf5]'
                    : 'bg-[#f4f4f5] hover:bg-slate-200/80 text-slate-700'
                }`}
              >
                <IoSearchOutline className="w-5 h-5" />
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                onClick={() => setMobileFilterSheetOpen(true)}
                aria-label="Filtros"
                className={`relative w-11 h-11 rounded-xl select-none active:scale-[0.98] ${
                  activeFiltersCount > 0
                    ? 'bg-[#ecfdf5] text-[#164e43] ring-1 ring-[#164e43]/30 hover:bg-[#ecfdf5]'
                    : 'bg-[#f4f4f5] hover:bg-slate-200/80 text-slate-700'
                }`}
              >
                <IoOptionsOutline className="w-5 h-5" />
                {activeFiltersCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-[#164e43] text-white text-xs font-bold flex items-center justify-center">
                    {activeFiltersCount}
                  </span>
                )}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                onClick={() => setMobileMoreSheetOpen(true)}
                aria-label="Más opciones"
                className="w-11 h-11 rounded-xl bg-[#f4f4f5] hover:bg-slate-200/80 text-slate-700 select-none active:scale-[0.98]"
              >
                <IoEllipsisHorizontal className="w-5 h-5" />
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                onClick={() => setMobileNewSheetOpen(true)}
                aria-label="Nuevo pedido"
                className="w-11 h-11 rounded-xl bg-[#f4f4f5] hover:bg-[#ecfdf5] text-slate-800 hover:text-[#164e43] select-none active:scale-[0.98]"
              >
                <IoAddOutline className="w-5 h-5" />
              </Button>
            </div>
          </div>
        )}

        {/* Mobile Search Input */}
        {mobileSearchOpen && (
          <div className="relative shrink-0">
            <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Busca por #ID, cliente, producto o teléfono..."
              className="h-11 pl-10 pr-11 rounded-xl border-slate-200 bg-white text-base text-slate-900"
            />
            {searchQuery && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setSearchQuery('')}
                aria-label="Limpiar búsqueda"
                className="w-11 h-11 absolute right-0 top-1/2 -translate-y-1/2 text-slate-400"
              >
                <IoCloseOutline className="w-5 h-5" />
              </Button>
            )}
          </div>
        )}

        {/* Mobile Stage Tabs */}
        <div className="flex items-center gap-4 overflow-x-auto no-scrollbar border-b border-slate-200 shrink-0">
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
                className={`min-h-11 py-2 text-sm font-bold border-b-2 flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 select-none ${
                  active
                    ? 'border-[#164e43] text-slate-900'
                    : 'border-transparent text-slate-500'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== null && tab.count > 0 && (
                  <span
                    className={`min-w-5 h-5 px-1.5 rounded-full text-xs font-bold tabular-nums inline-flex items-center justify-center ${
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
              className={`w-full min-h-11 py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 cursor-pointer transition-colors shrink-0 tabular-nums select-none active:scale-[0.98] ${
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
                  className={`min-w-5 h-5 px-1.5 rounded-full text-xs font-bold inline-flex items-center justify-center ${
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
          ref={mobileOrdersScrollRef}
          className={`flex-1 min-h-0 overflow-y-auto pr-0.5 ${
            (tableTab === 'por-confirmar' && porConfirmarOrders.length > 0 && !mobileSelectionMode) ||
            (mobileSelectionMode && selectedIds.length > 0)
              ? 'pb-[max(6.75rem,calc(6rem+env(safe-area-inset-bottom)))]'
              : 'pb-[max(4.5rem,calc(4rem+env(safe-area-inset-bottom)))]'
          }`}
        >
        {(() => {
          const isSearching = Boolean(searchQuery.trim());
          const listToShow = isSearching ? baseFilteredOrders : tableOrders;
          if (listToShow.length === 0) {
            if (!ordersReady && orders.length === 0) {
              return (
                <div className="space-y-2.5 py-1">
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <Skeleton key={idx} className="h-20 w-full rounded-xl" />
                  ))}
                </div>
              );
            }
            return (
              <div className="py-8 text-center space-y-2">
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
                    openOrderInModal(order.id);
                  }
                }}
                className={`min-h-[3.75rem] px-2.5 py-2.5 flex items-center justify-between gap-2.5 cursor-pointer active:bg-slate-50 transition-colors ${
                  isSelected ? 'bg-[#ecfdf5]/75' : 'bg-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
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
                      loading="lazy"
                      decoding="async"
                      className="w-10 h-10 rounded-xl object-cover border border-slate-200/80 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-[#f4f4f5] flex items-center justify-center text-slate-500 shrink-0">
                      <IoCubeOutline className="w-4 h-4" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-sm font-medium text-slate-900 truncate">
                        {titleLabel}
                      </span>
                      {showStagePill && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-semibold shrink-0 ${sMeta.badgeClass}`}
                        >
                          <StageIcon stage={stage} className="w-3 h-3" />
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
                          className="relative inline-flex items-center gap-0.5 text-slate-500 hover:text-[#164e43] font-medium cursor-pointer truncate max-w-[9rem] before:absolute before:-inset-y-2.5 before:-inset-x-1"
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
              <div className="space-y-2.5 pt-0.5">
                {groups.map((grp) => (
                  <div key={grp.stage} className="space-y-1">
                    <div className="flex items-center gap-2 px-0.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-xs font-bold uppercase tracking-wider ${grp.meta.badgeClass}`}
                      >
                        <StageIcon stage={grp.stage} className="w-3 h-3" />
                        <span>{grp.meta.label}</span>
                      </span>
                      <span className="text-xs font-bold text-slate-500 tabular-nums">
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
          const renderFlatMobileCard = (
            order: Order,
            virtualMeta?: { index: number; start: number }
          ) => {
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

            const cardNode = (
              <div
                key={virtualMeta ? undefined : order.id}
                onClick={() => {
                  if (mobileSelectionMode) {
                    toggleSelectId(order.id);
                  } else {
                    openOrderInModal(order.id);
                  }
                }}
                className={`rounded-2xl border p-2.5 transition-colors cursor-pointer space-y-1.5 ${
                  isSelected
                    ? 'border-[#164e43] bg-[#ecfdf5]/70'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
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
                        loading="lazy"
                        decoding="async"
                        className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-[#f4f4f5] flex items-center justify-center text-slate-400 shrink-0">
                        <IoCubeOutline className="w-4 h-4" />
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
                    <div className="text-xs text-slate-400 tabular-nums mt-0.5">
                      {formatOrderTime(order) || formatOrderDateShort(order)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-xs font-semibold ${sMeta.badgeClass}`}
                    >
                      <StageIcon stage={stage} className="w-3 h-3" />
                      {sMeta.label}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-semibold ${pMeta.badgeClass}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${pMeta.dotClass}`} />
                      {pMeta.label}
                    </span>
                  </div>

                  {stage === 'finalizado' || stage === 'cancelado' ? (
                    <span className="text-xs font-medium text-slate-400 shrink-0">
                      {carrier || 'Sin envío'}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMobileCarrierOrderId(order.id);
                      }}
                      className="relative inline-flex items-center gap-0.5 text-xs font-semibold text-slate-600 hover:text-[#164e43] shrink-0 before:absolute before:-inset-y-2.5 before:-inset-x-1.5"
                    >
                      <span>{carrier || 'Elegir envío'}</span>
                      <IoChevronDownOutline className="w-3 h-3 opacity-75" />
                    </button>
                  )}
                </div>
              </div>
            );

            if (!virtualMeta) return cardNode;
            return (
              <div
                key={order.id}
                data-index={virtualMeta.index}
                ref={mobileFlatOrderVirtualizer.measureElement}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  transform: `translateY(${virtualMeta.start}px)`,
                }}
                className="pb-1.5"
              >
                {cardNode}
              </div>
            );
          };

          if (shouldVirtualizeMobileFlat && mobileFlatVirtualItems.length > 0) {
            return (
              <div className="pt-0.5">
                <div
                  style={{
                    height: `${mobileFlatOrderVirtualizer.getTotalSize()}px`,
                    position: 'relative',
                    width: '100%',
                  }}
                >
                  {mobileFlatVirtualItems.map((vi) => {
                    const order = mobileListToShow[vi.index];
                    if (!order) return null;
                    return renderFlatMobileCard(order, { index: vi.index, start: vi.start });
                  })}
                </div>
              </div>
            );
          }

          return (
            <div className="space-y-1.5 pt-0.5">
              {(shouldVirtualizeMobileFlat ? listToShow.slice(0, 20) : listToShow).map((order) =>
                renderFlatMobileCard(order)
              )}
            </div>
          );
        })()}
        </div>

        {/* Mobile Floating Revisar Pedidos CTA (above bottom navigation capsule) */}
        {tableTab === 'por-confirmar' && porConfirmarOrders.length > 0 && !mobileSelectionMode && (
          <div className="fixed bottom-[max(4.25rem,calc(4.25rem+env(safe-area-inset-bottom)))] left-3 right-3 z-[35]">
            <Button
              type="button"
              onClick={() => setReviewModalOpen(true)}
              className="w-full h-12 px-4 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-bold shadow-[0_8px_24px_rgba(15,23,42,0.22)] tabular-nums select-none active:scale-[0.98]"
            >
              <IoCheckmarkCircle className="w-4 h-4 shrink-0" />
              <span>
                Revisar {porConfirmarOrders.length}{' '}
                {porConfirmarOrders.length === 1 ? 'pedido' : 'pedidos'}
              </span>
            </Button>
          </div>
        )}

        {/* Mobile Floating Selection Action Bar */}
        {mobileSelectionMode && selectedIds.length > 0 && (
          <div className="fixed bottom-[max(4.25rem,calc(4.25rem+env(safe-area-inset-bottom)))] left-3 right-3 z-50">
            <Button
              type="button"
              onClick={() => setMobileBulkSheetOpen(true)}
              className="w-full h-12 px-4 rounded-2xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-bold shadow-xl justify-between select-none active:scale-[0.98]"
            >
              <span className="tabular-nums">{selectedIds.length} Seleccionados</span>
              <span>Acciones</span>
            </Button>
          </div>
        )}
      </div>

      {/* =====================================================================
          MOBILE BOTTOM SHEETS
         ===================================================================== */}
      <Sheet open={mobileNewSheetOpen} onOpenChange={setMobileNewSheetOpen}>
        <SheetContent
          side="bottom"
          className="max-h-[88dvh] overflow-y-auto p-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] gap-2 md:hidden"
        >
          <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto" />
          <SheetHeader className="p-0 border-0">
            <SheetTitle>Nuevo pedido</SheetTitle>
            <SheetDescription className="sr-only">
              Selecciona cómo crear un nuevo pedido.
            </SheetDescription>
          </SheetHeader>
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
            className="w-full min-h-12 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 active:bg-slate-50 flex items-center gap-2.5 text-left cursor-pointer transition-colors select-none"
          >
            <div className="w-9 h-9 rounded-lg bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
              <MenuCajaIcon className="w-4 h-4" />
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
            className="w-full min-h-12 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 active:bg-slate-50 flex items-center gap-2.5 text-left cursor-pointer transition-colors select-none"
          >
            <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <IoAddOutline className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900">Pedido manual</div>
              <div className="text-xs text-slate-500">WhatsApp, Instagram o teléfono</div>
            </div>
          </button>
        </SheetContent>
      </Sheet>

      <Sheet open={mobileMoreSheetOpen} onOpenChange={setMobileMoreSheetOpen}>
        <SheetContent
          side="bottom"
          className="max-h-[88dvh] overflow-y-auto p-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] gap-1.5 md:hidden"
        >
          <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto" />
          <SheetHeader className="p-0 pb-1 border-0">
            <SheetTitle>Opciones</SheetTitle>
            <SheetDescription className="sr-only">
              Acciones de selección, exportación y visualización de pedidos.
            </SheetDescription>
          </SheetHeader>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setMobileMoreSheetOpen(false);
              setMobileSelectionMode(true);
              setSelectedIds([]);
            }}
            className="w-full h-11 px-3 justify-start gap-2.5 rounded-xl border-slate-200 text-sm font-semibold text-slate-800 select-none active:scale-[0.98]"
          >
            <IoCheckboxOutline className="w-4 h-4 text-[#164e43]" />
            <span>Seleccionar pedidos</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setMobileMoreSheetOpen(false);
              void exportOrdersToExcel(tableOrders, settings);
            }}
            className="w-full h-11 px-3 justify-start gap-2.5 rounded-xl border-slate-200 text-sm font-semibold text-slate-800 select-none active:scale-[0.98]"
          >
            <IoDownloadOutline className="w-4 h-4 text-[#164e43]" />
            <span>Exportar Excel (.xlsx)</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setMobileMoreSheetOpen(false);
              exportOrdersToCsv(tableOrders, settings);
            }}
            className="w-full h-11 px-3 justify-start gap-2.5 rounded-xl border-slate-200 text-sm font-semibold text-slate-800 select-none active:scale-[0.98]"
          >
            <IoDownloadOutline className="w-4 h-4 text-slate-500" />
            <span>Exportar CSV</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setMobileMoreSheetOpen(false);
              setPdfExportModalState({ open: true });
            }}
            className="w-full h-11 px-3 justify-start gap-2.5 rounded-xl border-slate-200 text-sm font-semibold text-slate-800 select-none active:scale-[0.98]"
          >
            <IoCubeOutline className="w-4 h-4 text-slate-500" />
            <span>Pedidos en PDF...</span>
          </Button>
          <label className="w-full min-h-11 px-3 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between text-sm font-semibold text-slate-800 cursor-pointer">
            <span>Mostrar pedidos de prueba</span>
            <Switch
              checked={showTestOrders}
              onCheckedChange={setShowTestOrders}
              aria-label="Mostrar pedidos de prueba"
            />
          </label>
        </SheetContent>
      </Sheet>

      <Sheet open={mobileBulkSheetOpen} onOpenChange={setMobileBulkSheetOpen}>
        <SheetContent
          side="bottom"
          className="max-h-[88dvh] overflow-y-auto p-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] gap-3 md:hidden"
        >
          <SheetHeader className="p-0 border-0">
            <SheetTitle className="tabular-nums">
              {selectedIds.length} Seleccionados
            </SheetTitle>
            <SheetDescription className="sr-only">
              Acciones en lote para los pedidos seleccionados.
            </SheetDescription>
          </SheetHeader>

          <div className="space-y-1">
            <div className="text-xs font-bold uppercase text-slate-400">DESCARGAR PDF</div>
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
                className="w-full min-h-12 p-3 text-left hover:bg-slate-50 active:bg-slate-50 cursor-pointer select-none"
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
                className="w-full min-h-12 p-3 text-left hover:bg-slate-50 active:bg-slate-50 cursor-pointer select-none"
              >
                <div className="text-sm font-bold text-slate-900">Para separar</div>
                <div className="text-xs text-slate-500">Fotos de cada producto</div>
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-xs font-bold uppercase text-slate-400">MOVER ESTADO</div>
            <div className="grid grid-cols-2 gap-1.5">
              {WORKFLOW_STAGE_ORDER.map((stKey) => (
                <Button
                  key={stKey}
                  type="button"
                  variant="outline"
                  onClick={() => void handleBulkMoveStage(stKey)}
                  className="min-h-11 h-auto px-2.5 py-2 rounded-xl border-slate-200 justify-start text-xs font-semibold text-slate-800 select-none active:scale-[0.98]"
                >
                  <span className={`w-2 h-2 rounded-full shrink-0 ${STAGE_META[stKey].dotClass}`} />
                  <span className="truncate">{STAGE_META[stKey].label}</span>
                </Button>
              ))}
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={mobileFilterSheetOpen} onOpenChange={setMobileFilterSheetOpen}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="max-h-[88dvh] overflow-y-auto p-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] gap-3 md:hidden"
        >
          <div className="flex items-center justify-between">
            <SheetTitle>Filtrar pedidos</SheetTitle>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearAllFilters}
              className="min-h-11 px-2.5 text-xs font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 select-none active:scale-[0.98]"
            >
              Limpiar todo
            </Button>
          </div>
          <SheetDescription className="sr-only">
            Filtra los pedidos por condición de pago, canal de venta o envío.
          </SheetDescription>
          <div className="space-y-2.5">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Condición de pago
              </Label>
              <Select
                value={filterPayment}
                onValueChange={(v) => setFilterPayment(v as any)}
              >
                <SelectTrigger className="h-11 rounded-xl text-base">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-[130]">
                  <SelectItem value="Todos">Todos</SelectItem>
                  {(Object.keys(PAYMENT_CONDITION_META) as OrderPaymentCondition[]).map((pk) => (
                    <SelectItem key={pk} value={pk}>
                      {PAYMENT_CONDITION_META[pk].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Canal de venta
              </Label>
              <Select value={filterChannel} onValueChange={setFilterChannel}>
                <SelectTrigger className="h-11 rounded-xl text-base">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-[130]">
                  <SelectItem value="Todos">Todos</SelectItem>
                  {SALES_CHANNELS.map((ch) => (
                    <SelectItem key={ch} value={ch}>
                      {ch}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Envío
              </Label>
              <Select value={filterCarrier} onValueChange={setFilterCarrier}>
                <SelectTrigger className="h-11 rounded-xl text-base">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-[130]">
                  <SelectItem value="Todos">Todos</SelectItem>
                  {shippingOptions.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <Button
            type="button"
            onClick={() => setMobileFilterSheetOpen(false)}
            className="w-full h-12 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-bold select-none active:scale-[0.98]"
          >
            Ver resultados
          </Button>
        </SheetContent>
      </Sheet>

      {(() => {
        const target = mobileCarrierOrderId
          ? orders.find((o) => o.id === mobileCarrierOrderId)
          : null;
        const open = Boolean(target && !isOrderFinalized(target));
        return (
          <Sheet
            open={open}
            onOpenChange={(next) => {
              if (!next) setMobileCarrierOrderId(null);
            }}
          >
            <SheetContent
              side="bottom"
              className="max-h-[88dvh] overflow-y-auto p-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] gap-1.5 md:hidden"
            >
              {target && (
                <>
                  <SheetHeader className="p-0 border-0">
                    <SheetTitle>
                      Elegir envío — #{getOrderDisplayNumber(target)}
                    </SheetTitle>
                    <SheetDescription className="sr-only">
                      Selecciona el método de envío para el pedido.
                    </SheetDescription>
                  </SheetHeader>
                  {shippingOptions.length === 0 ? (
                    <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                      No hay métodos de envío activos. Configúralos en Ajustes → Envíos y plazos.
                    </p>
                  ) : (
                    shippingOptions.map((opt) => (
                      <Button
                        key={opt}
                        type="button"
                        variant="outline"
                        onClick={() => void handleCarrierChange(target, opt)}
                        className="w-full h-11 px-3 rounded-xl border-slate-200 justify-start text-sm font-semibold text-slate-800 select-none active:scale-[0.98]"
                      >
                        {opt}
                      </Button>
                    ))
                  )}
                </>
              )}
            </SheetContent>
          </Sheet>
        );
      })()}

      {/* =====================================================================
          MODALS & DETAIL DRAWER
         ===================================================================== */}
      <OrderDetailModal
        order={selectedOrder}
        settings={settings}
        products={products}
        onClose={closeOrderModal}
        onUpdateStatus={onUpdateOrderStatus}
        onPatchOrder={onPatchOrder}
        onRequestReject={(ord) => setRejectModalState({ open: true, orders: [ord] })}
        onRequestDelete={(ord) => {
          if (!resolveStorePermissions(settings).canDeleteOrders) {
            notifyAction('Tu rol Usuario no puede eliminar pedidos.', 'error');
            return;
          }
          closeOrderModal();
          onRequestDeleteOrder(ord);
        }}
        onOnlinePaymentGenerated={onOnlinePaymentGenerated}
        routeOrderStage={routeOrderStage}
        routeOrderSection={routeOrderSection}
        onOrderSectionChange={(section) => {
          if (!selectedOrder) return;
          onOrderRouteChange?.(
            { orderId: selectedOrder.id, orderStage: null, orderSection: section },
            'replace'
          );
        }}
        onOrderStageRouteSync={(nextStage) => {
          if (!selectedOrder) return;
          onOrderRouteChange?.(
            { orderId: selectedOrder.id, orderStage: nextStage, orderSection: null },
            'replace'
          );
        }}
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

    </div>
  );
};

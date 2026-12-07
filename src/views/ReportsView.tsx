import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Funnel,
  FunnelChart,
  XAxis,
  YAxis,
} from 'recharts';
import { es } from 'date-fns/locale';
import { Order, Product, StoreVisit } from '../types';
import {
  IoAddOutline,
  IoCalendarOutline,
  IoCheckmarkOutline,
  IoChevronDownOutline,
  IoCloseOutline,
  IoCreateOutline,
  IoDownloadOutline,
  IoEllipsisHorizontal,
  IoFunnelOutline,
  IoHelpCircleOutline,
  IoTrashOutline,
} from '../components/Icons';
import { notifyAction } from '../components/ActionToast';
import { createSessionSwrStore } from '../lib/swrStorage';
import {
  fetchReportsConversationMetricsApi,
  ReportsClientMessageMetricItem,
  ReportsConversationMetricItem,
} from '../services/chatbotService';
import { getCurrencySymbol } from './orders/orderHelpers';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '../components/ui/chart';
import { Button } from '../components/ui/button';
import { Calendar } from '../components/ui/calendar';
import { Card } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Checkbox } from '../components/ui/checkbox';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs';
import { AnimatedNumber } from '../components/dashboardblocks/animated-number';
import { FunnelBar } from '../components/dashboardblocks/funnel';
import { HeatmapGrid, HeatmapLegend } from '../components/dashboardblocks/heatmap';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '../components/ui/sheet';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '../components/ui/popover';
import {
  DEFAULT_WIDGET_IDS,
  loadWorkspaceConfig,
  MetricsWorkspaceConfig,
  saveWorkspaceConfigSection,
} from '../services/workspaceConfigService';

interface ReportsViewProps {
  orders?: Order[];
  visits?: StoreVisit[];
  products?: Product[];
  categories?: string[];
  storeSlug?: string;
  currency?: string;
  activeSection?: string;
  onSectionChange?: (section: string) => void;
}

const reportsConvSwr = createSessionSwrStore<{
  conversations: ReportsConversationMetricItem[];
  clientMessages: ReportsClientMessageMetricItem[];
}>('reports-conversations', {
  ttlMs: 5 * 60 * 1000,
  maxEntries: 5,
});

type DateRangeKey = '7d' | '30d' | 'month' | 'custom';
type GranularityKey = 'diario' | 'semanal' | 'mensual';

interface WidgetDefinition {
  id: string;
  title: string;
  description: string;
  kind: 'KPI' | 'Gráfico';
}

const ALL_WIDGET_DEFS: WidgetDefinition[] = [
  {
    id: 'monto_pedidos',
    title: 'Monto en pedidos',
    description: 'Monto de los pedidos cerrados en el período.',
    kind: 'KPI',
  },
  {
    id: 'ventas',
    title: 'Ventas',
    description: 'Ventas del período, incluidas las recompras.',
    kind: 'KPI',
  },
  {
    id: 'pedidos',
    title: 'Pedidos',
    description: 'Número de pedidos cerrados en el período.',
    kind: 'KPI',
  },
  {
    id: 'conversaciones',
    title: 'Conversaciones',
    description: 'Conversaciones iniciadas por clientes en el período.',
    kind: 'KPI',
  },
  {
    id: 'tasa_conversion',
    title: 'Tasa de conversión',
    description: 'Porcentaje de conversaciones que terminan en un pedido válido.',
    kind: 'KPI',
  },
  {
    id: 'visitas_web',
    title: 'Visitas web',
    description: 'Visitas únicas registradas en tu catálogo o tienda web.',
    kind: 'KPI',
  },
  {
    id: 'ticket_promedio',
    title: 'Ticket promedio por pedido',
    description: 'Monto promedio por cada pedido cerrado en el período.',
    kind: 'KPI',
  },
  {
    id: 'funnel_conversion',
    title: 'Funnel de conversión',
    description: 'De cada 100 conversaciones que entran, así se distribuyen hasta la venta.',
    kind: 'Gráfico',
  },
  {
    id: 'ventas_periodo',
    title: 'Ventas por período',
    description: 'Evolución de ventas según la granularidad seleccionada.',
    kind: 'Gráfico',
  },
  {
    id: 'clientes_ventas',
    title: 'Clientes y ventas',
    description: 'Comparativa de clientes, pedidos con venta y tasa de conversión.',
    kind: 'Gráfico',
  },
  {
    id: 'horarios_actividad',
    title: 'Horarios de mayor actividad y de mayor venta',
    description: 'Mapa de calor por franja horaria y día de la semana.',
    kind: 'Gráfico',
  },
  {
    id: 'top_productos',
    title: 'Top productos vendidos',
    description: 'Productos con mayor volumen e ingresos en el período.',
    kind: 'Gráfico',
  },
];

const STATUS_OPTIONS = [
  'Histórico',
  'Pendiente',
  'Confirmado',
  'Cobrado',
  'Enviado',
  'Entregado',
  'Cancelado',
  'Rechazado',
];

const CHANNEL_OPTIONS = ['WhatsApp', 'Catálogo web', 'Caja', 'Instagram'];

const MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function toYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseOrderDate(order: any): Date | null {
  const raw = order?.createdAt || order?.dateStr;
  if (!raw) return null;
  if (raw instanceof Date) return isNaN(raw.getTime()) ? null : raw;
  const str = String(raw).trim();
  const iso = new Date(str);
  if (!isNaN(iso.getTime())) return iso;
  const match = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (match) {
    const d = new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function parseVisitDate(visit: StoreVisit): Date | null {
  if (!visit?.visitedAt) return null;
  const d = visit.visitedAt instanceof Date ? visit.visitedAt : new Date(String(visit.visitedAt));
  return isNaN(d.getTime()) ? null : d;
}

function parseIsoDate(iso?: string | null): Date | null {
  if (!iso) return null;
  const d = new Date(String(iso));
  return isNaN(d.getTime()) ? null : d;
}

function formatMoney(amount: number, currency?: string): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const sym = getCurrencySymbol(currency);
  return `${sym} ${safe.toLocaleString('en-US', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatShortDateEs(ymd: string): string {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return ymd;
  const monthName = MONTHS_ES[Number(m[2]) - 1] || m[2];
  return `${Number(m[3])} ${monthName}`;
}

function parseYmdLocal(ymd: string | undefined): Date | undefined {
  if (!ymd) return undefined;
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return undefined;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  orders = [],
  visits = [],
  products = [],
  storeSlug,
  currency = 'PEN',
  activeSection,
  onSectionChange,
}) => {
  const [wsBundle, setWsBundle] = useState(() => loadWorkspaceConfig(storeSlug));
  const metricsCfg: MetricsWorkspaceConfig = wsBundle.metrics;
  const routePanelId = useMemo(() => {
    if (!activeSection) return undefined;
    const clean = activeSection.trim();
    if (!clean || clean.toLowerCase() === 'principales' || clean.toLowerCase() === 'principal') {
      return 'principal';
    }
    return clean;
  }, [activeSection]);
  const [convMetrics, setConvMetrics] = useState<{
    conversations: ReportsConversationMetricItem[];
    clientMessages: ReportsClientMessageMetricItem[];
  }>(() => reportsConvSwr.get(storeSlug || 'default') ?? { conversations: [], clientMessages: [] });

  useEffect(() => {
    let active = true;
    const cacheKey = storeSlug || 'default';
    const cached = reportsConvSwr.get(cacheKey);
    if (cached) {
      setConvMetrics(cached);
    }

    const loadConversationMetrics = async () => {
      const res = await fetchReportsConversationMetricsApi(storeSlug);
      if (!active || !res.success) return;
      const next = {
        conversations: res.conversations,
        clientMessages: res.clientMessages,
      };
      reportsConvSwr.set(cacheKey, next);
      setConvMetrics(next);
    };

    void loadConversationMetrics();

    const onStoreInvalidate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ scopes?: string[] }>)?.detail;
      const scopes = detail?.scopes || [];
      if (
        scopes.includes('conversations') ||
        scopes.includes('orders') ||
        scopes.includes('all')
      ) {
        void loadConversationMetrics();
      }
    };
    window.addEventListener('lidini:store-invalidate', onStoreInvalidate);
    return () => {
      active = false;
      window.removeEventListener('lidini:store-invalidate', onStoreInvalidate);
    };
  }, [storeSlug]);

  useEffect(() => {
    setWsBundle(loadWorkspaceConfig(storeSlug));
    const onWsChanged = (e: Event) => {
      const section = (e as CustomEvent)?.detail?.section;
      if (section === 'workspaceHydration' || section === 'serverHydration') {
        setWsBundle(loadWorkspaceConfig(storeSlug));
      }
    };
    window.addEventListener('lidini:workspace-cfg-changed', onWsChanged);
    return () => window.removeEventListener('lidini:workspace-cfg-changed', onWsChanged);
  }, [storeSlug]);

  const updateMetrics = (next: Partial<MetricsWorkspaceConfig>) => {
    const merged: MetricsWorkspaceConfig = { ...metricsCfg, ...next };
    setWsBundle((prev) => ({ ...prev, metrics: merged }));
    saveWorkspaceConfigSection(storeSlug, 'metrics', merged);
  };
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([...STATUS_OPTIONS]);
  const [selectedChannels, setSelectedChannels] = useState<string[]>([...CHANNEL_OPTIONS]);
  const [isEditingWidgets, setIsEditingWidgets] = useState(false);
  const [topProductsView, setTopProductsView] = useState<'chart' | 'list'>('chart');

  // Popovers & Modals
  const [newPanelModalOpen, setNewPanelModalOpen] = useState(false);
  const [newPanelName, setNewPanelName] = useState('');
  const [panelToDelete, setPanelToDelete] = useState<{ id: string; name: string } | null>(null);

  const [filterPopoverOpen, setFilterPopoverOpen] = useState(false);
  const [datePopoverOpen, setDatePopoverOpen] = useState(false);

  const [addWidgetOpen, setAddWidgetOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const today = useMemo(() => new Date(), []);
  const todayYmd = useMemo(() => toYMD(today), [today]);

  const dateBounds = useMemo(() => {
    const end = new Date();
    const start = new Date();
    if (metricsCfg.dateRange === '7d') {
      start.setDate(start.getDate() - 6);
      return { from: toYMD(start), to: todayYmd, label: 'Últimos 7 días' };
    }
    if (metricsCfg.dateRange === '30d') {
      start.setDate(start.getDate() - 29);
      return { from: toYMD(start), to: todayYmd, label: 'Últimos 30 días' };
    }
    if (metricsCfg.dateRange === 'month') {
      const mStart = new Date(end.getFullYear(), end.getMonth(), 1);
      return { from: toYMD(mStart), to: todayYmd, label: 'Este mes' };
    }
    const f = metricsCfg.customFrom || toYMD(new Date(end.getTime() - 29 * 86400000));
    const t = metricsCfg.customTo || todayYmd;
    return {
      from: f <= t ? f : t,
      to: t >= f ? t : f,
      label: `${formatShortDateEs(f)} - ${formatShortDateEs(t)}`,
    };
  }, [metricsCfg.dateRange, metricsCfg.customFrom, metricsCfg.customTo, todayYmd]);

  const prevDateBounds = useMemo(() => {
    const [fy, fm, fd] = dateBounds.from.split('-').map(Number);
    const [ty, tm, td] = dateBounds.to.split('-').map(Number);
    const fDate = new Date(fy, fm - 1, fd);
    const tDate = new Date(ty, tm - 1, td);
    const span = Math.max(1, Math.round((tDate.getTime() - fDate.getTime()) / 86400000) + 1);
    const prevEnd = new Date(fDate);
    prevEnd.setDate(prevEnd.getDate() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setDate(prevStart.getDate() - (span - 1));
    return { from: toYMD(prevStart), to: toYMD(prevEnd) };
  }, [dateBounds]);

  const resolveOrderChannel = (order: Order): string => {
    const raw = (order.salesChannel || order.orderOrigin || '').toLowerCase();
    if (raw.includes('caja') || raw.includes('pos')) return 'Caja';
    if (raw.includes('insta')) return 'Instagram';
    if (raw.includes('whats') || raw.includes('chat')) return 'WhatsApp';
    return 'Catálogo web';
  };

  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      const status = order.status || 'Pendiente';
      if (!selectedStatuses.includes(status)) return false;
      const ch = resolveOrderChannel(order);
      if (!selectedChannels.includes(ch)) return false;
      const dt = parseOrderDate(order);
      if (!dt) return false;
      const ymd = toYMD(dt);
      return ymd >= dateBounds.from && ymd <= dateBounds.to;
    });
  }, [orders, selectedStatuses, selectedChannels, dateBounds]);

  const validOrders = useMemo(
    () => filteredOrders.filter((o) => o.status !== 'Cancelado' && o.status !== 'Rechazado'),
    [filteredOrders]
  );

  const prevFilteredOrders = useMemo(() => {
    return orders.filter((order) => {
      const status = order.status || 'Pendiente';
      if (!selectedStatuses.includes(status)) return false;
      if (!selectedChannels.includes(resolveOrderChannel(order))) return false;
      const dt = parseOrderDate(order);
      if (!dt) return false;
      const ymd = toYMD(dt);
      return ymd >= prevDateBounds.from && ymd <= prevDateBounds.to;
    });
  }, [orders, selectedStatuses, selectedChannels, prevDateBounds]);

  const prevValidOrders = useMemo(
    () => prevFilteredOrders.filter((o) => o.status !== 'Cancelado' && o.status !== 'Rechazado'),
    [prevFilteredOrders]
  );

  const getVisitYmd = (v: StoreVisit): string | null => {
    if (typeof v.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.day)) {
      return v.day;
    }
    const dt = parseVisitDate(v);
    return dt ? toYMD(dt) : null;
  };

  const filteredVisits = useMemo(() => {
    return visits.filter((v) => {
      const ymd = getVisitYmd(v);
      if (!ymd) return false;
      return ymd >= dateBounds.from && ymd <= dateBounds.to;
    });
  }, [visits, dateBounds]);

  const filteredVisitsCount = useMemo(
    () =>
      filteredVisits.reduce(
        (sum, v) => sum + (v.count != null ? Number(v.count) || 0 : 1),
        0
      ),
    [filteredVisits]
  );

  const prevVisitsCount = useMemo(() => {
    return visits.reduce((sum, v) => {
      const ymd = getVisitYmd(v);
      if (!ymd) return sum;
      return ymd >= prevDateBounds.from && ymd <= prevDateBounds.to
        ? sum + (v.count != null ? Number(v.count) || 0 : 1)
        : sum;
    }, 0);
  }, [visits, prevDateBounds]);

  const filteredConversations = useMemo(() => {
    return convMetrics.conversations.filter((c) => {
      if (!selectedChannels.includes(c.channel || 'WhatsApp')) return false;
      const dt = parseIsoDate(c.createdAt);
      if (!dt) return false;
      const ymd = toYMD(dt);
      return ymd >= dateBounds.from && ymd <= dateBounds.to;
    });
  }, [convMetrics.conversations, selectedChannels, dateBounds]);

  const prevConversations = useMemo(() => {
    return convMetrics.conversations.filter((c) => {
      if (!selectedChannels.includes(c.channel || 'WhatsApp')) return false;
      const dt = parseIsoDate(c.createdAt);
      if (!dt) return false;
      const ymd = toYMD(dt);
      return ymd >= prevDateBounds.from && ymd <= prevDateBounds.to;
    });
  }, [convMetrics.conversations, selectedChannels, prevDateBounds]);

  const filteredClientMessages = useMemo(() => {
    return convMetrics.clientMessages.filter((m) => {
      if (!selectedChannels.includes(m.channel || 'WhatsApp')) return false;
      const dt = parseIsoDate(m.createdAt);
      if (!dt) return false;
      const ymd = toYMD(dt);
      return ymd >= dateBounds.from && ymd <= dateBounds.to;
    });
  }, [convMetrics.clientMessages, selectedChannels, dateBounds]);

  const totalOrderAmount = useMemo(
    () => validOrders.reduce((acc, o) => acc + (Number(o.amount) || 0), 0),
    [validOrders]
  );
  const prevOrderAmount = useMemo(
    () => prevValidOrders.reduce((acc, o) => acc + (Number(o.amount) || 0), 0),
    [prevValidOrders]
  );

  const ventasCount = validOrders.length;
  const pedidosCount = filteredOrders.length;
  const conversacionesCount = filteredConversations.length;
  const prevConversacionesCount = prevConversations.length;
  const convertedConversationsCount = useMemo(
    () => filteredConversations.filter((c) => c.isSale).length,
    [filteredConversations]
  );
  const prevConvertedConversationsCount = useMemo(
    () => prevConversations.filter((c) => c.isSale).length,
    [prevConversations]
  );
  const conversionPct =
    conversacionesCount > 0
      ? Math.min(100, (convertedConversationsCount / conversacionesCount) * 100)
      : 0;
  const prevConversionPct =
    prevConversacionesCount > 0
      ? Math.min(100, (prevConvertedConversationsCount / prevConversacionesCount) * 100)
      : 0;
  const avgTicket = ventasCount > 0 ? totalOrderAmount / ventasCount : 0;

  const uniqueCustomersCount = useMemo(() => {
    const keys = new Set<string>();
    validOrders.forEach((o) => {
      const k = o.customerPhone || o.customerEmail || o.customerName || o.id;
      if (k) keys.add(String(k));
    });
    return keys.size;
  }, [validOrders]);

  const computeDelta = (curr: number, prev: number) => {
    if (!metricsCfg.comparePrevious) return null;
    if (prev === 0 && curr === 0) return { label: '0% vs período ant.', positive: true };
    if (prev === 0) return { label: '+100% vs período ant.', positive: true };
    const pct = ((curr - prev) / prev) * 100;
    const sign = pct >= 0 ? '+' : '';
    return {
      label: `${sign}${pct.toFixed(1).replace(/\.0$/, '')}% vs período ant.`,
      positive: pct >= 0,
    };
  };

  // Time series buckets according to granularity
  const seriesBuckets = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        label: string;
        sales: number;
        amount: number;
        customers: Set<string>;
        conversations: number;
        convSales: number;
      }
    >();

    const getBucket = (dt: Date) => {
      if (metricsCfg.granularity === 'mensual') {
        const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
        const label = `${MONTHS_ES[dt.getMonth()]} ${String(dt.getFullYear()).slice(2)}`;
        return { key, label };
      }
      if (metricsCfg.granularity === 'semanal') {
        const copy = new Date(dt);
        const day = copy.getDay();
        const diff = copy.getDate() - day + (day === 0 ? -6 : 1);
        copy.setDate(diff);
        const key = toYMD(copy);
        const label = formatShortDateEs(key);
        return { key, label };
      }
      const key = toYMD(dt);
      const label = formatShortDateEs(key);
      return { key, label };
    };

    validOrders.forEach((o) => {
      const dt = parseOrderDate(o);
      if (!dt) return;
      const { key, label } = getBucket(dt);
      const entry = map.get(key) || {
        key,
        label,
        sales: 0,
        amount: 0,
        customers: new Set<string>(),
        conversations: 0,
        convSales: 0,
      };
      entry.sales += 1;
      entry.amount += Number(o.amount) || 0;
      entry.customers.add(String(o.customerPhone || o.customerName || o.id));
      map.set(key, entry);
    });

    filteredConversations.forEach((c) => {
      const dt = parseIsoDate(c.createdAt);
      if (!dt) return;
      const { key, label } = getBucket(dt);
      const entry = map.get(key) || {
        key,
        label,
        sales: 0,
        amount: 0,
        customers: new Set<string>(),
        conversations: 0,
        convSales: 0,
      };
      entry.conversations += 1;
      if (c.isSale) entry.convSales += 1;
      map.set(key, entry);
    });

    const sorted = Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
    if (sorted.length === 0) {
      return [
        {
          key: todayYmd,
          label: formatShortDateEs(todayYmd),
          sales: 0,
          amount: 0,
          customers: 0,
          conversion: 0,
        },
      ];
    }
    return sorted.slice(-10).map((b) => {
      return {
        key: b.key,
        label: b.label,
        sales: b.sales,
        amount: b.amount,
        customers: b.customers.size,
        conversion:
          b.conversations > 0
            ? Math.min(100, Math.round((b.convSales / b.conversations) * 100))
            : 0,
      };
    });
  }, [validOrders, filteredConversations, metricsCfg.granularity, todayYmd]);

  // Heatmap 7 rows (hours) x 7 cols (Lun..Dom)
  const heatmapData = useMemo(() => {
    const hourRows = [3, 6, 9, 12, 15, 18, 21];
    const grid = hourRows.map(() => [0, 0, 0, 0, 0, 0, 0]);
    const useSalesOnly = metricsCfg.heatmapMetric === 'ventas';
    const sourcePoints: Array<{ dt: Date; weight: number }> = [];

    if (!useSalesOnly) {
      if (filteredClientMessages.length > 0) {
        filteredClientMessages.forEach((m) => {
          const dt = parseIsoDate(m.createdAt);
          if (dt) sourcePoints.push({ dt, weight: Math.max(1, Number(m.count) || 1) });
        });
      } else {
        filteredConversations.forEach((c) => {
          const dt = parseIsoDate(c.createdAt);
          if (dt) sourcePoints.push({ dt, weight: 1 });
        });
      }
    }
    validOrders.forEach((o) => {
      const dt = parseOrderDate(o);
      if (dt) sourcePoints.push({ dt, weight: 1 });
    });

    sourcePoints.forEach(({ dt, weight }) => {
      const hr = dt.getHours();
      let closestRow = 0;
      let bestDist = 999;
      hourRows.forEach((targetHr, idx) => {
        const dist = Math.abs(hr - targetHr);
        if (dist < bestDist) {
          bestDist = dist;
          closestRow = idx;
        }
      });
      const colIdx = (dt.getDay() + 6) % 7;
      grid[closestRow][colIdx] += weight;
    });

    const maxVal = Math.max(1, ...grid.flat());
    return { hourRows, grid, maxVal };
  }, [filteredClientMessages, filteredConversations, validOrders, metricsCfg.heatmapMetric]);

  const topProducts = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number; category: string }>();
    validOrders.forEach((o) => {
      (o.items || []).forEach((it: any) => {
        const name = it.name || 'Producto';
        const qty = Number(it.quantity) || 1;
        const rev = (Number(it.price) || 0) * qty;
        const matched = products.find((p) => p.id === it.productId || p.name === name);
        const cat = matched?.category || 'General';
        const curr = map.get(name) || { name, qty: 0, revenue: 0, category: cat };
        curr.qty += qty;
        curr.revenue += rev;
        map.set(name, curr);
      });
    });
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty)
      .slice(0, 6);
  }, [validOrders, products]);

  const resolvedPanelId = useMemo(() => {
    if (routePanelId && metricsCfg.panels.some((p) => p.id === routePanelId)) {
      return routePanelId;
    }
    return metricsCfg.activePanelId;
  }, [routePanelId, metricsCfg.panels, metricsCfg.activePanelId]);

  const activePanel =
    metricsCfg.panels.find((p) => p.id === resolvedPanelId) || metricsCfg.panels[0];
  const activeWidgetIds = activePanel?.widgetIds || DEFAULT_WIDGET_IDS;
  const canDeletePanel = (panelId: string) =>
    panelId !== 'principal' && metricsCfg.panels.length > 1;

  const panelIdToRouteSection = (panelId: string) =>
    panelId === 'principal' ? 'principales' : panelId;

  const toggleWidgetInPanel = (widgetId: string) => {
    const exists = activeWidgetIds.includes(widgetId);
    const nextIds = exists
      ? activeWidgetIds.filter((id) => id !== widgetId)
      : [...activeWidgetIds, widgetId];
    const nextPanels = metricsCfg.panels.map((p) =>
      p.id === activePanel.id ? { ...p, widgetIds: nextIds } : p
    );
    updateMetrics({ panels: nextPanels });
  };

  const handleCreatePanel = () => {
    const clean = newPanelName.trim();
    if (!clean) return;
    const id = `panel-${Date.now()}`;
    const nextPanels = [
      ...metricsCfg.panels,
      { id, name: clean, widgetIds: [...DEFAULT_WIDGET_IDS] },
    ];
    updateMetrics({ panels: nextPanels, activePanelId: id });
    onSectionChange?.(panelIdToRouteSection(id));
    setNewPanelName('');
    setNewPanelModalOpen(false);
    notifyAction(`Panel "${clean}" creado`, 'success');
  };

  const handleConfirmDeletePanel = () => {
    if (!panelToDelete || !canDeletePanel(panelToDelete.id)) {
      setPanelToDelete(null);
      return;
    }
    const nextPanels = metricsCfg.panels.filter((p) => p.id !== panelToDelete.id);
    const fallbackId =
      nextPanels.find((p) => p.id === 'principal')?.id || nextPanels[0]?.id || 'principal';
    const nextActiveId =
      activePanel?.id === panelToDelete.id ? fallbackId : activePanel?.id || fallbackId;
    if (activePanel?.id === panelToDelete.id) {
      setIsEditingWidgets(false);
    }
    updateMetrics({ panels: nextPanels, activePanelId: nextActiveId });
    onSectionChange?.(panelIdToRouteSection(nextActiveId));
    notifyAction(`Panel "${panelToDelete.name}" eliminado`, 'info');
    setPanelToDelete(null);
  };

  const handleExportCsv = () => {
    const headers = ['Fecha', 'Nro Pedido', 'Cliente', 'Canal', 'Estado', 'Monto'];
    const rows = filteredOrders.map((o) => [
      toYMD(parseOrderDate(o) || new Date()),
      o.orderNumber || o.id,
      (o.customerName || 'Cliente').replace(/,/g, ' '),
      resolveOrderChannel(o),
      o.status || 'Pendiente',
      Number(o.amount || 0).toFixed(2),
    ]);
    const csvContent = [headers, ...rows].map((r) => r.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lidini-metricas-${dateBounds.from}-a-${dateBounds.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notifyAction('Reporte exportado en CSV', 'success');
  };

  const granularityLabel =
    metricsCfg.granularity === 'diario'
      ? 'Diario'
      : metricsCfg.granularity === 'semanal'
      ? 'Semanal'
      : 'Mensual';

  const kpiWidgetsOrder = activeWidgetIds.filter((id) =>
    [
      'monto_pedidos',
      'ventas',
      'pedidos',
      'conversaciones',
      'tasa_conversion',
      'visitas_web',
      'ticket_promedio',
    ].includes(id)
  );

  // Funnel stats (100% real conversation data)
  const funnelIncoming = conversacionesCount;
  const funnelReplied = useMemo(
    () => filteredConversations.filter((c) => c.hasReply).length,
    [filteredConversations]
  );
  const funnelSales = convertedConversationsCount;
  const funnelIncomingPct = funnelIncoming > 0 ? 100 : 0;
  const funnelRepliedPct = funnelIncoming > 0 ? Math.round((funnelReplied / funnelIncoming) * 100) : 0;
  const funnelSalesPct = funnelIncoming > 0 ? Math.round((funnelSales / funnelIncoming) * 100) : 0;

  const funnelChartData = useMemo(() => {
    const base = Math.max(1, funnelIncoming);
    return [
      {
        stage: 'Entrantes',
        value: base,
        actualCount: funnelIncoming,
        pct: funnelIncomingPct,
        fill: '#062019',
      },
      {
        stage: 'Respondidas',
        value: funnelIncoming > 0 ? Math.max(base * 0.48, funnelReplied) : 0,
        actualCount: funnelReplied,
        pct: funnelRepliedPct,
        fill: '#cbd5e1',
      },
      {
        stage: 'Con venta',
        value: funnelIncoming > 0 ? Math.max(base * 0.24, funnelSales) : 0,
        actualCount: funnelSales,
        pct: funnelSalesPct,
        fill: '#164e43',
      },
    ];
  }, [funnelIncoming, funnelIncomingPct, funnelReplied, funnelSales, funnelRepliedPct, funnelSalesPct]);

  return (
    <div className="w-full max-w-[92.5rem] mx-auto px-3 sm:px-4 pt-1.5 pb-12 md:pb-3 space-y-2.5">
      {/* Header & Controls */}
      <div className="flex flex-col gap-2">
            <div className="flex items-start justify-between gap-2.5">
              <div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-auto min-h-11 md:min-h-0 px-0 py-0 hover:bg-transparent inline-flex items-center gap-1.5 text-[1.375rem] md:text-2xl font-bold tracking-tight text-slate-900 hover:text-[#164e43] transition-colors leading-[1.25]"
                    >
                      <span>{activePanel?.name || 'Panel principal'}</span>
                      <IoChevronDownOutline className="w-4.5 h-4.5 text-slate-500 mt-0.5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-64">
                    <DropdownMenuLabel>Tus paneles</DropdownMenuLabel>
                    {metricsCfg.panels.map((p) => {
                      const isSel = p.id === activePanel?.id;
                      const deletable = canDeletePanel(p.id);
                      return (
                        <div key={p.id} className="flex items-center gap-1">
                          <DropdownMenuItem
                            onSelect={() => {
                              updateMetrics({ activePanelId: p.id });
                              onSectionChange?.(panelIdToRouteSection(p.id));
                            }}
                            className={`flex-1 justify-between text-[0.8125rem] min-w-0 ${
                              isSel ? 'bg-[#ecfdf5] text-[#164e43] font-semibold' : 'text-slate-700'
                            }`}
                          >
                            <span className="truncate">{p.name}</span>
                            {isSel && <IoCheckmarkOutline className="w-4 h-4 shrink-0" />}
                          </DropdownMenuItem>
                          {deletable && (
                            <DropdownMenuItem
                              onSelect={() => setPanelToDelete({ id: p.id, name: p.name })}
                              aria-label={`Eliminar panel ${p.name}`}
                              title={`Eliminar panel "${p.name}"`}
                              className="px-2 py-1.5 text-slate-400 hover:text-rose-600 focus:text-rose-600 focus:bg-rose-50 shrink-0"
                            >
                              <IoTrashOutline className="w-3.5 h-3.5" />
                            </DropdownMenuItem>
                          )}
                        </div>
                      );
                    })}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={() => setNewPanelModalOpen(true)}
                      className="text-[0.8125rem] font-semibold text-[#164e43]"
                    >
                      <IoAddOutline className="w-4 h-4" />
                      <span>Crear nuevo panel</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <p className="text-xs md:text-[0.71875rem] text-slate-400">
                  Del {formatShortDateEs(dateBounds.from)} al {formatShortDateEs(dateBounds.to)} · hoy sigue en curso
                </p>
              </div>

              {/* Mobile Overflow Menu Button */}
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Opciones del panel"
                className="md:hidden shrink-0 h-11 w-11"
              >
                <IoEllipsisHorizontal className="w-4 h-4" />
              </Button>
            </div>

            {/* Filter & Action Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {/* Agregar filtro */}
                <Popover open={filterPopoverOpen} onOpenChange={setFilterPopoverOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className={`h-10 md:h-8 px-3 md:px-2.5 text-[0.8125rem] md:text-[0.78125rem] font-medium ${
                        selectedStatuses.length < STATUS_OPTIONS.length ||
                        selectedChannels.length < CHANNEL_OPTIONS.length
                          ? 'bg-[#ecfdf5] border-[#164e43]/30 text-[#164e43] hover:bg-[#ecfdf5]'
                          : 'text-slate-600'
                      }`}
                    >
                      <IoFunnelOutline className="w-3.5 h-3.5" />
                      <span>Agregar filtro</span>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-76 p-3 space-y-3">
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold text-slate-800">Estado del pedido</span>
                        <Button
                          type="button"
                          variant="link"
                          size="xs"
                          onClick={() =>
                            setSelectedStatuses(
                              selectedStatuses.length === STATUS_OPTIONS.length
                                ? []
                                : [...STATUS_OPTIONS]
                            )
                          }
                          className="relative h-auto p-0 text-xs md:text-[0.6875rem] font-semibold text-[#164e43] after:content-[''] after:absolute after:-inset-2 md:after:hidden"
                        >
                          {selectedStatuses.length === STATUS_OPTIONS.length ? 'Limpiar' : 'Todos'}
                        </Button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {STATUS_OPTIONS.map((st) => {
                          const checked = selectedStatuses.includes(st);
                          return (
                            <Label
                              key={st}
                              className={`flex items-center gap-2 px-2.5 py-2 md:py-1.5 rounded-lg border text-xs font-normal cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-[#ecfdf5] border-[#bbf7d0] text-[#164e43] font-medium'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <Checkbox
                                checked={checked}
                                onCheckedChange={() =>
                                  setSelectedStatuses((prev) =>
                                    prev.includes(st) ? prev.filter((s) => s !== st) : [...prev, st]
                                  )
                                }
                              />
                              <span className="truncate">{st}</span>
                            </Label>
                          );
                        })}
                      </div>
                    </div>

                    <div className="border-t border-slate-100 pt-3">
                      <span className="block text-xs font-bold text-slate-800 mb-2">Canal de venta</span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {CHANNEL_OPTIONS.map((ch) => {
                          const checked = selectedChannels.includes(ch);
                          return (
                            <Label
                              key={ch}
                              className={`flex items-center gap-2 px-2.5 py-2 md:py-1.5 rounded-lg border text-xs font-normal cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-[#ecfdf5] border-[#bbf7d0] text-[#164e43] font-medium'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <Checkbox
                                checked={checked}
                                onCheckedChange={() =>
                                  setSelectedChannels((prev) =>
                                    prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch]
                                  )
                                }
                              />
                              <span className="truncate">{ch}</span>
                            </Label>
                          );
                        })}
                      </div>
                    </div>
                  </PopoverContent>
                </Popover>

                {/* Granularity Dropdown */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-10 md:h-8 px-3 bg-[#ecfdf5] border-[#bbf7d0] text-[#164e43] hover:bg-[#d1fae5]/70 hover:text-[#164e43] text-[0.8125rem] md:text-[0.78125rem] font-semibold"
                    >
                      <IoCalendarOutline className="w-3.5 h-3.5" />
                      <span>{granularityLabel}</span>
                      <IoChevronDownOutline className="w-3.5 h-3.5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-40 min-w-0">
                    {(
                      [
                        { id: 'diario', label: 'Diario' },
                        { id: 'semanal', label: 'Semanal' },
                        { id: 'mensual', label: 'Mensual' },
                      ] as Array<{ id: GranularityKey; label: string }>
                    ).map((opt) => (
                      <DropdownMenuItem
                        key={opt.id}
                        onSelect={() => updateMetrics({ granularity: opt.id })}
                        className={`justify-between text-[0.8125rem] ${
                          metricsCfg.granularity === opt.id
                            ? 'text-[#164e43] font-semibold bg-[#ecfdf5]/70'
                            : 'text-slate-700'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {metricsCfg.granularity === opt.id && (
                          <IoCheckmarkOutline className="w-4 h-4 text-[#164e43]" />
                        )}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>

                {/* Date Preset Dropdown */}
                <Popover open={datePopoverOpen} onOpenChange={setDatePopoverOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-10 md:h-8 px-3 text-slate-800 text-[0.8125rem] md:text-[0.78125rem] font-medium"
                    >
                      <IoCalendarOutline className="w-3.5 h-3.5 text-slate-500" />
                      <span>{dateBounds.label}</span>
                      <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-400" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    className={
                      metricsCfg.dateRange === 'custom'
                        ? 'w-auto max-w-[calc(100vw-1.5rem)] p-2.5 space-y-2'
                        : 'w-64 p-2 space-y-1'
                    }
                  >
                    <div className="space-y-1">
                      {(
                        [
                          { id: '7d', label: 'Últimos 7 días' },
                          { id: '30d', label: 'Últimos 30 días' },
                          { id: 'month', label: 'Este mes' },
                          { id: 'custom', label: 'Rango personalizado' },
                        ] as Array<{ id: DateRangeKey; label: string }>
                      ).map((opt) => (
                        <Button
                          key={opt.id}
                          type="button"
                          variant="ghost"
                          onClick={() => {
                            updateMetrics({ dateRange: opt.id });
                            if (opt.id !== 'custom') setDatePopoverOpen(false);
                          }}
                          className={`w-full min-h-11 md:min-h-0 h-auto justify-between px-3 py-2 rounded-xl text-[0.8125rem] font-normal ${
                            metricsCfg.dateRange === opt.id
                              ? 'bg-[#ecfdf5] text-[#164e43] font-semibold hover:bg-[#ecfdf5] hover:text-[#164e43]'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span>{opt.label}</span>
                          {metricsCfg.dateRange === opt.id && (
                            <IoCheckmarkOutline className="w-4 h-4 text-[#164e43]" />
                          )}
                        </Button>
                      ))}
                    </div>
                    {metricsCfg.dateRange === 'custom' && (
                      <div className="pt-2 border-t border-slate-100 space-y-2">
                        <Calendar
                          mode="range"
                          numberOfMonths={1}
                          locale={es}
                          weekStartsOn={1}
                          selected={{
                            from: parseYmdLocal(dateBounds.from),
                            to: parseYmdLocal(dateBounds.to),
                          }}
                          onSelect={(range) => {
                            if (!range?.from) return;
                            const nextFrom = toYMD(range.from);
                            const nextTo = range.to ? toYMD(range.to) : nextFrom;
                            updateMetrics({
                              dateRange: 'custom',
                              customFrom: nextFrom,
                              customTo: nextTo,
                            });
                          }}
                          className="p-0"
                        />
                        <div className="flex justify-end pt-1">
                          <Button
                            type="button"
                            size="xs"
                            onClick={() => setDatePopoverOpen(false)}
                            className="bg-[#164e43] hover:bg-[#123e35] text-white"
                          >
                            Aplicar
                          </Button>
                        </div>
                      </div>
                    )}
                  </PopoverContent>
                </Popover>

                {/* Compare with previous period */}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => updateMetrics({ comparePrevious: !metricsCfg.comparePrevious })}
                  className={`hidden sm:inline-flex h-10 md:h-8 px-3 text-[0.8125rem] md:text-[0.78125rem] ${
                    metricsCfg.comparePrevious
                      ? 'bg-[#ecfdf5] border-[#164e43] text-[#164e43] hover:bg-[#ecfdf5] font-semibold'
                      : 'text-slate-700 font-medium'
                  }`}
                >
                  <span>⇄</span>
                  <span>Comparar con el período anterior</span>
                </Button>
              </div>

              {/* Right Toolbar Buttons (Desktop) */}
              <div className="hidden md:flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAddWidgetOpen(true)}
                  className="h-8 px-3 text-[0.78125rem] font-semibold text-slate-800"
                >
                  <IoAddOutline className="w-4 h-4" />
                  <span>Agregar widget</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleExportCsv}
                  className="h-8 px-3 text-[0.78125rem] font-semibold text-slate-800"
                >
                  <IoDownloadOutline className="w-4 h-4" />
                  <span>Exportar</span>
                </Button>

                <Button
                  type="button"
                  variant={isEditingWidgets ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setIsEditingWidgets((v) => !v)}
                  className="h-8 px-3 text-[0.78125rem] font-semibold"
                >
                  <IoCreateOutline className="w-4 h-4" />
                  <span>{isEditingWidgets ? 'Listo' : 'Editar'}</span>
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setHelpOpen(true)}
                  aria-label="Guía de métricas"
                  className="rounded-full text-slate-500"
                >
                  <IoHelpCircleOutline className="w-5 h-5" />
                </Button>
              </div>
            </div>
          </div>

          {isEditingWidgets && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#ecfdf5] border border-[#bbf7d0] rounded-2xl px-3.5 py-2 text-[0.78125rem] text-[#164e43]">
              <span className="font-medium">
                Modo edición activo: oculta widgets o agrega nuevas métricas a "{activePanel?.name}".
              </span>
              <div className="flex items-center gap-2">
                {activePanel && canDeletePanel(activePanel.id) && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => setPanelToDelete({ id: activePanel.id, name: activePanel.name })}
                    className="border-rose-200 bg-white hover:bg-rose-50 text-rose-600"
                  >
                    <IoTrashOutline className="w-3.5 h-3.5" />
                    <span>Eliminar panel</span>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    const nextPanels = metricsCfg.panels.map((p) =>
                      p.id === activePanel.id ? { ...p, widgetIds: [...DEFAULT_WIDGET_IDS] } : p
                    );
                    updateMetrics({ panels: nextPanels });
                    notifyAction('Widgets restablecidos', 'success');
                  }}
                  className="border-[#bbf7d0] bg-white hover:bg-emerald-50 text-[#164e43]"
                >
                  Restablecer vista
                </Button>
                <Button
                  type="button"
                  size="xs"
                  onClick={() => setIsEditingWidgets(false)}
                >
                  Finalizar
                </Button>
              </div>
            </div>
          )}

          {/* KPI Cards Row */}
          {kpiWidgetsOrder.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {kpiWidgetsOrder.map((wId) => {
                if (wId === 'monto_pedidos') {
                  const delta = computeDelta(totalOrderAmount, prevOrderAmount);
                  return (
                    <Card
                      key={wId}
                      className="relative rounded-2xl bg-[#164e43] border-[#164e43] text-white py-2.5 px-3.5 shadow-xs flex flex-col justify-between min-h-[4.625rem]"
                    >
                      {isEditingWidgets && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => toggleWidgetInPanel(wId)}
                          className="absolute top-2.5 right-2.5 h-auto w-auto p-1 rounded-lg bg-white/15 hover:bg-white/25 text-white hover:text-white"
                          title="Quitar widget"
                        >
                          <IoCloseOutline className="w-4 h-4" />
                        </Button>
                      )}
                      <span className="text-xs md:text-[0.6875rem] font-bold uppercase tracking-wider text-emerald-100/90">
                        MONTO EN PEDIDOS
                      </span>
                      <div className="mt-1 flex items-baseline gap-1.5">
                        <span className="text-2xl sm:text-[1.75rem] font-bold tabular-nums leading-none">
                          <AnimatedNumber
                            value={totalOrderAmount}
                            formatter={(v) => formatMoney(v, currency)}
                          />
                        </span>
                        <span className="text-emerald-200 text-sm">*</span>
                      </div>
                      {delta && (
                        <span className="mt-1 text-xs md:text-[0.6875rem] font-medium text-emerald-100">
                          {delta.label}
                        </span>
                      )}
                    </Card>
                  );
                }

                const cardMeta: Record<
                  string,
                  {
                    label: string;
                    renderValue: () => React.ReactNode;
                    hasStar?: boolean;
                    delta: ReturnType<typeof computeDelta>;
                  }
                > = {
                  ventas: {
                    label: 'VENTAS',
                    renderValue: () => (
                      <AnimatedNumber value={ventasCount} formatter={(v) => Math.round(v)} />
                    ),
                    delta: computeDelta(ventasCount, prevValidOrders.length),
                  },
                  pedidos: {
                    label: 'PEDIDOS',
                    renderValue: () => (
                      <AnimatedNumber value={pedidosCount} formatter={(v) => Math.round(v)} />
                    ),
                    hasStar: true,
                    delta: computeDelta(pedidosCount, prevFilteredOrders.length),
                  },
                  conversaciones: {
                    label: 'CONVERSACIONES',
                    renderValue: () => (
                      <AnimatedNumber value={conversacionesCount} formatter={(v) => Math.round(v)} />
                    ),
                    delta: computeDelta(conversacionesCount, prevConversacionesCount),
                  },
                  tasa_conversion: {
                    label: 'TASA DE CONVERSIÓN',
                    renderValue: () => (
                      <AnimatedNumber value={conversionPct} formatter={(v) => `${v.toFixed(1)}%`} />
                    ),
                    delta: computeDelta(conversionPct, prevConversionPct),
                  },
                  visitas_web: {
                    label: 'VISITAS WEB',
                    renderValue: () => (
                      <AnimatedNumber value={filteredVisitsCount} formatter={(v) => Math.round(v)} />
                    ),
                    delta: computeDelta(filteredVisitsCount, prevVisitsCount),
                  },
                  ticket_promedio: {
                    label: 'TICKET PROMEDIO POR PEDIDO',
                    renderValue: () => (
                      <AnimatedNumber
                        value={avgTicket}
                        formatter={(v) => formatMoney(v, currency)}
                      />
                    ),
                    delta: computeDelta(
                      avgTicket,
                      prevValidOrders.length > 0 ? prevOrderAmount / prevValidOrders.length : 0
                    ),
                  },
                };

                const meta = cardMeta[wId];
                if (!meta) return null;

                return (
                  <Card
                    key={wId}
                    className="relative rounded-2xl py-2.5 px-3.5 flex flex-col justify-between min-h-[4.625rem]"
                  >
                    {isEditingWidgets && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => toggleWidgetInPanel(wId)}
                        className="absolute top-2.5 right-2.5 h-auto w-auto p-1 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-600"
                        title="Quitar widget"
                      >
                        <IoCloseOutline className="w-4 h-4" />
                      </Button>
                    )}
                    <span className="text-xs md:text-[0.6875rem] font-bold uppercase tracking-wider text-slate-400">
                      {meta.label}
                    </span>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <span className="text-2xl sm:text-[1.75rem] font-bold tabular-nums text-[#164e43] leading-none">
                        {meta.renderValue()}
                      </span>
                      {meta.hasStar && <span className="text-[#10b981] text-sm font-bold">*</span>}
                    </div>
                    {meta.delta && (
                      <span
                        className={`mt-1 text-xs md:text-[0.6875rem] font-semibold ${
                          meta.delta.positive ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {meta.delta.label}
                      </span>
                    )}
                  </Card>
                );
              })}
            </div>
          )}

          {/* Main Analytical Widgets Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 sm:gap-3">
            {/* Funnel de conversión */}
            {activeWidgetIds.includes('funnel_conversion') && (
              <Card className="relative rounded-2xl p-3.5 sm:p-4 space-y-3">
                {isEditingWidgets && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => toggleWidgetInPanel('funnel_conversion')}
                    className="absolute top-3 right-3 h-auto w-auto p-1 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-600 after:content-[''] after:absolute after:-inset-2 md:after:hidden"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                  </Button>
                )}
                <div>
                  <h3 className="text-[0.9375rem] font-bold text-slate-900">Funnel de conversión</h3>
                  <p className="hidden md:block text-xs text-slate-500 mt-0.5">
                    De cada 100 conversaciones que entran, así se distribuyen hasta la venta
                  </p>
                </div>

                <div className="grid grid-cols-[1fr_7.125rem] items-center gap-3 pt-0.5">
                  <ChartContainer
                    config={{
                      Entrantes: { label: 'Entrantes', color: '#062019' },
                      Respondidas: { label: 'Respondidas', color: '#cbd5e1' },
                      'Con venta': { label: 'Con venta', color: '#164e43' },
                    }}
                    className="h-[11.625rem]"
                  >
                    <FunnelChart margin={{ top: 6, right: 8, bottom: 6, left: 8 }}>
                      <ChartTooltip
                        content={({ active, payload }) => {
                          const item = (payload?.[0] as any)?.payload;
                          if (!active || !item) return null;
                          return (
                            <div className="rounded-xl border border-slate-200 bg-white/95 backdrop-blur-xs px-3 py-2 shadow-lg text-xs">
                              <div className="flex items-center gap-2 font-bold text-slate-900">
                                <span
                                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                                  style={{ backgroundColor: item.fill }}
                                />
                                <span>{item.stage}</span>
                              </div>
                              <div className="mt-1 text-slate-600 tabular-nums">
                                <span className="font-bold text-slate-900">{item.actualCount}</span>{' '}
                                ({item.pct}%)
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Funnel
                        dataKey="value"
                        nameKey="stage"
                        data={funnelChartData}
                        isAnimationActive
                      >
                        {funnelChartData.map((entry) => (
                          <Cell key={entry.stage} fill={entry.fill} stroke="#ffffff" strokeWidth={2} />
                        ))}
                      </Funnel>
                    </FunnelChart>
                  </ChartContainer>

                  <div className="space-y-2.5 text-[0.78125rem]">
                    <div className="space-y-1">
                      <div className="text-slate-500">Entrantes</div>
                      <div className="font-bold text-slate-900 tabular-nums">
                        {funnelIncoming}{' '}
                        <span className="font-normal text-slate-500">{funnelIncomingPct}%</span>
                      </div>
                      <FunnelBar value={funnelIncomingPct} color="#062019" className="h-1.5" />
                    </div>
                    <div className="space-y-1">
                      <div className="text-slate-500">Respondidas</div>
                      <div className="font-bold text-slate-900 tabular-nums">
                        {funnelReplied}{' '}
                        <span className="font-normal text-slate-500">{funnelRepliedPct}%</span>
                      </div>
                      <FunnelBar value={funnelRepliedPct} color="#94a3b8" delay={120} className="h-1.5" />
                    </div>
                    <div className="space-y-1">
                      <div className="text-slate-500">Con venta</div>
                      <div className="font-bold text-slate-900 tabular-nums">
                        {funnelSales}{' '}
                        <span className="font-normal text-slate-500">{funnelSalesPct}%</span>
                      </div>
                      <FunnelBar value={funnelSalesPct} color="#164e43" delay={240} className="h-1.5" />
                    </div>
                  </div>
                </div>
              </Card>
            )}

            {/* Ventas por período */}
            {activeWidgetIds.includes('ventas_periodo') && (
              <Card className="relative rounded-2xl p-3.5 sm:p-4 space-y-2.5">
                {isEditingWidgets && (
                  <button
                    type="button"
                    onClick={() => toggleWidgetInPanel('ventas_periodo')}
                    className="absolute top-3 right-3 p-1 rounded-lg bg-slate-100 text-slate-500 hover:text-rose-600 cursor-pointer after:content-[''] after:absolute after:-inset-2 md:after:hidden"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                  </button>
                )}
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[0.9375rem] font-bold text-slate-900">Ventas por período</h3>
                  <Badge variant="outline" className="text-xs md:text-[0.6875rem] text-slate-500 font-medium">
                    {granularityLabel}
                  </Badge>
                </div>

                <ChartContainer
                  config={{
                    sales: { label: 'Ventas', color: '#164e43' },
                    amount: { label: 'Monto', color: '#10b981' },
                  }}
                  className="h-[12rem]"
                >
                  <AreaChart data={seriesBuckets} margin={{ top: 8, right: 10, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="lidiniSalesFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#164e43" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#164e43" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis
                      dataKey="label"
                      axisLine={false}
                      tickLine={false}
                      tickMargin={8}
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      allowDecimals={false}
                      axisLine={false}
                      tickLine={false}
                      width={42}
                    />
                    <ChartTooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const point = (payload[0] as any)?.payload;
                        return (
                          <ChartTooltipContent
                            active={active}
                            label={label}
                            payload={[
                              {
                                name: 'Ventas',
                                value: `${point?.sales ?? 0} ${point?.sales === 1 ? 'venta' : 'ventas'}`,
                                color: '#164e43',
                                dataKey: 'sales',
                              } as any,
                              {
                                name: 'Ingresos',
                                value: formatMoney(Number(point?.amount ?? 0), currency),
                                color: '#10b981',
                                dataKey: 'amount',
                              } as any,
                            ]}
                          />
                        );
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="sales"
                      name="Ventas"
                      stroke="#164e43"
                      strokeWidth={2.2}
                      fill="url(#lidiniSalesFill)"
                      dot={{ r: 3.5, fill: '#164e43', strokeWidth: 0 }}
                      activeDot={{ r: 5, fill: '#164e43', stroke: '#ffffff', strokeWidth: 2 }}
                    />
                  </AreaChart>
                </ChartContainer>
              </Card>
            )}

            {/* Clientes y ventas */}
            {activeWidgetIds.includes('clientes_ventas') && (
              <Card className="relative rounded-2xl p-3.5 sm:p-4 space-y-2.5">
                {isEditingWidgets && (
                  <button
                    type="button"
                    onClick={() => toggleWidgetInPanel('clientes_ventas')}
                    className="absolute top-3 right-3 p-1 rounded-lg bg-slate-100 text-slate-500 hover:text-rose-600 cursor-pointer after:content-[''] after:absolute after:-inset-2 md:after:hidden"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                  </button>
                )}
                <h3 className="text-[0.9375rem] font-bold text-slate-900">Clientes y ventas</h3>

                {/* Mini Band 1: Clientes */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs md:text-[0.71875rem]">
                    <span className="font-semibold text-[#164e43]">Clientes</span>
                    <span className="text-slate-400 tabular-nums">{uniqueCustomersCount} únicos</span>
                  </div>
                  <ChartContainer
                    config={{ customers: { label: 'Clientes', color: '#164e43' } }}
                    className="h-[3.25rem]"
                  >
                    <AreaChart
                      data={seriesBuckets}
                      syncId="clientes-ventas"
                      margin={{ top: 4, right: 8, left: -22, bottom: 0 }}
                    >
                      <CartesianGrid vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="label" hide />
                      <YAxis allowDecimals={false} axisLine={false} tickLine={false} width={44} />
                      <ChartTooltip
                        content={({ active, payload, label }) => (
                          <ChartTooltipContent
                            active={active}
                            payload={payload}
                            label={label}
                            valueFormatter={(v) => `${v} clientes`}
                          />
                        )}
                      />
                      <Area
                        type="monotone"
                        dataKey="customers"
                        name="Clientes"
                        stroke="#164e43"
                        strokeWidth={1.8}
                        fill="#164e43"
                        fillOpacity={0.12}
                        dot={{ r: 2.8, fill: '#164e43', strokeWidth: 0 }}
                        activeDot={{ r: 4, fill: '#164e43' }}
                      />
                    </AreaChart>
                  </ChartContainer>
                </div>

                {/* Mini Band 2: Con venta */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs md:text-[0.71875rem]">
                    <span className="font-semibold text-[#062019]">Con venta</span>
                    <span className="text-slate-400 tabular-nums">{ventasCount} ventas</span>
                  </div>
                  <ChartContainer
                    config={{ sales: { label: 'Con venta', color: '#062019' } }}
                    className="h-[3.5rem]"
                  >
                    <BarChart
                      data={seriesBuckets}
                      syncId="clientes-ventas"
                      margin={{ top: 4, right: 8, left: -22, bottom: 0 }}
                    >
                      <CartesianGrid vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="label" hide />
                      <YAxis allowDecimals={false} axisLine={false} tickLine={false} width={44} />
                      <ChartTooltip
                        content={({ active, payload, label }) => (
                          <ChartTooltipContent
                            active={active}
                            payload={payload}
                            label={label}
                            valueFormatter={(v) => `${v} ventas`}
                          />
                        )}
                      />
                      <Bar
                        dataKey="sales"
                        name="Con venta"
                        fill="#062019"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={22}
                      />
                    </BarChart>
                  </ChartContainer>
                </div>

                {/* Mini Band 3: Tasa de conversión */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs md:text-[0.71875rem]">
                    <span className="font-semibold text-emerald-700">Tasa de conversión</span>
                    <span className="text-slate-400 tabular-nums">{conversionPct.toFixed(1)}%</span>
                  </div>
                  <ChartContainer
                    config={{ conversion: { label: 'Conversión', color: '#10b981' } }}
                    className="h-[4.25rem]"
                  >
                    <AreaChart
                      data={seriesBuckets}
                      syncId="clientes-ventas"
                      margin={{ top: 4, right: 8, left: -14, bottom: 0 }}
                    >
                      <CartesianGrid vertical={false} stroke="#f1f5f9" />
                      <XAxis
                        dataKey="label"
                        axisLine={false}
                        tickLine={false}
                        tickMargin={4}
                        interval="preserveStartEnd"
                      />
                      <YAxis
                        domain={[0, 100]}
                        ticks={[0, 50, 100]}
                        tickFormatter={(v) => `${v}%`}
                        axisLine={false}
                        tickLine={false}
                        width={50}
                      />
                      <ChartTooltip
                        content={({ active, payload, label }) => (
                          <ChartTooltipContent
                            active={active}
                            payload={payload}
                            label={label}
                            valueFormatter={(v) => `${v}%`}
                          />
                        )}
                      />
                      <Area
                        type="monotone"
                        dataKey="conversion"
                        name="Conversión"
                        stroke="#10b981"
                        strokeWidth={1.8}
                        fill="#10b981"
                        fillOpacity={0.14}
                        dot={{ r: 2.8, fill: '#10b981', strokeWidth: 0 }}
                        activeDot={{ r: 4, fill: '#10b981' }}
                      />
                    </AreaChart>
                  </ChartContainer>
                </div>
              </Card>
            )}

            {/* Horarios de mayor actividad y de mayor venta */}
            {activeWidgetIds.includes('horarios_actividad') && (
              <Card className="relative rounded-2xl p-3.5 sm:p-4 space-y-2.5">
                {isEditingWidgets && (
                  <button
                    type="button"
                    onClick={() => toggleWidgetInPanel('horarios_actividad')}
                    className="absolute top-3 right-3 p-1 rounded-lg bg-slate-100 text-slate-500 hover:text-rose-600 cursor-pointer after:content-[''] after:absolute after:-inset-2 md:after:hidden"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                  </button>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[0.9375rem] font-bold text-slate-900">
                    Horarios de mayor actividad y de mayor venta
                  </h3>
                  <Tabs
                    value={metricsCfg.heatmapMetric}
                    onValueChange={(val) => updateMetrics({ heatmapMetric: val as 'actividad' | 'ventas' })}
                  >
                    <TabsList className="h-9 md:h-7 p-0.5">
                      <TabsTrigger value="actividad" className="h-8 md:h-6 px-2.5 text-xs md:text-[0.71875rem] data-[state=active]:bg-[#ecfdf5] data-[state=active]:text-[#164e43]">
                        Actividad
                      </TabsTrigger>
                      <TabsTrigger value="ventas" className="h-8 md:h-6 px-2.5 text-xs md:text-[0.71875rem] data-[state=active]:bg-[#ecfdf5] data-[state=active]:text-[#164e43]">
                        Ventas
                      </TabsTrigger>
                    </TabsList>
                  </Tabs>
                </div>

                <div className="pt-0.5">
                  <HeatmapGrid
                    columns={['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']}
                    rows={heatmapData.hourRows.map((h) => `${h}h`)}
                    values={heatmapData.grid}
                    max={heatmapData.maxVal}
                    color="#164e43"
                    rowHeader="Hora"
                    label="Horarios de mayor actividad y de mayor venta"
                    valueName={metricsCfg.heatmapMetric === 'ventas' ? 'Ventas' : 'Mensajes y actividad'}
                    cellName={({ row, column }) =>
                      `${['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'][column] ?? ''} · ${heatmapData.hourRows[row]}:00h`
                    }
                    cellClassName="h-5"
                    footer={<HeatmapLegend color="#164e43" low="Menos" high="Más" />}
                  />
                </div>
              </Card>
            )}

            {/* Top productos vendidos */}
            {activeWidgetIds.includes('top_productos') && (
              <Card className="relative rounded-2xl p-3.5 sm:p-4 space-y-2.5">
                {isEditingWidgets && (
                  <button
                    type="button"
                    onClick={() => toggleWidgetInPanel('top_productos')}
                    className="absolute top-3 right-3 p-1 rounded-lg bg-slate-100 text-slate-500 hover:text-rose-600 cursor-pointer after:content-[''] after:absolute after:-inset-2 md:after:hidden"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                  </button>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
                  <h3 className="text-[0.9375rem] font-bold text-slate-900">Top productos vendidos</h3>
                  {topProducts.length > 0 && (
                    <Tabs
                      value={topProductsView}
                      onValueChange={(val) => setTopProductsView(val as 'chart' | 'list')}
                    >
                      <TabsList className="h-9 md:h-7 p-0.5">
                        <TabsTrigger value="chart" className="h-8 md:h-6 px-2.5 text-xs md:text-[0.71875rem]">
                          Gráfico
                        </TabsTrigger>
                        <TabsTrigger value="list" className="h-8 md:h-6 px-2.5 text-xs md:text-[0.71875rem]">
                          Lista
                        </TabsTrigger>
                      </TabsList>
                    </Tabs>
                  )}
                </div>

                {topProducts.length === 0 ? (
                  <div className="py-6 text-center text-[0.8125rem] text-slate-400">
                    Aún no hay productos vendidos en el rango seleccionado.
                  </div>
                ) : topProductsView === 'chart' ? (
                  <ChartContainer
                    config={{
                      revenue: { label: 'Ingresos', color: '#164e43' },
                    }}
                    className="h-[13.75rem]"
                  >
                    <BarChart
                      data={topProducts.map((p) => ({
                        ...p,
                        shortName: p.name.length > 18 ? `${p.name.slice(0, 17)}…` : p.name,
                      }))}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 6, bottom: 4 }}
                    >
                      <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                      <XAxis
                        type="number"
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) => `${getCurrencySymbol(currency)} ${v}`}
                      />
                      <YAxis
                        type="category"
                        dataKey="shortName"
                        width={118}
                        axisLine={false}
                        tickLine={false}
                      />
                      <ChartTooltip
                        content={({ active, payload }) => {
                          if (!active || !payload || payload.length === 0) return null;
                          const item = (payload[0] as any)?.payload;
                          return (
                            <ChartTooltipContent
                              active={active}
                              label={item?.name}
                              payload={[
                                {
                                  name: 'Ingresos',
                                  value: formatMoney(Number(item?.revenue ?? 0), currency),
                                  color: '#164e43',
                                  dataKey: 'revenue',
                                } as any,
                                {
                                  name: 'Cantidad',
                                  value: `${item?.qty ?? 0} ${item?.qty === 1 ? 'unidad' : 'unidades'}`,
                                  color: '#10b981',
                                  dataKey: 'qty',
                                } as any,
                              ]}
                            />
                          );
                        }}
                      />
                      <Bar
                        dataKey="revenue"
                        name="Ingresos"
                        fill="#164e43"
                        radius={[0, 6, 6, 0]}
                        maxBarSize={22}
                      />
                    </BarChart>
                  </ChartContainer>
                ) : (
                  <div className="space-y-2">
                    {topProducts.map((p, idx) => (
                      <div key={p.name} className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-6 h-6 rounded-full bg-[#ecfdf5] text-[#164e43] text-xs md:text-[0.71875rem] font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="text-[0.8125rem] font-semibold text-slate-900 truncate">{p.name}</p>
                            <p className="text-xs md:text-[0.6875rem] text-slate-400">{p.category}</p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-[0.8125rem] font-bold text-slate-900 tabular-nums">
                            {p.qty} {p.qty === 1 ? 'unidad' : 'unidades'}
                          </p>
                          <p className="text-xs md:text-[0.71875rem] text-slate-500 tabular-nums">
                            {formatMoney(p.revenue, currency)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            )}
          </div>

      {/* Modal: Agregar widget */}
      <Dialog open={addWidgetOpen} onOpenChange={setAddWidgetOpen}>
        <DialogContent className="max-w-xl max-h-[85dvh] p-0 flex flex-col overflow-hidden rounded-2xl sm:rounded-3xl">
          <DialogHeader className="px-4 sm:px-5 pt-4 pb-2.5 border-b border-slate-100 shrink-0 pr-11">
            <DialogTitle className="text-[1.0625rem]">Agregar widget</DialogTitle>
            <DialogDescription className="hidden md:block text-xs">
              Elige una métrica para sumarla o quitarla de tu panel.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto p-4 space-y-2">
            {ALL_WIDGET_DEFS.map((w) => {
              const isSelected = activeWidgetIds.includes(w.id);
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => toggleWidgetInPanel(w.id)}
                  className={`w-full flex items-center justify-between gap-3 p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'border-[#164e43] bg-[#ecfdf5]/40'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-slate-100 flex flex-col items-start justify-center px-2 gap-1 shrink-0">
                      <span className="w-3 h-1 rounded-full bg-slate-300" />
                      <span className="w-5 h-1.5 rounded-full bg-[#164e43]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[0.8125rem] font-bold text-slate-900">{w.title}</p>
                      <p className="hidden md:block text-xs text-slate-500 line-clamp-2 mt-0.5">
                        {w.description}
                      </p>
                    </div>
                  </div>
                  <Badge variant="outline" className="shrink-0 bg-white text-slate-600">
                    {w.kind}
                  </Badge>
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal: Crear nuevo panel */}
      <Dialog open={newPanelModalOpen} onOpenChange={setNewPanelModalOpen}>
        <DialogContent className="max-w-sm p-4 sm:p-5 gap-3">
          <DialogHeader>
            <DialogTitle className="text-base">Crear nuevo panel</DialogTitle>
            <DialogDescription className="sr-only">
              Ingresa un nombre para el nuevo panel personalizado de métricas.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleCreatePanel();
            }}
            className="space-y-3"
          >
            <div className="space-y-1.5">
              <Label htmlFor="reports-new-panel-name" className="sr-only">
                Nombre del panel
              </Label>
              <Input
                id="reports-new-panel-name"
                type="text"
                value={newPanelName}
                onChange={(e) => setNewPanelName(e.target.value)}
                placeholder="Ej: Resumen semanal de ventas"
                className="h-11 md:h-9 text-base md:text-sm"
              />
            </div>
            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setNewPanelModalOpen(false)}
                className="h-10 md:h-9"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={!newPanelName.trim()}
                className="h-10 md:h-9"
              >
                Crear panel
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirmar eliminación de panel */}
      <AlertDialog
        open={Boolean(panelToDelete)}
        onOpenChange={(open) => {
          if (!open) setPanelToDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar panel?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminará el panel &quot;{panelToDelete?.name}&quot; y su selección de widgets. Tus ventas y métricas reales no se verán afectadas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDeletePanel}
              className="bg-rose-600 hover:bg-rose-700 text-white"
            >
              Eliminar panel
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Modal: Ayuda de métricas */}
      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent className="max-w-md p-4 sm:p-5 gap-3">
          <DialogHeader>
            <DialogTitle className="text-base">Sobre tus métricas</DialogTitle>
            <DialogDescription className="sr-only">
              Detalles sobre cómo se calculan las métricas y filtros de tu panel.
            </DialogDescription>
          </DialogHeader>
          <ul className="text-xs text-slate-600 space-y-1.5 leading-snug">
            <li>
              <strong className="text-slate-900">* Pedidos:</strong> excluye pedidos cancelados o rechazados en el monto acumulado.
            </li>
            <li>
              <strong className="text-slate-900">Conversaciones y conversión:</strong> mide chats reales iniciados por clientes y cuántos cerraron en venta (independiente de visitas web).
            </li>
            <li>
              <strong className="text-slate-900">Personalización:</strong> puedes agregar o quitar widgets en cualquier momento desde "Agregar widget" o "Editar".
            </li>
          </ul>
        </DialogContent>
      </Dialog>

      {/* Mobile Bottom Sheet for Toolbar Actions */}
      <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetContent side="bottom" showCloseButton={false} className="md:hidden rounded-t-3xl px-3.5 pt-2.5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-1">
          <SheetHeader className="sr-only">
            <SheetTitle>Opciones del panel</SheetTitle>
            <SheetDescription>Acciones rápidas para personalizar y exportar el panel</SheetDescription>
          </SheetHeader>
          <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mb-1" />
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setMobileMenuOpen(false);
              updateMetrics({ comparePrevious: !metricsCfg.comparePrevious });
            }}
            className="w-full justify-start h-11 px-3 text-sm font-medium text-slate-800"
          >
            {metricsCfg.comparePrevious ? '✓ Comparando con período anterior' : 'Comparar con período anterior'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setMobileMenuOpen(false);
              setAddWidgetOpen(true);
            }}
            className="w-full justify-start h-11 px-3 text-sm font-medium text-slate-800"
          >
            + Agregar widget
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setMobileMenuOpen(false);
              handleExportCsv();
            }}
            className="w-full justify-start h-11 px-3 text-sm font-medium text-slate-800"
          >
            Exportar CSV
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setMobileMenuOpen(false);
              setIsEditingWidgets((v) => !v);
            }}
            className="w-full justify-start h-11 px-3 text-sm font-medium text-slate-800"
          >
            {isEditingWidgets ? 'Terminar edición' : 'Editar widgets'}
          </Button>
          {activePanel && canDeletePanel(activePanel.id) && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setMobileMenuOpen(false);
                setPanelToDelete({ id: activePanel.id, name: activePanel.name });
              }}
              className="w-full justify-start h-11 px-3 text-sm font-medium text-rose-600 hover:text-rose-700 hover:bg-rose-50"
            >
              Eliminar panel "{activePanel.name}"
            </Button>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
};

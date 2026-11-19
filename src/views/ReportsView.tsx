import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Order, Product, StoreVisit } from '../types';
import {
  IoAddOutline,
  IoCalendarOutline,
  IoCheckmarkOutline,
  IoCheckmarkSharp,
  IoChevronDownOutline,
  IoCloseOutline,
  IoCreateOutline,
  IoDownloadOutline,
  IoEllipsisHorizontal,
  IoFunnelOutline,
  IoHelpCircleOutline,
  IoOpenOutline,
  IoTrashOutline,
  MenuMetaAdsIcon,
} from '../components/Icons';
import { AnchoredPopover } from '../components/AnchoredPopover';
import { notifyAction } from '../components/ActionToast';
import {
  DEFAULT_WIDGET_IDS,
  loadWorkspaceConfig,
  MetricsWorkspaceConfig,
  saveWorkspaceConfigSection,
} from '../services/workspaceConfigService';
import { isPlainLeftClick, pathFromState, ReportsSection } from '../routing/dashboardRoutes';

interface ReportsViewProps {
  orders?: Order[];
  visits?: StoreVisit[];
  products?: Product[];
  categories?: string[];
  storeSlug?: string;
  section?: ReportsSection;
  onSectionChange?: (section: ReportsSection) => void;
}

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
    description: 'Conversaciones o sesiones que iniciaron en el período.',
    kind: 'KPI',
  },
  {
    id: 'tasa_conversion',
    title: 'Tasa de conversión',
    description: 'Porcentaje de visitas/chats que terminan en un pedido válido.',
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
    description: 'De cada 100 mensajes que entran, así se distribuyen hasta la venta.',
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
    description: 'Mapa de calor por franja horaria y bloque semanal.',
    kind: 'Gráfico',
  },
  {
    id: 'top_productos',
    title: 'Top productos vendidos',
    description: 'Productos con mayor volumen e ingresos en el período.',
    kind: 'Gráfico',
  },
  {
    id: 'rendimiento_anuncio',
    title: 'Rendimiento por anuncio',
    description: 'Atribución de mensajes y ventas provenientes de Meta Ads.',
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

function formatMoney(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `S/ ${safe.toLocaleString('en-US', {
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

export const ReportsView: React.FC<ReportsViewProps> = ({
  orders = [],
  visits = [],
  products = [],
  storeSlug,
  section: controlledSection,
  onSectionChange,
}) => {
  const [wsBundle, setWsBundle] = useState(() => loadWorkspaceConfig(storeSlug));
  const metricsCfg: MetricsWorkspaceConfig = wsBundle.metrics;
  const metaAdsCfg = wsBundle.integrations.metaAds;

  useEffect(() => {
    setWsBundle(loadWorkspaceConfig(storeSlug));
  }, [storeSlug]);

  const updateMetrics = (next: Partial<MetricsWorkspaceConfig>) => {
    const merged: MetricsWorkspaceConfig = { ...metricsCfg, ...next };
    setWsBundle((prev) => ({ ...prev, metrics: merged }));
    saveWorkspaceConfigSection(storeSlug, 'metrics', merged);
  };

  const [internalMainSection, setInternalMainSection] = useState<ReportsSection>(
    controlledSection ?? 'principales'
  );
  const mainSection = controlledSection ?? internalMainSection;
  const setMainSection = (nextSection: ReportsSection) => {
    setInternalMainSection(nextSection);
    onSectionChange?.(nextSection);
  };
  useEffect(() => {
    if (controlledSection) setInternalMainSection(controlledSection);
  }, [controlledSection]);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([...STATUS_OPTIONS]);
  const [selectedChannels, setSelectedChannels] = useState<string[]>([...CHANNEL_OPTIONS]);
  const [isEditingWidgets, setIsEditingWidgets] = useState(false);

  // Popovers & Modals
  const [panelDropdownOpen, setPanelDropdownOpen] = useState(false);
  const panelDropdownRef = useRef<HTMLDivElement>(null);
  const [newPanelModalOpen, setNewPanelModalOpen] = useState(false);
  const [newPanelName, setNewPanelName] = useState('');

  const [filterPopoverOpen, setFilterPopoverOpen] = useState(false);
  const filterAnchorRef = useRef<HTMLDivElement>(null);

  const [granularityPopoverOpen, setGranularityPopoverOpen] = useState(false);
  const granularityAnchorRef = useRef<HTMLDivElement>(null);

  const [datePopoverOpen, setDatePopoverOpen] = useState(false);
  const dateAnchorRef = useRef<HTMLDivElement>(null);

  const [addWidgetOpen, setAddWidgetOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Meta Ads quick connect form & modal
  const [metaAdsModalOpen, setMetaAdsModalOpen] = useState(false);
  const [metaPixelInput, setMetaPixelInput] = useState(metaAdsCfg.pixelId || '');
  const [metaAdAccountInput, setMetaAdAccountInput] = useState(metaAdsCfg.adAccountId || '');
  const [metaCapiInput, setMetaCapiInput] = useState(metaAdsCfg.capiEnabled);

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

  const prevValidOrders = useMemo(() => {
    return orders.filter((order) => {
      if (order.status === 'Cancelado' || order.status === 'Rechazado') return false;
      if (!selectedStatuses.includes(order.status || 'Pendiente')) return false;
      if (!selectedChannels.includes(resolveOrderChannel(order))) return false;
      const dt = parseOrderDate(order);
      if (!dt) return false;
      const ymd = toYMD(dt);
      return ymd >= prevDateBounds.from && ymd <= prevDateBounds.to;
    });
  }, [orders, selectedStatuses, selectedChannels, prevDateBounds]);

  const filteredVisits = useMemo(() => {
    return visits.filter((v) => {
      const dt = parseVisitDate(v);
      if (!dt) return false;
      const ymd = toYMD(dt);
      return ymd >= dateBounds.from && ymd <= dateBounds.to;
    });
  }, [visits, dateBounds]);

  const prevVisitsCount = useMemo(() => {
    return visits.filter((v) => {
      const dt = parseVisitDate(v);
      if (!dt) return false;
      const ymd = toYMD(dt);
      return ymd >= prevDateBounds.from && ymd <= prevDateBounds.to;
    }).length;
  }, [visits, prevDateBounds]);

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
  const conversacionesCount = Math.max(filteredVisits.length, ventasCount);
  const conversionPct =
    conversacionesCount > 0 ? Math.min(100, (ventasCount / conversacionesCount) * 100) : 0;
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
      { key: string; label: string; sales: number; amount: number; customers: Set<string>; visits: number }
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
        visits: 0,
      };
      entry.sales += 1;
      entry.amount += Number(o.amount) || 0;
      entry.customers.add(String(o.customerPhone || o.customerName || o.id));
      map.set(key, entry);
    });

    filteredVisits.forEach((v) => {
      const dt = parseVisitDate(v);
      if (!dt) return;
      const { key, label } = getBucket(dt);
      const entry = map.get(key) || {
        key,
        label,
        sales: 0,
        amount: 0,
        customers: new Set<string>(),
        visits: 0,
      };
      entry.visits += 1;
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
      const denom = Math.max(b.visits, b.sales);
      return {
        key: b.key,
        label: b.label,
        sales: b.sales,
        amount: b.amount,
        customers: b.customers.size,
        conversion: denom > 0 ? Math.round((b.sales / denom) * 100) : 0,
      };
    });
  }, [validOrders, filteredVisits, metricsCfg.granularity, todayYmd]);

  // Heatmap 7 rows (hours) x 6 cols
  const heatmapData = useMemo(() => {
    const hourRows = [21, 12, 3, 15, 9, 18, 6];
    const grid = hourRows.map(() => [0, 0, 0, 0, 0, 0]);
    const useSalesOnly = metricsCfg.heatmapMetric === 'ventas';
    const sourceDates: Date[] = [];

    if (!useSalesOnly) {
      filteredVisits.forEach((v) => {
        const dt = parseVisitDate(v);
        if (dt) sourceDates.push(dt);
      });
    }
    validOrders.forEach((o) => {
      const dt = parseOrderDate(o);
      if (dt) sourceDates.push(dt);
    });

    sourceDates.forEach((dt) => {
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
      const dayOfWeek = (dt.getDay() + 6) % 7;
      const colIdx = Math.min(5, dayOfWeek);
      grid[closestRow][colIdx] += 1;
    });

    const maxVal = Math.max(1, ...grid.flat());
    return { hourRows, grid, maxVal };
  }, [filteredVisits, validOrders, metricsCfg.heatmapMetric]);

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

  const activePanel =
    metricsCfg.panels.find((p) => p.id === metricsCfg.activePanelId) || metricsCfg.panels[0];
  const activeWidgetIds = activePanel?.widgetIds || DEFAULT_WIDGET_IDS;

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
    setNewPanelName('');
    setNewPanelModalOpen(false);
    setPanelDropdownOpen(false);
    notifyAction(`Panel "${clean}" creado`, 'success');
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

  const handleSaveMetaAds = () => {
    const isConnected = Boolean(metaPixelInput.trim() || metaAdAccountInput.trim());
    const nextIntegrations = {
      ...wsBundle.integrations,
      connectedIds: isConnected
        ? Array.from(new Set([...wsBundle.integrations.connectedIds, 'meta_pixel']))
        : wsBundle.integrations.connectedIds.filter((id) => id !== 'meta_pixel'),
      metaAds: {
        ...wsBundle.integrations.metaAds,
        connected: isConnected,
        pixelId: metaPixelInput.trim(),
        adAccountId: metaAdAccountInput.trim(),
        capiEnabled: metaCapiInput,
      },
    };
    setWsBundle((prev) => ({ ...prev, integrations: nextIntegrations }));
    saveWorkspaceConfigSection(storeSlug, 'integrations', nextIntegrations);
    setMetaAdsModalOpen(false);
    notifyAction(
      isConnected ? 'Cuenta de Meta Ads conectada y guardada' : 'Configuración de Meta Ads actualizada',
      'success'
    );
  };

  const handleDisconnectMetaAds = () => {
    const nextIntegrations = {
      ...wsBundle.integrations,
      connectedIds: wsBundle.integrations.connectedIds.filter((id) => id !== 'meta_pixel'),
      metaAds: {
        ...wsBundle.integrations.metaAds,
        connected: false,
      },
    };
    setWsBundle((prev) => ({ ...prev, integrations: nextIntegrations }));
    saveWorkspaceConfigSection(storeSlug, 'integrations', nextIntegrations);
    notifyAction('Cuenta publicitaria de Meta desconectada', 'info');
  };

  const granularityLabel =
    metricsCfg.granularity === 'diario'
      ? 'Diario'
      : metricsCfg.granularity === 'semanal'
      ? 'Semanal'
      : 'Mensual';

  const kpiWidgetsOrder = activeWidgetIds.filter((id) =>
    ['monto_pedidos', 'ventas', 'pedidos', 'conversaciones', 'tasa_conversion', 'ticket_promedio'].includes(id)
  );

  // Funnel stats
  const funnelIncoming = Math.max(conversacionesCount, ventasCount);
  const funnelReplied = Math.max(0, Math.round(funnelIncoming * 0.68) - (ventasCount > 0 ? 0 : 0));
  const funnelSales = ventasCount;
  const funnelRepliedPct = funnelIncoming > 0 ? Math.round((funnelReplied / funnelIncoming) * 100) : 0;
  const funnelSalesPct = funnelIncoming > 0 ? Math.round((funnelSales / funnelIncoming) * 100) : 0;

  return (
    <div className="w-full max-w-[1180px] mx-auto px-3.5 sm:px-6 pt-3 pb-12 space-y-5">
      {/* Top Segmented Pill Switcher */}
      <div className="inline-flex items-center bg-slate-100/90 border border-slate-200/70 rounded-2xl p-1 gap-1 max-w-full overflow-x-auto">
        <a
          href={pathFromState({ tab: 'reportes', reportsSection: 'principales' })}
          onClick={(e) => {
            if (!isPlainLeftClick(e)) return;
            e.preventDefault();
            setMainSection('principales');
          }}
          className={`px-3.5 sm:px-4 py-1.5 rounded-xl text-[13px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
            mainSection === 'principales'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Métricas Principales
        </a>
        <a
          href={pathFromState({ tab: 'reportes', reportsSection: 'meta_ads' })}
          onClick={(e) => {
            if (!isPlainLeftClick(e)) return;
            e.preventDefault();
            setMainSection('meta_ads');
          }}
          className={`inline-flex items-center gap-2 px-3.5 sm:px-4 py-1.5 rounded-xl text-[13px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
            mainSection === 'meta_ads'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <span>Integración con Meta Ads</span>
          <span className="px-2 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[10.5px] font-bold">
            Nuevo
          </span>
        </a>
      </div>

      {mainSection === 'principales' ? (
        <>
          {/* Header & Controls */}
          <div className="flex flex-col gap-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="relative inline-block" ref={panelDropdownRef}>
                  <button
                    type="button"
                    onClick={() => setPanelDropdownOpen((v) => !v)}
                    className="inline-flex items-center gap-2 text-[22px] sm:text-[26px] font-bold tracking-tight text-slate-900 hover:text-[#164e43] transition-colors cursor-pointer"
                  >
                    <span>{activePanel?.name || 'Panel principal'}</span>
                    <IoChevronDownOutline className="w-5 h-5 text-slate-500 mt-0.5" />
                  </button>

                  <AnchoredPopover
                    open={panelDropdownOpen}
                    anchorRef={panelDropdownRef}
                    onClose={() => setPanelDropdownOpen(false)}
                    placement="bottom-start"
                    className="w-64 bg-white rounded-2xl border border-slate-200 shadow-xl p-1.5"
                  >
                    <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Tus paneles
                    </div>
                    {metricsCfg.panels.map((p) => {
                      const isSel = p.id === activePanel?.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            updateMetrics({ activePanelId: p.id });
                            setPanelDropdownOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium cursor-pointer transition-colors ${
                            isSel
                              ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className="truncate">{p.name}</span>
                          {isSel && <IoCheckmarkOutline className="w-4 h-4 shrink-0" />}
                        </button>
                      );
                    })}
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      onClick={() => {
                        setPanelDropdownOpen(false);
                        setNewPanelModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-[13px] font-semibold text-[#164e43] hover:bg-[#ecfdf5]/60 cursor-pointer"
                    >
                      <IoAddOutline className="w-4 h-4" />
                      <span>Crear nuevo panel</span>
                    </button>
                  </AnchoredPopover>
                </div>

                <p className="text-[13px] sm:text-[13.5px] text-slate-600 mt-0.5">
                  Tu panel de métricas, a tu medida.
                </p>
                <p className="text-[12px] text-slate-400 mt-0.5">
                  Del {formatShortDateEs(dateBounds.from)} al {formatShortDateEs(dateBounds.to)} · hoy sigue en curso
                </p>
              </div>

              {/* Mobile Overflow Menu Button */}
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Opciones del panel"
                className="md:hidden w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-600 cursor-pointer shrink-0"
              >
                <IoEllipsisHorizontal className="w-4 h-4" />
              </button>
            </div>

            {/* Filter & Action Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {/* Agregar filtro */}
                <div className="relative" ref={filterAnchorRef}>
                  <button
                    type="button"
                    onClick={() => setFilterPopoverOpen((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[12.5px] font-medium transition-colors cursor-pointer ${
                      selectedStatuses.length < STATUS_OPTIONS.length ||
                      selectedChannels.length < CHANNEL_OPTIONS.length
                        ? 'bg-[#ecfdf5] border-[#164e43]/30 text-[#164e43]'
                        : 'bg-white border-slate-200/90 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <IoFunnelOutline className="w-3.5 h-3.5" />
                    <span>Agregar filtro</span>
                  </button>

                  <AnchoredPopover
                    open={filterPopoverOpen}
                    anchorRef={filterAnchorRef}
                    onClose={() => setFilterPopoverOpen(false)}
                    placement="bottom-start"
                    className="w-80 bg-white rounded-2xl border border-slate-200 shadow-xl p-4 space-y-4"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[12px] font-bold text-slate-800">Estado del pedido</span>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedStatuses(
                              selectedStatuses.length === STATUS_OPTIONS.length
                                ? []
                                : [...STATUS_OPTIONS]
                            )
                          }
                          className="text-[11px] font-semibold text-[#164e43] hover:underline cursor-pointer"
                        >
                          {selectedStatuses.length === STATUS_OPTIONS.length ? 'Limpiar' : 'Todos'}
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {STATUS_OPTIONS.map((st) => {
                          const checked = selectedStatuses.includes(st);
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() =>
                                setSelectedStatuses((prev) =>
                                  prev.includes(st) ? prev.filter((s) => s !== st) : [...prev, st]
                                )
                              }
                              className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[12px] cursor-pointer ${
                                checked
                                  ? 'bg-[#ecfdf5] border-[#bbf7d0] text-[#164e43] font-medium'
                                  : 'bg-white border-slate-200 text-slate-600'
                              }`}
                            >
                              <span
                                className={`w-3.5 h-3.5 rounded flex items-center justify-center ${
                                  checked ? 'bg-[#164e43] text-white' : 'border border-slate-300'
                                }`}
                              >
                                {checked && <IoCheckmarkSharp className="w-2.5 h-2.5" />}
                              </span>
                              <span className="truncate">{st}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="border-t border-slate-100 pt-3">
                      <span className="block text-[12px] font-bold text-slate-800 mb-2">Canal de venta</span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {CHANNEL_OPTIONS.map((ch) => {
                          const checked = selectedChannels.includes(ch);
                          return (
                            <button
                              key={ch}
                              type="button"
                              onClick={() =>
                                setSelectedChannels((prev) =>
                                  prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch]
                                )
                              }
                              className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[12px] cursor-pointer ${
                                checked
                                  ? 'bg-[#ecfdf5] border-[#bbf7d0] text-[#164e43] font-medium'
                                  : 'bg-white border-slate-200 text-slate-600'
                              }`}
                            >
                              <span
                                className={`w-3.5 h-3.5 rounded flex items-center justify-center ${
                                  checked ? 'bg-[#164e43] text-white' : 'border border-slate-300'
                                }`}
                              >
                                {checked && <IoCheckmarkSharp className="w-2.5 h-2.5" />}
                              </span>
                              <span className="truncate">{ch}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </AnchoredPopover>
                </div>

                {/* Granularity Dropdown */}
                <div className="relative" ref={granularityAnchorRef}>
                  <button
                    type="button"
                    onClick={() => setGranularityPopoverOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#ecfdf5] border border-[#bbf7d0] text-[#164e43] text-[12.5px] font-semibold cursor-pointer"
                  >
                    <IoCalendarOutline className="w-3.5 h-3.5" />
                    <span>{granularityLabel}</span>
                    <IoChevronDownOutline className="w-3.5 h-3.5" />
                  </button>

                  <AnchoredPopover
                    open={granularityPopoverOpen}
                    anchorRef={granularityAnchorRef}
                    onClose={() => setGranularityPopoverOpen(false)}
                    placement="bottom-start"
                    className="w-40 bg-white rounded-2xl border border-slate-200 shadow-xl p-1.5"
                  >
                    {(
                      [
                        { id: 'diario', label: 'Diario' },
                        { id: 'semanal', label: 'Semanal' },
                        { id: 'mensual', label: 'Mensual' },
                      ] as Array<{ id: GranularityKey; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          updateMetrics({ granularity: opt.id });
                          setGranularityPopoverOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13px] cursor-pointer ${
                          metricsCfg.granularity === opt.id
                            ? 'text-[#164e43] font-semibold bg-[#ecfdf5]/70'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {metricsCfg.granularity === opt.id && (
                          <IoCheckmarkOutline className="w-4 h-4 text-[#164e43]" />
                        )}
                      </button>
                    ))}
                  </AnchoredPopover>
                </div>

                {/* Date Preset Dropdown */}
                <div className="relative" ref={dateAnchorRef}>
                  <button
                    type="button"
                    onClick={() => setDatePopoverOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-800 hover:bg-slate-50 text-[12.5px] font-medium cursor-pointer"
                  >
                    <IoCalendarOutline className="w-3.5 h-3.5 text-slate-500" />
                    <span>{dateBounds.label}</span>
                    <IoChevronDownOutline className="w-3.5 h-3.5 text-slate-400" />
                  </button>

                  <AnchoredPopover
                    open={datePopoverOpen}
                    anchorRef={dateAnchorRef}
                    onClose={() => setDatePopoverOpen(false)}
                    placement="bottom-start"
                    className="w-64 bg-white rounded-2xl border border-slate-200 shadow-xl p-2 space-y-1"
                  >
                    {(
                      [
                        { id: '7d', label: 'Últimos 7 días' },
                        { id: '30d', label: 'Últimos 30 días' },
                        { id: 'month', label: 'Este mes' },
                        { id: 'custom', label: 'Rango personalizado' },
                      ] as Array<{ id: DateRangeKey; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          updateMetrics({ dateRange: opt.id });
                          if (opt.id !== 'custom') setDatePopoverOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13px] cursor-pointer ${
                          metricsCfg.dateRange === opt.id
                            ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {metricsCfg.dateRange === opt.id && (
                          <IoCheckmarkOutline className="w-4 h-4 text-[#164e43]" />
                        )}
                      </button>
                    ))}
                    {metricsCfg.dateRange === 'custom' && (
                      <div className="pt-2 px-1 space-y-2 border-t border-slate-100">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                            Desde
                          </label>
                          <input
                            type="date"
                            value={dateBounds.from}
                            onChange={(e) => updateMetrics({ customFrom: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                            Hasta
                          </label>
                          <input
                            type="date"
                            value={dateBounds.to}
                            onChange={(e) => updateMetrics({ customTo: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                        </div>
                      </div>
                    )}
                  </AnchoredPopover>
                </div>

                {/* Compare with previous period */}
                <button
                  type="button"
                  onClick={() => updateMetrics({ comparePrevious: !metricsCfg.comparePrevious })}
                  className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[12.5px] font-medium transition-colors cursor-pointer ${
                    metricsCfg.comparePrevious
                      ? 'bg-[#ecfdf5] border-[#164e43] text-[#164e43] font-semibold'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>⇄</span>
                  <span>Comparar con el período anterior</span>
                </button>
              </div>

              {/* Right Toolbar Buttons (Desktop) */}
              <div className="hidden md:flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAddWidgetOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-[12.5px] font-semibold text-slate-800 cursor-pointer transition-colors"
                >
                  <IoAddOutline className="w-4 h-4" />
                  <span>Agregar widget</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-[12.5px] font-semibold text-slate-800 cursor-pointer transition-colors"
                >
                  <IoDownloadOutline className="w-4 h-4" />
                  <span>Exportar</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsEditingWidgets((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[12.5px] font-semibold cursor-pointer transition-colors ${
                    isEditingWidgets
                      ? 'bg-[#164e43] border-[#164e43] text-white'
                      : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  <IoCreateOutline className="w-4 h-4" />
                  <span>{isEditingWidgets ? 'Listo' : 'Editar'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setHelpOpen(true)}
                  aria-label="Guía de métricas"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer transition-colors"
                >
                  <IoHelpCircleOutline className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>

          {isEditingWidgets && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#ecfdf5] border border-[#bbf7d0] rounded-2xl px-4 py-2.5 text-[12.5px] text-[#164e43]">
              <span className="font-medium">
                Modo edición activo: oculta widgets o agrega nuevas métricas a "{activePanel?.name}".
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const nextPanels = metricsCfg.panels.map((p) =>
                      p.id === activePanel.id ? { ...p, widgetIds: [...DEFAULT_WIDGET_IDS] } : p
                    );
                    updateMetrics({ panels: nextPanels });
                    notifyAction('Widgets restablecidos', 'success');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#bbf7d0] font-semibold cursor-pointer hover:bg-emerald-50"
                >
                  Restablecer vista
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditingWidgets(false)}
                  className="px-3 py-1 rounded-lg bg-[#164e43] text-white font-semibold cursor-pointer"
                >
                  Finalizar
                </button>
              </div>
            </div>
          )}

          {/* KPI Cards Row */}
          {kpiWidgetsOrder.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {kpiWidgetsOrder.map((wId) => {
                if (wId === 'monto_pedidos') {
                  const delta = computeDelta(totalOrderAmount, prevOrderAmount);
                  return (
                    <div
                      key={wId}
                      className="relative rounded-2xl bg-[#164e43] text-white p-5 shadow-xs flex flex-col justify-between min-h-[112px]"
                    >
                      {isEditingWidgets && (
                        <button
                          type="button"
                          onClick={() => toggleWidgetInPanel(wId)}
                          className="absolute top-3 right-3 p-1 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                          title="Quitar widget"
                        >
                          <IoCloseOutline className="w-4 h-4" />
                        </button>
                      )}
                      <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-100/90">
                        MONTO EN PEDIDOS
                      </span>
                      <div className="mt-2 flex items-baseline gap-2">
                        <span className="text-[28px] sm:text-[32px] font-bold tabular-nums leading-none">
                          {formatMoney(totalOrderAmount)}
                        </span>
                        <span className="text-emerald-200 text-sm">*</span>
                      </div>
                      {delta && (
                        <span className="mt-2 text-[11.5px] font-medium text-emerald-100">
                          {delta.label}
                        </span>
                      )}
                    </div>
                  );
                }

                const cardMeta: Record<
                  string,
                  { label: string; value: string; hasStar?: boolean; delta: ReturnType<typeof computeDelta> }
                > = {
                  ventas: {
                    label: 'VENTAS',
                    value: String(ventasCount),
                    delta: computeDelta(ventasCount, prevValidOrders.length),
                  },
                  pedidos: {
                    label: 'PEDIDOS',
                    value: String(pedidosCount),
                    hasStar: true,
                    delta: computeDelta(pedidosCount, prevValidOrders.length),
                  },
                  conversaciones: {
                    label: 'CONVERSACIONES',
                    value: String(conversacionesCount),
                    delta: computeDelta(conversacionesCount, prevVisitsCount),
                  },
                  tasa_conversion: {
                    label: 'TASA DE CONVERSIÓN',
                    value: `${conversionPct.toFixed(1)}%`,
                    delta: computeDelta(conversionPct, prevVisitsCount > 0 ? (prevValidOrders.length / prevVisitsCount) * 100 : 0),
                  },
                  ticket_promedio: {
                    label: 'TICKET PROMEDIO POR PEDIDO',
                    value: formatMoney(avgTicket),
                    delta: computeDelta(
                      avgTicket,
                      prevValidOrders.length > 0 ? prevOrderAmount / prevValidOrders.length : 0
                    ),
                  },
                };

                const meta = cardMeta[wId];
                if (!meta) return null;

                return (
                  <div
                    key={wId}
                    className="relative rounded-2xl bg-white border border-slate-200/85 p-5 flex flex-col justify-between min-h-[112px]"
                  >
                    {isEditingWidgets && (
                      <button
                        type="button"
                        onClick={() => toggleWidgetInPanel(wId)}
                        className="absolute top-3 right-3 p-1 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-600 cursor-pointer"
                        title="Quitar widget"
                      >
                        <IoCloseOutline className="w-4 h-4" />
                      </button>
                    )}
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      {meta.label}
                    </span>
                    <div className="mt-2 flex items-baseline gap-1.5">
                      <span className="text-[28px] sm:text-[32px] font-bold tabular-nums text-[#164e43] leading-none">
                        {meta.value}
                      </span>
                      {meta.hasStar && <span className="text-[#10b981] text-sm font-bold">*</span>}
                    </div>
                    {meta.delta && (
                      <span
                        className={`mt-2 text-[11.5px] font-semibold ${
                          meta.delta.positive ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {meta.delta.label}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Main Analytical Widgets Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Funnel de conversión */}
            {activeWidgetIds.includes('funnel_conversion') && (
              <div className="relative bg-white rounded-2xl border border-slate-200/85 p-5 space-y-4">
                {isEditingWidgets && (
                  <button
                    type="button"
                    onClick={() => toggleWidgetInPanel('funnel_conversion')}
                    className="absolute top-4 right-4 p-1 rounded-lg bg-slate-100 text-slate-500 hover:text-rose-600 cursor-pointer"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                  </button>
                )}
                <div>
                  <h3 className="text-[15.5px] font-bold text-slate-900">Funnel de conversión</h3>
                  <p className="text-[12.5px] text-slate-500 mt-0.5">
                    De cada 100 mensajes que entran, así se distribuyen hasta la venta
                  </p>
                </div>

                <div className="grid grid-cols-[1fr_110px] items-center gap-4 pt-1">
                  <svg viewBox="0 0 280 186" className="w-full h-[186px]">
                    {/* Incoming block (deep navy/emerald-slate) */}
                    <polygon points="10,6 270,6 155,58 125,58" fill="#062019" />
                    {/* Replied block (neutral cool slate) */}
                    <polygon points="125,62 155,62 270,116 10,116" fill="#cbd5e1" />
                    {/* Conversion block (brand emerald) */}
                    <rect x="10" y="120" width="260" height="58" rx="2" fill="#164e43" />
                  </svg>

                  <div className="space-y-5 text-[12.5px]">
                    <div>
                      <div className="text-slate-500">Entrantes</div>
                      <div className="font-bold text-slate-900 tabular-nums">
                        {funnelIncoming} <span className="font-normal text-slate-500">100%</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Respondidas</div>
                      <div className="font-bold text-slate-900 tabular-nums">
                        {funnelReplied}{' '}
                        <span className="font-normal text-slate-500">{funnelRepliedPct}%</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Con venta</div>
                      <div className="font-bold text-slate-900 tabular-nums">
                        {funnelSales}{' '}
                        <span className="font-normal text-slate-500">{funnelSalesPct}%</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Ventas por período */}
            {activeWidgetIds.includes('ventas_periodo') && (
              <div className="relative bg-white rounded-2xl border border-slate-200/85 p-5 space-y-4">
                {isEditingWidgets && (
                  <button
                    type="button"
                    onClick={() => toggleWidgetInPanel('ventas_periodo')}
                    className="absolute top-4 right-4 p-1 rounded-lg bg-slate-100 text-slate-500 hover:text-rose-600 cursor-pointer"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                  </button>
                )}
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[15.5px] font-bold text-slate-900">Ventas por período</h3>
                  <span className="text-[11.5px] text-slate-400 font-medium">{granularityLabel}</span>
                </div>

                {(() => {
                  const maxSales = Math.max(10, ...seriesBuckets.map((b) => b.sales));
                  const step = Math.ceil(maxSales / 5);
                  const yTicks = [0, step, step * 2, step * 3, step * 4, step * 5];
                  const topTick = yTicks[yTicks.length - 1] || 10;
                  const pts = seriesBuckets.map((b, i) => {
                    const x =
                      seriesBuckets.length === 1
                        ? 175
                        : 46 + (i / (seriesBuckets.length - 1)) * 246;
                    const y = 152 - (b.sales / topTick) * 126;
                    return { x, y, ...b };
                  });

                  return (
                    <svg viewBox="0 0 320 185" className="w-full h-[186px]">
                      {yTicks.map((tickVal) => {
                        const y = 152 - (tickVal / topTick) * 126;
                        return (
                          <g key={tickVal}>
                            <line x1="36" y1={y} x2="306" y2={y} stroke="#f1f5f9" strokeWidth="1" />
                            <text x="26" y={y + 3} textAnchor="end" fontSize="9.5" fill="#94a3b8">
                              {tickVal}
                            </text>
                          </g>
                        );
                      })}
                      {pts.length > 1 && (
                        <polyline
                          fill="none"
                          stroke="#164e43"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
                        />
                      )}
                      {pts.map((p) => (
                        <g key={p.key}>
                          <circle cx={p.x} cy={p.y} r="3.5" fill="#164e43" />
                          <text x={p.x} y="172" textAnchor="middle" fontSize="9.5" fill="#94a3b8">
                            {p.label}
                          </text>
                        </g>
                      ))}
                    </svg>
                  );
                })()}
              </div>
            )}

            {/* Clientes y ventas */}
            {activeWidgetIds.includes('clientes_ventas') && (
              <div className="relative bg-white rounded-2xl border border-slate-200/85 p-5 space-y-3">
                {isEditingWidgets && (
                  <button
                    type="button"
                    onClick={() => toggleWidgetInPanel('clientes_ventas')}
                    className="absolute top-4 right-4 p-1 rounded-lg bg-slate-100 text-slate-500 hover:text-rose-600 cursor-pointer"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                  </button>
                )}
                <h3 className="text-[15.5px] font-bold text-slate-900">Clientes y ventas</h3>

                {/* Mini Band 1: Clientes */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="font-semibold text-[#164e43]">Clientes</span>
                    <span className="text-slate-400 tabular-nums">{uniqueCustomersCount} únicos</span>
                  </div>
                  <svg viewBox="0 0 320 44" className="w-full h-11">
                    <line x1="36" y1="10" x2="306" y2="10" stroke="#f1f5f9" />
                    <line x1="36" y1="30" x2="306" y2="30" stroke="#f1f5f9" />
                    <text x="28" y="13" textAnchor="end" fontSize="9" fill="#94a3b8">
                      {Math.max(1, uniqueCustomersCount)}
                    </text>
                    <text x="28" y="33" textAnchor="end" fontSize="9" fill="#94a3b8">
                      0.5
                    </text>
                    {seriesBuckets.map((b, idx) => {
                      const x =
                        seriesBuckets.length === 1
                          ? 175
                          : 46 + (idx / (seriesBuckets.length - 1)) * 246;
                      return (
                        <circle
                          key={b.key}
                          cx={x}
                          cy={b.customers > 0 ? 10 : 30}
                          r="3.2"
                          fill="#164e43"
                        />
                      );
                    })}
                  </svg>
                </div>

                {/* Mini Band 2: Con venta */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="font-semibold text-[#062019]">Con venta</span>
                    <span className="text-slate-400 tabular-nums">{ventasCount} ventas</span>
                  </div>
                  <svg viewBox="0 0 320 46" className="w-full h-12">
                    <line x1="36" y1="8" x2="306" y2="8" stroke="#f1f5f9" />
                    <line x1="36" y1="38" x2="306" y2="38" stroke="#f1f5f9" />
                    <text x="28" y="11" textAnchor="end" fontSize="9" fill="#94a3b8">
                      {Math.max(1, ventasCount)}
                    </text>
                    <text x="28" y="26" textAnchor="end" fontSize="9" fill="#94a3b8">
                      0.5
                    </text>
                    {seriesBuckets.map((b, idx) => {
                      const x =
                        seriesBuckets.length === 1
                          ? 162
                          : 42 + (idx / (seriesBuckets.length - 1)) * 240;
                      const h = b.sales > 0 ? Math.min(30, Math.max(10, (b.sales / Math.max(1, ventasCount)) * 30)) : 3;
                      return (
                        <rect
                          key={b.key}
                          x={x}
                          y={38 - h}
                          width="22"
                          height={h}
                          rx="3"
                          fill="#062019"
                        />
                      );
                    })}
                  </svg>
                </div>

                {/* Mini Band 3: Tasa de conversión */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="font-semibold text-emerald-700">Tasa de conversión</span>
                    <span className="text-slate-400 tabular-nums">{conversionPct.toFixed(1)}%</span>
                  </div>
                  <svg viewBox="0 0 320 56" className="w-full h-14">
                    <line x1="36" y1="10" x2="306" y2="10" stroke="#f1f5f9" />
                    <line x1="36" y1="28" x2="306" y2="28" stroke="#f1f5f9" />
                    <text x="28" y="13" textAnchor="end" fontSize="8.5" fill="#94a3b8">
                      100.0%
                    </text>
                    <text x="28" y="31" textAnchor="end" fontSize="8.5" fill="#94a3b8">
                      50.0%
                    </text>
                    {seriesBuckets.map((b, idx) => {
                      const x =
                        seriesBuckets.length === 1
                          ? 175
                          : 46 + (idx / (seriesBuckets.length - 1)) * 246;
                      const y = 34 - (b.conversion / 100) * 24;
                      return (
                        <g key={b.key}>
                          <circle cx={x} cy={y} r="3" fill="#10b981" />
                          <text x={x} y="49" textAnchor="middle" fontSize="9" fill="#94a3b8">
                            {b.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>
            )}

            {/* Horarios de mayor actividad y de mayor venta */}
            {activeWidgetIds.includes('horarios_actividad') && (
              <div className="relative bg-white rounded-2xl border border-slate-200/85 p-5 space-y-4">
                {isEditingWidgets && (
                  <button
                    type="button"
                    onClick={() => toggleWidgetInPanel('horarios_actividad')}
                    className="absolute top-4 right-4 p-1 rounded-lg bg-slate-100 text-slate-500 hover:text-rose-600 cursor-pointer"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                  </button>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[15.5px] font-bold text-slate-900">
                    Horarios de mayor actividad y de mayor venta
                  </h3>
                  <div className="inline-flex items-center rounded-xl bg-slate-100 p-0.5 text-[11.5px]">
                    <button
                      type="button"
                      onClick={() => updateMetrics({ heatmapMetric: 'actividad' })}
                      className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer transition-colors ${
                        metricsCfg.heatmapMetric === 'actividad'
                          ? 'bg-[#ecfdf5] text-[#164e43] shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      Actividad
                    </button>
                    <button
                      type="button"
                      onClick={() => updateMetrics({ heatmapMetric: 'ventas' })}
                      className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer transition-colors ${
                        metricsCfg.heatmapMetric === 'ventas'
                          ? 'bg-[#ecfdf5] text-[#164e43] shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      Ventas
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 pt-1">
                  {heatmapData.hourRows.map((hr, rIdx) => (
                    <div key={hr} className="grid grid-cols-[24px_repeat(6,1fr)] gap-1 items-center">
                      <span className="text-[10.5px] text-slate-400 text-right pr-1 tabular-nums">
                        {hr}
                      </span>
                      {heatmapData.grid[rIdx].map((val, cIdx) => {
                        const ratio = val / heatmapData.maxVal;
                        const bg =
                          val === 0
                            ? '#f1f5f9'
                            : ratio > 0.75
                            ? '#164e43'
                            : ratio > 0.45
                            ? '#1b4d3e'
                            : ratio > 0.2
                            ? '#6ee7b7'
                            : '#d1fae5';
                        return (
                          <div
                            key={cIdx}
                            title={`${hr}:00h · ${val} ${
                              metricsCfg.heatmapMetric === 'ventas' ? 'ventas' : 'interacciones'
                            }`}
                            className="h-5 rounded-[3px] transition-colors"
                            style={{ backgroundColor: bg }}
                          />
                        );
                      })}
                    </div>
                  ))}
                  <div className="grid grid-cols-[24px_repeat(6,1fr)] gap-1 pt-0.5 text-[10px] text-slate-400 text-center">
                    <span />
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <span key={n}>{n}</span>
                    ))}
                  </div>
                  <div className="flex items-center justify-center gap-2 pt-2 text-[10.5px] text-slate-400">
                    <span>0</span>
                    <div className="w-24 h-1.5 rounded-full bg-gradient-to-r from-[#d1fae5] via-[#10b981] to-[#164e43]" />
                    <span>{Math.max(1, heatmapData.maxVal)}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Top productos vendidos */}
            {activeWidgetIds.includes('top_productos') && (
              <div className="relative bg-white rounded-2xl border border-slate-200/85 p-5 space-y-4">
                {isEditingWidgets && (
                  <button
                    type="button"
                    onClick={() => toggleWidgetInPanel('top_productos')}
                    className="absolute top-4 right-4 p-1 rounded-lg bg-slate-100 text-slate-500 hover:text-rose-600 cursor-pointer"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                  </button>
                )}
                <h3 className="text-[15.5px] font-bold text-slate-900">Top productos vendidos</h3>

                {topProducts.length === 0 ? (
                  <div className="py-10 text-center text-[13px] text-slate-400">
                    Aún no hay productos vendidos en el rango seleccionado.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {topProducts.map((p, idx) => (
                      <div key={p.name} className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11.5px] font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="text-[13px] font-semibold text-slate-900 truncate">{p.name}</p>
                            <p className="text-[11px] text-slate-400">{p.category}</p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-[13px] font-bold text-slate-900 tabular-nums">
                            {p.qty} {p.qty === 1 ? 'unidad' : 'unidades'}
                          </p>
                          <p className="text-[11.5px] text-slate-500 tabular-nums">
                            {formatMoney(p.revenue)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Rendimiento por anuncio */}
            {activeWidgetIds.includes('rendimiento_anuncio') && (
              <div className="relative bg-white rounded-2xl border border-slate-200/85 p-5 space-y-4">
                {isEditingWidgets && (
                  <button
                    type="button"
                    onClick={() => toggleWidgetInPanel('rendimiento_anuncio')}
                    className="absolute top-4 right-4 p-1 rounded-lg bg-slate-100 text-slate-500 hover:text-rose-600 cursor-pointer"
                  >
                    <IoCloseOutline className="w-4 h-4" />
                  </button>
                )}
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[15.5px] font-bold text-slate-900">Rendimiento por anuncio</h3>
                  <button
                    type="button"
                    onClick={() => setMainSection('meta_ads')}
                    className="text-[12px] font-semibold text-[#164e43] hover:underline cursor-pointer"
                  >
                    Conectar Meta Ads
                  </button>
                </div>

                {metaAdsCfg.connected ? (
                  <div className="space-y-3">
                    <div className="p-3.5 rounded-xl bg-[#ecfdf5]/70 border border-[#bbf7d0] flex items-center justify-between">
                      <div>
                        <p className="text-[12.5px] font-semibold text-[#164e43]">
                          Pixel activo: {metaAdsCfg.pixelId || 'Configurado'}
                        </p>
                        <p className="text-[11.5px] text-slate-600 mt-0.5">
                          Los pedidos atribuidos desde tus campañas aparecerán aquí automáticamente.
                        </p>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-white text-[#164e43] text-[11px] font-bold">
                        Conectado
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="py-8 flex flex-col items-center text-center space-y-2.5">
                    <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center">
                      <MenuMetaAdsIcon className="w-5 h-5" />
                    </div>
                    <p className="text-[13px] font-semibold text-slate-800">
                      Conecta tu cuenta publicitaria de Meta
                    </p>
                    <p className="text-[12px] text-slate-500 max-w-xs">
                      Mide qué anuncios generan más conversaciones y pedidos cerrados por WhatsApp.
                    </p>
                    <button
                      type="button"
                      onClick={() => setMainSection('meta_ads')}
                      className="mt-1 px-4 py-1.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[12px] font-semibold cursor-pointer"
                    >
                      Configurar Meta Ads
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      ) : (
        /* TAB 2: Integración con Meta Ads (matches reference layout with LIDINI theme) */
        <div className="space-y-5">
          {/* Hero Card */}
          <div className="rounded-2xl bg-[#f7f7f5] border border-slate-200/80 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-4 max-w-2xl">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-[21px] sm:text-[24px] font-bold text-slate-900 tracking-tight">
                    Mide el rendimiento de tus campañas de Meta Ads a WhatsApp
                  </h2>
                  {metaAdsCfg.connected && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11.5px] font-bold">
                      Conectado {metaAdsCfg.adAccountId ? `· ${metaAdsCfg.adAccountId}` : ''}
                    </span>
                  )}
                </div>
                <p className="text-[14px] text-slate-600 leading-relaxed">
                  Conecta tu cuenta de anuncios y verás cuánto te devuelve cada campaña: ingresos y ROAS cruzados con los pedidos reales de tu cuenta.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setMetaPixelInput(metaAdsCfg.pixelId || '');
                    setMetaAdAccountInput(metaAdsCfg.adAccountId || '');
                    setMetaCapiInput(metaAdsCfg.capiEnabled);
                    setMetaAdsModalOpen(true);
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13.5px] font-semibold shadow-xs transition-colors cursor-pointer"
                >
                  {metaAdsCfg.connected ? 'Configurar cuenta de anuncios' : 'Conectar mi cuenta de anuncios'}
                </button>
                {metaAdsCfg.connected && (
                  <button
                    type="button"
                    onClick={handleDisconnectMetaAds}
                    className="px-4 py-2.5 rounded-xl bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 text-[13px] font-semibold transition-colors cursor-pointer"
                  >
                    Desconectar
                  </button>
                )}
              </div>
            </div>

            <div className="w-16 h-16 rounded-2xl bg-[#0073e6] text-white flex items-center justify-center shrink-0 shadow-sm">
              <svg
                className="w-8 h-8"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 5v12a2 2 0 0 0 2 2h12" />
                <path d="M8.5 14.5c2.2 0 4.2-2.2 6.8-6.5" />
                <path d="M12.5 7.5H16v3.5" />
              </svg>
            </div>
          </div>

          {/* Cómo funciona Card */}
          <div className="rounded-2xl bg-[#f7f7f5] border border-slate-200/80 p-6 sm:p-7 space-y-6">
            <h3 className="text-[15.5px] font-bold text-slate-900">Cómo funciona</h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  n: 1,
                  title: 'El cliente llega desde tu anuncio',
                  desc: 'Cae directo en tu WhatsApp y tu Vendedor IA lo atiende y le vende.',
                },
                {
                  n: 2,
                  title: 'Cruzamos tu gasto con tus pedidos',
                  desc: 'Tomamos lo que invertiste en Meta y lo comparamos con las ventas registradas en tu cuenta.',
                },
                {
                  n: 3,
                  title: 'Ves qué campaña te devuelve más',
                  desc: 'ROAS, ingresos, costo por venta y ticket promedio, por campaña, conjunto de anuncios y anuncio.',
                },
              ].map((step) => (
                <div key={step.n} className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-full bg-[#164e43] text-white text-[12.5px] font-bold flex items-center justify-center shrink-0">
                    {step.n}
                  </span>
                  <div>
                    <p className="text-[13.5px] font-bold text-slate-900">{step.title}</p>
                    <p className="text-[12.5px] text-slate-500 mt-1 leading-relaxed">{step.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-slate-200/80 flex items-center gap-2 text-[12.5px] text-slate-500">
              <span className="text-amber-500">💡</span>
              <span>No tocamos tus campañas: solo leemos su gasto y sus resultados.</span>
            </div>
          </div>

          {/* Connected Attribution Summary */}
          {metaAdsCfg.connected && (
            <div className="rounded-2xl bg-white border border-slate-200/85 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[15.5px] font-bold text-slate-900">Resumen de atribución Meta Ads</h3>
                  <p className="text-[12.5px] text-slate-500">
                    Cuenta: {metaAdsCfg.adAccountId || 'No especificada'} · Pixel: {metaAdsCfg.pixelId || 'No especificado'} · CAPI {metaAdsCfg.capiEnabled ? 'activa' : 'pausada'}
                  </p>
                </div>
                <a
                  href="https://business.facebook.com/events_manager2"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#164e43] hover:underline"
                >
                  <span>Abrir Administrador de Eventos</span>
                  <IoOpenOutline className="w-4 h-4" />
                </a>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl bg-[#ecfdf5]/60 border border-[#bbf7d0] p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Pedidos registrados</p>
                  <p className="text-[22px] font-bold text-[#164e43] tabular-nums mt-1">{pedidosCount}</p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Ingresos del período</p>
                  <p className="text-[22px] font-bold text-slate-900 tabular-nums mt-1">{formatMoney(totalOrderAmount)}</p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Ticket promedio</p>
                  <p className="text-[22px] font-bold text-slate-900 tabular-nums mt-1">{formatMoney(avgTicket)}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal: Conectar Meta Ads */}
      {metaAdsModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4 animate-fade-in"
            onClick={() => setMetaAdsModalOpen(false)}
          >
            <div
              className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5 animate-scale-in"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-[17px] font-bold text-slate-900">
                    Conectar cuenta de anuncios de Meta
                  </h3>
                  <p className="text-[12.5px] text-slate-500 mt-0.5">
                    Vincula tu cuenta publicitaria y tu Pixel para cruzar ventas con el ROAS real.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMetaAdsModalOpen(false)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[12.5px] font-semibold text-slate-800 mb-1.5">
                    ID de Cuenta Publicitaria
                  </label>
                  <input
                    type="text"
                    value={metaAdAccountInput}
                    onChange={(e) => setMetaAdAccountInput(e.target.value)}
                    placeholder="Ej: act_847291038"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#164e43] outline-none text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-semibold text-slate-800 mb-1.5">
                    ID del Pixel de Meta
                  </label>
                  <input
                    type="text"
                    value={metaPixelInput}
                    onChange={(e) => setMetaPixelInput(e.target.value)}
                    placeholder="Ej: 102938475610293"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#164e43] outline-none text-[13px]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200/70">
                <div>
                  <p className="text-[13px] font-semibold text-slate-900">
                    API de Conversiones (CAPI) para pedidos por WhatsApp
                  </p>
                  <p className="text-[12px] text-slate-500 mt-0.5">
                    Envía eventos Purchase cuando Maya o tu equipo cierran una venta.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMetaCapiInput((v) => !v)}
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                    metaCapiInput ? 'bg-[#164e43]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      metaCapiInput ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <a
                  href="https://business.facebook.com/events_manager2"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#164e43] hover:underline"
                >
                  <span>Administrador de Eventos</span>
                  <IoOpenOutline className="w-4 h-4" />
                </a>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMetaAdsModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-[12.5px] font-semibold cursor-pointer hover:bg-slate-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveMetaAds}
                    className="px-5 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer transition-colors"
                  >
                    Guardar conexión
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal: Agregar widget */}
      {addWidgetOpen &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4 animate-fade-in">
            <div className="bg-white rounded-3xl max-w-xl w-full max-h-[85dvh] flex flex-col overflow-hidden shadow-2xl border border-slate-200 animate-scale-in">
              <div className="px-6 pt-5 pb-3.5 border-b border-slate-100 flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-[18px] font-bold text-slate-900">Agregar widget</h3>
                  <p className="text-[12.5px] text-slate-500 mt-0.5">
                    Elige una métrica para sumarla o quitarla de tu panel.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAddWidgetOpen(false)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
                {ALL_WIDGET_DEFS.map((w) => {
                  const isSelected = activeWidgetIds.includes(w.id);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => toggleWidgetInPanel(w.id)}
                      className={`w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                        isSelected
                          ? 'border-[#164e43] bg-[#ecfdf5]/40'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 flex flex-col items-start justify-center px-2 gap-1 shrink-0">
                          <span className="w-3 h-1 rounded-full bg-slate-300" />
                          <span className="w-6 h-1.5 rounded-full bg-[#164e43]" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-bold text-slate-900">{w.title}</p>
                          <p className="text-[12px] text-slate-500 line-clamp-2 mt-0.5">
                            {w.description}
                          </p>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full border border-slate-200 bg-white text-[11px] font-semibold text-slate-600 shrink-0">
                        {w.kind}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal: Crear nuevo panel */}
      {newPanelModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4 animate-fade-in">
            <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-bold text-slate-900">Crear nuevo panel</h3>
                <button
                  type="button"
                  onClick={() => setNewPanelModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>
              <input
                type="text"
                value={newPanelName}
                onChange={(e) => setNewPanelName(e.target.value)}
                placeholder="Ej: Resumen semanal de ventas"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 focus:border-[#164e43] outline-none text-[13px]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNewPanelModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-[12.5px] font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleCreatePanel}
                  className="px-4 py-2 rounded-xl bg-[#164e43] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  Crear panel
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal: Ayuda de métricas */}
      {helpOpen &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-bold text-slate-900">Sobre tus métricas</h3>
                <button
                  type="button"
                  onClick={() => setHelpOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>
              <ul className="text-[12.5px] text-slate-600 space-y-2 leading-relaxed">
                <li>
                  <strong className="text-slate-900">* Pedidos:</strong> excluye pedidos cancelados o rechazados en el monto acumulado.
                </li>
                <li>
                  <strong className="text-slate-900">Tasa de conversión:</strong> compara las ventas cerradas frente a las visitas y conversaciones del mismo rango.
                </li>
                <li>
                  <strong className="text-slate-900">Personalización:</strong> puedes agregar o quitar widgets en cualquier momento desde "Agregar widget" o "Editar".
                </li>
              </ul>
            </div>
          </div>,
          document.body
        )}

      {/* Mobile Bottom Sheet for Toolbar Actions */}
      {mobileMenuOpen &&
        createPortal(
          <div className="md:hidden fixed inset-0 z-[120] bg-black/45 flex flex-col justify-end">
            <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
            <div className="bg-white rounded-t-3xl p-4 space-y-2 border-t border-slate-200">
              <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mb-2" />
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  updateMetrics({ comparePrevious: !metricsCfg.comparePrevious });
                }}
                className="w-full text-left px-3.5 py-2.5 rounded-xl hover:bg-slate-50 text-[14px] font-medium text-slate-800 cursor-pointer"
              >
                {metricsCfg.comparePrevious ? '✓ Comparando con período anterior' : 'Comparar con período anterior'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setAddWidgetOpen(true);
                }}
                className="w-full text-left px-3.5 py-2.5 rounded-xl hover:bg-slate-50 text-[14px] font-medium text-slate-800 cursor-pointer"
              >
                + Agregar widget
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleExportCsv();
                }}
                className="w-full text-left px-3.5 py-2.5 rounded-xl hover:bg-slate-50 text-[14px] font-medium text-slate-800 cursor-pointer"
              >
                Exportar CSV
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setIsEditingWidgets((v) => !v);
                }}
                className="w-full text-left px-3.5 py-2.5 rounded-xl hover:bg-slate-50 text-[14px] font-medium text-slate-800 cursor-pointer"
              >
                {isEditingWidgets ? 'Terminar edición' : 'Editar widgets'}
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

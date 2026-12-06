import React, { useCallback, useEffect, useState } from 'react';
import {
  IoCheckmarkCircleOutline,
  IoCloseCircleOutline,
  IoLogoWhatsapp,
  IoReceiptOutline,
  IoRefreshOutline,
  IoTimeOutline,
  IoStorefrontOutline,
} from '../components/Icons';
import { Skeleton } from '../components/Skeleton';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { createSessionSwrStore } from '../lib/swrStorage';
import { formatPriceNumber } from '../utils/formatMoney';

const trackingSwrCache = createSessionSwrStore<TrackedOrderData>('order-tracking', {
  ttlMs: 15 * 60 * 1000,
  maxEntries: 10,
});

interface TrackedOrderItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
}

interface TrackedOnlinePayment {
  id: string;
  provider: string;
  mpOrderId?: string | null;
  checkoutUrl?: string | null;
  status: string;
  amount: number;
  paidAt?: string | null;
}

interface TrackedOrderData {
  id: string;
  status: string;
  rawStatus: string;
  workflowStage?: string;
  stageLabel?: string;
  paymentCondition?: string;
  paidAmount?: number | null;
  pendingPaymentAmount?: number | null;
  step: number;
  isTerminal: boolean;
  isCancelled: boolean;
  amount: number;
  currency: string;
  customerName: string | null;
  customerPhone: string | null;
  paymentMethod: string | null;
  deliveryMethod: string | null;
  shippingAddress: string | null;
  notes: string | null;
  createdAt: string;
  items: TrackedOrderItem[];
  onlinePayments?: TrackedOnlinePayment[];
  onlinePayment?: TrackedOnlinePayment | null;
  checkoutUrl?: string | null;
  store: {
    id: string;
    username: string;
    businessName: string;
    whatsappNumber: string | null;
    primaryColor: string | null;
    logoUrl: string | null;
  } | null;
}

interface OrderTrackingViewProps {
  orderId: string;
  onGoToApp: () => void;
}

const STEPS = [
  { step: 1, label: 'En validación' },
  { step: 2, label: 'En preparación' },
  { step: 3, label: 'Listo envío' },
  { step: 4, label: 'Enviado' },
  { step: 5, label: 'Entregado' },
];

const PAYMENT_CONDITION_LABELS: Record<string, string> = {
  completo: 'Pago completo',
  parcial: 'Pago parcial',
  por_validar: 'Pago por validar',
  contra_entrega: 'Contra entrega',
  pendiente: 'Pago pendiente',
};

function formatMoney(amount: number, currency: string): string {
  const c = (currency || 'PEN').toUpperCase();
  const symbol = c === 'USD' ? '$' : c === 'EUR' ? '€' : c === 'MXN' ? 'MX$' : c === 'COP' ? 'COP ' : 'S/ ';
  return `${symbol}${formatPriceNumber(amount)}`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const OrderTrackingView: React.FC<OrderTrackingViewProps> = ({ orderId, onGoToApp }) => {
  const initialCached = trackingSwrCache.get(orderId) ?? null;
  const [loading, setLoading] = useState<boolean>(() => !initialCached);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<TrackedOrderData | null>(() => initialCached);

  const loadOrder = useCallback(async (silent = false) => {
    const hasCached = Boolean(trackingSwrCache.get(orderId));
    if (!silent && !hasCached) setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/track/${encodeURIComponent(orderId)}`, {
        cache: 'no-cache',
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.order) {
        if (!hasCached) {
          setError(data?.error || 'No se encontró este pedido.');
          setOrder(null);
        }
      } else {
        trackingSwrCache.set(orderId, data.order);
        setOrder(data.order);
      }
    } catch {
      if (!hasCached) {
        setError('No se pudo conectar para consultar el estado del pedido.');
      }
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  const isOrderDone = Boolean(order?.isTerminal || order?.isCancelled);
  const hasPendingMp = Boolean(
    order &&
      !order.isCancelled &&
      order.paymentCondition !== 'completo' &&
      /mercado\s*pago|mercadopago|mercado_pago/i.test(String(order.paymentMethod || ''))
  );

  useEffect(() => {
    const cached = trackingSwrCache.get(orderId) ?? null;
    if (cached) {
      setOrder(cached);
      setLoading(false);
      void loadOrder(true);
    } else {
      void loadOrder(false);
    }
  }, [loadOrder, orderId]);

  useEffect(() => {
    if (isOrderDone) return;
    const pollDelayMs = hasPendingMp ? 12000 : 20000;
    let timer: number | null = null;
    let disposed = false;
    let lastWakeRefreshAt = 0;

    const schedule = () => {
      if (disposed) return;
      timer = window.setTimeout(() => {
        if (disposed) return;
        if (document.visibilityState === 'visible') {
          lastWakeRefreshAt = Date.now();
          void loadOrder(true);
        }
        schedule();
      }, pollDelayMs);
    };

    const onWake = () => {
      if (disposed || document.visibilityState !== 'visible') return;
      if (Date.now() - lastWakeRefreshAt < 4000) return;
      lastWakeRefreshAt = Date.now();
      void loadOrder(true);
    };

    schedule();
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('online', onWake);
    return () => {
      disposed = true;
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('online', onWake);
    };
  }, [loadOrder, orderId, isOrderDone, hasPendingMp]);

  const accent = order?.store?.primaryColor || '#1b4d3e';
  const cleanWa = (order?.store?.whatsappNumber || '').replace(/\D/g, '');
  const mpReturnStatus =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('mp_status')
      : null;
  const activeMpCheckoutUrl =
    order?.checkoutUrl ||
    order?.onlinePayments?.find((p) => p.status === 'pending' && Boolean(p.checkoutUrl))
      ?.checkoutUrl ||
    null;
  const isMercadoPagoOrder = /mercado\s*pago|mercadopago|mercado_pago/i.test(
    String(order?.paymentMethod || '')
  );
  const showPendingMpPayBox = Boolean(
    order &&
      !order.isCancelled &&
      order.paymentCondition !== 'completo' &&
      isMercadoPagoOrder
  );

  return (
    <div className="min-h-dvh bg-background text-slate-900 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-3 sm:px-4 min-h-14 md:min-h-12 py-1.5 pt-[max(0.375rem,env(safe-area-inset-top))] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {order?.store?.logoUrl ? (
            <img
              src={order.store.logoUrl}
              alt={order.store.businessName}
              className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
              style={{ backgroundColor: accent }}
            >
              <IoStorefrontOutline className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 truncate">
              {order?.store?.businessName || 'Seguimiento de Pedido'}
            </p>
            <p className="text-xs text-slate-500">Estado en tiempo real</p>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => void loadOrder(false)}
          className="whitespace-nowrap h-11 md:h-7 px-3.5 md:px-2.5 rounded-xl md:rounded-lg select-none active:scale-[0.98]"
        >
          <IoRefreshOutline className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Actualizar</span>
        </Button>
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto px-3 py-3 sm:py-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3">
        {loading && !order ? (
          <div className="space-y-3">
            <Card className="rounded-2xl p-3.5 sm:p-4 shadow-2xs space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <Skeleton className="w-28 h-3 rounded" />
                  <Skeleton className="w-36 h-7 rounded-lg" />
                </div>
                <Skeleton className="w-24 h-7 rounded-full" />
              </div>
              <div className="grid grid-cols-4 gap-2 pt-1">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="space-y-1.5">
                    <Skeleton className="w-full h-2 rounded-full" />
                    <Skeleton className="w-14 h-3 rounded mx-auto" />
                  </div>
                ))}
              </div>
              <div className="pt-2.5 border-t border-slate-100 space-y-2">
                {[0, 1, 2].map((row) => (
                  <div key={row} className="flex items-center justify-between gap-3">
                    <Skeleton className="w-44 h-4 rounded" />
                    <Skeleton className="w-16 h-4 rounded" />
                  </div>
                ))}
              </div>
            </Card>
          </div>
        ) : error ? (
          <Card className="rounded-2xl p-5 text-center space-y-3">
            <div className="w-11 h-11 mx-auto rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center">
              <IoCloseCircleOutline className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900">Pedido no encontrado</h1>
              <p className="text-xs text-slate-500 mt-1">{error}</p>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={onGoToApp}
              className="h-11 md:h-8 px-4 rounded-xl md:rounded-lg select-none active:scale-[0.98]"
            >
              Ir al inicio
            </Button>
          </Card>
        ) : order ? (
          <>
            {/* Status summary */}
            <Card className="rounded-2xl p-3.5 sm:p-4 shadow-2xs space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                    <IoReceiptOutline className="w-4 h-4" />
                    <span>Código de pedido</span>
                  </p>
                  <h1 className="text-xl sm:text-2xl font-bold font-mono text-slate-900 mt-0.5">
                    #{order.id}
                  </h1>
                  <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                    <IoTimeOutline className="w-3.5 h-3.5" />
                    <span>{formatDate(order.createdAt)}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className={`px-3 py-1 rounded-lg text-xs font-bold ${
                      order.isCancelled
                        ? 'bg-rose-50 text-rose-800 border-rose-200'
                        : order.step >= 5
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-sky-50 text-sky-800 border-sky-200'
                    }`}
                  >
                    {order.stageLabel || order.status}
                  </Badge>
                  {order.paymentCondition && (
                    <Badge variant="outline" className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 border-slate-200">
                      {PAYMENT_CONDITION_LABELS[order.paymentCondition] || order.paymentCondition}
                    </Badge>
                  )}
                </div>
              </div>

              {order.isCancelled ? (
                <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-800 flex items-start gap-2.5">
                  <IoCloseCircleOutline className="w-5 h-5 shrink-0 text-rose-600 mt-0.5" />
                  <div>
                    <p className="font-bold">Pedido {order.status.toLowerCase()}</p>
                    <p className="mt-0.5 text-rose-700">
                      Si tienes alguna consulta sobre este pedido, comunícate directamente con el negocio.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="pt-1">
                  <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
                    {STEPS.map((st) => {
                      const done = order.step >= st.step;
                      const current = order.step === st.step;
                      return (
                        <div key={st.step} className="space-y-2">
                          <div
                            className={`h-2 rounded-full transition-colors ${
                              done ? 'bg-[#1b4d3e]' : 'bg-slate-200'
                            }`}
                            style={done ? { backgroundColor: accent } : undefined}
                          />
                          <div className="flex items-center gap-1">
                            {done && (
                              <IoCheckmarkCircleOutline
                                className="w-3.5 h-3.5 shrink-0 hidden sm:inline"
                                style={{ color: accent }}
                              />
                            )}
                            <span
                              className={`text-xs leading-tight truncate ${
                                current
                                  ? 'font-bold text-slate-900'
                                  : done
                                  ? 'font-semibold text-slate-700'
                                  : 'text-slate-400'
                              }`}
                            >
                              {st.label}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </Card>

            {/* Items & Totals */}
            <Card className="rounded-2xl p-3.5 sm:p-4 shadow-2xs space-y-2.5">
              <h2 className="text-sm font-bold text-slate-900">Detalle del pedido</h2>
              <div className="divide-y divide-slate-100">
                {order.items.map((it) => (
                  <div key={it.id} className="py-2 flex items-start justify-between gap-3 text-xs sm:text-sm">
                    <div className="min-w-0">
                      <span className="font-bold text-slate-900 tabular-nums">{it.quantity}×</span>{' '}
                      <span className="text-slate-800 font-medium">{it.name}</span>
                    </div>
                    <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                      {formatMoney(it.price * it.quantity, order.currency)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900">Total</span>
                <span className="text-lg font-bold text-slate-900 tabular-nums">
                  {formatMoney(order.amount, order.currency)}
                </span>
              </div>
            </Card>

            {/* Pago en línea (Mercado Pago) */}
            {showPendingMpPayBox && (
              <Card className="rounded-2xl p-3.5 sm:p-4 shadow-2xs space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      Pago pendiente
                    </p>
                    <h2 className="text-base font-bold text-slate-900 mt-0.5">Mercado Pago</h2>
                  </div>
                  <span className="text-lg font-bold text-slate-900 tabular-nums">
                    {formatMoney(
                      order.pendingPaymentAmount && order.pendingPaymentAmount > 0
                        ? order.pendingPaymentAmount
                        : order.amount,
                      order.currency
                    )}
                  </span>
                </div>

                {mpReturnStatus === 'approved' && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800">
                    Tu pago fue enviado a Mercado Pago. Estamos confirmando la acreditación en unos segundos.
                  </div>
                )}
                {mpReturnStatus === 'failure' && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800">
                    El pago no se completó. Puedes intentar nuevamente desde el enlace de Mercado Pago.
                  </div>
                )}

                {activeMpCheckoutUrl ? (
                  <div className="space-y-2.5">
                    <p className="hidden md:block text-xs text-slate-600">
                      Completa tu pago de forma segura con tarjeta, Yape o PagoEfectivo a través de Mercado Pago.
                    </p>
                    <Button asChild className="w-full sm:w-auto px-5 py-2.5 min-h-11 md:min-h-9 h-auto bg-[#009ee3] hover:bg-[#008ed0] text-white text-xs font-bold rounded-xl select-none active:scale-[0.98]">
                      <a
                        href={activeMpCheckoutUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <span>Pagar con Mercado Pago</span>
                      </a>
                    </Button>
                  </div>
                ) : (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-600">
                    El enlace de cobro con Mercado Pago aún no está disponible. Escribe a la tienda por WhatsApp para solicitarlo.
                  </div>
                )}
              </Card>
            )}

            {/* Customer & Delivery Details */}
            <Card className="rounded-2xl p-3.5 sm:p-4 shadow-2xs space-y-2.5 text-xs">
              <h2 className="text-sm font-bold text-slate-900">Datos de entrega y pago</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-slate-600">
                {order.customerName && (
                  <div>
                    <span className="text-slate-400 block">Cliente</span>
                    <span className="font-semibold text-slate-900">{order.customerName}</span>
                  </div>
                )}
                {order.deliveryMethod && (
                  <div>
                    <span className="text-slate-400 block">Entrega</span>
                    <span className="font-semibold text-slate-900">{order.deliveryMethod}</span>
                  </div>
                )}
                {order.paymentMethod && (
                  <div>
                    <span className="text-slate-400 block">Medio de pago</span>
                    <span className="font-semibold text-slate-900">{order.paymentMethod}</span>
                  </div>
                )}
                {order.shippingAddress && (
                  <div className="sm:col-span-2">
                    <span className="text-slate-400 block">Dirección</span>
                    <span className="font-semibold text-slate-900">{order.shippingAddress}</span>
                  </div>
                )}
                {order.notes && (
                  <div className="sm:col-span-2">
                    <span className="text-slate-400 block">Notas</span>
                    <span className="font-semibold text-slate-900">{order.notes}</span>
                  </div>
                )}
              </div>

              {cleanWa && (
                <div className="pt-3 border-t border-slate-100">
                  <Button asChild className="w-full sm:w-auto px-4 py-2.5 min-h-11 md:min-h-9 h-auto bg-[#1b4d3e] hover:bg-[#164034] text-white text-xs font-bold rounded-xl md:rounded-lg select-none active:scale-[0.98]">
                    <a
                      href={`https://wa.me/${cleanWa}?text=${encodeURIComponent(
                        `Hola ${order.store?.businessName || ''}, consulto por mi pedido #${order.id}.`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <IoLogoWhatsapp className="w-4 h-4" />
                      <span>Escribir a la tienda por WhatsApp</span>
                    </a>
                  </Button>
                </div>
              )}
            </Card>
          </>
        ) : null}
      </main>
    </div>
  );
};

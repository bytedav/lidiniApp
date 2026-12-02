import type {
  OnlinePaymentStatus,
  OrderPaymentCondition,
  OrderStatus,
  PublicOrder,
} from './orders';

export type Tone = 'amber' | 'blue' | 'green' | 'violet' | 'red' | 'gray';

export interface StatusInfo {
  label: string;
  message: string;
  tone: Tone;
}

export const STATUS: Record<OrderStatus, StatusInfo> = {
  Pendiente:  { label: 'Pendiente',  tone: 'amber',  message: 'La tienda todavía no confirmó tu pedido.' },
  Confirmado: { label: 'Confirmado', tone: 'blue',   message: 'La tienda aceptó tu pedido y lo está preparando.' },
  Cobrado:    { label: 'Cobrado',    tone: 'green',  message: 'Recibimos el pago de tu pedido. Pronto lo despachará la tienda.' },
  Enviado:    { label: 'Enviado',    tone: 'violet', message: 'Tu pedido ya fue despachado y está en camino.' },
  Entregado:  { label: 'Entregado',  tone: 'green',  message: 'Tu pedido fue entregado. ¡Gracias por tu compra!' },
  Cancelado:  { label: 'Cancelado',  tone: 'red',    message: 'Este pedido fue cancelado.' },
  Rechazado:  { label: 'Rechazado',  tone: 'red',    message: 'La tienda no pudo aceptar este pedido.' },
  Historico:  { label: 'Archivado',  tone: 'gray',   message: 'Este pedido fue archivado por la tienda.' },
};

/** Pasos del recorrido normal de un pedido. */
export const STEPS: OrderStatus[] = ['Pendiente', 'Confirmado', 'Cobrado', 'Enviado', 'Entregado'];

const PAID_STATUSES: OrderStatus[] = ['Cobrado', 'Enviado', 'Entregado'];
const CLOSED_STATUSES: OrderStatus[] = ['Cancelado', 'Rechazado', 'Historico'];

export function isOrderClosed(order: Pick<PublicOrder, 'status' | 'isCancelled'>): boolean {
  return Boolean(order.isCancelled) || CLOSED_STATUSES.includes(order.status);
}

export function hasApprovedOnlinePayment(
  order: Pick<PublicOrder, 'onlinePayment' | 'onlinePayments'>,
): boolean {
  if (order.onlinePayment?.status === 'approved') return true;
  return order.onlinePayments?.some((p) => p.status === 'approved') ?? false;
}

export function isOrderPaid(
  order: Pick<
    PublicOrder,
    'status' | 'paymentCondition' | 'pendingPaymentAmount' | 'onlinePayment' | 'onlinePayments'
  >,
): boolean {
  if (order.paymentCondition === 'completo') return true;
  if (hasApprovedOnlinePayment(order)) return true;
  if (order.pendingPaymentAmount !== null && order.pendingPaymentAmount <= 0) return true;
  if (
    PAID_STATUSES.includes(order.status) &&
    order.paymentCondition !== 'pendiente' &&
    order.paymentCondition !== 'parcial'
  ) {
    return true;
  }
  return false;
}

export function canShowPaymentAction(order: PublicOrder): boolean {
  if (isOrderClosed(order)) return false;
  if (isOrderPaid(order)) return false;
  return true;
}

export function getActiveCheckoutUrl(order: PublicOrder): string | null {
  if (!canShowPaymentAction(order)) return null;
  if (order.checkoutUrl) return order.checkoutUrl;
  if (order.onlinePayment?.status === 'pending' && order.onlinePayment.checkoutUrl) {
    return order.onlinePayment.checkoutUrl;
  }
  return (
    order.onlinePayments?.find((p) => p.status === 'pending' && Boolean(p.checkoutUrl))
      ?.checkoutUrl ?? null
  );
}

export function paymentLabel(
  s: OrderStatus,
  condition?: OrderPaymentCondition | null,
  onlineStatus?: OnlinePaymentStatus | null,
  hasApprovedOnline?: boolean,
): string | null {
  if (CLOSED_STATUSES.includes(s)) return null;
  if (hasApprovedOnline || onlineStatus === 'approved' || condition === 'completo') {
    return 'Pago confirmado / completo';
  }
  if (condition === 'parcial') return 'Pago parcial';
  if (condition === 'por_validar') return 'Pago en verificación';
  if (condition === 'contra_entrega') return 'Contra entrega';
  if (PAID_STATUSES.includes(s) && condition !== 'pendiente') {
    return 'Pago confirmado / completo';
  }
  return 'Pago pendiente';
}

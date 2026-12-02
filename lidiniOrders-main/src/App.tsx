import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  Clock,
  ExternalLink,
  PackageCheck,
  PackageX,
  Search,
  Truck,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { StepRail, StepRailItem, type StepState } from '@/components/dashboardblocks/checklist';
import { MercadoPagoLogo } from '@/components/logos/mercado-pago';
import { WhatsappLogo } from '@/components/logos/whatsapp';
import { fetchPublicOrder, type OrderStatus, type PublicOrder } from './orders';
import {
  STATUS,
  STEPS,
  canShowPaymentAction,
  getActiveCheckoutUrl,
  hasApprovedOnlinePayment,
  isOrderClosed,
  isOrderPaid,
  paymentLabel,
  type Tone,
} from './status';
import { dateTime, money, safeHttpUrl, safeImageUrl, waDigits } from './format';
import { usePersistentQuery } from './lib/persistent-query';

const FAST_POLL_MS = 10_000;
const NORMAL_POLL_MS = 20_000;

type MpReturnStatus = 'approved' | 'failure' | 'pending' | null;

function readOrderIdFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  return (params.get('id') || params.get('track') || '').trim();
}

function getMpStatus(): MpReturnStatus {
  const raw = (new URLSearchParams(window.location.search).get('mp_status') || '')
    .trim()
    .toLowerCase();
  if (raw === 'approved' || raw === 'failure' || raw === 'pending') return raw;
  return null;
}

const TONE_SURFACE: Record<Tone, string> = {
  amber: 'border-amber-200/90 bg-amber-50/75 text-amber-950',
  blue: 'border-sky-200/90 bg-sky-50/75 text-sky-950',
  green: 'border-emerald-200/90 bg-emerald-50/75 text-emerald-950',
  violet: 'border-violet-200/90 bg-violet-50/75 text-violet-950',
  red: 'border-red-200/90 bg-red-50/75 text-red-950',
  gray: 'border-border bg-muted/60 text-foreground',
};

const TONE_ICON_COLOR: Record<Tone, string> = {
  amber: 'text-amber-600',
  blue: 'text-sky-600',
  green: 'text-emerald-600',
  violet: 'text-violet-600',
  red: 'text-red-600',
  gray: 'text-muted-foreground',
};

function StatusIcon({ status, tone }: { status: OrderStatus; tone: Tone }) {
  const cls = `size-6 shrink-0 ${TONE_ICON_COLOR[tone]}`;
  switch (status) {
    case 'Pendiente':
      return <Clock className={cls} aria-hidden="true" />;
    case 'Confirmado':
      return <PackageCheck className={cls} aria-hidden="true" />;
    case 'Cobrado':
    case 'Entregado':
      return <CheckCircle2 className={cls} aria-hidden="true" />;
    case 'Enviado':
      return <Truck className={cls} aria-hidden="true" />;
    case 'Cancelado':
    case 'Rechazado':
      return <XCircle className={cls} aria-hidden="true" />;
    case 'Historico':
      return <Archive className={cls} aria-hidden="true" />;
    default:
      return <Clock className={cls} aria-hidden="true" />;
  }
}

function getStepState(step: OrderStatus, current: OrderStatus): StepState {
  const currentIdx = STEPS.indexOf(current);
  const stepIdx = STEPS.indexOf(step);
  if (currentIdx === -1 || stepIdx === -1) return 'todo';
  if (current === 'Entregado') return 'done';
  if (stepIdx < currentIdx) return 'done';
  if (stepIdx === currentIdx) return 'current';
  return 'todo';
}

function Shell({
  orderRef,
  children,
}: {
  orderRef?: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          <a
            href="/"
            className="text-xl font-extrabold tracking-tight text-foreground whitespace-nowrap shrink-0"
          >
            LIDINI
          </a>
          {orderRef ? (
            <span className="truncate font-mono text-xs font-medium text-muted-foreground tabular-nums">
              #{orderRef}
            </span>
          ) : null}
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-5 pb-12 sm:px-6 sm:py-7">
        <div className="grid gap-4">{children}</div>
      </main>
    </div>
  );
}

function LoadingView() {
  return (
    <>
      <Card>
        <CardHeader className="gap-3">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-7 w-44" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-5 gap-3 pt-2">
            {STEPS.map((step) => (
              <Skeleton key={step} className="h-9 w-full" />
            ))}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex flex-row items-center gap-3">
          <Skeleton className="size-11 rounded-full" />
          <div className="grid gap-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-48" />
          </div>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Separator />
          <Skeleton className="h-24 w-full" />
          <Separator />
          <Skeleton className="h-16 w-full" />
        </CardContent>
      </Card>
    </>
  );
}

function ErrorView({
  initialQuery,
  onSearchOrder,
}: {
  initialQuery: string;
  onSearchOrder: (orderId: string) => void;
}) {
  const [query, setQuery] = useState(initialQuery);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    onSearchOrder(trimmed);
  };

  return (
    <Card>
      <CardContent className="pt-6">
        <Empty className="border border-dashed border-border/80 bg-muted/20">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PackageX className="size-5 text-muted-foreground" />
            </EmptyMedia>
            <EmptyTitle className="text-lg font-bold">Algo salió mal</EmptyTitle>
            <EmptyDescription>
              No pudimos mostrar esta página. Verifica tu código de pedido o solicita el enlace a la tienda.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <form
              onSubmit={handleSubmit}
              className="flex w-full max-w-sm items-center gap-2 pt-1"
            >
              <Input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ingresa tu código de pedido"
                aria-label="Código de pedido"
                className="h-10 font-mono text-sm"
              />
              <Button
                type="submit"
                size="lg"
                disabled={!query.trim()}
                className="h-10 shrink-0 px-4 whitespace-nowrap"
              >
                <Search className="size-4" />
                Buscar
              </Button>
            </form>
          </EmptyContent>
        </Empty>
      </CardContent>
    </Card>
  );
}

function OrderView({
  order,
  mpStatus,
}: {
  order: PublicOrder;
  mpStatus: MpReturnStatus;
}) {
  const [zoomedImg, setZoomedImg] = useState<string | null>(null);

  const info = STATUS[order.status] ?? STATUS.Pendiente;
  const subtotal = order.items.reduce((acc, i) => acc + i.price * i.quantity, 0);
  const hasExplicitAdjustments = order.shippingCost > 0 || order.discountAmount > 0;
  const extra = Math.round((order.amount - subtotal) * 100) / 100;
  const remainingExtra =
    Math.round((order.amount - subtotal - order.shippingCost + order.discountAmount) * 100) / 100;

  const approvedOnline = hasApprovedOnlinePayment(order);
  const paid = isOrderPaid(order);
  const closed = isOrderClosed(order);
  const canPay = canShowPaymentAction(order);
  const pay = paymentLabel(
    order.status,
    order.paymentCondition,
    order.onlinePayment?.status,
    approvedOnline,
  );
  const wa = waDigits(order.store.whatsapp);
  const logoUrl = safeImageUrl(order.store.logoUrl);
  const displayOrderRef = order.orderNumber ?? order.id;

  const paymentImages = canPay
    ? (order.paymentMethodInfo?.images ?? [])
        .map((img) => safeImageUrl(img))
        .filter((img): img is string => img !== null)
    : [];

  const mpCheckoutUrl = safeHttpUrl(getActiveCheckoutUrl(order));

  const isMercadoPago =
    Boolean(mpCheckoutUrl) ||
    mpStatus !== null ||
    Boolean(order.onlinePayment?.provider?.toLowerCase().includes('mercadopago')) ||
    order.onlinePayments.some((p) => p.provider?.toLowerCase().includes('mercadopago')) ||
    /mercado\s*pago|pago\s*en\s*l[ií]nea|cobro\s*en\s*l[ií]nea/i.test(order.paymentMethod || '');

  const amountDue =
    order.pendingPaymentAmount !== null && order.pendingPaymentAmount > 0
      ? order.pendingPaymentAmount
      : order.amount;

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

  const showPaymentBlock =
    canPay &&
    (isMercadoPago ||
      paymentImages.length > 0 ||
      Boolean(order.paymentMethodInfo?.instructions));

  const showConfirmedBanner = paid && !closed && (mpStatus !== null || isMercadoPago);
  const showMpReturnBanner = !paid && !closed && mpStatus !== null;

  return (
    <>
      {/* Estado del pedido + Progreso */}
      <Card className={TONE_SURFACE[info.tone]}>
        <CardHeader className="gap-1.5">
          <p className="text-xs font-semibold tracking-wide text-current/75 uppercase">
            Estado del pedido
          </p>
          <div className="flex items-center gap-2.5">
            <StatusIcon status={order.status} tone={info.tone} />
            <CardTitle className="text-2xl font-bold tracking-tight sm:text-3xl">
              {info.label}
            </CardTitle>
          </div>
          <CardDescription className="text-sm text-current/85">
            {info.message}
          </CardDescription>
        </CardHeader>

        {!closed && (
          <CardContent className="@container pt-1">
            <div className="rounded-lg border border-black/10 bg-card/85 p-3.5 text-foreground backdrop-blur-xs">
              <StepRail row="md">
                {STEPS.map((step, index) => (
                  <StepRailItem
                    key={step}
                    index={index + 1}
                    title={STATUS[step].label}
                    state={getStepState(step, order.status)}
                  />
                ))}
              </StepRail>
            </div>
          </CardContent>
        )}
      </Card>

      {/* Tarjeta principal del pedido */}
      <Card>
        {/* 1. Negocio */}
        <CardHeader className="flex flex-row items-center gap-3.5">
          <Avatar className="size-11 border border-border">
            {logoUrl ? (
              <AvatarImage
                src={logoUrl}
                alt={order.store.name}
                referrerPolicy="no-referrer"
              />
            ) : null}
            <AvatarFallback className="bg-primary text-base font-bold text-primary-foreground">
              {order.store.name.charAt(0).toUpperCase() || 'L'}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <CardTitle className="truncate text-lg font-bold">
              {order.store.name}
            </CardTitle>
            <CardDescription className="text-xs sm:text-sm">
              Pedido del {dateTime(order.createdAt)}
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="grid gap-5">
          {/* 2. Avisos de pago / retorno Mercado Pago */}
          {showConfirmedBanner && (
            <Alert
              aria-live="polite"
              className="border-emerald-200 bg-emerald-50/75 text-emerald-950"
            >
              <CheckCircle2 className="text-emerald-600" />
              <AlertTitle className="font-semibold">
                Pago confirmado / completo
              </AlertTitle>
              <AlertDescription className="text-emerald-900/90">
                Tu pago fue acreditado correctamente. Ya no necesitas realizar ningún cobro adicional.
              </AlertDescription>
            </Alert>
          )}

          {showMpReturnBanner && mpStatus === 'approved' && (
            <Alert
              aria-live="polite"
              className="border-sky-200 bg-sky-50/75 text-sky-950"
            >
              <Clock className="text-sky-600" />
              <AlertTitle className="font-semibold">
                Pago enviado · Confirmando acreditación
              </AlertTitle>
              <AlertDescription className="text-sky-900/90">
                Recibimos tu retorno desde Mercado Pago. Estamos esperando la confirmación final; se actualizará automáticamente en unos segundos.
              </AlertDescription>
            </Alert>
          )}

          {showMpReturnBanner && mpStatus === 'pending' && (
            <Alert
              aria-live="polite"
              className="border-amber-200 bg-amber-50/75 text-amber-950"
            >
              <AlertCircle className="text-amber-600" />
              <AlertTitle className="font-semibold">
                Pago en proceso / pendiente de confirmación
              </AlertTitle>
              <AlertDescription className="text-amber-900/90">
                Tu pago en Mercado Pago está pendiente de confirmación. En cuanto se acredite, verás el pedido actualizado aquí.
              </AlertDescription>
            </Alert>
          )}

          {showMpReturnBanner && mpStatus === 'failure' && (
            <Alert
              variant="destructive"
              aria-live="polite"
              className="border-red-200 bg-red-50/75 text-red-950"
            >
              <XCircle className="text-red-600" />
              <AlertTitle className="font-semibold">
                El pago no se completó
              </AlertTitle>
              <AlertDescription className="text-red-900/90">
                {mpCheckoutUrl
                  ? 'No pudimos procesar el pago en Mercado Pago. Puedes volver a intentarlo con el botón de abajo.'
                  : 'No pudimos procesar el pago en Mercado Pago. Solicita un nuevo enlace a la tienda por WhatsApp.'}
              </AlertDescription>
            </Alert>
          )}

          {/* 3. Pago pendiente */}
          {showPaymentBlock && (
            <>
              <Separator />
              <section aria-label="Pago pendiente" className="grid gap-3.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      {order.paymentCondition === 'parcial'
                        ? 'Saldo pendiente por pagar'
                        : 'Pago pendiente'}
                    </p>
                    <p className="text-base font-bold text-foreground break-words">
                      {order.paymentMethodInfo?.name || order.paymentMethod || 'Método de pago'}
                    </p>
                  </div>
                  <div className="text-xl font-bold tracking-tight text-foreground tabular-nums">
                    {money(amountDue, order.currency)}
                  </div>
                </div>

                {isMercadoPago && (
                  <div className="grid gap-2">
                    {mpCheckoutUrl ? (
                      <>
                        <Button
                          asChild
                          size="lg"
                          className="h-11 w-full bg-[#009ee3] text-white hover:bg-[#0086c3]"
                        >
                          <a
                            href={mpCheckoutUrl}
                            target={isInIframe ? '_blank' : undefined}
                            rel={isInIframe ? 'noopener noreferrer' : undefined}
                          >
                            <MercadoPagoLogo
                              variant="mono"
                              title=""
                              className="size-5 shrink-0"
                            />
                            <span className="whitespace-nowrap">
                              Pagar con Mercado Pago
                            </span>
                            <ExternalLink className="size-4 opacity-80" aria-hidden="true" />
                          </a>
                        </Button>
                        <p className="text-center text-xs text-muted-foreground">
                          Serás redirigido a Mercado Pago de forma segura. El estado se actualizará automáticamente.
                        </p>
                      </>
                    ) : (
                      <Alert className="bg-muted/50">
                        <AlertCircle className="text-muted-foreground" />
                        <AlertDescription>
                          {order.onlinePayment?.status === 'rejected'
                            ? 'Tu último intento de pago con Mercado Pago fue rechazado. Solicita un nuevo enlace a la tienda por WhatsApp.'
                            : order.onlinePayment?.status === 'expired' ||
                                order.onlinePayment?.status === 'cancelled'
                              ? 'El enlace de pago con Mercado Pago venció o fue cancelado. Solicita uno nuevo a la tienda por WhatsApp.'
                              : 'El enlace de cobro con Mercado Pago aún no está disponible. Escribe a la tienda por WhatsApp para solicitarlo.'}
                        </AlertDescription>
                      </Alert>
                    )}
                  </div>
                )}

                {(order.paymentMethodInfo?.instructions || paymentImages.length > 0) && (
                  <div className="grid justify-items-center gap-3 rounded-lg bg-muted/40 p-4">
                    {order.paymentMethodInfo?.instructions && (
                      <p className="text-center text-sm leading-relaxed whitespace-pre-line break-words text-foreground/85">
                        {order.paymentMethodInfo.instructions}
                      </p>
                    )}

                    {paymentImages.length > 0 && (
                      <div className="flex flex-wrap justify-center gap-3">
                        {paymentImages.map((imgUrl, idx) => (
                          <button
                            type="button"
                            key={`${imgUrl}-${idx}`}
                            onClick={() => setZoomedImg(imgUrl)}
                            aria-label={`Ampliar imagen de pago ${idx + 1}`}
                            className="group flex cursor-zoom-in flex-col items-center gap-1.5 rounded-lg border border-border bg-card p-2 transition-colors hover:border-foreground/30 hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <img
                              src={imgUrl}
                              alt={`Imagen de pago ${order.paymentMethodInfo?.name || order.paymentMethod || ''}`}
                              referrerPolicy="no-referrer"
                              className="size-40 rounded-md bg-white object-contain"
                            />
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground group-hover:text-foreground">
                              <ZoomIn className="size-3.5" aria-hidden="true" />
                              Toca para ampliar
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </section>
            </>
          )}

          {/* 4. Detalle de productos */}
          <Separator />
          <section className="grid gap-2.5">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Detalle
            </p>

            {order.items.length === 0 ? (
              <p className="text-sm font-medium text-foreground">
                Pedido {displayOrderRef}
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="h-8 px-0 text-xs font-medium text-muted-foreground">
                      Producto
                    </TableHead>
                    <TableHead className="h-8 px-0 text-right text-xs font-medium text-muted-foreground">
                      Importe
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {order.items.map((it, idx) => (
                    <TableRow key={idx} className="border-border/60 hover:bg-transparent">
                      <TableCell className="px-0 py-2.5 text-sm font-medium whitespace-normal break-words">
                        <span className="tabular-nums text-muted-foreground">
                          {it.quantity} ×{' '}
                        </span>
                        {it.name}
                      </TableCell>
                      <TableCell className="px-0 py-2.5 text-right text-sm font-medium tabular-nums whitespace-nowrap">
                        {money(it.price * it.quantity, order.currency)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </section>

          {/* 5. Totales */}
          <Separator />
          <dl className="grid gap-1.5 text-sm">
            {order.items.length > 0 && (
              <div className="flex items-baseline justify-between gap-4 text-muted-foreground">
                <dt>Subtotal</dt>
                <dd className="tabular-nums whitespace-nowrap">
                  {money(subtotal, order.currency)}
                </dd>
              </div>
            )}

            {order.items.length > 0 && hasExplicitAdjustments ? (
              <>
                {order.shippingCost > 0 && (
                  <div className="flex items-baseline justify-between gap-4 text-muted-foreground">
                    <dt>Envío</dt>
                    <dd className="tabular-nums whitespace-nowrap">
                      {money(order.shippingCost, order.currency)}
                    </dd>
                  </div>
                )}
                {order.discountAmount > 0 && (
                  <div className="flex items-baseline justify-between gap-4 text-muted-foreground">
                    <dt>Descuento</dt>
                    <dd className="tabular-nums whitespace-nowrap">
                      -{money(order.discountAmount, order.currency)}
                    </dd>
                  </div>
                )}
                {remainingExtra !== 0 && (
                  <div className="flex items-baseline justify-between gap-4 text-muted-foreground">
                    <dt>{remainingExtra > 0 ? 'Recargos' : 'Otros descuentos'}</dt>
                    <dd className="tabular-nums whitespace-nowrap">
                      {money(remainingExtra, order.currency)}
                    </dd>
                  </div>
                )}
              </>
            ) : (
              order.items.length > 0 &&
              extra !== 0 && (
                <div className="flex items-baseline justify-between gap-4 text-muted-foreground">
                  <dt>{extra > 0 ? 'Envío y recargos' : 'Descuentos'}</dt>
                  <dd className="tabular-nums whitespace-nowrap">
                    {money(extra, order.currency)}
                  </dd>
                </div>
              )
            )}

            <div className="flex items-baseline justify-between gap-4 pt-1 text-base font-bold text-foreground">
              <dt>Total</dt>
              <dd className="tabular-nums whitespace-nowrap">
                {money(order.amount, order.currency)}
              </dd>
            </div>

            {!paid && order.paidAmount !== null && order.paidAmount > 0 && (
              <>
                <div className="flex items-baseline justify-between gap-4 pt-1 text-muted-foreground">
                  <dt>Pagado</dt>
                  <dd className="tabular-nums whitespace-nowrap">
                    {money(order.paidAmount, order.currency)}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-4 font-bold text-foreground">
                  <dt>Pendiente por pagar</dt>
                  <dd className="tabular-nums whitespace-nowrap">
                    {money(amountDue, order.currency)}
                  </dd>
                </div>
              </>
            )}
          </dl>

          {/* 6. Metadatos y código de pedido */}
          <Separator />
          <div className="grid gap-2 text-sm">
            {order.paymentMethod && (
              <div className="flex items-baseline justify-between gap-4 text-muted-foreground">
                <span>Medio de pago</span>
                <span className="text-right font-medium text-foreground">
                  {order.paymentMethod}
                </span>
              </div>
            )}
            {pay && (
              <div className="flex items-baseline justify-between gap-4 text-muted-foreground">
                <span>Pago</span>
                <span className="text-right font-medium text-foreground">
                  {pay}
                </span>
              </div>
            )}
            {order.deliveryMethod && (
              <div className="flex items-baseline justify-between gap-4 text-muted-foreground">
                <span>Entrega</span>
                <span className="text-right font-medium text-foreground">
                  {order.deliveryMethod}
                </span>
              </div>
            )}
          </div>
        </CardContent>

        {wa && (
          <CardFooter className="pt-2">
            <Button
              asChild
              size="lg"
              className="h-11 w-full bg-[#16a34a] text-white hover:bg-[#15803d]"
            >
              <a
                href={`https://wa.me/${wa}?text=${encodeURIComponent(`Hola, consulto por mi pedido ${displayOrderRef}`)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <WhatsappLogo variant="mono" title="" className="size-4.5 shrink-0" />
                <span className="whitespace-nowrap">Consultar por WhatsApp</span>
              </a>
            </Button>
          </CardFooter>
        )}
      </Card>

      {/* Lightbox accesible con shadcn Dialog */}
      <Dialog open={Boolean(zoomedImg)} onOpenChange={(open) => !open && setZoomedImg(null)}>
        <DialogContent className="max-w-[92vw] sm:max-w-lg p-4">
          <DialogHeader>
            <DialogTitle>
              {order.paymentMethodInfo?.name || order.paymentMethod || 'Imagen de pago'}
            </DialogTitle>
            <DialogDescription>
              Usa esta imagen o código QR para completar tu pago.
            </DialogDescription>
          </DialogHeader>
          {zoomedImg && (
            <div className="flex items-center justify-center rounded-lg bg-muted/30 p-2">
              <img
                src={zoomedImg}
                alt="Imagen del método de pago ampliada"
                referrerPolicy="no-referrer"
                className="max-h-[72vh] w-auto rounded-md object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function App() {
  const [id, setId] = useState<string>(() => readOrderIdFromUrl());
  const [pollMs, setPollMs] = useState<number | null>(NORMAL_POLL_MS);
  const mpStatus = getMpStatus();

  const handleSearchOrder = useCallback((nextId: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set('id', nextId);
    url.searchParams.delete('track');
    window.history.pushState({}, '', url.toString());
    setId(nextId);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setId(readOrderIdFromUrl());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const fetcher = useCallback(
    (signal: AbortSignal) => fetchPublicOrder(id, signal),
    [id],
  );

  const { data: order, isInitialLoading } = usePersistentQuery<PublicOrder>({
    key: id ? `order:${id}` : null,
    enabled: Boolean(id),
    fetcher,
    pollMs,
  });

  useEffect(() => {
    if (!id || (order && isOrderClosed(order))) {
      setPollMs(null);
      return;
    }
    const shouldFastPoll =
      (order !== null && !isOrderClosed(order) && !isOrderPaid(order)) ||
      mpStatus === 'approved' ||
      mpStatus === 'pending';

    setPollMs(shouldFastPoll ? FAST_POLL_MS : NORMAL_POLL_MS);
  }, [id, order, mpStatus]);

  const orderRef = order ? (order.orderNumber ?? order.id) : id || null;

  return (
    <Shell orderRef={orderRef}>
      {!id ? (
        <ErrorView key="empty" initialQuery="" onSearchOrder={handleSearchOrder} />
      ) : order ? (
        <OrderView key={order.id} order={order} mpStatus={mpStatus} />
      ) : isInitialLoading ? (
        <LoadingView />
      ) : (
        <ErrorView key={id} initialQuery={id} onSearchOrder={handleSearchOrder} />
      )}
    </Shell>
  );
}

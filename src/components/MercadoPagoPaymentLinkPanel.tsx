import React, { useEffect, useMemo, useState } from 'react';
import { notifyAction } from './ActionToast';
import {
  IoCheckmarkCircleOutline,
  IoCheckmarkOutline,
  IoCopyOutline,
  IoLinkOutline,
  IoLogoWhatsapp,
  IoOpenOutline,
  IoRefreshOutline,
} from './Icons';
import { createMercadoPagoPaymentLinkApi } from '../services/storeService';
import {
  OnlinePaymentStatus,
  Order,
  OrderOnlinePaymentSummary,
  StoreSettings,
} from '../types';
import { isMercadoPagoPaymentMethod } from '../views/orders/orderHelpers';
import { formatPriceNumber } from '../utils/formatMoney';
import { Alert, AlertDescription } from './ui/alert';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Input } from './ui/input';
import { Spinner } from './ui/spinner';

interface MercadoPagoPaymentLinkPanelProps {
  order: Order;
  settings: StoreSettings;
  selectedPaymentMethod?: string;
  disabled?: boolean;
  compact?: boolean;
  onBeforeGenerate?: () => Promise<boolean>;
  onOnlinePaymentGenerated?: (orderId: string, payment: OrderOnlinePaymentSummary) => void;
}

const ONLINE_STATUS_META: Record<
  OnlinePaymentStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  approved: {
    label: 'Pago aprobado',
    badgeClass: 'bg-[#ecfdf5] text-[#15803d] border-[#bbf7d0]',
    dotClass: 'bg-[#15803d]',
  },
  pending: {
    label: 'Esperando pago',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
  },
  rejected: {
    label: 'Pago rechazado',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    dotClass: 'bg-rose-500',
  },
  expired: {
    label: 'Link expirado',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    dotClass: 'bg-slate-400',
  },
  cancelled: {
    label: 'Orden cancelada',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    dotClass: 'bg-slate-400',
  },
  refunded: {
    label: 'Reembolsado',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    dotClass: 'bg-sky-500',
  },
};

function buildWhatsAppHref(params: {
  phone?: string;
  businessName?: string;
  orderLabel: string;
  amount: number;
  checkoutUrl: string;
}): string {
  const digits = String(params.phone || '').replace(/\D/g, '');
  let waNumber = '';
  if (digits.length === 9 && digits.startsWith('9')) {
    waNumber = `51${digits}`;
  } else if (digits.length >= 10) {
    waNumber = digits;
  }

  const storeName = String(params.businessName || 'nuestra tienda').trim();
  const amountLabel = `S/ ${formatPriceNumber(params.amount)}`;
  const msg = `Hola, te compartimos tu link seguro de pago de Mercado Pago para tu pedido #${params.orderLabel} en ${storeName} (${amountLabel}): ${params.checkoutUrl}`;
  const base = waNumber ? `https://wa.me/${waNumber}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(msg)}`;
}

export const MercadoPagoPaymentLinkPanel: React.FC<MercadoPagoPaymentLinkPanelProps> = ({
  order,
  settings,
  selectedPaymentMethod,
  disabled = false,
  compact = false,
  onBeforeGenerate,
  onOnlinePaymentGenerated,
}) => {
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [localGenerated, setLocalGenerated] = useState<OrderOnlinePaymentSummary | null>(null);

  useEffect(() => {
    setLocalGenerated(null);
    setErrorMsg(null);
    setCopied(false);
  }, [order.id]);

  const effectivePaymentMethod =
    selectedPaymentMethod !== undefined ? selectedPaymentMethod : order.paymentMethod || '';
  const isMercadoPagoSelected = isMercadoPagoPaymentMethod(effectivePaymentMethod);

  const mpConnected = Boolean(settings.paymentConfig?.mercadoPagoConnected);
  const serverLatest = order.onlinePayments?.[0] || null;

  const currentPayment: OrderOnlinePaymentSummary | null = useMemo(() => {
    if (localGenerated && localGenerated.id && serverLatest?.id === localGenerated.id) {
      return serverLatest;
    }
    if (localGenerated && (!serverLatest || localGenerated.mpOrderId !== serverLatest.mpOrderId)) {
      return localGenerated;
    }
    return serverLatest;
  }, [localGenerated, serverLatest]);

  const isAlreadyPaid =
    order.paymentCondition === 'completo' || currentPayment?.status === 'approved';
  const orderStage = order.workflowStage || '';
  const isBlockedOrderState =
    disabled ||
    orderStage === 'cancelado' ||
    orderStage === 'rechazado' ||
    orderStage === 'finalizado';

  const orderDisplayNum = String(order.orderNumber || order.id).replace(/^#/, '');
  const statusMeta = currentPayment
    ? ONLINE_STATUS_META[currentPayment.status] || ONLINE_STATUS_META.pending
    : null;

  const canShowCheckoutLink = Boolean(
    currentPayment?.checkoutUrl && currentPayment.status === 'pending'
  );

  const handleGenerate = async () => {
    if (generating || !isMercadoPagoSelected || !mpConnected || isAlreadyPaid || isBlockedOrderState) {
      return;
    }
    setErrorMsg(null);
    setGenerating(true);
    try {
      if (onBeforeGenerate) {
        const ready = await onBeforeGenerate();
        if (!ready) {
          const msg = 'No se pudo actualizar el método de pago a Mercado Pago.';
          setErrorMsg(msg);
          notifyAction(msg, 'error');
          return;
        }
      }

      const res = await createMercadoPagoPaymentLinkApi({
        orderId: order.id,
        storeSlug: settings.username || undefined,
      });
      if (!res.success || !res.payment) {
        const msg = res.error || 'No se pudo generar el link de pago.';
        setErrorMsg(msg);
        notifyAction(msg, 'error');
        return;
      }

      const summary: OrderOnlinePaymentSummary = {
        id: res.payment.paymentId,
        provider: 'mercadopago',
        mpOrderId: res.payment.mpOrderId,
        checkoutUrl: res.payment.checkoutUrl,
        status: res.payment.status,
        amount: res.payment.amount,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      setLocalGenerated(summary);
      onOnlinePaymentGenerated?.(order.id, summary);
      notifyAction(
        res.payment.reused
          ? 'Se recuperó el link de pago activo de Mercado Pago'
          : 'Link de pago de Mercado Pago generado',
        'success'
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleCopyLink = async () => {
    if (!currentPayment?.checkoutUrl) return;
    try {
      await navigator.clipboard.writeText(currentPayment.checkoutUrl);
      setCopied(true);
      notifyAction('Link de pago copiado al portapapeles', 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      notifyAction('No se pudo copiar automáticamente. Cópialo manualmente.', 'error');
    }
  };

  const whatsappHref = canShowCheckoutLink && currentPayment
    ? buildWhatsAppHref({
        phone: order.customerPhone,
        businessName: settings.businessName,
        orderLabel: orderDisplayNum,
        amount: currentPayment.amount || order.amount,
        checkoutUrl: currentPayment.checkoutUrl,
      })
    : '#';

  if (!isMercadoPagoSelected) {
    return null;
  }

  return (
    <Card
      className={`rounded-xl border-slate-200 bg-slate-50/50 shadow-none ${
        compact ? 'p-2.5 space-y-2' : 'p-3 space-y-2'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-[#009EE3] shrink-0" />
            <span className="text-xs font-bold text-slate-900">
              Cobro en línea · Mercado Pago
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Pedido #{orderDisplayNum} · S/ {formatPriceNumber(order.amount)}
          </p>
        </div>

        {statusMeta ? (
          <Badge
            variant="outline"
            className={`gap-1.5 px-2.5 py-1 rounded-lg text-xs md:text-[0.6875rem] font-semibold ${statusMeta.badgeClass}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
            {statusMeta.label}
          </Badge>
        ) : (
          <Badge variant="outline" className="px-2.5 py-1 rounded-lg border-slate-200 bg-white text-xs md:text-[0.6875rem] font-medium text-slate-500">
            Sin link generado
          </Badge>
        )}
      </div>

      {!mpConnected && (
        <Alert className="rounded-xl border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <AlertDescription className="text-xs text-amber-800 block">
            Conecta tu cuenta de Mercado Pago en <strong>Métodos de pago</strong> para generar links de cobro.
          </AlertDescription>
        </Alert>
      )}

      {errorMsg && (
        <Alert variant="destructive" className="rounded-xl border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          <AlertDescription className="text-xs text-rose-700">
            {errorMsg}
          </AlertDescription>
        </Alert>
      )}

      {currentPayment?.status === 'approved' && (
        <div className="rounded-xl border border-[#bbf7d0] bg-[#ecfdf5] px-3 py-2.5 text-xs text-[#15803d] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <IoCheckmarkCircleOutline className="w-4 h-4 shrink-0" />
            <span className="font-semibold truncate">
              Cobro confirmado en Mercado Pago (S/ {formatPriceNumber(currentPayment.amount || order.amount)})
            </span>
          </div>
          {currentPayment.paidAt && (
            <span className="text-xs md:text-[0.6875rem] text-[#15803d]/80 tabular-nums shrink-0">
              {new Date(currentPayment.paidAt).toLocaleDateString('es-PE')}
            </span>
          )}
        </div>
      )}

      {canShowCheckoutLink && currentPayment && currentPayment.status !== 'approved' && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5">
            <IoLinkOutline className="w-4 h-4 text-[#009EE3] shrink-0" />
            <Input
              type="text"
              readOnly
              value={currentPayment.checkoutUrl}
              onFocus={(e) => e.currentTarget.select()}
              aria-label="Link de pago de Mercado Pago"
              className="flex-1 min-w-0 h-auto p-0 border-0 bg-transparent text-base md:text-xs text-slate-700 focus-visible:ring-0 tabular-nums shadow-none"
            />
            <a
              href={currentPayment.checkoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Abrir checkout"
              className="relative inline-flex items-center justify-center size-9 md:size-7 rounded-lg text-slate-500 hover:text-[#009EE3] hover:bg-slate-100 transition-colors shrink-0 after:content-[''] after:absolute after:-inset-1 md:after:hidden"
            >
              <IoOpenOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => void handleCopyLink()}
              className="min-h-11 md:min-h-8 px-3 py-2 rounded-xl bg-white hover:bg-slate-100 text-xs font-semibold text-slate-800"
            >
              {copied ? (
                <>
                  <IoCheckmarkOutline className="w-3.5 h-3.5 text-[#15803d]" />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <IoCopyOutline className="w-3.5 h-3.5" />
                  <span>Copiar link</span>
                </>
              )}
            </Button>

            <Button asChild size="xs" className="min-h-11 md:min-h-8 px-3 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold">
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
              >
                <IoLogoWhatsapp className="w-3.5 h-3.5" />
                <span>Enviar por WhatsApp</span>
              </a>
            </Button>
          </div>
        </div>
      )}

      {mpConnected && !isAlreadyPaid && !isBlockedOrderState && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <Button
            type="button"
            variant={canShowCheckoutLink ? 'outline' : 'default'}
            size="xs"
            disabled={generating}
            onClick={() => void handleGenerate()}
            className={`min-h-11 md:min-h-8 px-3.5 py-2 rounded-xl text-xs font-semibold ${
              canShowCheckoutLink
                ? 'bg-white hover:bg-slate-100 text-slate-700'
                : 'bg-[#009EE3] hover:bg-[#0089c7] text-white shadow-2xs'
            }`}
          >
            {generating ? (
              <>
                <Spinner className="size-3.5" />
                <span>Generando...</span>
              </>
            ) : canShowCheckoutLink ? (
              <>
                <IoRefreshOutline className="w-3.5 h-3.5" />
                <span>Actualizar / Generar link de pago</span>
              </>
            ) : (
              <>
                <IoLinkOutline className="w-3.5 h-3.5" />
                <span>Generar link de pago</span>
              </>
            )}
          </Button>

          {currentPayment?.mpOrderId && (
            <span className="text-xs md:text-[0.6875rem] text-slate-400 tabular-nums">
              Ref: {currentPayment.mpOrderId}
            </span>
          )}
        </div>
      )}
    </Card>
  );
};

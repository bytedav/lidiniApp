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

interface MercadoPagoPaymentLinkPanelProps {
  order: Order;
  settings: StoreSettings;
  disabled?: boolean;
  compact?: boolean;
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
  const amountLabel = `S/ ${Number(params.amount || 0).toFixed(2)}`;
  const msg = `Hola, te compartimos tu link seguro de pago de Mercado Pago para tu pedido #${params.orderLabel} en ${storeName} (${amountLabel}): ${params.checkoutUrl}`;
  const base = waNumber ? `https://wa.me/${waNumber}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(msg)}`;
}

export const MercadoPagoPaymentLinkPanel: React.FC<MercadoPagoPaymentLinkPanelProps> = ({
  order,
  settings,
  disabled = false,
  compact = false,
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
    if (generating || !mpConnected || isAlreadyPaid || isBlockedOrderState) return;
    setErrorMsg(null);
    setGenerating(true);
    try {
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

  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-slate-50/50 ${
        compact ? 'p-3.5 space-y-3' : 'p-4 space-y-3'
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
          <p className="text-[11.5px] text-slate-500 mt-0.5 tabular-nums">
            Pedido #{orderDisplayNum} · S/ {Number(order.amount || 0).toFixed(2)}
          </p>
        </div>

        {statusMeta ? (
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${statusMeta.badgeClass}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
            {statusMeta.label}
          </span>
        ) : (
          <span className="inline-flex items-center px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-medium text-slate-500">
            Sin link generado
          </span>
        )}
      </div>

      {!mpConnected && (
        <p className="text-[12px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
          Conecta tu cuenta de Mercado Pago en <strong>Métodos de pago</strong> para generar links de cobro.
        </p>
      )}

      {errorMsg && (
        <p className="text-[12px] text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
          {errorMsg}
        </p>
      )}

      {currentPayment?.status === 'approved' && (
        <div className="rounded-xl border border-[#bbf7d0] bg-[#ecfdf5] px-3 py-2.5 text-[12px] text-[#15803d] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <IoCheckmarkCircleOutline className="w-4 h-4 shrink-0" />
            <span className="font-semibold truncate">
              Cobro confirmado en Mercado Pago (S/ {Number(currentPayment.amount || order.amount).toFixed(2)})
            </span>
          </div>
          {currentPayment.paidAt && (
            <span className="text-[11px] text-[#15803d]/80 tabular-nums shrink-0">
              {new Date(currentPayment.paidAt).toLocaleDateString('es-PE')}
            </span>
          )}
        </div>
      )}

      {canShowCheckoutLink && currentPayment && currentPayment.status !== 'approved' && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2">
            <IoLinkOutline className="w-4 h-4 text-[#009EE3] shrink-0" />
            <input
              type="text"
              readOnly
              value={currentPayment.checkoutUrl}
              onFocus={(e) => e.currentTarget.select()}
              aria-label="Link de pago de Mercado Pago"
              className="flex-1 min-w-0 bg-transparent text-[12px] text-slate-700 outline-none tabular-nums"
            />
            <a
              href={currentPayment.checkoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Abrir checkout"
              className="p-1.5 rounded-lg text-slate-500 hover:text-[#009EE3] hover:bg-slate-100 transition-colors shrink-0"
            >
              <IoOpenOutline className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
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
            </button>

            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-xs font-semibold transition-colors"
            >
              <IoLogoWhatsapp className="w-3.5 h-3.5" />
              <span>Enviar por WhatsApp</span>
            </a>
          </div>
        </div>
      )}

      {mpConnected && !isAlreadyPaid && !isBlockedOrderState && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            disabled={generating}
            onClick={() => void handleGenerate()}
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
              canShowCheckoutLink
                ? 'border border-slate-200 bg-white hover:bg-slate-100 text-slate-700'
                : 'bg-[#009EE3] hover:bg-[#0089c7] text-white shadow-2xs'
            }`}
          >
            {generating ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-current/30 border-t-current rounded-full animate-spin" />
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
          </button>

          {currentPayment?.mpOrderId && (
            <span className="text-[11px] text-slate-400 tabular-nums">
              Ref: {currentPayment.mpOrderId}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

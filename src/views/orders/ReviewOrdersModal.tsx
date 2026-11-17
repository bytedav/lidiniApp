import React, { useEffect, useState } from 'react';
import { Order, Product } from '../../types';
import {
  formatMoney,
  formatOrderTime,
  getEffectiveChannel,
  getEffectivePaymentCondition,
  getItemImage,
  getOrderDisplayNumber,
  getOrderUnitsCount,
  PAYMENT_CONDITION_META,
} from './orderHelpers';
import {
  IoCheckmarkCircle,
  IoCheckmarkOutline,
  IoCloseOutline,
  IoCubeOutline,
  IoPersonOutline,
} from '../../components/Icons';

interface ReviewOrdersModalProps {
  open: boolean;
  orders: Order[];
  products: Product[];
  onClose: () => void;
  onAcceptOrder: (order: Order) => Promise<boolean>;
  onRequestRejectOrder: (order: Order, onRejected: () => void) => void;
}

export const ReviewOrdersModal: React.FC<ReviewOrdersModalProps> = ({
  open,
  orders,
  products,
  onClose,
  onAcceptOrder,
  onRequestRejectOrder,
}) => {
  const [snapshotOrders, setSnapshotOrders] = useState<Order[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [acceptedCount, setAcceptedCount] = useState(0);
  const [rejectedCount, setRejectedCount] = useState(0);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setSnapshotOrders(orders);
      setCurrentIndex(0);
      setAcceptedCount(0);
      setRejectedCount(0);
      setIsBusy(false);
    }
  }, [open]);

  if (!open) return null;

  const total = snapshotOrders.length;
  const isFinished = total === 0 || currentIndex >= total;
  const activeOrder = !isFinished ? snapshotOrders[currentIndex] : null;
  const progressPct = total > 0 ? Math.min(100, ((isFinished ? total : currentIndex + 1) / total) * 100) : 100;

  const handleAcceptCurrent = async () => {
    if (!activeOrder || isBusy) return;
    setIsBusy(true);
    try {
      const ok = await onAcceptOrder(activeOrder);
      if (ok) {
        setAcceptedCount((c) => c + 1);
        setCurrentIndex((i) => i + 1);
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleRejectCurrent = () => {
    if (!activeOrder || isBusy) return;
    onRequestRejectOrder(activeOrder, () => {
      setRejectedCount((c) => c + 1);
      setCurrentIndex((i) => i + 1);
    });
  };

  return (
    <div className="fixed inset-0 z-[110] bg-black/45 backdrop-blur-[1px] flex items-end md:items-center justify-center p-0 md:p-4 animate-fade-in">
      <div
        className="w-full md:max-w-lg bg-white rounded-t-3xl md:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:hidden w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />

        {/* Header */}
        <div className="px-5 pt-3.5 pb-3 border-b border-slate-100">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="w-8 h-8 rounded-full text-slate-500 hover:text-slate-800 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
            >
              <IoCloseOutline className="w-5 h-5" />
            </button>
            <div className="text-center">
              <div className="text-sm font-bold text-slate-900">Revisar pedidos</div>
              {!isFinished && (
                <div className="text-xs font-semibold text-slate-500 tabular-nums mt-0.5">
                  {currentIndex + 1} de {total}
                </div>
              )}
            </div>
            <div className="w-8" />
          </div>

          <div className="mt-3 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#164e43] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Body */}
        {isFinished ? (
          <div className="p-8 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#ecfdf5] border border-emerald-200 flex items-center justify-center text-[#164e43]">
              <IoCheckmarkCircle className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-slate-900">Todo revisado</h3>
              <p className="text-sm text-slate-600 tabular-nums">
                Aceptaste <strong className="text-[#164e43]">{acceptedCount}</strong>{' '}
                {acceptedCount === 1 ? 'pedido' : 'pedidos'} y rechazaste{' '}
                <strong className="text-rose-600">{rejectedCount}</strong>.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm font-bold transition-colors cursor-pointer"
            >
              Volver a pedidos
            </button>
          </div>
        ) : activeOrder ? (
          <>
            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-500 tabular-nums">
                      #{getOrderDisplayNumber(activeOrder)} · {getOrderUnitsCount(activeOrder)}{' '}
                      {getOrderUnitsCount(activeOrder) === 1 ? 'unidad' : 'unidades'}
                      {formatOrderTime(activeOrder) ? ` · ${formatOrderTime(activeOrder)}` : ''}
                    </div>
                    <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">
                      {formatMoney(activeOrder.amount, activeOrder.currency)}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <span className="px-2.5 py-0.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700">
                      {getEffectiveChannel(activeOrder)}
                    </span>
                    {(() => {
                      const pm = PAYMENT_CONDITION_META[getEffectivePaymentCondition(activeOrder)];
                      return (
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-xs font-semibold ${pm.badgeClass}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${pm.dotClass}`} />
                          {pm.label}
                        </span>
                      );
                    })()}
                  </div>
                </div>

                {/* Client */}
                <div className="flex items-center gap-2 pt-2 border-t border-slate-200/70 text-xs text-slate-700">
                  <IoPersonOutline className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="font-semibold text-slate-900">
                    {activeOrder.customerName || 'Sin nombre'}
                  </span>
                  {activeOrder.customerPhone && (
                    <span className="text-slate-500 tabular-nums">· {activeOrder.customerPhone}</span>
                  )}
                </div>

                {activeOrder.shippingAddress && (
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Dirección: <span className="font-medium text-slate-800">{activeOrder.shippingAddress}</span>
                  </p>
                )}
              </div>

              {/* Items list */}
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Productos del pedido
                </div>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl bg-white overflow-hidden">
                  {(activeOrder.items || []).map((item) => {
                    const img = getItemImage(item, products);
                    return (
                      <div key={item.id} className="flex items-center justify-between gap-3 p-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {img ? (
                            <img
                              src={img}
                              alt={item.name}
                              className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                              <IoCubeOutline className="w-5 h-5" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 truncate">
                              {item.name}
                            </div>
                            <div className="text-xs text-slate-500 tabular-nums">
                              {item.quantity} × {formatMoney(item.price, activeOrder.currency)}
                            </div>
                          </div>
                        </div>
                        <div className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                          {formatMoney((item.price || 0) * (item.quantity || 1), activeOrder.currency)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="px-5 py-3.5 border-t border-slate-100 bg-white flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleRejectCurrent}
                disabled={isBusy}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-sm font-bold transition-colors cursor-pointer"
              >
                <IoCloseOutline className="w-4 h-4" />
                <span>Rechazar</span>
              </button>
              <button
                type="button"
                onClick={handleAcceptCurrent}
                disabled={isBusy}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
              >
                <IoCheckmarkOutline className="w-4 h-4" />
                <span>{isBusy ? 'Aceptando...' : 'Aceptar pedido'}</span>
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
};

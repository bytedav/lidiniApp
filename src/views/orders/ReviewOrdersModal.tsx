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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { Progress } from '../../components/ui/progress';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';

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
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="w-full h-dvh max-w-none rounded-none sm:h-auto sm:w-[calc(100%-2rem)] sm:max-w-lg p-0 gap-0 overflow-hidden sm:max-h-[92dvh] sm:rounded-3xl flex flex-col">
        <DialogHeader className="px-4 pt-[max(0.75rem,env(safe-area-inset-top))] sm:pt-3 pb-2.5 pr-12 border-b border-slate-100 space-y-2 text-center sm:text-center shrink-0">
          <div>
            <DialogTitle className="text-sm font-bold text-slate-900">Revisar pedidos</DialogTitle>
            {!isFinished ? (
              <DialogDescription className="text-xs font-semibold text-slate-500 tabular-nums mt-0.5">
                {currentIndex + 1} de {total}
              </DialogDescription>
            ) : (
              <DialogDescription className="sr-only">
                Resumen de revisión de pedidos
              </DialogDescription>
            )}
          </div>
          <Progress value={progressPct} className="h-1.5" />
        </DialogHeader>

        {/* Body */}
        {isFinished ? (
          <div className="p-5 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#ecfdf5] border border-emerald-200 flex items-center justify-center text-[#164e43]">
              <IoCheckmarkCircle className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900">Todo revisado</h3>
              <p className="text-sm text-slate-600 tabular-nums">
                Aceptaste <strong className="text-[#164e43]">{acceptedCount}</strong>{' '}
                {acceptedCount === 1 ? 'pedido' : 'pedidos'} y rechazaste{' '}
                <strong className="text-rose-600">{rejectedCount}</strong>.
              </p>
            </div>
            <Button
              type="button"
              onClick={onClose}
              className="w-full h-11 sm:h-9 rounded-xl font-bold select-none"
            >
              Volver a pedidos
            </Button>
          </div>
        ) : activeOrder ? (
          <>
            <div className="p-3.5 overflow-y-auto space-y-3 flex-1">
              <Card className="rounded-2xl border-slate-200 bg-slate-50/50 p-3 space-y-2.5 shadow-none gap-0">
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
                    <Badge variant="outline" size="xs" className="bg-white text-slate-700">
                      {getEffectiveChannel(activeOrder)}
                    </Badge>
                    {(() => {
                      const pm = PAYMENT_CONDITION_META[getEffectivePaymentCondition(activeOrder)];
                      return (
                        <Badge
                          variant="outline"
                          size="xs"
                          className={`gap-1.5 ${pm.badgeClass}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${pm.dotClass}`} />
                          {pm.label}
                        </Badge>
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
              </Card>

              {/* Items list */}
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Productos del pedido
                </div>
                <Card className="divide-y divide-slate-100 border-slate-200 rounded-2xl bg-white overflow-hidden shadow-none p-0 gap-0">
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
                </Card>
              </div>
            </div>

            {/* Footer Actions */}
            <DialogFooter className="px-4 py-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:py-2.5 border-t border-slate-100 bg-white flex-row items-center gap-2.5 shrink-0">
              <Button
                type="button"
                variant="outline"
                onClick={handleRejectCurrent}
                disabled={isBusy}
                className="flex-1 h-11 sm:h-9 rounded-xl border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700 font-bold select-none active:scale-[0.98]"
              >
                <IoCloseOutline className="w-4 h-4" />
                <span>Rechazar</span>
              </Button>
              <Button
                type="button"
                onClick={handleAcceptCurrent}
                disabled={isBusy}
                className="flex-1 h-11 sm:h-9 rounded-xl font-bold select-none active:scale-[0.98]"
              >
                <IoCheckmarkOutline className="w-4 h-4" />
                <span>{isBusy ? 'Aceptando...' : 'Aceptar pedido'}</span>
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
};

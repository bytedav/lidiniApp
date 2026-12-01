import React, { useEffect, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Order, Product, StoreSettings } from '../../types';
import {
  downloadOrdersDispatchPdf,
  downloadOrdersPickingPdf,
} from '../../utils/orderPdfGenerator';
import {
  formatMoney,
  formatOrderDateShort,
  getEffectiveChannel,
  getOrderDisplayNumber,
} from './orderHelpers';
import { IoDocumentTextOutline } from '../../components/Icons';
import { notifyAction } from '../../components/ActionToast';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { Checkbox } from '../../components/ui/checkbox';
import { Button } from '../../components/ui/button';

interface OrdersExportPdfModalProps {
  open: boolean;
  orders: Order[];
  preselectedIds?: string[];
  defaultFormat?: 'dispatch' | 'picking';
  settings?: StoreSettings;
  products: Product[];
  onClose: () => void;
}

export const OrdersExportPdfModal: React.FC<OrdersExportPdfModalProps> = ({
  open,
  orders,
  preselectedIds,
  defaultFormat = 'dispatch',
  settings,
  products,
  onClose,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [format, setFormat] = useState<'dispatch' | 'picking'>(defaultFormat);
  const [isGenerating, setIsGenerating] = useState(false);

  const visibleOrders = orders.slice(0, 100);

  useEffect(() => {
    if (open) {
      setFormat(defaultFormat);
      if (preselectedIds && preselectedIds.length > 0) {
        setSelectedIds(preselectedIds.slice(0, 100));
      } else {
        setSelectedIds(visibleOrders.map((o) => o.id));
      }
    }
  }, [open, defaultFormat]);

  const ordersListRef = useRef<HTMLDivElement | null>(null);
  const ordersVirtualizer = useVirtualizer({
    count: open ? visibleOrders.length : 0,
    getScrollElement: () => ordersListRef.current,
    estimateSize: () => 56,
    overscan: 6,
    getItemKey: (idx) => visibleOrders[idx]?.id ?? idx,
  });
  const ordersVirtualItems = open ? ordersVirtualizer.getVirtualItems() : [];

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => ordersVirtualizer.measure());
    return () => window.cancelAnimationFrame(raf);
  }, [open, visibleOrders.length, ordersVirtualizer]);

  if (!open) return null;

  const allSelected = visibleOrders.length > 0 && selectedIds.length === visibleOrders.length;

  const toggleAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(visibleOrders.map((o) => o.id));
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length >= 100
          ? prev
          : [...prev, id]
    );
  };

  const handleDownload = async () => {
    const picked = orders.filter((o) => selectedIds.includes(o.id));
    if (picked.length === 0) return;
    setIsGenerating(true);
    try {
      if (format === 'dispatch') {
        await downloadOrdersDispatchPdf(picked, settings);
      } else {
        await downloadOrdersPickingPdf(picked, settings, products);
      }
      notifyAction(
        format === 'dispatch' ? 'PDF para despachar descargado' : 'PDF para separar descargado'
      );
      onClose();
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !isGenerating) onClose();
      }}
    >
      <DialogContent className="w-full h-dvh max-w-none rounded-none sm:h-auto sm:w-[calc(100%-2rem)] sm:max-w-lg sm:p-0 p-0 gap-0 overflow-hidden sm:max-h-[90dvh] sm:rounded-3xl flex flex-col">
        <DialogHeader className="px-4 pt-[max(0.75rem,env(safe-area-inset-top))] sm:pt-3 pb-2.5 pr-12 border-b border-slate-100 text-left space-y-0 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
              <IoDocumentTextOutline className="w-4 h-4" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-slate-900">
                Pedidos en PDF
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Hasta 100 pedidos por documento
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="px-4 pt-3 pb-2 space-y-2.5 border-b border-slate-100 shrink-0">
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setFormat('dispatch')}
              className={`h-auto min-h-11 p-3 rounded-xl flex-col items-start justify-start text-left gap-0.5 select-none active:scale-[0.98] ${
                format === 'dispatch'
                  ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43] hover:bg-[#ecfdf5] hover:text-[#164e43]'
                  : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
              }`}
            >
              <div className="text-xs font-bold">Para despachar</div>
              <div className="text-xs md:text-[0.6875rem] font-normal opacity-80">Cliente y dirección</div>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setFormat('picking')}
              className={`h-auto min-h-11 p-3 rounded-xl flex-col items-start justify-start text-left gap-0.5 select-none active:scale-[0.98] ${
                format === 'picking'
                  ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43] hover:bg-[#ecfdf5] hover:text-[#164e43]'
                  : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
              }`}
            >
              <div className="text-xs font-bold">Para separar</div>
              <div className="text-xs md:text-[0.6875rem] font-normal opacity-80">Fotos de cada producto</div>
            </Button>
          </div>

          <div className="flex items-center justify-between text-xs pt-1">
            <Button
              type="button"
              variant="link"
              size="xs"
              onClick={toggleAll}
              className="h-auto min-h-11 sm:min-h-0 px-1 font-semibold text-[#164e43]"
            >
              {allSelected ? 'Deseleccionar todos' : 'Seleccionar todos'}
            </Button>
            <span className="text-slate-500 tabular-nums">
              {selectedIds.length} seleccionados
            </span>
          </div>
        </div>

        <div ref={ordersListRef} className="flex-1 overflow-y-auto px-4">
          {ordersVirtualItems.length > 0 ? (
            <div
              style={{
                height: `${ordersVirtualizer.getTotalSize()}px`,
                width: '100%',
                position: 'relative',
              }}
            >
              {ordersVirtualItems.map((vi) => {
                const order = visibleOrders[vi.index];
                if (!order) return null;
                const checked = selectedIds.includes(order.id);
                return (
                  <label
                    key={order.id}
                    data-index={vi.index}
                    ref={ordersVirtualizer.measureElement}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${vi.start}px)`,
                    }}
                    className="flex items-center justify-between gap-2.5 min-h-11 py-2.5 sm:py-2 cursor-pointer border-b border-slate-100"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => toggleOne(order.id)}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 tabular-nums">
                          #{getOrderDisplayNumber(order)}{' '}
                          <span className="font-medium text-slate-600">
                            · {order.customerName || order.customerPhone || getEffectiveChannel(order)}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums">
                          {formatOrderDateShort(order)} · {getEffectiveChannel(order)}
                        </div>
                      </div>
                    </div>
                    <span className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                      {formatMoney(order.amount, order.currency)}
                    </span>
                  </label>
                );
              })}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {visibleOrders.slice(0, 20).map((order) => {
                const checked = selectedIds.includes(order.id);
                return (
                  <label
                    key={order.id}
                    className="flex items-center justify-between gap-2.5 min-h-11 py-2.5 sm:py-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => toggleOne(order.id)}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 tabular-nums">
                          #{getOrderDisplayNumber(order)}{' '}
                          <span className="font-medium text-slate-600">
                            · {order.customerName || order.customerPhone || getEffectiveChannel(order)}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums">
                          {formatOrderDateShort(order)} · {getEffectiveChannel(order)}
                        </div>
                      </div>
                    </div>
                    <span className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                      {formatMoney(order.amount, order.currency)}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <DialogFooter className="px-4 py-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:py-2.5 border-t border-slate-100 bg-white flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={isGenerating}
            className="w-full sm:w-auto h-11 sm:h-9 rounded-xl text-sm font-semibold select-none"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={handleDownload}
            disabled={isGenerating || selectedIds.length === 0}
            className="w-full sm:w-auto h-11 sm:h-9 rounded-xl text-sm font-bold select-none"
          >
            {isGenerating ? 'Generando PDF...' : `Descargar PDF (${selectedIds.length})`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

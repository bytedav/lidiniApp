import React, { useEffect, useState } from 'react';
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
      <DialogContent className="sm:max-w-lg p-0 gap-0 overflow-hidden max-h-[90dvh] flex flex-col">
        <DialogHeader className="px-4 pt-3 pb-2.5 pr-10 border-b border-slate-100 text-left space-y-0 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
              <IoDocumentTextOutline className="w-4 h-4" />
            </div>
            <div>
              <DialogTitle className="text-[15.5px] font-bold text-slate-900">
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
              className={`h-auto p-3 rounded-xl flex-col items-start justify-start text-left gap-0.5 ${
                format === 'dispatch'
                  ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43] hover:bg-[#ecfdf5] hover:text-[#164e43]'
                  : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
              }`}
            >
              <div className="text-xs font-bold">Para despachar</div>
              <div className="text-[11px] font-normal opacity-80">Cliente y dirección</div>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setFormat('picking')}
              className={`h-auto p-3 rounded-xl flex-col items-start justify-start text-left gap-0.5 ${
                format === 'picking'
                  ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43] hover:bg-[#ecfdf5] hover:text-[#164e43]'
                  : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
              }`}
            >
              <div className="text-xs font-bold">Para separar</div>
              <div className="text-[11px] font-normal opacity-80">Fotos de cada producto</div>
            </Button>
          </div>

          <div className="flex items-center justify-between text-xs pt-1">
            <Button
              type="button"
              variant="link"
              size="xs"
              onClick={toggleAll}
              className="h-auto p-0 font-semibold text-[#164e43]"
            >
              {allSelected ? 'Deseleccionar todos' : 'Seleccionar todos'}
            </Button>
            <span className="text-slate-500 tabular-nums">
              {selectedIds.length} seleccionados
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-4">
          {visibleOrders.map((order) => {
            const checked = selectedIds.includes(order.id);
            return (
              <label
                key={order.id}
                className="flex items-center justify-between gap-2.5 py-2 cursor-pointer"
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

        <DialogFooter className="px-4 py-2.5 border-t border-slate-100 bg-white flex-row items-center justify-end gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={isGenerating}
            className="rounded-xl text-xs sm:text-sm font-semibold"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={handleDownload}
            disabled={isGenerating || selectedIds.length === 0}
            className="rounded-xl text-xs sm:text-sm font-bold"
          >
            {isGenerating ? 'Generando PDF...' : `Descargar PDF (${selectedIds.length})`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

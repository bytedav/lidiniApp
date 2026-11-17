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
import {
  IoCheckmarkOutline,
  IoCloseOutline,
  IoDocumentTextOutline,
} from '../../components/Icons';
import { notifyAction } from '../../components/ActionToast';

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
    <div className="fixed inset-0 z-[120] bg-black/45 backdrop-blur-[1px] flex items-end md:items-center justify-center p-0 md:p-4 animate-fade-in">
      <div
        className="w-full md:max-w-lg bg-white rounded-t-3xl md:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:hidden w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />

        <div className="px-5 pt-4 pb-3 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#ecfdf5] text-[#164e43] flex items-center justify-center">
              <IoDocumentTextOutline className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-[16px] font-bold text-slate-900">Pedidos en PDF</h3>
              <p className="text-xs text-slate-500">Hasta 100 pedidos por documento</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
          >
            <IoCloseOutline className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pt-4 pb-2 space-y-3 border-b border-slate-100">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setFormat('dispatch')}
              className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                format === 'dispatch'
                  ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                  : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
              }`}
            >
              <div className="text-xs font-bold">Para despachar</div>
              <div className="text-[11px] opacity-80 mt-0.5">Cliente y dirección</div>
            </button>
            <button
              type="button"
              onClick={() => setFormat('picking')}
              className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                format === 'picking'
                  ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                  : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
              }`}
            >
              <div className="text-xs font-bold">Para separar</div>
              <div className="text-[11px] opacity-80 mt-0.5">Fotos de cada producto</div>
            </button>
          </div>

          <div className="flex items-center justify-between text-xs pt-1">
            <button
              type="button"
              onClick={toggleAll}
              className="font-semibold text-[#164e43] hover:underline cursor-pointer"
            >
              {allSelected ? 'Deseleccionar todos' : 'Seleccionar todos'}
            </button>
            <span className="text-slate-500 tabular-nums">
              {selectedIds.length} seleccionados
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-5">
          {visibleOrders.map((order) => {
            const checked = selectedIds.includes(order.id);
            return (
              <label
                key={order.id}
                className="flex items-center justify-between gap-3 py-3 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleOne(order.id)}
                    className="sr-only"
                  />
                  <span
                    className={`w-4.5 h-4.5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                      checked
                        ? 'bg-[#164e43] border-[#164e43] text-white'
                        : 'bg-white border-slate-300'
                    }`}
                  >
                    {checked && <IoCheckmarkOutline className="w-3 h-3" />}
                  </span>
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

        <div className="px-5 py-3.5 border-t border-slate-100 bg-white flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isGenerating}
            className="px-4 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleDownload}
            disabled={isGenerating || selectedIds.length === 0}
            className="px-5 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-50 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
          >
            {isGenerating ? 'Generando PDF...' : `Descargar PDF (${selectedIds.length})`}
          </button>
        </div>
      </div>
    </div>
  );
};

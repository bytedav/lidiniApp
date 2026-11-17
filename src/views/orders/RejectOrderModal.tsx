import React, { useEffect, useState } from 'react';
import { Order } from '../../types';
import { getOrderDisplayNumber, REJECTION_REASONS } from './orderHelpers';
import { IoCloseOutline } from '../../components/Icons';

interface RejectOrderModalProps {
  open: boolean;
  orders: Order[];
  isSubmitting?: boolean;
  onClose: () => void;
  onConfirm: (reason: string, comment: string) => Promise<void> | void;
}

export const RejectOrderModal: React.FC<RejectOrderModalProps> = ({
  open,
  orders,
  isSubmitting = false,
  onClose,
  onConfirm,
}) => {
  const [selectedReason, setSelectedReason] = useState<string>(REJECTION_REASONS[0]);
  const [comment, setComment] = useState<string>('');

  useEffect(() => {
    if (open) {
      setSelectedReason(REJECTION_REASONS[0]);
      setComment('');
    }
  }, [open]);

  if (!open || orders.length === 0) return null;

  const isBulk = orders.length > 1;
  const title = isBulk
    ? `Rechazar ${orders.length} pedidos`
    : `Rechazar pedido #${getOrderDisplayNumber(orders[0])}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onConfirm(selectedReason, comment.trim());
  };

  return (
    <div className="fixed inset-0 z-[120] bg-black/45 backdrop-blur-[1px] flex items-end md:items-center justify-center p-0 md:p-4 animate-fade-in">
      <div
        className="w-full md:max-w-md bg-white rounded-t-3xl md:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:hidden w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />

        <div className="px-5 pt-4 pb-3 flex items-start justify-between gap-3 border-b border-slate-100">
          <div>
            <h3 className="text-[17px] font-bold text-slate-900 leading-snug">{title}</h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Por favor, indica el motivo del rechazo. Esta acción no se puede deshacer.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <IoCloseOutline className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col min-h-0 overflow-y-auto">
          <div className="px-5 py-4 space-y-2">
            {REJECTION_REASONS.map((reason) => {
              const active = selectedReason === reason;
              return (
                <label
                  key={reason}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-sm cursor-pointer transition-colors ${
                    active
                      ? 'border-[#164e43] bg-[#ecfdf5]/70 text-slate-900 font-semibold'
                      : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
                  }`}
                >
                  <span>{reason}</span>
                  <input
                    type="radio"
                    name="rejection_reason"
                    value={reason}
                    checked={active}
                    onChange={() => setSelectedReason(reason)}
                    className="sr-only"
                  />
                  <span
                    className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                      active ? 'border-[#164e43] bg-[#164e43]' : 'border-slate-300 bg-white'
                    }`}
                  >
                    {active && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </span>
                </label>
              );
            })}

            <div className="pt-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Comentario (opcional)
              </label>
              <textarea
                rows={3}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Agrega un comentario aquí"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#164e43] resize-none"
              />
            </div>
          </div>

          <div className="px-5 py-3.5 border-t border-slate-100 bg-white flex items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 transition-colors cursor-pointer"
            >
              Volver
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
            >
              {isSubmitting ? 'Rechazando...' : 'Confirmar rechazo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
